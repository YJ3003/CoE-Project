import { describe, expect, it } from 'vitest';
import { MaskingEngine } from '../../../anonymization/masking';
import { DetectionRegistry } from '../../registry';
import { generateVerhoeffCheckDigit } from '../../validators/verhoeff';

function createSeededRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function luhnCheckDigit(prefix15: string): string {
  let sum = 0;
  let shouldDouble = true;
  for (let i = prefix15.length - 1; i >= 0; i--) {
    let d = Number(prefix15[i]);
    if (shouldDouble) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    shouldDouble = !shouldDouble;
  }
  return String((10 - (sum % 10)) % 10);
}

function generateValidPan(rng: () => number): string {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const fourth = 'PCHFATBLJG';
  const pick = (pool: string) => pool[Math.floor(rng() * pool.length)];
  const digits = String(Math.floor(rng() * 10000)).padStart(4, '0');
  return `${pick(letters)}${pick(letters)}${pick(letters)}${pick(fourth)}${pick(letters)}${digits}${pick(letters)}`;
}

function generateValidAadhaar(rng: () => number): string {
  const first = String(2 + Math.floor(rng() * 8));
  let body = first;
  for (let i = 0; i < 10; i++) {
    body += String(Math.floor(rng() * 10));
  }
  return body + String(generateVerhoeffCheckDigit(body));
}

function generateValidCard(rng: () => number): string {
  let prefix = '4';
  for (let i = 0; i < 14; i++) {
    prefix += String(Math.floor(rng() * 10));
  }
  return prefix + luhnCheckDigit(prefix);
}

const DEVANAGARI_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];
const SEPS = [' ', '.', '-', '_'];

function obfuscateValue(val: string, rng: () => number, allowScripts: boolean, seps = SEPS): string {
  const mode = Math.floor(rng() * 4);
  if (mode === 0) {
    // Uniform single separator across all chars
    const sep = seps[Math.floor(rng() * seps.length)];
    return val.split('').join(sep);
  }
  if (mode === 1) {
    // Zero-width insertion
    return val
      .split('')
      .map((c, idx) => (idx > 0 && idx % 3 === 0 ? `\u200B${c}` : c))
      .join('');
  }
  if (mode === 2 && allowScripts) {
    // Devanagari digits
    return val
      .split('')
      .map((c) => (c >= '0' && c <= '9' ? DEVANAGARI_DIGITS[Number(c)] : c))
      .join('');
  }
  // Full-width ASCII
  return val
    .split('')
    .map((c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0))
    .join('');
}

describe('Obfuscation Property Tests (1,000+ cases per type, fixed seeds)', () => {
  const registry = new DetectionRegistry();
  const masking = new MaskingEngine();

  it('detects and fully masks 1,000 seeded obfuscated PANs', () => {
    const rng = createSeededRng(1337);
    for (let i = 0; i < 1000; i++) {
      const pan = generateValidPan(rng);
      const obf = obfuscateValue(pan, rng, false);
      const text = `Prefix note: ${obf} end.`;
      const entities = registry.detect(text, ['PAN']);
      expect(entities.length, `PAN failed at i=${i}: ${obf}`).toBe(1);
      expect(text.slice(entities[0].start, entities[0].end)).toBe(obf);

      const masked = masking.mask(text, entities).sanitizedText;
      expect(masked).toBe('Prefix note: [PAN] end.');
    }
  });

  it('detects and fully masks 1,000 seeded obfuscated Aadhaars (Verhoeff)', () => {
    const rng = createSeededRng(2026);
    for (let i = 0; i < 1000; i++) {
      const aadhaar = generateValidAadhaar(rng);
      const obf = obfuscateValue(aadhaar, rng, true);
      const text = `ID is ${obf} verified.`;
      const entities = registry.detect(text, ['AADHAAR']);
      expect(entities.length, `AADHAAR failed at i=${i}: ${obf}`).toBe(1);
      expect(text.slice(entities[0].start, entities[0].end)).toBe(obf);

      const masked = masking.mask(text, entities).sanitizedText;
      expect(masked).toBe('ID is [AADHAAR] verified.');
    }
  });

  it('detects and fully masks 1,000 seeded obfuscated Credit Cards (Luhn)', () => {
    const rng = createSeededRng(4242);
    for (let i = 0; i < 1000; i++) {
      const card = generateValidCard(rng);
      const obf = obfuscateValue(card, rng, true, ['.', '_']);
      const text = `Payment ${obf} ok.`;
      const entities = registry.detect(text, ['CREDIT_CARD']);
      expect(entities.length, `CARD failed at i=${i}: ${obf}`).toBe(1);
      expect(text.slice(entities[0].start, entities[0].end)).toBe(obf);

      const masked = masking.mask(text, entities).sanitizedText;
      expect(masked).toBe('Payment [CREDIT_CARD] ok.');
    }
  });
});
