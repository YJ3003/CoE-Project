import { DetectedEntity } from '../types/entity';
import { ALIGNMENT_CONFIG } from './config';
import { cosineSimilarity } from './intentPrototypes';
import { EmbeddingProvider } from './types';

export interface AblationVariant {
  entityId: string;
  ablatedText: string;
}

/**
 * Build a variant of `text` with ONLY `targetEntity` replaced by `[TYPE]`.
 * Uses slice-based replacement so surrounding indices remain untouched.
 */
export function buildSingleAblationVariant(text: string, targetEntity: DetectedEntity): string {
  const placeholder = `[${targetEntity.type}]`;
  return text.slice(0, targetEntity.start) + placeholder + text.slice(targetEntity.end);
}

/**
 * Build ablated prompt variants for each entity (up to maxAblationEntities).
 * Also provides a reverse-order multi-entity replacement helper for index stability.
 */
export function buildAblationVariants(
  text: string,
  entities: DetectedEntity[],
  maxEntities: number = ALIGNMENT_CONFIG.maxAblationEntities
): AblationVariant[] {
  const capped = entities.slice(0, maxEntities);
  return capped.map((entity) => ({
    entityId: entity.id,
    ablatedText: buildSingleAblationVariant(text, entity),
  }));
}

/**
 * Normalize raw drift scores in [0, 2] to comparable [0, 1] scores per prompt.
 * Handles single-entity prompts and zero-variance cases gracefully.
 */
export function normalizeDrifts(rawDrifts: number[]): number[] {
  if (rawDrifts.length === 0) return [];

  const max = Math.max(...rawDrifts);
  if (max <= 1e-6) {
    return rawDrifts.map(() => 0);
  }

  // Scale relative to max drift (floored at 0.30) so single-entity prompts don't saturate at 1.0
  // and multi-entity prompts don't crush the second-highest essential entity to 0.
  const denom = Math.max(0.3, max);
  return rawDrifts.map((d) => Math.min(1, Math.max(0, Number((d / denom).toFixed(4)))));
}

/**
 * Compute per-entity semantic drift via Necessity-by-Ablation.
 * Batch-embeds [originalText, ...variants] in ONE embed() call.
 * Entities beyond `maxAblationEntities` are omitted from the returned map.
 */
export async function scoreAblationDrifts(
  text: string,
  entities: DetectedEntity[],
  embedder: EmbeddingProvider,
  maxEntities: number = ALIGNMENT_CONFIG.maxAblationEntities
): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (!text || entities.length === 0) return result;

  const variants = buildAblationVariants(text, entities, maxEntities);
  if (variants.length === 0) return result;

  const batch = [text, ...variants.map((v) => v.ablatedText)];
  const embeddings = await embedder.embed(batch);
  const originalVec = embeddings[0];
  if (!originalVec) return result;

  const rawDrifts: number[] = [];
  for (let i = 0; i < variants.length; i++) {
    const variantVec = embeddings[i + 1];
    const sim = variantVec ? cosineSimilarity(originalVec, variantVec) : 1;
    const drift = Math.max(0, 1 - sim);
    rawDrifts.push(drift);
  }

  const normalized = normalizeDrifts(rawDrifts);
  for (let i = 0; i < variants.length; i++) {
    result.set(variants[i].entityId, normalized[i]);
  }

  return result;
}
