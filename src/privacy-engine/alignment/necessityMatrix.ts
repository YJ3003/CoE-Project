import { PiiType } from '../types/entity';
import { TaskIntent } from './types';

/**
 * Configurable Intent × EntityType Necessity Prior Matrix in [0, 1].
 *
 * Represents how much a given task genuinely needs the real, unmasked entity value
 * (before inspecting prompt-specific ablation drift or syntactic cues).
 *
 * Note: High matrix priors for sensitive IDs (e.g. data_validation × PAN = 0.9)
 * still respect `ALIGNMENT_CONFIG.neverAutoKeep` in the decision policy.
 */
export const NECESSITY_MATRIX: Record<TaskIntent, Partial<Record<PiiType, number>>> = {
  summarize: {
    PERSON: 0.35,
    ORGANIZATION: 0.45,
    LOCATION: 0.40,
    ADDRESS: 0.10,
    EMAIL: 0.05,
    PHONE: 0.05,
    PAN: 0.02,
    AADHAAR: 0.01,
    CREDIT_CARD: 0.01,
    URL: 0.35,
  },
  rewrite_edit: {
    PERSON: 0.30,
    ORGANIZATION: 0.40,
    LOCATION: 0.35,
    ADDRESS: 0.08,
    EMAIL: 0.05,
    PHONE: 0.05,
    PAN: 0.02,
    AADHAAR: 0.01,
    CREDIT_CARD: 0.01,
    URL: 0.25,
  },
  translate: {
    PERSON: 0.40,
    ORGANIZATION: 0.45,
    LOCATION: 0.80,
    ADDRESS: 0.20,
    EMAIL: 0.05,
    PHONE: 0.05,
    PAN: 0.02,
    AADHAAR: 0.01,
    CREDIT_CARD: 0.01,
    URL: 0.15,
  },
  code_debug: {
    PERSON: 0.10,
    ORGANIZATION: 0.15,
    LOCATION: 0.10,
    ADDRESS: 0.05,
    EMAIL: 0.10,
    PHONE: 0.05,
    PAN: 0.02,
    AADHAAR: 0.01,
    CREDIT_CARD: 0.01,
    URL: 0.85,
  },
  resume_career: {
    PERSON: 0.30,
    ORGANIZATION: 0.80,
    LOCATION: 0.50,
    ADDRESS: 0.05,
    EMAIL: 0.05,
    PHONE: 0.05,
    PAN: 0.01,
    AADHAAR: 0.01,
    CREDIT_CARD: 0.01,
    URL: 0.40,
  },
  email_draft: {
    PERSON: 0.50,
    ORGANIZATION: 0.55,
    LOCATION: 0.35,
    ADDRESS: 0.15,
    EMAIL: 0.15,
    PHONE: 0.10,
    PAN: 0.02,
    AADHAAR: 0.01,
    CREDIT_CARD: 0.01,
    URL: 0.30,
  },
  medical_query: {
    PERSON: 0.10,
    ORGANIZATION: 0.25,
    LOCATION: 0.20,
    ADDRESS: 0.05,
    EMAIL: 0.02,
    PHONE: 0.02,
    PAN: 0.01,
    AADHAAR: 0.01,
    CREDIT_CARD: 0.01,
    URL: 0.20,
  },
  legal_query: {
    PERSON: 0.30,
    ORGANIZATION: 0.50,
    LOCATION: 0.45,
    ADDRESS: 0.20,
    EMAIL: 0.05,
    PHONE: 0.05,
    PAN: 0.05,
    AADHAAR: 0.02,
    CREDIT_CARD: 0.01,
    URL: 0.25,
  },
  financial_calc: {
    PERSON: 0.15,
    ORGANIZATION: 0.40,
    LOCATION: 0.25,
    ADDRESS: 0.05,
    EMAIL: 0.05,
    PHONE: 0.05,
    PAN: 0.10,
    AADHAAR: 0.02,
    CREDIT_CARD: 0.02,
    URL: 0.15,
  },
  local_lookup: {
    PERSON: 0.20,
    ORGANIZATION: 0.65,
    LOCATION: 0.90,
    ADDRESS: 0.75,
    EMAIL: 0.05,
    PHONE: 0.05,
    PAN: 0.01,
    AADHAAR: 0.01,
    CREDIT_CARD: 0.01,
    URL: 0.40,
  },
  form_filling: {
    PERSON: 0.45,
    ORGANIZATION: 0.50,
    LOCATION: 0.55,
    ADDRESS: 0.35,
    EMAIL: 0.25,
    PHONE: 0.20,
    PAN: 0.15,
    AADHAAR: 0.10,
    CREDIT_CARD: 0.05,
    URL: 0.30,
  },
  data_validation: {
    PERSON: 0.25,
    ORGANIZATION: 0.30,
    LOCATION: 0.40,
    ADDRESS: 0.40,
    EMAIL: 0.75,
    PHONE: 0.75,
    PAN: 0.90,
    AADHAAR: 0.85,
    CREDIT_CARD: 0.85,
    URL: 0.85,
  },
  general_qa: {
    PERSON: 0.30,
    ORGANIZATION: 0.45,
    LOCATION: 0.55,
    ADDRESS: 0.15,
    EMAIL: 0.10,
    PHONE: 0.05,
    PAN: 0.02,
    AADHAAR: 0.01,
    CREDIT_CARD: 0.01,
    URL: 0.40,
  },
};

const DEFAULT_PRIOR = 0.2;

/**
 * Look up prior necessity in [0, 1] for an (intent, entityType) pair.
 */
export function getMatrixPrior(intent: TaskIntent, entityType: PiiType): number {
  const row = NECESSITY_MATRIX[intent];
  if (!row) return DEFAULT_PRIOR;
  const value = row[entityType];
  return typeof value === 'number' ? value : DEFAULT_PRIOR;
}
