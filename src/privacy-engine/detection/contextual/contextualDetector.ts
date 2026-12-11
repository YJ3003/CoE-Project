import { DetectedEntity, Detector, PiiType } from '../../types';
import { AddressSynthesizer } from './addressSynthesizer';
import { FastLocalProvider } from './providers/fastLocalProvider';
import { TransformersNerProvider } from './providers/transformersProvider';
import { ContextualNerConfig, DEFAULT_NER_THRESHOLDS, NerConfidenceThresholds, RawNerEntity } from './types';

export class ContextualNerDetector implements Detector {
  readonly id = 'detector-contextual-ner';
  readonly name = 'Contextual Named Entity Recognition (NER)';
  readonly supportedType: PiiType = 'PERSON';
  readonly description = 'Detects contextual entities (PERSON, ADDRESS, LOCATION, ORGANIZATION) using local on-device ML and syntactic address synthesis';
  readonly version = '2.0.0';

  private transformersProvider: TransformersNerProvider;
  private fastLocalProvider: FastLocalProvider;
  private addressSynthesizer: AddressSynthesizer;
  private thresholds: NerConfidenceThresholds;
  private mode: NerExecutionMode;

  constructor(config: ContextualNerConfig = {}) {
    this.transformersProvider = new TransformersNerProvider();
    this.fastLocalProvider = new FastLocalProvider();
    this.addressSynthesizer = new AddressSynthesizer();
    this.thresholds = {
      ...DEFAULT_NER_THRESHOLDS,
      ...(config.thresholds || {}),
    };
    this.mode = config.mode || 'hybrid';
  }

  /**
   * Set execution mode: 'hybrid' | 'pure_ner' | 'heuristics_only'
   */
  setMode(mode: NerExecutionMode): void {
    this.mode = mode;
  }

  getMode(): NerExecutionMode {
    return this.mode;
  }

  getTransformersProvider(): TransformersNerProvider {
    return this.transformersProvider;
  }

  getFastLocalProvider(): FastLocalProvider {
    return this.fastLocalProvider;
  }

  /**
   * Set or tune confidence thresholds dynamically.
   */
  setThresholds(newThresholds: Partial<NerConfidenceThresholds>): void {
    this.thresholds = {
      ...this.thresholds,
      ...newThresholds,
    };
  }

  getThresholds(): NerConfidenceThresholds {
    return { ...this.thresholds };
  }

  /**
   * Synchronous detection method for instant testing or environments where async is not awaited.
   */
  detect(text: string): DetectedEntity[] {
    if (!text || text.trim().length === 0) return [];
    if (this.mode === 'pure_ner') {
      // Pure neural NER requires asynchronous model execution
      return [];
    }

    // Run fast local provider synchronously (already preloaded in memory)
    const rawEntities: RawNerEntity[] = [];
    const local = this.fastLocalProvider.extractEntities(text);

    // FastLocalProvider.extractEntities is a promise, but for sync fallback we resolve
    // using address synthesizer and fast regex rules
    const addresses = this.addressSynthesizer.synthesize(text, []);
    rawEntities.push(...addresses);

    // Synchronously extract names and locations if needed
    this.fastLocalSync(text, rawEntities);

    return this.normalizeAndFilter(rawEntities);
  }

