import { l2Normalize } from '../intentPrototypes';
import { EmbeddingProvider } from '../types';

/**
 * Deterministic hash-based mock EmbeddingProvider for CI/unit tests.
 * Uses character n-gram + word hashing into a 128-dim L2-normalized vector
 * so semantically similar prompts share high cosine similarity without downloading any model.
 */
export class MockHashEmbeddingProvider implements EmbeddingProvider {
  private readonly dim = 128;
  private ready = true;
  private shouldFail: boolean;

  constructor(options: { shouldFail?: boolean; ready?: boolean } = {}) {
    this.shouldFail = options.shouldFail ?? false;
    this.ready = options.ready ?? true;
  }

  isReady(): boolean {
    return this.ready;
  }

  async initialize(): Promise<void> {
    if (this.shouldFail) {
      this.ready = false;
      throw new Error('Mock model load failure');
    }
    this.ready = true;
  }

  async embed(texts: string[]): Promise<number[][]> {
    if (this.shouldFail) {
      throw new Error('Mock embedder offline');
    }
    return texts.map((t) => this.encode(t));
  }

  private encode(text: string): number[] {
    const vec = new Array<number>(this.dim).fill(0);
    const normalized = text.toLowerCase().replace(/[^a-z0-9\s[\]_]/g, ' ');
    const tokens = normalized.split(/\s+/).filter(Boolean);

    for (const token of tokens) {
      // Unigram token hash
      const h1 = this.fnv1a(token) % this.dim;
      vec[h1] += 1.0;

      // Character trigram hashes for morphological similarity
      for (let i = 0; i <= token.length - 3; i++) {
        const tri = token.slice(i, i + 3);
        const h2 = this.fnv1a(tri) % this.dim;
        vec[h2] += 0.4;
      }
    }

    return l2Normalize(vec);
  }

  private fnv1a(str: string): number {
    let hash = 2166136261;
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }
}
