import { NerModelProvider, RawNerEntity } from '../types';

export interface RawTokenClassification {
  entity: string;
  score: number;
  index: number;
  word: string;
  start?: number | null;
  end?: number | null;
}

export class TransformersNerProvider implements NerModelProvider {
  readonly id = 'provider-transformers-bert-ner';
  readonly name = 'Transformers.js Quantized BERT NER';

  private pipelineInstance: any = null;
  private isInitializing = false;
  private loadError: Error | null = null;

  isReady(): boolean {
    return this.pipelineInstance !== null;
  }

  async extractRawTokens(text: string): Promise<RawTokenClassification[]> {
    if (!text || text.trim().length === 0) return [];
    if (!this.pipelineInstance && !this.loadError) {
      await this.initialize();
    }
    if (!this.pipelineInstance) return [];
    return await this.pipelineInstance(text, { ignore_labels: [] });
  }

  async initialize(): Promise<void> {
    if (this.pipelineInstance || this.isInitializing) return;

    this.isInitializing = true;
    try {
      const { pipeline, env } = await import('@xenova/transformers');

      // In browser/extension environments, disable /models/ local probe to avoid Failed to fetch errors
      const isBrowser = typeof window !== 'undefined';
      env.allowLocalModels = !isBrowser;
      env.allowRemoteModels = true; // Cached in browser CacheStorage after initial download
      env.useBrowserCache = typeof caches !== 'undefined';
      if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
        env.backends.onnx.wasm.wasmPaths = chrome.runtime.getURL('wasm/');
        env.backends.onnx.wasm.numThreads = 1;
      }

      this.pipelineInstance = await pipeline('token-classification', 'Xenova/bert-base-NER', {
        quantized: true,
      });
      this.isInitializing = false;
    } catch (err) {
      this.isInitializing = false;
      this.loadError = err instanceof Error ? err : new Error(String(err));
      console.warn('[Privacy Shield] Transformers.js NER pipeline initialization warning:', err);
    }
  }

  async extractEntities(text: string): Promise<RawNerEntity[]> {
    if (!text || text.trim().length === 0) return [];

    if (!this.pipelineInstance && !this.loadError) {
      await this.initialize();
    }

    if (!this.pipelineInstance) {
      return [];
    }

    const rawTokens: RawTokenClassification[] = await this.pipelineInstance(text, {
      ignore_labels: [],
    });

    return this.reconstructEntitySpans(text, rawTokens);
  }

  /**
   * Reconstructs WordPiece subwords into multi-token entities with word-boundary expansion and exact character offsets.
   */
  private reconstructEntitySpans(originalText: string, tokens: RawTokenClassification[]): RawNerEntity[] {
    const rawEntities: Array<{
      type: 'PERSON' | 'LOCATION' | 'ORGANIZATION';
      value: string;
      start: number;
      end: number;
      score: number;
    }> = [];

    let cursor = 0;

    for (const t of tokens) {
      if (!t.entity || t.entity === 'O') continue;

      const rawType = t.entity.split('-')[1] || t.entity;
      let targetType: 'PERSON' | 'LOCATION' | 'ORGANIZATION';
      if (rawType === 'PER') targetType = 'PERSON';
      else if (rawType === 'LOC') targetType = 'LOCATION';
      else if (rawType === 'ORG') targetType = 'ORGANIZATION';
      else continue;

      const cleanWord = t.word.replace(/^##/, '');
      if (cleanWord.length === 0) continue;

      const foundIdx = originalText.indexOf(cleanWord, cursor);
      if (foundIdx === -1) continue;

      // Expand to enclosing word boundaries in original text
      let wordStart = foundIdx;
      let wordEnd = foundIdx + cleanWord.length;
      while (wordStart > 0 && /[A-Za-z0-9]/.test(originalText[wordStart - 1])) wordStart--;
      while (wordEnd < originalText.length && /[A-Za-z0-9]/.test(originalText[wordEnd])) wordEnd++;

      const value = originalText.slice(wordStart, wordEnd).trim();

      // Guard: Never emit isolated partial subword fragments like "ta", "pro", or symbols
      if (value.length < 2) continue;

      rawEntities.push({
        type: targetType,
        value,
        start: wordStart,
        end: wordEnd,
        score: t.score,
      });

      cursor = foundIdx + cleanWord.length;
    }

    // Merge adjacent or connector-separated spans of the same entity type
    const merged: RawNerEntity[] = [];
    for (const item of rawEntities) {
      if (merged.length === 0) {
        merged.push({
          type: item.type,
          value: item.value,
          start: item.start,
          end: item.end,
          confidence: Number(item.score.toFixed(3)),
          metadata: {
            category: item.type === 'PERSON' ? 'personal' : item.type === 'ORGANIZATION' ? 'organization' : 'location',
            modelProvider: 'bert-base-ner-quantized',
            detectionMethod: 'ner',
          },
        });
        continue;
      }

      const prev = merged[merged.length - 1];
      const gap = originalText.slice(prev.end, item.start);
      // Connectors allow spaces, hyphens, and small grammatical connectors like 'of', 'and'
      const isConnector = /^(\s+|-\s*|\s+(?:of|and|the|for)\s+)$/i.test(gap);

      if (prev.type === item.type && (item.start <= prev.end || isConnector)) {
        prev.end = Math.max(prev.end, item.end);
        prev.value = originalText.slice(prev.start, prev.end).trim();
        prev.confidence = Number(((prev.confidence + item.score) / 2).toFixed(3));
      } else if (item.start >= prev.end) {
        merged.push({
          type: item.type,
          value: item.value,
          start: item.start,
          end: item.end,
          confidence: Number(item.score.toFixed(3)),
          metadata: {
            category: item.type === 'PERSON' ? 'personal' : item.type === 'ORGANIZATION' ? 'organization' : 'location',
            modelProvider: 'bert-base-ner-quantized',
            detectionMethod: 'ner',
          },
        });
      }
    }

    // Filter out any anomalous single-character outputs or orphaned subword values
    return merged.filter((e) => e.value.length >= 2 && !/^(ta|pro|##)/i.test(e.value));
  }
}
