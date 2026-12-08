import { AlignmentDecision, AlignmentResult } from '../alignment/types';
import { DetectedEntity } from '../types/entity';
import { LocalSessionPseudonymizer } from './pseudonymizer';

export interface ApplyDecisionsResult {
  originalText: string;
  sanitizedText: string;
  sessionId?: string;
  keptCount: number;
  pseudonymisedCount: number;
  maskedCount: number;
}

/**
 * Apply per-entity alignment decisions (KEEP / PSEUDONYMISE / MASK) in a single reverse-order pass
 * so character indices remain stable without text drift.
 */
export function applyDecisions(
  text: string,
  entities: DetectedEntity[],
  alignment: AlignmentResult | Record<string, AlignmentDecision>,
  session?: LocalSessionPseudonymizer,
  existingSessionId?: string
): ApplyDecisionsResult {
  if (!text || entities.length === 0) {
    return {
      originalText: text,
      sanitizedText: text,
      sessionId: existingSessionId,
      keptCount: 0,
      pseudonymisedCount: 0,
      maskedCount: 0,
    };
  }

  const decisionMap: Record<string, AlignmentDecision> =
    'perEntity' in alignment
      ? Object.fromEntries(alignment.perEntity.map((p) => [p.entityId, p.decision]))
      : alignment;

  const activeSession = session ?? new LocalSessionPseudonymizer();
  const forward = [...entities].sort((a, b) => a.start - b.start);

  let sessionId = existingSessionId;
  const replacementMap = new Map<string, string>();
  let keptCount = 0;
  let pseudonymisedCount = 0;
  let maskedCount = 0;

  // Forward pass: allocate consistent pseudonym tokens and count decisions
  for (const entity of forward) {
    const decision = decisionMap[entity.id] ?? 'MASK';
    if (decision === 'KEEP') {
      keptCount++;
    } else if (decision === 'PSEUDONYMISE') {
      pseudonymisedCount++;
      if (!sessionId) {
        sessionId = activeSession.createSession();
      }
      replacementMap.set(entity.id, activeSession.getOrCreateToken(sessionId, entity));
    } else {
      maskedCount++;
      replacementMap.set(entity.id, `[${entity.type}]`);
    }
  }

  // Single reverse-order pass: replace PSEUDONYMISE and MASK spans; KEEP is a no-op
  const backward = [...entities].sort((a, b) => b.start - a.start);
  let sanitizedText = text;

  for (const entity of backward) {
    const replacement = replacementMap.get(entity.id);
    if (replacement !== undefined) {
      sanitizedText =
        sanitizedText.slice(0, entity.start) + replacement + sanitizedText.slice(entity.end);
    }
  }

  return {
    originalText: text,
    sanitizedText,
    sessionId,
    keptCount,
    pseudonymisedCount,
    maskedCount,
  };
}
