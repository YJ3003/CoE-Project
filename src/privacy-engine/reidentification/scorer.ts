import { DetectedEntity } from '../types/entity';
import { REIDENTIFICATION_CONFIG } from './config';
import { detectQuasiIdentifiers } from './quasiDetectors';
import {
  QuasiIdentifier,
  QuasiIdentifierKind,
  ReidentificationLevel,
  ReidentificationResult,
  ReidentificationSuggestion,
} from './types';

const KIND_LABELS: Record<QuasiIdentifierKind, string> = {
  LOCATION: 'City/location',
  ADDRESS: 'Address',
  ORGANIZATION: 'Employer/org',
  JOB_ROLE: 'Job role',
  AGE: 'Age',
  DATE_OF_BIRTH: 'Date of birth',
  PINCODE: 'Pincode',
  GENDER: 'Gender',
  RARE_ATTRIBUTE: 'Rare attribute',
};

function mapEntityToQuasiKind(entity: DetectedEntity): QuasiIdentifierKind | null {
  switch (entity.type) {
    case 'LOCATION':
      return 'LOCATION';
    case 'ADDRESS':
      return 'ADDRESS';
    case 'ORGANIZATION':
      return 'ORGANIZATION';
    default:
      return null;
  }
}

function computeScoreFromItems(items: ReadonlyArray<QuasiIdentifier>): number {
  if (items.length === 0) return 0;

  const { weights, combinationBonuses } = REIDENTIFICATION_CONFIG;
  let complementProduct = 1;
  const distinctKinds = new Set<QuasiIdentifierKind>();

  for (const item of items) {
    const w = weights[item.kind] ?? 0;
    complementProduct *= 1 - w;
    distinctKinds.add(item.kind);
  }

  let score = 1 - complementProduct;

  for (const rule of combinationBonuses) {
    if (rule.kinds.every((k) => distinctKinds.has(k))) {
      score += rule.bonus;
    }
  }

  return Math.max(0, Math.min(1, Number(score.toFixed(4))));
}

function determineLevel(
  score: number,
  contributing: ReadonlyArray<QuasiIdentifier>
): ReidentificationLevel {
  const { thresholds, minDistinctKindsForMediumOrHigh } = REIDENTIFICATION_CONFIG;
  if (contributing.length === 0 || score <= thresholds.noneMax) {
    return 'none';
  }

  const distinctKinds = new Set(contributing.map((c) => c.kind));
  if (distinctKinds.size < minDistinctKindsForMediumOrHigh || score <= thresholds.lowMax) {
    return 'low';
  }

  if (score <= thresholds.mediumMax) {
    return 'medium';
  }

  return 'high';
}

function pickSuggestion(
  contributing: ReadonlyArray<QuasiIdentifier>,
  fullScore: number
): ReidentificationSuggestion | null {
  if (contributing.length === 0) return null;

  let bestItem: QuasiIdentifier = contributing[0];
  let bestDrop = -1;

  for (let i = 0; i < contributing.length; i++) {
    const without = contributing.filter((_, idx) => idx !== i);
    const reducedScore = computeScoreFromItems(without);
    const drop = fullScore - reducedScore;
    if (drop > bestDrop) {
      bestDrop = drop;
      bestItem = contributing[i];
    }
  }

  const label = KIND_LABELS[bestItem.kind] || bestItem.kind;
  return {
    kind: bestItem.kind,
    value: bestItem.value,
    start: bestItem.start,
    end: bestItem.end,
    reason: `Removing ${label.toLowerCase()} ("${bestItem.value}") lowers the estimated combination risk the most.`,
  };
}

function buildExplanation(
  level: ReidentificationLevel,
  contributing: ReadonlyArray<QuasiIdentifier>,
  directIdentifierPresent: boolean
): string {
  if (contributing.length === 0 || level === 'none') {
    return 'No combining quasi-identifiers detected.';
  }

  const parts: string[] = [];
  const seen = new Set<string>();
  for (const item of contributing) {
    const label = KIND_LABELS[item.kind] || item.kind;
    const key = `${item.kind}:${item.value.toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      parts.push(`${label} (${item.value})`);
    }
  }

  const joined = parts.join(' + ');
  const directNote = directIdentifierPresent
    ? ' A direct identifier is also present.'
    : '';

  if (level === 'low') {
    return `${joined} alone has low combination risk.${directNote}`;
  }

  return `${joined} together may narrow down or identify one person.${directNote}`;
}

/**
 * Assess heuristic re-identification (combination) risk from entities + quasi-identifier patterns.
 * Purely deterministic, local, and never mutates the input entities array.
 */
export function assessReidentification(
  text: string,
  entities: ReadonlyArray<DetectedEntity> = []
): ReidentificationResult {
  const safeText = typeof text === 'string' ? text : '';
  const safeEntities = Array.isArray(entities) ? entities : [];

  const directIdentifierPresent = safeEntities.some((e) =>
    REIDENTIFICATION_CONFIG.directIdentifierTypes.includes(e.type)
  );

  const entityQuasis: QuasiIdentifier[] = [];
  for (const entity of safeEntities) {
    const kind = mapEntityToQuasiKind(entity);
    if (kind) {
      entityQuasis.push({
        kind,
        value: entity.value,
        start: entity.start,
        end: entity.end,
        source: 'entity',
      });
    }
  }

  const patternQuasis = detectQuasiIdentifiers(safeText, safeEntities);
  const contributing = [...entityQuasis, ...patternQuasis].sort((a, b) => a.start - b.start);

  const score = computeScoreFromItems(contributing);
  const level = determineLevel(score, contributing);
  const suggestion = level === 'none' ? null : pickSuggestion(contributing, score);
  const explanation = buildExplanation(level, contributing, directIdentifierPresent);

  return {
    level,
    score,
    label: REIDENTIFICATION_CONFIG.label,
    contributing,
    explanation,
    suggestion,
    directIdentifierPresent,
  };
}
