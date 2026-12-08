import { DetectedEntity, PiiType } from './entity';
import { MaskingOptions, SanitizationResult } from './anonymizer';
import { RiskAssessment } from './risk';
import { ContextAnalysis } from './context';
import { AlignmentResult, EmbeddingProvider } from '../alignment/types';
import { ReidentificationResult } from '../reidentification/types';

export interface ScanOptions {
  masking?: MaskingOptions;
  enabledTypes?: PiiType[];
  contextMetadata?: Record<string, unknown>;
  embeddingProvider?: EmbeddingProvider;
  runAlignment?: boolean;
}

export interface ScanResult {
  originalText: string;
  sanitizedText: string;
  entities: DetectedEntity[];
  hasPii: boolean;
  totalEntities: number;
  entityCountsByType: Record<string, number>;
  riskAssessment: RiskAssessment;
  contextAnalysis?: ContextAnalysis;
  sanitization: SanitizationResult;
  alignment?: AlignmentResult;
  reidentification?: ReidentificationResult;
  durationMs: number;
  timestamp: string;
}