  /**
   * Asynchronous detection method utilizing local neural model with subword alignment.
   */
  async detectAsync(text: string): Promise<DetectedEntity[]> {
    if (!text || text.trim().length === 0) return [];

    // Debug / Evaluation Mode: Pure NER only (No fastLocalProvider, No heuristics, No address synthesizer)
    if (this.mode === 'pure_ner') {
      try {
        const mlEntities = await this.transformersProvider.extractEntities(text);
        return this.normalizeAndFilter(mlEntities);
      } catch (err) {
        console.warn('[Privacy Shield] Pure NER error:', err);
        return [];
      }
    }

    // Debug / Evaluation Mode: Heuristics only (No ML model)
    if (this.mode === 'heuristics_only') {
      const heuristicEntities = await this.fastLocalProvider.extractEntities(text);
      const addresses = this.addressSynthesizer.synthesize(text, heuristicEntities);
      for (const addr of addresses) {
        const overlappingIdx = heuristicEntities.findIndex(
          (r) => r.type === 'LOCATION' && r.start >= addr.start && r.end <= addr.end
        );
        if (overlappingIdx !== -1) {
          heuristicEntities.splice(overlappingIdx, 1);
        }
        heuristicEntities.push(addr);
      }
      return this.normalizeAndFilter(heuristicEntities);
    }

    // Default: Hybrid Pipeline (ML model + contextual heuristics + address synthesis)
    const rawCandidates: RawNerEntity[] = [];

    // 1. Try neural model if available / fast local fallback
    try {
      const mlEntities = await this.transformersProvider.extractEntities(text);
      if (mlEntities && mlEntities.length > 0) {
        rawCandidates.push(...mlEntities);
      }
    } catch (err) {
      console.warn('[Privacy Shield] ML NER fallback to local provider:', err);
    }

    // Always ensure high-precision contextual indicators from local provider are considered
    const localEntities = await this.fastLocalProvider.extractEntities(text);
    for (const le of localEntities) {
      const alreadyCovered = rawCandidates.some(
        (re) =>
          re.type === le.type &&
          re.confidence >= (this.thresholds[re.type] ?? 0.70) &&
          Math.abs(re.start - le.start) <= 2
      );
      if (!alreadyCovered) {
        rawCandidates.push(le);
      }
    }

    // 2. Synthesize structured & unstructured street addresses
    const addresses = this.addressSynthesizer.synthesize(text, rawCandidates);
    for (const addr of addresses) {
      // Remove any LOCATION tokens that are encompassed within the address span
      for (let i = rawCandidates.length - 1; i >= 0; i--) {
        const r = rawCandidates[i];
        if (r.type === 'LOCATION' && r.start >= addr.start && r.end <= addr.end) {
          rawCandidates.splice(i, 1);
        }
      }
      rawCandidates.push(addr);
    }

    return this.normalizeAndFilter(rawCandidates);
  }

  /**
   * Filter candidates by configurable confidence thresholds and normalize to DetectedEntity format.
   */
  private normalizeAndFilter(raw: RawNerEntity[]): DetectedEntity[] {
    const results: DetectedEntity[] = [];

    for (const item of raw) {
      const minConfidence = this.thresholds[item.type] ?? 0.70;
      if (item.confidence < minConfidence) {
        continue;
      }

      // Reject common false positive anomalies
      if (item.value.length < 2) continue;

      let method: any = 'ner';
      if (item.type === 'ADDRESS' || item.metadata?.detectionMethod === 'address') {
        method = 'address';
      } else if (item.metadata?.detectionMethod === 'rule' || item.metadata?.contextClue === 'name_intro') {
        method = 'rule';
      } else if (item.metadata?.detectionMethod) {
        method = item.metadata.detectionMethod;
      }

      results.push({
        id: `${item.type.toLowerCase()}-${item.start}-${item.end}`,
        type: item.type,
        value: item.value,
        start: item.start,
        end: item.end,
        confidence: item.confidence,
        detectionMethod: method,
        metadata: {
          category: item.type === 'PERSON' ? 'personal' : item.type === 'ORGANIZATION' ? 'organization' : 'location',
          ...item.metadata,
        },
      });
    }

    return results;
  }

  private fastLocalSync(text: string, results: RawNerEntity[]): void {
    // Synchronous regex for name introductions ("My name is...", "I am...")
    const introRegex = /\b(?:(?:[Mm]y\s+name\s+is|[Tt]his\s+is|[Cc]all\s+me|[Cc]ontact|[Dd]r\.|[Mm]r\.|[Mm]s\.|[Mm]rs\.)\s+|[Ii]\s+am\s+)([A-Z][a-z]{1,20}(?:\s+[A-Z][a-z]{1,20}){0,3})\b/g;
    for (const match of text.matchAll(introRegex)) {
      if (match.index === undefined) continue;
      const fullMatch = match[0];
      const name = match[1].trim();
      const start = match.index + (fullMatch.length - name.length);
      const end = start + name.length;
      results.push({
        type: 'PERSON',
        value: name,
        start,
        end,
        confidence: 0.95,
        metadata: { category: 'personal', contextClue: 'name_intro', detectionMethod: 'rule' },
      });
    }
  }
}
