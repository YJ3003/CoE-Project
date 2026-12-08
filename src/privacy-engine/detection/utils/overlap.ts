import { DetectedEntity, PiiType } from '../../types';

// Precedence weights when confidence and length are identical
const TYPE_PRIORITY: Record<PiiType, number> = {
  CREDIT_CARD: 100,
  AADHAAR: 95,
  PAN: 90,
  EMAIL: 85,
  PHONE: 75,
  URL: 70,
  PERSON: 60,
  ADDRESS: 55,
  LOCATION: 50,
  ORGANIZATION: 45,
  API_KEY: 98,
  IP_ADDRESS: 65,
  SSN: 92,
  CUSTOM: 40,
};

// Method boost to ensure deterministic detectors remain authoritative over NER when spans overlap
const METHOD_PRIORITY: Record<string, number> = {
  checksum_luhn: 300,
  checksum_verhoeff: 300,
  rule_based: 200,
  rule: 200,
  regex: 200,
  address: 100,
  contextual_ner: 0,
  ner: 0,
};

/**
 * Resolves overlapping entity spans to avoid collisions and text corruption during sanitization.
 * Keeps the highest confidence and most specific entity.
 */
export function resolveOverlaps(entities: DetectedEntity[]): DetectedEntity[] {
  if (entities.length <= 1) {
    return [...entities];
  }

  // Sort primarily by start ascending, then length descending, then confidence descending
  const sorted = [...entities].sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    const lenA = a.end - a.start;
    const lenB = b.end - b.start;
    if (lenB !== lenA) return lenB - lenA;
    if (b.confidence !== a.confidence) return b.confidence - a.confidence;
    const prioA = TYPE_PRIORITY[a.type] ?? 0;
    const prioB = TYPE_PRIORITY[b.type] ?? 0;
    return prioB - prioA;
  });

  const resolved: DetectedEntity[] = [];

  for (const current of sorted) {
    if (resolved.length === 0) {
      resolved.push(current);
      continue;
    }

    const prev = resolved[resolved.length - 1];

    // Check for overlap: current starts before prev ends
    if (current.start < prev.end) {
      // Overlap detected: choose the better entity
      const prevScore = getEntityScore(prev);
      const currScore = getEntityScore(current);

      if (currScore > prevScore) {
        // Replace previous entity with current
        resolved[resolved.length - 1] = current;
      }
      // Otherwise, discard current since prev is superior
    } else {
      resolved.push(current);
    }
  }

  return resolved.sort((a, b) => a.start - b.start);
}

function getEntityScore(entity: DetectedEntity): number {
  const length = entity.end - entity.start;
  const typePrio = TYPE_PRIORITY[entity.type] ?? 50;
  const methodPrio = METHOD_PRIORITY[entity.detectionMethod] ?? 0;
  const obfuscationTieBreaker = entity.obfuscated ? -0.0001 : 0;
  // Weighted score: method priority (deterministic over NER) + confidence + length + type priority
  return methodPrio + entity.confidence * 1000 + length * 10 + typePrio + obfuscationTieBreaker;
}
