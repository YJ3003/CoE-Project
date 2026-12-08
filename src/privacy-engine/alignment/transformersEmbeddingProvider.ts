import { EmbeddingProvider } from './types';

/**
 * On-device sentence embedding provider using Xenova/all-MiniLM-L6-v2 (~23MB quantized ONNX).
 * Lazy singleton that caches model weights in browser CacheStorage/IndexedDB after one-time download.
 * Falls back gracefully if offline or blocked.
 */
export class TransformersEmbeddingProvider implements EmbeddingProvider {
  readonly id = 'provider-transformers-minilm';
  readonly name = 'Transformers.js Quantized MiniLM-L6-v2';

  private pipelineInstance: any = null;
  private initPromise: Promise<void> | null = null;
  private isInitializingFlag = false;
  private loadError: Error | null = null;

  isReady(): boolean {
    return this.pipelineInstance !== null;
  }

  isLoading(): boolean {
    return this.isInitializingFlag;
  }

  getLoadError(): Error | null {
    return this.loadError;
  }

  async initialize(): Promise<void> {
    if (this.pipelineInstance) return;
    if (this.initPromise) return this.initPromise;

    this.isInitializingFlag = true;
    this.loadError = null;

    this.initPromise = (async () => {
      try {
        const { pipeline, env } = await import('@xenova/transformers');
        const isBrowser = typeof window !== 'undefined';
        env.allowLocalModels = !isBrowser;
        env.allowRemoteModels = true;
        env.useBrowserCache = typeof caches !== 'undefined';
        if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
          env.backends.onnx.wasm.wasmPaths = chrome.runtime.getURL('wasm/');
          env.backends.onnx.wasm.numThreads = 1;
        }

        this.pipelineInstance = await pipeline(
          'feature-extraction',
          'Xenova/all-MiniLM-L6-v2',
          { quantized: true }
        );
      } catch (err) {
        this.loadError = err instanceof Error ? err : new Error(String(err));
        console.warn('[Privacy Shield] MiniLM embedding model failed to load, using rules_only mode:', err);
      } finally {
        this.isInitializingFlag = false;
      }
    })();

    return this.initPromise;
  }

  async embed(texts: string[]): Promise<number[][]> {
    if (!texts || texts.length === 0) return [];

    if (!this.pipelineInstance && !this.loadError) {
      await this.initialize();
    }

    if (!this.pipelineInstance) {
      throw this.loadError || new Error('Embedding model is unavailable');
    }

    const output = await this.pipelineInstance(texts, {
      pooling: 'mean',
      normalize: true,
    });

    // Transformers.js Tensor has .tolist() returning number[][] for batched inputs
    if (typeof output?.tolist === 'function') {
      const list = output.tolist();
      if (Array.isArray(list) && Array.isArray(list[0])) {
        return list as number[][];
      }
      if (Array.isArray(list)) {
        return [list as number[]];
      }
    }

    // Fallback manual reshape from flat Float32Array
    const dims = output?.dims || [texts.length, 384];
    const data = Array.from(output?.data || []) as number[];
    const dim = dims[dims.length - 1] || 384;
    const vectors: number[][] = [];
    for (let i = 0; i < texts.length; i++) {
      vectors.push(data.slice(i * dim, (i + 1) * dim));
    }
    return vectors;
  }
}

export const defaultEmbeddingProvider = new TransformersEmbeddingProvider();
