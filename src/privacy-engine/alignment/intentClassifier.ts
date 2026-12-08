import { DetectedEntity } from '../types/entity';
import { ALIGNMENT_CONFIG } from './config';
import { cosineSimilarity, getIntentPrototypes } from './intentPrototypes';
import { EmbeddingProvider, IntentSource, TaskIntent } from './types';

export interface HybridIntentResult {
  intent: TaskIntent;
  confidence: number;
  source: IntentSource;
  runnerUp?: TaskIntent;
}

interface WeightedPattern {
  pattern: RegExp;
  weight: number;
}

const INTENT_RULE_BANK: Record<TaskIntent, WeightedPattern[]> = {
  data_validation: [
    { pattern: /\b(valid(?:ate)?|format\s+of|check\s+(?:if|whether)(?:\s+this)?|verify|checksum|syntax)\b/i, weight: 0.75 },
    { pattern: /\b(check\s+this|is\s+(?:this|it)\s+(?:a\s+)?valid|properly\s+formatted|valid\s+(?:pan|aadhaar|email|phone|url|card))\b/i, weight: 0.8 },
    { pattern: /\b(check\s+karo|valid\s+hai(?:\s+ya\s+nahi)?)\b/i, weight: 0.85 },
  ],
  local_lookup: [
    { pattern: /\b(weather(?:\s+like)?|temperature|forecast|raining|rain\s+in|aqi|pollution|humidity|climate|traffic\s+(?:in|near|on)|near\s+me|how\s+far|distance\s+(?:to|from|between)|directions?\s+to|route\s+to)\b/i, weight: 0.85 },
    { pattern: /\b(hotels?\s+in|restaurants?\s+in|cafes?\s+in|coffee\s+shops?\s+near|places\s+to\s+visit|things\s+to\s+do|tourist\s+(?:places|spots|attractions)|cost\s+of\s+living|rent\s+in|flights?\s+(?:to|from)|trains?\s+(?:to|from)|bus(?:es)?\s+(?:to|from)|metro\s+(?:in|to|from)|current\s+local\s+time|time\s+in|timezone|sunrise|sunset|pin\s*code\s+of|pincode\s+of|zip\s*code\s+of|weekend\s+trip\s+(?:ideas?|to)\s*(?:near)?)\b/i, weight: 0.85 },
    { pattern: /\b(weather\s+kaisa\s+hai|weather\s+batao|mausam|distance\s+kitna\s+hai|kitna\s+door\s+hai|route\s+batao|kahan\s+hai|batao)\b/i, weight: 0.75 },
  ],
  summarize: [
    { pattern: /\b(summari[sz]e|summary|tl;?dr|shorten|condense|key\s+takeaways|key\s+advantages)\b/i, weight: 0.85 },
    { pattern: /\b(summarize\s+karo|summary\s+batao|meeting\s+notes|project\s+update)\b/i, weight: 0.75 },
  ],
  translate: [
    { pattern: /\b(translat(?:e|ion)|in\s+(?:hindi|spanish|french|german|japanese|english)|into\s+(?:hindi|spanish|french|german|japanese|english))\b/i, weight: 0.9 },
    { pattern: /\b(translate\s+karo|mein\s+translate)\b/i, weight: 0.9 },
  ],
  code_debug: [
    { pattern: /\b(debug|stack\s+trace|error:|null\s+reference|syntax\s+error|refactor|function|script|api\s+call|promise|typescript|python|sql\s+query)\b/i, weight: 0.75 },
    { pattern: /\b(fails?\s+(?:in|for|validation)|returning\s+\d{3})\b/i, weight: 0.7 },
  ],
  resume_career: [
    { pattern: /\b(resume|cv|cover\s+letter|linkedin|job\s+description|interview\s+questions|engineering\s+role|backend\s+role)\b/i, weight: 0.85 },
    { pattern: /\b(tailor|career|work\s+experience|bullet\s+points)\b/i, weight: 0.45 },
  ],
  email_draft: [
    { pattern: /\b(draft\s+(?:an?\s+)?email|write\s+(?:a\s+.*?)?email|compose\s+(?:a\s+.*?)?(?:email|reply)|follow-up\s+email|apology\s+email|reply\s+to|write\s+to)\b/i, weight: 0.85 },
    { pattern: /\b(email\s+draft\s+kar\s+do|email\s+likh\s+do|likh\s+do|bhejo)\b/i, weight: 0.8 },
  ],
  rewrite_edit: [
    { pattern: /\b(rewrite|proofread|fix\s+(?:the\s+)?grammar|paraphrase|polish|improve\s+readability|more\s+concise|for\s+clarity)\b/i, weight: 0.85 },
  ],
  medical_query: [
    { pattern: /\b(blood\s+test|hemoglobin|lipid|medication|prescription|diagnosis|symptoms|radiology|lab\s+report|doctor|side\s+effects)\b/i, weight: 0.85 },
    { pattern: /\b(ka\s+matlab\s+batao|report\s+diya)\b/i, weight: 0.6 },
  ],
  legal_query: [
    { pattern: /\b(rental\s+agreement|lease|nda|non-disclosure|contract|termination\s+clause|termination\s+notice|liability|legal\s+notice)\b/i, weight: 0.85 },
  ],
  financial_calc: [
    { pattern: /\b(calculate|compute|income\s+tax|tax\s+deductions|emi|compound\s+interest|bank\s+statement|salary\s+slip|gst|reconcile)\b/i, weight: 0.85 },
    { pattern: /\b(calculate\s+karo)\b/i, weight: 0.85 },
  ],
  form_filling: [
    { pattern: /\b(fill\s+out|kyc|onboarding\s+(?:fields|form)|registration\s+form|application\s+form|tax\s+declaration\s+form|auto-complete)\b/i, weight: 0.85 },
  ],
  general_qa: [
    { pattern: /\b(explain|difference\s+between|how\s+do|compare|thoughts\s+on)\b/i, weight: 0.4 },
  ],
};

