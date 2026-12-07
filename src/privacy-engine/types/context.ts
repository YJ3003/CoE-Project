/**
 * Privacy Shield - Context & Purpose Understanding Interfaces (Phase 2 Architecture)
 *
 * Designed to answer:
 * 1. What is this information being used for?
 * 2. Is sharing this personal information necessary for this purpose?
 * 3. What is the target destination (e.g., public AI, code assistant, internal chat)?
 */

export type DestinationCategory =
  | 'public_ai'        // ChatGPT, Claude, Gemini web interfaces
  | 'coding_assistant' // Copilot, Cursor, etc.
  | 'search_engine'    // Google, Perplexity, etc.
  | 'internal_tool'    // Enterprise intranet, self-hosted tools
  | 'external_form'    // Public web forms
  | 'unknown';

export interface UserIntent {
  actionDescription?: string; // e.g., "Troubleshooting a code bug", "Drafting an apology email"
  category?: 'coding' | 'writing' | 'translation' | 'analysis' | 'finance' | 'medical' | 'general';
  isPersonalDataNecessary: boolean;
  necessityExplanation?: string;
}

export interface ContextAnalysis {
  destination: DestinationCategory;
  intent?: UserIntent;
  contextSummary?: string;
  analyzedAt: string;
}

export interface ContextAnalyzer {
  readonly id: string;
  readonly name: string;
  analyzeContext(text: string, metadata?: Record<string, unknown>): Promise<ContextAnalysis>;
}
