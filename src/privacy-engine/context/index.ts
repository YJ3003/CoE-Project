import { ContextAnalysis, ContextAnalyzer, DestinationCategory } from '../types';

/**
 * Baseline Context Analyzer (Phase 1 Foundation)
 * Provides structural context classification.
 * Full NLP/SLM purpose-understanding models will be integrated in Phase 2.
 */
export class BaselineContextAnalyzer implements ContextAnalyzer {
  readonly id = 'baseline-context-analyzer';
  readonly name = 'Baseline Context Analyzer';

  async analyzeContext(text: string, metadata?: Record<string, unknown>): Promise<ContextAnalysis> {
    const destination = this.determineDestination(metadata?.destinationUrl as string | undefined);

    return {
      destination,
      intent: {
        category: 'general',
        isPersonalDataNecessary: false,
        necessityExplanation: 'Phase 1: Deterministic baseline mode. Contextual purpose analysis is planned for Phase 2.',
      },
      contextSummary: `Input contains ${text.length} characters directed to ${destination}.`,
      analyzedAt: new Date().toISOString(),
    };
  }

  private determineDestination(url?: string): DestinationCategory {
    if (!url) return 'unknown';

    try {
      const hostname = new URL(url).hostname.toLowerCase();
      if (hostname.includes('chatgpt.com') || hostname.includes('openai.com') || hostname.includes('claude.ai') || hostname.includes('gemini.google.com')) {
        return 'public_ai';
      }
      if (hostname.includes('github.com') || hostname.includes('gitlab.com')) {
        return 'coding_assistant';
      }
      if (hostname.includes('google.com') || hostname.includes('bing.com') || hostname.includes('perplexity.ai')) {
        return 'search_engine';
      }
      return 'external_form';
    } catch {
      return 'unknown';
    }
  }
}

export * from '../types/context';