/**
 * Replace detected entity spans with [TYPE] placeholders in reverse order
 * so entity-heavy text does not wash out intent embedding similarity.
 */
export function maskEntitiesForIntent(text: string, entities: DetectedEntity[]): string {
  if (!entities || entities.length === 0) return text;
  const sorted = [...entities].sort((a, b) => b.start - a.start);
  let out = text;
  for (const e of sorted) {
    out = out.slice(0, e.start) + `[${e.type}]` + out.slice(e.end);
  }
  return out;
}

/**
 * Stage 1: Score all intents using weighted keyword/regex rules (including Hinglish).
 */
export function scoreIntentRules(text: string): Record<TaskIntent, number> {
  const scores = {} as Record<TaskIntent, number>;
  for (const intent of Object.keys(INTENT_RULE_BANK) as TaskIntent[]) {
    let sum = 0;
    for (const rule of INTENT_RULE_BANK[intent]) {
      if (rule.pattern.test(text)) {
        sum += rule.weight;
      }
    }
    scores[intent] = Math.min(1, Number(sum.toFixed(4)));
  }
  return scores;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Embedding timeout')), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Stage 2: Score all intents via cosine similarity to cached prototypes on entity-masked prompt.
 */
async function scoreIntentEmbeddings(
  text: string,
  entities: DetectedEntity[],
  embedder: EmbeddingProvider
): Promise<Record<TaskIntent, number> | null> {
  const timeoutMs = ALIGNMENT_CONFIG.intent.embedTimeoutMs ?? 5000;
  const maskedPrompt = maskEntitiesForIntent(text, entities);
  const prototypes = await withTimeout(getIntentPrototypes(embedder), timeoutMs);
  const [vec] = await withTimeout(embedder.embed([maskedPrompt]), timeoutMs);
  if (!vec || prototypes.size === 0 || vec.some((v) => !Number.isFinite(v))) return null;

  const temp = ALIGNMENT_CONFIG.intentSoftmaxTemperature;
  const sims: Array<{ intent: TaskIntent; sim: number }> = [];
  for (const [intent, proto] of prototypes.entries()) {
    if (proto.length !== vec.length) return null;
    sims.push({ intent, sim: cosineSimilarity(vec, proto) });
  }

  const maxSim = Math.max(...sims.map((s) => s.sim));
  let sumExp = 0;
  const exps = sims.map((s) => {
    const e = Math.exp((s.sim - maxSim) / temp);
    sumExp += e;
    return { intent: s.intent, e };
  });

  const probs = {} as Record<TaskIntent, number>;
  for (const item of exps) {
    probs[item.intent] = sumExp > 0 ? Number((item.e / sumExp).toFixed(4)) : 0;
  }
  return probs;
}

function topTwo(scores: Record<TaskIntent, number>): {
  best: TaskIntent;
  bestScore: number;
  runnerUp?: TaskIntent;
  margin: number;
} {
  const entries = (Object.entries(scores) as Array<[TaskIntent, number]>).sort(
    (a, b) => b[1] - a[1]
  );
  const best = entries[0]?.[0] ?? 'general_qa';
  const bestScore = entries[0]?.[1] ?? 0;
  const runnerUp = entries[1]?.[0];
  const secondScore = entries[1]?.[1] ?? 0;
  return { best, bestScore, runnerUp, margin: Number((bestScore - secondScore).toFixed(4)) };
}

/**
 * Stage 3: Hybrid intent classification combining weighted rules (Stage 1) and
 * entity-masked MiniLM prototype similarity (Stage 2) with configurable fusion.
 */
export async function classifyIntentHybrid(
  text: string,
  entities: DetectedEntity[] = [],
  embedder?: EmbeddingProvider
): Promise<HybridIntentResult> {
  if (!text || text.trim().length === 0) {
    return { intent: 'general_qa', confidence: 0, source: 'fallback' };
  }

  const cfg = ALIGNMENT_CONFIG.intent;
  const ruleScores = scoreIntentRules(text);
  const ruleTop = topTwo(ruleScores);

  // Fast path: strong unambiguous rule match
  if (ruleTop.bestScore >= cfg.ruleConfidenceMin && ruleTop.margin >= cfg.ruleMarginMin) {
    return {
      intent: ruleTop.best,
      confidence: ruleTop.bestScore,
      source: 'rules',
      runnerUp: ruleTop.runnerUp,
    };
  }

  // Stage 2: MiniLM prototype similarity when rules are weak or tied
  if (embedder) {
    try {
      const embScores = await scoreIntentEmbeddings(text, entities, embedder);
      if (embScores) {
        const embTop = topTwo(embScores);

        // If rules had zero signal, rely on embedding
        if (ruleTop.bestScore === 0) {
          if (embTop.bestScore >= cfg.embeddingMinConfidence) {
            return {
              intent: embTop.best,
              confidence: embTop.bestScore,
              source: 'embedding',
              runnerUp: embTop.runnerUp,
            };
          }
          return {
            intent: 'general_qa',
            confidence: embTop.bestScore,
            source: 'fallback',
            runnerUp: embTop.best,
          };
        }

        // Weighted blend of rules and embeddings
        const blended = {} as Record<TaskIntent, number>;
        for (const intent of Object.keys(ruleScores) as TaskIntent[]) {
          blended[intent] = Number(
            (
              cfg.blendWeightRules * (ruleScores[intent] ?? 0) +
              cfg.blendWeightEmbedding * (embScores[intent] ?? 0)
            ).toFixed(4)
          );
        }
        const blendTop = topTwo(blended);
        if (blendTop.bestScore >= cfg.minFinalConfidence) {
          return {
            intent: blendTop.best,
            confidence: blendTop.bestScore,
            source: 'blend',
            runnerUp: blendTop.runnerUp,
          };
        }
        return {
          intent: 'general_qa',
          confidence: blendTop.bestScore,
          source: 'fallback',
          runnerUp: blendTop.best,
        };
      }
    } catch {
      // Fall through to rules-only fallback
    }
  }

  // No embedder available or embedding failed: use rule match if above minimum, else fallback
  if (ruleTop.bestScore >= cfg.minFinalConfidence) {
    return {
      intent: ruleTop.best,
      confidence: ruleTop.bestScore,
      source: 'rules',
      runnerUp: ruleTop.runnerUp,
    };
  }

  return {
    intent: 'general_qa',
    confidence: Math.max(0.4, ruleTop.bestScore),
    source: 'fallback',
    runnerUp: ruleTop.best !== 'general_qa' ? ruleTop.best : ruleTop.runnerUp,
  };
}
