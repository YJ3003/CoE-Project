import {
  AlignmentResult,
  DetectedEntity,
  Detector,
  EmbeddingProvider,
  MaskingOptions,
  PiiType,
  PseudonymizationResult,
  ScanOptions,
  ScanResult,
} from './types';
import { DetectionRegistry } from './detection/registry';
import { MaskingEngine } from './anonymization/masking';
import { LocalSessionPseudonymizer } from './anonymization/pseudonymizer';
import { BaselineContextAnalyzer } from './context';
import { BaselineRiskEngine } from './risk';
import { AlignmentEngine } from './alignment/alignmentEngine';
import { assessReidentification } from './reidentification';

export * from './types';
export * from './detection';
export * from './anonymization';
export * from './context';
export * from './risk';
export * from './alignment';
export * from './reidentification';

export interface PrivacyEngineOptions {
  embeddingProvider?: EmbeddingProvider;
}

export class PrivacyEngine {
  private registry: DetectionRegistry;
  private maskingEngine: MaskingEngine;
  private pseudonymizer: LocalSessionPseudonymizer;
  private contextAnalyzer: BaselineContextAnalyzer;
  private riskEngine: BaselineRiskEngine;
  private alignmentEngine: AlignmentEngine;
  private embeddingProvider?: EmbeddingProvider;

  constructor(options: PrivacyEngineOptions = {}) {
    this.registry = new DetectionRegistry();
    this.maskingEngine = new MaskingEngine();
    this.pseudonymizer = new LocalSessionPseudonymizer();
    this.contextAnalyzer = new BaselineContextAnalyzer();
    this.riskEngine = new BaselineRiskEngine();
    this.alignmentEngine = new AlignmentEngine();
    this.embeddingProvider = options.embeddingProvider;
  }

  setEmbeddingProvider(provider?: EmbeddingProvider): void {
    this.embeddingProvider = provider;
  }

  getEmbeddingProvider(): EmbeddingProvider | undefined {
    return this.embeddingProvider;
  }

  getPseudonymizer(): LocalSessionPseudonymizer {
    return this.pseudonymizer;
  }

  getRiskEngine(): BaselineRiskEngine {
    return this.riskEngine;
  }

  /**
   * Run full privacy scan on user text.
   * Fully local-first: no data leaves memory.
   */
  async scan(text: string, options: ScanOptions = {}): Promise<ScanResult> {
    const startTime = performance.now();

    // 1. Hybrid Detection (Deterministic + Contextual NER) with overlap resolution
    const entities = await this.registry.detectAsync(text, options.enabledTypes);

    // 1b. Re-identification (Combination) Risk Assessment (parallel to alignment; does not alter entities or risk)
    const reidentification = assessReidentification(text, entities);

    // 2. Context Analysis (structural destination context)
    const contextAnalysis = await this.contextAnalyzer.analyzeContext(text, options.contextMetadata);

    // 3. Optional Phase 3 Data-Purpose Alignment (when EmbeddingProvider is configured or runAlignment is true)
    const activeEmbedder = options.embeddingProvider ?? this.embeddingProvider;
    let alignment: AlignmentResult | undefined;
    if (activeEmbedder || options.runAlignment) {
      alignment = await this.alignmentEngine.align(text, entities, contextAnalysis, activeEmbedder);
    }

    // 4. Risk Assessment (raw + residual risk when alignment is present)
    const riskAssessment = this.riskEngine.assess(entities, contextAnalysis, alignment);

    // 5. Sanitization / Masking
    const sanitization = this.maskingEngine.mask(text, entities, options.masking);

    // 6. Aggregate statistics
    const entityCountsByType: Record<string, number> = {};
    for (const entity of entities) {
      entityCountsByType[entity.type] = (entityCountsByType[entity.type] || 0) + 1;
    }

    const durationMs = Number((performance.now() - startTime).toFixed(2));

    return {
      originalText: text,
      sanitizedText: sanitization.sanitizedText,
      entities,
      hasPii: entities.length > 0,
      totalEntities: entities.length,
      entityCountsByType,
      riskAssessment,
      contextAnalysis,
      sanitization,
      alignment,
      reidentification,
      durationMs,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Reversible pseudonymisation interface using volatile in-memory session mapping.
   */
  pseudonymize(text: string, enabledTypes?: PiiType[]): PseudonymizationResult {
    const entities = this.registry.detect(text, enabledTypes);
    return this.pseudonymizer.pseudonymize(text, entities);
  }

  /**
   * Restore original text from pseudonymized text given a volatile in-memory session ID.
   */
  depseudonymize(pseudonymizedText: string, sessionId: string): string {
    return this.pseudonymizer.depseudonymize(pseudonymizedText, sessionId);
  }

  /**
   * Clear in-memory pseudonymisation session.
   */
  clearPseudonymSession(sessionId: string): void {
    this.pseudonymizer.clearSession(sessionId);
  }

  /**
   * Register a custom or future NER detector.
   */
  registerDetector(detector: Detector): void {
    this.registry.register(detector);
  }

  /**
   * Get all currently active detectors.
   */
  getDetectors(): Detector[] {
    return this.registry.getAll();
  }

  /**
   * Set execution mode for contextual NER: 'hybrid' | 'pure_ner' | 'heuristics_only'
   */
  setContextualNerMode(mode: 'hybrid' | 'pure_ner' | 'heuristics_only'): void {
    const contextual = this.registry.get('detector-contextual-ner');
    if (contextual && typeof (contextual as any).setMode === 'function') {
      (contextual as any).setMode(mode);
    }
  }
}

// Export default singleton instance for convenience
export const defaultPrivacyEngine = new PrivacyEngine();
