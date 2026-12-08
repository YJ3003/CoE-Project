import { EmbeddingProvider, TaskIntent } from './types';

export interface IntentPrototypeDefinition {
  intent: TaskIntent;
  examples: string[];
}

export const INTENT_PROTOTYPES: IntentPrototypeDefinition[] = [
  {
    intent: 'summarize',
    examples: [
      'Summarize this document into three bullet points.',
      'Give me a concise summary of the following meeting notes.',
      'TLDR of this report please.',
      'Condense this article into key takeaways.',
      'Summarize this resume for the candidate.',
      'Extract the main points from this text.',
    ],
  },
  {
    intent: 'rewrite_edit',
    examples: [
      'Rewrite this paragraph to sound more professional.',
      'Fix the grammar and spelling in this message.',
      'Proofread and polish this text for clarity.',
      'Make this sentence more concise and polite.',
      'Paraphrase the following note in a formal tone.',
      'Edit this draft to improve readability.',
    ],
  },
  {
    intent: 'translate',
    examples: [
      'Translate this text from English to Spanish.',
      'Convert this message into French.',
      'How do you say this paragraph in German?',
      'Translate the following customer note into Hindi.',
      'Provide a natural Japanese translation of this text.',
      'Translate this letter into English.',
    ],
  },
  {
    intent: 'code_debug',
    examples: [
      'Why is this TypeScript function throwing a null reference error?',
      'Debug this API request handler and fix the bug.',
      'Help me refactor this Python script for better performance.',
      'Review this SQL query and explain why it is slow.',
      'Fix the syntax error in this JSON configuration.',
      'Explain this stack trace and how to resolve the crash.',
    ],
  },
  {
    intent: 'resume_career',
    examples: [
      'Improve my resume bullet points for a software engineer role.',
      'Write a cover letter based on this CV and job description.',
      'Review my work experience and suggest stronger action verbs.',
      'Tailor this resume for a product manager application.',
      'Prepare interview questions from this candidate profile.',
      'Critique this LinkedIn bio and career summary.',
    ],
  },
  {
    intent: 'email_draft',
    examples: [
      'Draft an email to my manager requesting leave next week.',
      'Write a polite follow-up email to a client about the invoice.',
      'Compose a reply to this colleague confirming the meeting.',
      'Help me write a cold outreach email for a partnership.',
      'Draft an apology email to a customer for the delay.',
      'Write an introduction email connecting two teammates.',
    ],
  },
  {
    intent: 'medical_query',
    examples: [
      'Explain what these blood test results and hemoglobin levels mean.',
      'What are the common side effects of this prescribed medication?',
      'Summarize this doctor visit note and diagnosis.',
      'Are these symptoms consistent with seasonal allergies?',
      'Help me understand this radiology report in simple terms.',
      'What questions should I ask my physician about this prescription?',
    ],
  },
  {
    intent: 'legal_query',
    examples: [
      'Review this rental agreement clause for unusual terms.',
      'Explain what this non-disclosure agreement obligates me to do.',
      'Summarize the key terms in this employment contract.',
      'Is this termination notice compliant with standard notice periods?',
      'Draft a formal legal notice for a security deposit refund.',
      'Explain the liability section of this service contract.',
    ],
  },
  {
    intent: 'financial_calc',
    examples: [
      'Calculate the income tax and EMI for this loan amount.',
      'Help me reconcile these bank statement expenses.',
      'Compute the compound interest on this investment.',
      'Break down the deductions on this salary slip.',
      'How much GST applies to this invoice total?',
      'Create a monthly budget from these transaction records.',
    ],
  },
  {
    intent: 'local_lookup',
    examples: [
      'What is the weather in Bengaluru today?',
      'How far is MG Road from Koramangala?',
      'Find good coffee shops near Indiranagar.',
      'What is the current local time in Tokyo?',
      'Best route to drive from Mumbai to Pune.',
      'What are the top restaurants in San Francisco?',
    ],
  },
  {
    intent: 'form_filling',
    examples: [
      'Fill out this visa application form using my details.',
      'Format my personal information for this KYC registration.',
      'Auto-complete these onboarding fields from my profile.',
      'Populate this tax declaration form with the details below.',
      'Generate a structured JSON profile from this user info.',
      'Extract name, phone, and address into a registration form.',
    ],
  },
  {
    intent: 'data_validation',
    examples: [
      'Is ABCDE1234F a valid PAN format?',
      'Check if this email address and phone number are formatted correctly.',
      'Validate whether this string matches a standard URL pattern.',
      'Verify the checksum format of this test number.',
      'Does this identifier follow the official syntax rules?',
      'Check this input for formatting errors.',
    ],
  },
  {
    intent: 'general_qa',
    examples: [
      'Answer this general knowledge question.',
      'Explain how photosynthesis works in simple terms.',
      'Give me ideas for a weekend trip.',
      'Compare two approaches to learning a new language.',
      'Help me brainstorm names for a new project.',
      'Explain this concept clearly.',
    ],
  },
];

/**
 * Compute L2-normalized copy of a vector.
 */
export function l2Normalize(vec: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    sumSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(sumSq);
  if (norm === 0) return vec.map(() => 0);
  return vec.map((v) => v / norm);
}

/**
 * Cosine similarity between two vectors. Returns 0 if empty or mismatched lengths.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i];
    const vb = b[i];
    if (!Number.isFinite(va) || !Number.isFinite(vb)) return 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0 || !Number.isFinite(denom)) return 0;
  const sim = dot / denom;
  return Number.isFinite(sim) ? sim : 0;
}

// Per-embedder in-memory prototype cache so singleton embedders compute once and tests stay isolated
const prototypeCache = new WeakMap<EmbeddingProvider, Map<TaskIntent, number[]>>();

/**
 * Compute (and cache) mean-pooled L2-normalized prototype vectors for all intents.
 */
export async function getIntentPrototypes(
  embedder: EmbeddingProvider
): Promise<Map<TaskIntent, number[]>> {
  const cached = prototypeCache.get(embedder);
  if (cached) return cached;

  const allExamples: string[] = [];
  const sliceBounds: Array<{ intent: TaskIntent; start: number; count: number }> = [];

  for (const def of INTENT_PROTOTYPES) {
    sliceBounds.push({
      intent: def.intent,
      start: allExamples.length,
      count: def.examples.length,
    });
    allExamples.push(...def.examples);
  }

  const embeddings = await embedder.embed(allExamples);
  const map = new Map<TaskIntent, number[]>();

  for (const { intent, start, count } of sliceBounds) {
    if (count === 0 || !embeddings[start]) continue;
    const dim = embeddings[start].length;
    const mean = new Array<number>(dim).fill(0);

    for (let i = 0; i < count; i++) {
      const vec = embeddings[start + i];
      if (!vec) continue;
      for (let d = 0; d < dim; d++) {
        mean[d] += vec[d];
      }
    }

    for (let d = 0; d < dim; d++) {
      mean[d] /= count;
    }

    map.set(intent, l2Normalize(mean));
  }

  prototypeCache.set(embedder, map);
  return map;
}
