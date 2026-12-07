import { DetectedEntity } from './entity';

export type MaskingStyle =
  | 'token'        // e.g. [EMAIL], [PHONE]
  | 'descriptive'  // e.g. [REDACTED: EMAIL]
  | 'indexed'      // e.g. [EMAIL_1], [PHONE_1]
  | 'asterisks';   // e.g. ****************

export interface MaskingOptions {
  style?: MaskingStyle;
  customMasker?: (entity: DetectedEntity, index: number) => string;
}

export interface SanitizationResult {
  originalText: string;
  sanitizedText: string;
  entities: DetectedEntity[];
  maskCount: number;
}

export interface PseudonymizationResult extends SanitizationResult {
  sessionId: string;
  tokensCount: number;
}

export interface Anonymizer {
  mask(text: string, entities: DetectedEntity[], options?: MaskingOptions): SanitizationResult;
}

export interface Pseudonymizer {
  pseudonymize(text: string, entities: DetectedEntity[]): PseudonymizationResult;
  depseudonymize(pseudonymizedText: string, sessionId: string): string;
  hasActiveSession(sessionId: string): boolean;
  clearSession(sessionId: string): void;
}
