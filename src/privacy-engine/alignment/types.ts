import { PiiType } from '../types/entity';

export type TaskIntent =
  | 'summarize'
  | 'rewrite_edit'
  | 'translate'
  | 'code_debug'
  | 'resume_career'
  | 'email_draft'
  | 'medical_query'
  | 'legal_query'
  | 'financial_calc'
  | 'local_lookup'
  | 'form_filling'
  | 'general_qa'
  | 'data_validation';

export type AlignmentDecision = 'KEEP' | 'PSEUDONYMISE' | 'MASK';

export type AlignmentMode = 'full' | 'rules_only';

export type IntentSource = 'rules' | 'embedding' | 'blend' | 'fallback';

export interface EntityAlignment {
  entityId: string;
  necessity: number;
  drift: number;
  matrixPrior: number;
  cueScore: number;
  decision: AlignmentDecision;
  reason: string;
}

export interface AlignmentResult {
  intent: TaskIntent;
  intentConfidence: number;
  intentSource?: IntentSource;
  intentRunnerUp?: TaskIntent;
  perEntity: EntityAlignment[];
  mode: AlignmentMode;
}

export interface EmbeddingProvider {
  embed(texts: string[]): Promise<number[][]>;
  isReady?(): boolean;
  initialize?(): Promise<void>;
}

export interface AlignmentConfig {
  neverAutoKeep: readonly PiiType[];
  destinationMultipliers: Record<string, number>;
  thresholds: {
    keepMinNecessity: number;
    keepMaxSensitivity: number;
    pseudonymiseMinNecessity: number;
    pseudonymiseTypes: readonly PiiType[];
    intentMinConfidence: number;
  };
  weights: {
    full: {
      drift: number;
      matrix: number;
      cues: number;
    };
    rulesOnly: {
      matrix: number;
      cues: number;
    };
  };
  maxAblationEntities: number;
  intentSoftmaxTemperature: number;
  useAblation?: boolean;
  intent: {
    ruleConfidenceMin: number;
    ruleMarginMin: number;
    blendWeightRules: number;
    blendWeightEmbedding: number;
    minFinalConfidence: number;
    embeddingMinConfidence: number;
    embedTimeoutMs?: number;
  };
}
