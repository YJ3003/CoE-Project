import { DetectedEntity } from '../types/entity';

interface CueRule {
  pattern: RegExp;
  delta: number;
}

const POSITIVE_CUES: CueRule[] = [
  { pattern: /\bweather(?:\s+(?:like|forecast))?\s+(?:in|at|for|of)\b/i, delta: 0.35 },
  { pattern: /\b(?:forecast|temperature|climate|aqi|pollution|humidity|traffic|rain|raining)\s+(?:in|at|for|of)\b/i, delta: 0.35 },
  { pattern: /\b(?:weather|forecast|temperature|aqi|traffic|climate)\b/i, delta: 0.25 },
  { pattern: /\bhow\s+far\s+is\b/i, delta: 0.35 },
  { pattern: /\bdistance\s+(?:from|to|between)\b/i, delta: 0.30 },
  { pattern: /\bdirections?\s+to\b/i, delta: 0.30 },
  { pattern: /\broute\s+to\b/i, delta: 0.30 },
  { pattern: /\bnear\b/i, delta: 0.20 },
  { pattern: /\bvalidate\b/i, delta: 0.35 },
  { pattern: /\b(?:check\s+this|check\s+whether|is\s+(?:this|it)\s+(?:a\s+)?valid)\b/i, delta: 0.30 },
  { pattern: /\bformat\s+of\b/i, delta: 0.35 },
  { pattern: /\bvalid\b/i, delta: 0.30 },
  { pattern: /\bverify\b/i, delta: 0.25 },
  { pattern: /\btime\s+in\b/i, delta: 0.30 },
  { pattern: /\b(?:hotels?|restaurants?|cafes?)\s+in\b/i, delta: 0.25 },
  { pattern: /\b(?:flights?|trains?|bus(?:es)?|travel)\s+(?:to|from)\b/i, delta: 0.30 },
  { pattern: /\b(?:places\s+to\s+visit|things\s+to\s+do|tourist\s+(?:places|spots)|cost\s+of\s+living|rent|timezone|population|capital|history)\s+(?:in|of)\b/i, delta: 0.30 },
  { pattern: /\bto\s+$/i, delta: 0.15 },
];

const NEGATIVE_CUES: CueRule[] = [
  { pattern: /\bmy\s+name\s+is\b/i, delta: -0.35 },
  { pattern: /\bi\s+(?:live|reside|stay)\s+(?:at|in)\b/i, delta: -0.35 },
  { pattern: /\b(?:i'?m\s+from|i\s+am\s+from|living\s+in|staying\s+in|based\s+in|located\s+in)\b/i, delta: -0.35 },
  { pattern: /\bmy\s+(?:hometown|city|home|office|company|college)\s+is\b/i, delta: -0.35 },
  { pattern: /\b(?:i\s+work\s+at|i\s+study\s+at|employed\s+at)\b/i, delta: -0.30 },
  { pattern: /\bcontact\s+me\b/i, delta: -0.35 },
  { pattern: /\breach\s+me\s+at\b/i, delta: -0.35 },
  { pattern: /\bcall\s+me\b/i, delta: -0.30 },
  { pattern: /\bmy\s+(?:phone\s+)?number\s+is\b/i, delta: -0.35 },
  { pattern: /\bmy\s+email\s+is\b/i, delta: -0.35 },
  { pattern: /\bmy\s+address\s+is\b/i, delta: -0.35 },
  { pattern: /\bmy\s+pan\b/i, delta: -0.35 },
  { pattern: /\bmy\s+aadhaar\b/i, delta: -0.35 },
  { pattern: /\bmy\s+(?:credit\s+|debit\s+)?card\b/i, delta: -0.35 },
  { pattern: /\bdo\s+not\s+share\b/i, delta: -0.30 },
  { pattern: /\bconfidential\b/i, delta: -0.25 },
];

/**
 * Extract a window of ~6 tokens before and after the entity span.
 */
function extractContextWindow(text: string, entity: DetectedEntity, tokenRadius = 6): string {
  const beforeText = text.slice(0, entity.start);
  const afterText = text.slice(entity.end);

  const beforeTokens = beforeText.trim().split(/\s+/).filter(Boolean);
  const afterTokens = afterText.trim().split(/\s+/).filter(Boolean);

  const left = beforeTokens.slice(-tokenRadius).join(' ');
  const right = afterTokens.slice(0, tokenRadius).join(' ');

  return `${left} ${right}`.trim();
}

/**
 * Pure regex/keyword cue scorer around each entity span (~6 token window).
 * Returns a score in [0, 1] where 0.5 is neutral.
 */
export function scoreSyntacticCues(text: string, entity: DetectedEntity): number {
  const windowText = extractContextWindow(text, entity, 6);
  if (!windowText) return 0.5;

  let score = 0.5;

  for (const rule of POSITIVE_CUES) {
    if (rule.pattern.test(windowText)) {
      score += rule.delta;
    }
  }

  for (const rule of NEGATIVE_CUES) {
    if (rule.pattern.test(windowText)) {
      score += rule.delta;
    }
  }

  return Math.max(0, Math.min(1, Number(score.toFixed(4))));
}
