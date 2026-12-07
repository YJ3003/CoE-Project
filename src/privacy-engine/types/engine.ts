import { DetectedEntity, PiiType } from './entity';
import { MaskingOptions, SanitizationResult } from './anonymizer';
import { RiskAssessment } from './risk';
import { ContextAnalysis } from './context';

export interface ScanOptions {
  masking?: MaskingOptions;
  enabledTypes?: PiiType[];
  contextMetadata?: Record<string, unknown>;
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
  durationMs: number;
  timestamp: string;
}
