import { NormalizationOptions, NormalizedText } from './types';

interface MappedChar {
  ch: string;
  start: number;
  end: number;
}

const ZERO_WIDTH_REGEX = /[\u200B-\u200D\u2060\uFEFF\u00AD]/;

// Unicode decimal digit block starts -> ASCII '0'..'9'
const DIGIT_ZERO_CODEPOINTS: readonly number[] = [
  0x0660, // Arabic-Indic
  0x06f0, // Extended Arabic-Indic
  0x0966, // Devanagari
  0x09e6, // Bengali
  0x0a66, // Gurmukhi
  0x0ae6, // Gujarati
  0x0b66, // Oriya
  0x0be6, // Tamil
  0x0c66, // Telugu
  0x0ce6, // Kannada
  0x0d66, // Malayalam
  0x0e50, // Thai
  0x0ed0, // Lao
  0x0f20, // Tibetan
  0x1040, // Myanmar
];

const DIGIT_WORDS: Record<string, string> = {
  zero: '0',
  oh: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  shunya: '0',
  ek: '1',
  do: '2',
  teen: '3',
  char: '4',
  paanch: '5',
  chhe: '6',
  saat: '7',
  aath: '8',
  nau: '9',
};

const DIGIT_WORD_ALT = Object.keys(DIGIT_WORDS).join('|');
const SPELLED_SEQUENCE_REGEX = new RegExp(
  `\\b(?:${DIGIT_WORD_ALT})(?:(?:\\s*[-,]\\s*|\\s+)(?:${DIGIT_WORD_ALT})){7,}\\b`,
  'gi'
);
const SINGLE_DIGIT_WORD_REGEX = new RegExp(`\\b(${DIGIT_WORD_ALT})\\b`, 'gi');

const SPACED_RUN_REGEX = /\b[A-Za-z0-9](?:[ ._-][A-Za-z0-9]){7,}\b/g;

function toAsciiDigit(ch: string): string | null {
  const cp = ch.charCodeAt(0);
  for (const base of DIGIT_ZERO_CODEPOINTS) {
    if (cp >= base && cp <= base + 9) {
      return String.fromCharCode(48 + (cp - base));
    }
  }
  return null;
}

function isFullWidthAscii(cp: number): boolean {
  return (cp >= 0xff01 && cp <= 0xff5e) || cp === 0x3000;
}

function bufferToString(buf: readonly MappedChar[]): string {
  let out = '';
  for (let i = 0; i < buf.length; i++) {
    out += buf[i].ch;
  }
  return out;
}

/**
 * Normalize text for obfuscation-resistant deterministic detection while maintaining
 * an exact character-level [start, end) map back into `original`.
 */
export function normalizeForDetection(
  original: string,
  options: NormalizationOptions = {}
): NormalizedText {
  if (!original || original.length === 0) {
    return { text: '', map: [], endMap: [], notes: [] };
  }

  const notes: string[] = [];
  let buf: MappedChar[] = [];

  // Step 1: Remove zero-width and invisible characters
  let removedZeroWidth = false;
  for (let i = 0; i < original.length; i++) {
    const ch = original[i];
    if (ZERO_WIDTH_REGEX.test(ch)) {
      removedZeroWidth = true;
      continue;
    }
    buf.push({ ch, start: i, end: i + 1 });
  }
  if (removedZeroWidth) {
    notes.push('Removed zero-width/invisible characters');
  }

  // Step 2: Unicode NFKC for full-width digits and letters
  let appliedNfkc = false;
  const nfkcBuf: MappedChar[] = [];
  for (const item of buf) {
    const cp = item.ch.charCodeAt(0);
    if (isFullWidthAscii(cp)) {
      const norm = item.ch.normalize('NFKC');
      if (norm !== item.ch) {
        appliedNfkc = true;
        for (let k = 0; k < norm.length; k++) {
          nfkcBuf.push({ ch: norm[k], start: item.start, end: item.end });
        }
        continue;
      }
    }
    nfkcBuf.push(item);
  }
  buf = nfkcBuf;
  if (appliedNfkc) {
    notes.push('Normalized full-width characters');
  }

  // Step 3: Convert non-Latin decimal digits (Devanagari, Arabic-Indic, etc.) to ASCII 0-9
  let convertedScripts = false;
  for (let i = 0; i < buf.length; i++) {
    const ascii = toAsciiDigit(buf[i].ch);
    if (ascii !== null) {
      buf[i] = { ch: ascii, start: buf[i].start, end: buf[i].end };
      convertedScripts = true;
    }
  }
  if (convertedScripts) {
    notes.push('Converted non-Latin digits to ASCII');
  }

  // Step 4: Collapse runs of single alphanumeric chars separated by single spaces/dots/dashes/underscores (>= 8 chars)
  const step3Text = bufferToString(buf);
  const runMatches = Array.from(step3Text.matchAll(SPACED_RUN_REGEX));
  if (runMatches.length > 0) {
    const collapsedBuf: MappedChar[] = [];
    let cursor = 0;
    for (const match of runMatches) {
      if (match.index === undefined) continue;
      const runStart = match.index;
      const runEnd = runStart + match[0].length;
      while (cursor < runStart) {
        collapsedBuf.push(buf[cursor++]);
      }
      // Keep only the alphanumeric characters (at even positions in the run)
      for (let i = runStart; i < runEnd; i += 2) {
        collapsedBuf.push(buf[i]);
      }
      cursor = runEnd;
    }
    while (cursor < buf.length) {
      collapsedBuf.push(buf[cursor++]);
    }
    buf = collapsedBuf;
    notes.push('Collapsed spaced/separated characters');
  }

  // Step 5: Optional spelled-out digit pass (>= 8 consecutive digit words; skipped > 20,000 chars)
  const maxSpelledLen = options.maxSpelledOutLength ?? 20000;
  if (!options.skipSpelledOutDigits && original.length <= maxSpelledLen) {
    const step4Text = bufferToString(buf);
    const seqMatches = Array.from(step4Text.matchAll(SPELLED_SEQUENCE_REGEX));
    if (seqMatches.length > 0) {
      const spelledBuf: MappedChar[] = [];
      let cursor = 0;
      for (const seqMatch of seqMatches) {
        if (seqMatch.index === undefined) continue;
        const seqStart = seqMatch.index;
        const seqEnd = seqStart + seqMatch[0].length;
        while (cursor < seqStart) {
          spelledBuf.push(buf[cursor++]);
        }
        const sub = seqMatch[0];
        for (const wordMatch of sub.matchAll(SINGLE_DIGIT_WORD_REGEX)) {
          if (wordMatch.index === undefined) continue;
          const wStart = seqStart + wordMatch.index;
          const wEnd = wStart + wordMatch[1].length;
          const digit = DIGIT_WORDS[wordMatch[1].toLowerCase()];
          if (digit !== undefined) {
            spelledBuf.push({
              ch: digit,
              start: buf[wStart].start,
              end: buf[wEnd - 1].end,
            });
          }
        }
        cursor = seqEnd;
      }
      while (cursor < buf.length) {
        spelledBuf.push(buf[cursor++]);
      }
      buf = spelledBuf;
      notes.push('Converted spelled-out digits');
    }
  }

  const map = new Array<number>(buf.length);
  const endMap = new Array<number>(buf.length);
  let text = '';
  for (let i = 0; i < buf.length; i++) {
    text += buf[i].ch;
    map[i] = buf[i].start;
    endMap[i] = buf[i].end;
  }

  return { text, map, endMap, notes };
}
