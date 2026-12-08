import { Detector, DetectedEntity, PiiType } from '../types';
import { EmailDetector } from './detectors/email';
import { PhoneDetector } from './detectors/phone';
import { PanDetector } from './detectors/pan';
import { AadhaarDetector } from './detectors/aadhaar';
import { CreditCardDetector } from './detectors/creditCard';
import { UrlDetector } from './detectors/url';
import { ContextualNerDetector } from './contextual/contextualDetector';
import { detectObfuscated } from './normalization';
import { resolveOverlaps } from './utils/overlap';

export class DetectionRegistry {
  private detectors: Map<string, Detector> = new Map();

  constructor() {
    this.registerDefaults();
  }

  /**
   * Register the core Phase 1 deterministic detectors and Phase 2 contextual NER detector.
   */
  private registerDefaults(): void {
    // 1. Deterministic detectors (Phase 1)
    this.register(new EmailDetector());
    this.register(new PhoneDetector());
    this.register(new PanDetector());
    this.register(new AadhaarDetector());
    this.register(new CreditCardDetector());
    this.register(new UrlDetector());

    // 2. Contextual NER detector (Phase 2)
    this.register(new ContextualNerDetector());
  }

  /**
   * Register an additional detector.
   */
  register(detector: Detector): void {
    this.detectors.set(detector.id, detector);
  }

  /**
   * Unregister a detector by ID.
   */
  unregister(id: string): boolean {
    return this.detectors.delete(id);
  }

  /**
   * Get all registered detectors.
   */
  getAll(): Detector[] {
    return Array.from(this.detectors.values());
  }

  /**
   * Get a specific detector by ID.
   */
  get(id: string): Detector | undefined {
    return this.detectors.get(id);
  }

  /**
   * Run all enabled detectors synchronously against the provided text.
   * Resolves overlapping entity spans with deterministic detector priority.
   */
  detect(text: string, enabledTypes?: PiiType[]): DetectedEntity[] {
    if (!text || text.trim().length === 0) {
      return [];
    }

    const allDetected: DetectedEntity[] = [];

    for (const detector of this.detectors.values()) {
      if (enabledTypes && !enabledTypes.includes(detector.supportedType)) {
        continue;
      }

      try {
        const found = detector.detect(text);
        if (found && found.length > 0) {
          allDetected.push(...found);
        }
      } catch (err) {
        console.error(`Detector [${detector.id}] encountered an error:`, err);
      }
    }

    const resolvedOriginal = resolveOverlaps(allDetected);
    const obfuscated = detectObfuscated(
      text,
      resolvedOriginal,
      Array.from(this.detectors.values()),
      enabledTypes
    );
    if (obfuscated.length === 0) {
      return resolvedOriginal;
    }
    return resolveOverlaps([...resolvedOriginal, ...obfuscated]);
  }

  /**
   * Run all detectors asynchronously, utilizing local neural models for contextual detection.
   * Resolves overlapping entity spans with deterministic detector priority.
   */
  async detectAsync(text: string, enabledTypes?: PiiType[]): Promise<DetectedEntity[]> {
    if (!text || text.trim().length === 0) {
      return [];
    }

    const allDetected: DetectedEntity[] = [];

    for (const detector of this.detectors.values()) {
      if (enabledTypes && !enabledTypes.includes(detector.supportedType)) {
        continue;
      }

      try {
        let found: DetectedEntity[];
        if (typeof (detector as any).detectAsync === 'function') {
          found = await (detector as any).detectAsync(text);
        } else {
          found = detector.detect(text);
        }

        if (found && found.length > 0) {
          allDetected.push(...found);
        }
      } catch (err) {
        console.error(`Detector [${detector.id}] encountered an error:`, err);
      }
    }

    const resolvedOriginal = resolveOverlaps(allDetected);
    const obfuscated = detectObfuscated(
      text,
      resolvedOriginal,
      Array.from(this.detectors.values()),
      enabledTypes
    );
    if (obfuscated.length === 0) {
      return resolvedOriginal;
    }
    return resolveOverlaps([...resolvedOriginal, ...obfuscated]);
  }
}
