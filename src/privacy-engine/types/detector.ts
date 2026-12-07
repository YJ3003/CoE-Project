import { DetectedEntity, PiiType } from './entity';

/**
 * Interface that all detectors (regex, rule-based, checksum, or future ML) must implement.
 */
export interface Detector {
  readonly id: string;
  readonly name: string;
  readonly supportedType: PiiType;
  readonly description: string;
  readonly version: string;

  /**
   * Run detection over the input string and return all identified entities.
   */
  detect(text: string): DetectedEntity[];
}

export interface DetectorConfig {
  enabled: boolean;
  minConfidence?: number;
  options?: Record<string, unknown>;
}
