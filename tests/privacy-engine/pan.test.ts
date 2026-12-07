import { describe, it, expect } from 'vitest';
import { PanDetector } from '../../src/privacy-engine/detection/detectors/pan';

describe('PanDetector', () => {
  const detector = new PanDetector();

  it('detects standard Indian PAN number as in the prompt specification', () => {
    const text = 'My PAN is ABCDE1234F';
    const results = detector.detect(text);

    expect(results).toHaveLength(1);
    expect(results[0].type).toBe('PAN');
    expect(results[0].value).toBe('ABCDE1234F');
    expect(results[0].start).toBe(10);
    expect(results[0].end).toBe(20);
    expect(results[0].confidence).toBeGreaterThanOrEqual(0.85);
    expect(results[0].metadata?.category).toBe('government_id');
  });

  it('identifies individual taxpayer status from the 4th letter', () => {
    // 4th char 'P' represents Individual
    const text = 'Tax ID: ABCPE1234K';
    const results = detector.detect(text);

    expect(results).toHaveLength(1);
    expect(results[0].metadata?.panTaxpayerStatus).toBe('Individual');
    expect(results[0].confidence).toBe(0.99);
  });

  it('identifies company status from the 4th letter', () => {
    // 4th char 'C' represents Company
    const text = 'Corporate filing for AAACE1234M';
    const results = detector.detect(text);

    expect(results).toHaveLength(1);
    expect(results[0].metadata?.panTaxpayerStatus).toBe('Company');
  });

  it('rejects invalid PAN-like strings and false positives (negative testing)', () => {
    const invalidInputs = [
      'Too few characters: ABCD1234F',
      'Too many characters: ABCDEF1234F',
      'Too many digits: ABCDE12345F',
      'Digits in wrong position: 12345ABCDE',
      'Part of a hex hash or UUID: c0a80101-ABCD-1234-EF01',
      'Repeating characters: AAAAA1111A',
      'Normal English words: BREAD, TRAIN, APPLE, WATER',
    ];

    for (const input of invalidInputs) {
      const results = detector.detect(input);
      expect(results).toHaveLength(0);
    }
  });

  it('does NOT falsely detect normal alphanumeric codes or dates', () => {
    const text = 'Order ID #ORD-98765 was dispatched on 2026-10-15.';
    const results = detector.detect(text);
    expect(results).toHaveLength(0);
  });
});
