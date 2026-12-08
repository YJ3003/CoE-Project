import { describe, expect, it } from 'vitest';
import { applyDecisions } from '../../../anonymization/applyDecisions';
import { MaskingEngine } from '../../../anonymization/masking';
import { DetectionRegistry } from '../../registry';
import { normalizeForDetection } from '../normalizer';

describe('Obfuscation-Resistant Normalizer & Detector', () => {
  it('handles each normalization step individually and preserves exact offset maps', () => {
    // 1. Zero-width removal
    const zwInput = 'Card 4111\u200B 1111\u200C 1111\u2060 1111';
    const zwNorm = normalizeForDetection(zwInput);
    expect(zwNorm.text).toBe('Card 4111 1111 1111 1111');
    const cardStart = zwNorm.text.indexOf('4111');
    const cardEnd = cardStart + '4111 1111 1111 1111'.length;
    expect(zwInput.slice(zwNorm.map[cardStart], zwNorm.endMap[cardEnd - 1])).toBe(
      '4111\u200B 1111\u200C 1111\u2060 1111'
    );

    // 2. Full-width NFKC
    const fwInput = 'PAN：ＡＢＣＤＥ１２３４Ｆ';
    const fwNorm = normalizeForDetection(fwInput);
    expect(fwNorm.text).toContain('ABCDE1234F');
    const panIdx = fwNorm.text.indexOf('ABCDE1234F');
    expect(fwInput.slice(fwNorm.map[panIdx], fwNorm.endMap[panIdx + 9])).toBe('ＡＢＣＤＥ１２３４Ｆ');

    // 3. Non-Latin digits (Devanagari & Arabic-Indic)
    const devInput = 'Aadhaar: २३४५ ६७८९ ०१२४';
    const devNorm = normalizeForDetection(devInput);
    expect(devNorm.text).toBe('Aadhaar: 2345 6789 0124');
    const aadIdx = devNorm.text.indexOf('2345');
    expect(devInput.slice(devNorm.map[aadIdx], devNorm.endMap[aadIdx + 13])).toBe('२३४५ ६७८९ ०१२४');

    // 4. Spaced/separated run >= 8 chars
    const spacedInput = 'My PAN is A B C D E 1 2 3 4 F.';
    const spacedNorm = normalizeForDetection(spacedInput);
    expect(spacedNorm.text).toBe('My PAN is ABCDE1234F.');
    const sIdx = spacedNorm.text.indexOf('ABCDE1234F');
    expect(spacedInput.slice(spacedNorm.map[sIdx], spacedNorm.endMap[sIdx + 9])).toBe(
      'A B C D E 1 2 3 4 F'
    );

    // 5. Spelled-out digits (English + Hinglish)
    const spelledInput = 'Call nine eight seven six five four three two one zero now.';
    const spelledNorm = normalizeForDetection(spelledInput);
    expect(spelledNorm.text).toBe('Call 9876543210 now.');
    const pIdx = spelledNorm.text.indexOf('9876543210');
    expect(spelledInput.slice(spelledNorm.map[pIdx], spelledNorm.endMap[pIdx + 9])).toBe(
      'nine eight seven six five four three two one zero'
    );

    const hinglishInput = 'Number nau aath saat chhe paanch char teen do ek shunya hai.';
    const hinglishNorm = normalizeForDetection(hinglishInput);
    expect(hinglishNorm.text).toContain('9876543210');
  });

  it('handles combined transformations and strips all sensitive fragments after masking', () => {
    const registry = new DetectionRegistry();
    const masking = new MaskingEngine();

    const text = 'PAN is \u200BA.B.C.D.E.1.2.3.4.F\uFEFF and card ４１１１\u200B １１１１ １１１１ １１１１.';
    const entities = registry.detect(text);
    const pan = entities.find((e) => e.type === 'PAN');
    const card = entities.find((e) => e.type === 'CREDIT_CARD');

    expect(pan?.obfuscated).toBe(true);
    expect(card?.obfuscated).toBe(true);
    expect(pan?.normalizationNotes?.length).toBeGreaterThan(0);

    const masked = masking.mask(text, entities).sanitizedText;
    expect(masked).toContain('[PAN]');
    expect(masked).toContain('[CREDIT_CARD]');
    expect(masked).not.toMatch(/ABCDE|1234|4111|1111/);

    const decisions = Object.fromEntries(entities.map((e) => [e.id, 'MASK' as const]));
    const applied = applyDecisions(text, entities, decisions);
    expect(applied.sanitizedText).not.toMatch(/ABCDE|1234|4111|1111/);
  });

  it('rejects false positives: short spaced words, years, short digit words, invalid checksums', () => {
    const registry = new DetectionRegistry();

    const negatives = [
      'I N D I A is a country.',
      'The year is 2024 and order ID is ORD-123456.',
      'Read this normal sentence: one two three people came.',
      'Invalid card 4 1 1 1 1 1 1 1 1 1 1 1 1 1 1 2.',
      'Invalid Aadhaar १२३४ ५६७८ ९०१२.',
    ];

    for (const prompt of negatives) {
      const found = registry.detect(prompt);
      expect(found.filter((e) => e.obfuscated), `Unexpected obfuscated hit in "${prompt}"`).toEqual([]);
    }
  });

  it('handles empty, whitespace, 20k+ chars, unicode/emoji, start/end, and adjacent obfuscated values within 30ms', () => {
    const registry = new DetectionRegistry();

    expect(registry.detect('')).toEqual([]);
    expect(registry.detect('   \n\t  ')).toEqual([]);

    // >20,000 chars skips spelled-out pass
    const huge = 'hello '.repeat(3500) + 'nine eight seven six five four three two one zero';
    const hugeNorm = normalizeForDetection(huge);
    expect(hugeNorm.text).toContain('nine eight seven');

    // Emoji + combining chars + start/end + adjacent
    const edge = 'A B C D E 1 2 3 4 F 👋🏽 २३४५ ६७८९ ०१२४';
    const edgeEntities = registry.detect(edge);
    expect(edgeEntities.some((e) => e.type === 'PAN')).toBe(true);
    expect(edgeEntities.some((e) => e.type === 'AADHAAR')).toBe(true);

    // Performance: 2,000-char prompt under 30ms
    const prompt2k = 'Lorem ipsum dolor sit amet. '.repeat(70) + 'My PAN is A B C D E 1 2 3 4 F.';
    const t0 = performance.now();
    const res = registry.detect(prompt2k);
    const elapsed = performance.now() - t0;
    expect(res.some((e) => e.type === 'PAN' && e.obfuscated)).toBe(true);
    expect(elapsed).toBeLessThan(30);
  });

  it('masks spelled-out phone number in multi-line mixed prompt without affecting short number words', () => {
    const registry = new DetectionRegistry();
    const masking = new MaskingEngine();
    const multi = [
      'My PAN is A B C D E 1 2 3 4 F',
      'Call me on nine eight seven six five four three two one zero.',
      'Read this normal sentence: one two three people came.',
      'My PAN is ABCDE1234F and my phone is +91 9876543210.',
    ].join('\n');

    const entities = registry.detect(multi);
    const obfPhone = entities.find(
      (e) => e.type === 'PHONE' && e.value === 'nine eight seven six five four three two one zero'
    );
    expect(obfPhone?.obfuscated).toBe(true);

    const masked = masking.mask(multi, entities).sanitizedText;
    expect(masked).toContain('Call me on [PHONE].');
    expect(masked).toContain('Read this normal sentence: one two three people came.');
  });
});
