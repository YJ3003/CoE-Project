import { DetectedEntity } from '../types/entity';

interface CueRule {
  pattern: RegExp;
  delta: number;
}

const POSITIVE_CUES: CueRule[] = [
  { pattern: /\bweather\s+in\b/i, delta: 0.35 },
  { pattern: /\bhow\s+far\s+is\b/i, delta: 0.35 },
  { pattern: /\bdistance\s+(?:from|to|between)\b/i, delta: 0.30 },
  { pattern: /\bdirections?\s+to\b/i, delta: 0.30 },
  { pattern: /\broute\s+to\b/i, delta: 0.30 },
  { pattern: /\bnear\b/i, delta: 0.20 },
  { pattern: /\bvalidate\b/i, delta: 0.35 },
  { pattern: /\bcheck\s+this\b/i, delta: 0.30 },
  { pattern: /\bformat\s+of\b/i, delta: 0.35 },
  { pattern: /\bvalid\b/i, delta: 0.30 },
  { pattern: /\bverify\b/i, delta: 0.25 },
  { pattern: /\btime\s+in\b/i, delta: 0.30 },
  { pattern: /\bhotels?\s+in\b/i, delta: 0.25 },
  { pattern: /\brestaurants?\s+in\b/i, delta: 0.25 },
  { pattern: /\bflights?\s+to\b/i, delta: 0.25 },
  { pattern: /\bto\s+$/i, delta: 0.15 },
];

const NEGATIVE_CUES: CueRule[] = [
  { pattern: /\bmy\s+name\s+is\b/i, delta: -0.35 },
  { pattern: /\bi\s+live\s+at\b/i, delta: -0.35 },
  { pattern: /\bi\s+reside\s+at\b/i, delta: -0.35 },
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
