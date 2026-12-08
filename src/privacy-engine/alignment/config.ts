import { AlignmentConfig } from './types';

/**
 * Central configuration for Phase 3 Data-Purpose Alignment & Decision Policy.
 * Exported so thresholds, weights, and multipliers can be inspected and unit-tested.
 */
export const ALIGNMENT_CONFIG: AlignmentConfig = {
  neverAutoKeep: ['AADHAAR', 'CREDIT_CARD', 'PAN'] as const,
  destinationMultipliers: {
    public_ai: 1.0,
    coding_assistant: 0.8,
    search_engine: 0.9,
    external_form: 1.1,
    internal_tool: 0.7,
    unknown: 1.0,
  },
  thresholds: {
    keepMinNecessity: 0.65,
    keepMaxSensitivity: 0.6,
    pseudonymiseMinNecessity: 0.42,
    pseudonymiseTypes: ['PERSON', 'ORGANIZATION', 'LOCATION', 'ADDRESS'] as const,
    intentMinConfidence: 0.35,
  },
  weights: {
    full: {
      drift: 0,
      matrix: 0.6,
      cues: 0.4,
    },
    rulesOnly: {
      matrix: 0.6,
      cues: 0.4,
    },
  },
  maxAblationEntities: 12,
  intentSoftmaxTemperature: 0.08,
  useAblation: false,
  intent: {
    ruleConfidenceMin: 0.65,
    ruleMarginMin: 0.15,
    blendWeightRules: 0.6,
    blendWeightEmbedding: 0.4,
    minFinalConfidence: 0.35,
    embeddingMinConfidence: 0.35,
    embedTimeoutMs: 5000,
  },
};

export function validateAlignmentConfig(config: AlignmentConfig): string[] {
  const errors: string[] = [];
  const { thresholds, weights, neverAutoKeep } = config;

  if (thresholds.keepMinNecessity < 0 || thresholds.keepMinNecessity > 1) {
    errors.push('thresholds.keepMinNecessity must be in [0, 1]');
  }
  if (thresholds.keepMaxSensitivity < 0 || thresholds.keepMaxSensitivity > 1) {
    errors.push('thresholds.keepMaxSensitivity must be in [0, 1]');
  }
  if (thresholds.pseudonymiseMinNecessity < 0 || thresholds.pseudonymiseMinNecessity > 1) {
    errors.push('thresholds.pseudonymiseMinNecessity must be in [0, 1]');
  }
  if (thresholds.intentMinConfidence < 0 || thresholds.intentMinConfidence > 1) {
    errors.push('thresholds.intentMinConfidence must be in [0, 1]');
  }

  const fullSum = weights.full.drift + weights.full.matrix + weights.full.cues;
  if (Math.abs(fullSum - 1) > 1e-6) {
    errors.push(`weights.full must sum to 1 (got ${fullSum})`);
  }

  const rulesSum = weights.rulesOnly.matrix + weights.rulesOnly.cues;
  if (Math.abs(rulesSum - 1) > 1e-6) {
    errors.push(`weights.rulesOnly must sum to 1 (got ${rulesSum})`);
  }

  if (!neverAutoKeep.includes('AADHAAR') || !neverAutoKeep.includes('CREDIT_CARD') || !neverAutoKeep.includes('PAN')) {
    errors.push('neverAutoKeep must include AADHAAR, CREDIT_CARD, and PAN');
  }

  return errors;
}
