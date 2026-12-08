import { ContextAnalysis } from '../types/context';
import { DetectedEntity } from '../types/entity';
import { AlignmentEngine } from './alignmentEngine';
import { AlignmentResult, EmbeddingProvider } from './types';

export * from './types';
export * from './config';
export * from './intentPrototypes';
export * from './intentClassifier';
export * from './necessityMatrix';
export * from './syntacticCues';
export * from './ablationScorer';
export * from './alignmentEngine';
export * from './transformersEmbeddingProvider';

const defaultAlignmentEngine = new AlignmentEngine();

/**
 * Public API: Align detected entities with inferred user task/purpose.
 */
export async function alignEntities(
  text: string,
  entities: DetectedEntity[],
  context?: ContextAnalysis,
  embedder?: EmbeddingProvider
): Promise<AlignmentResult> {
  return defaultAlignmentEngine.align(text, entities, context, embedder);
}
