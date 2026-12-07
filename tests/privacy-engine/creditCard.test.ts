import { describe, it, expect } from 'vitest';
import { CreditCardDetector } from '../../src/privacy-engine/detection/detectors/creditCard';
import { validateLuhn } from '../../src/privacy-engine/detection/validators/luhn';

describe('CreditCardDetector', () => {
  const detector = new CreditCardDetector();

  it('validates Luhn algorithm accurately', () => {
    expect(validateLuhn('4111111111111111')).toBe(true);
    expect(validateLuhn('4111111111111112')).toBe(false);
  });

  it('detects Visa payment card with Luhn checksum verification', () => {
    const text = 'Payment with card 4111 1111 1111 1111 completed.';
    const results = detector.detect(text);

    expect(results).toHaveLength(1);
    expect(results[0].type).toBe('CREDIT_CARD');
    expect(results[0].value).toBe('4111 1111 1111 1111');
    expect(results[0].confidence).toBe(0.99);
    expect(results[0].detectionMethod).toBe('checksum_luhn');
    expect(results[0].metadata?.cardBrand).toBe('Visa');
    expect(results[0].metadata?.category).toBe('financial');
  });

  it('detects Mastercard payment card and identifies brand', () => {
    const text = 'Billing card: 5500 0000 0000 0004';
    const results = detector.detect(text);

    expect(results).toHaveLength(1);
    expect(results[0].metadata?.cardBrand).toBe('Mastercard');
  });

  it('detects American Express card format (15 digits)', () => {
    const text = 'Amex corporate: 3782 822463 10005';
    const results = detector.detect(text);

    expect(results).toHaveLength(1);
    expect(results[0].metadata?.cardBrand).toBe('American Express');
  });

  it('rejects numbers that fail the Luhn checksum (negative testing)', () => {
    const failedLuhn = '4111 1111 1111 1112'; // Check digit fails Luhn
    const text = `Card attempt ${failedLuhn} declined.`;
    const results = detector.detect(text);

    expect(results).toHaveLength(0);
  });

  it('rejects repeating identical digits and arbitrary 16-digit order numbers', () => {
    const text = 'Reference code 0000 0000 0000 0000 or serial 1111222233334444';
    const results = detector.detect(text);

    expect(results).toHaveLength(0);
  });
});
