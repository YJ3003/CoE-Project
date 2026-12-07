import { DetectedEntity, PiiType } from '../../types';

export interface RawNerEntity {
  type: 'PERSON' | 'LOCATION' | 'ORGANIZATION' | 'ADDRESS';
  value: string;
  start: number;
  end: number;
  confidence: number;
  metadata?: Record<string, unknown>;
}

export interface NerModelProvider {
  readonly id: string;
  readonly name: string;
  isReady(): boolean;
  initialize?(): Promise<void>;
  extractEntities(text: string): Promise<RawNerEntity[]>;
}

export interface NerConfidenceThresholds {
  PERSON: number;
  LOCATION: number;
  ORGANIZATION: number;
  ADDRESS: number;
}

export const DEFAULT_NER_THRESHOLDS: NerConfidenceThresholds = {
  PERSON: 0.70,
  LOCATION: 0.65,
  ORGANIZATION: 0.70,
  ADDRESS: 0.75,
};

export type NerExecutionMode = 'hybrid' | 'pure_ner' | 'heuristics_only';

export interface ContextualNerConfig {
  thresholds?: Partial<NerConfidenceThresholds>;
  enableAddressSynthesis?: boolean;
  mode?: NerExecutionMode;
}

