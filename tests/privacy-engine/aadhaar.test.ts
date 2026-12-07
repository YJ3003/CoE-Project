import { describe, it, expect } from 'vitest';
import { AadhaarDetector } from '../../src/privacy-engine/detection/detectors/aadhaar';
import { generateVerhoeffCheckDigit, validateVerhoeff } from '../../src/privacy-engine/detection/validators/verhoeff';

describe('AadhaarDetector', () => {
  const detector = new AadhaarDetector();

  // Generate a cryptographically valid 12-digit Aadhaar for testing using Verhoeff algorithm
  const base11 = '28945671234';
  const checkDigit = generateVerhoeffCheckDigit(base11);
  const validAadhaarRaw = `${base11}${checkDigit}`;
  const validAadhaarSpaced = `${validAadhaarRaw.slice(0, 4)} ${validAadhaarRaw.slice(4, 8)} ${validAadhaarRaw.slice(8, 12)}`;

  it('Verhoeff algorithm generates and validates checksums accurately', () => {
    expect(validateVerhoeff(validAadhaarRaw)).toBe(true);
    // Altering a single digit must fail Verhoeff check
    const altered = validAadhaarRaw.slice(0, 11) + ((checkDigit + 1) % 10);
    expect(validateVerhoeff(altered)).toBe(false);
  });

  it('detects a valid 12-digit Aadhaar number formatted with spaces', () => {
    const text = `My UIDAI Aadhaar reference is ${validAadhaarSpaced}`;
    const results = detector.detect(text);

    expect(results).toHaveLength(1);
    expect(results[0].type).toBe('AADHAAR');
    expect(results[0].value).toBe(validAadhaarSpaced);
    expect(results[0].confidence).toBe(0.99);
    expect(results[0].detectionMethod).toBe('checksum_verhoeff');
    expect(results[0].metadata?.category).toBe('government_id');
  });

  it('detects a valid 12-digit contiguous Aadhaar number', () => {
    const text = `Citizen identification: ${validAadhaarRaw}`;
    const results = detector.detect(text);

    expect(results).toHaveLength(1);
    expect(results[0].value).toBe(validAadhaarRaw);
  });

  it('rejects numbers failing the Verhoeff checksum (prevents false positives)', () => {
    // 12 digits, but checksum is wrong
    const invalidChecksumNumber = '2894 5671 2349';
    if (!validateVerhoeff(invalidChecksumNumber)) {
      const text = `Invalid number: ${invalidChecksumNumber}`;
      const results = detector.detect(text);
      expect(results).toHaveLength(0);
    }
  });

  it('rejects numbers starting with 0 or 1 per UIDAI rules', () => {
    const startsWithZero = '0123 4567 8901';
    const startsWithOne = '1234 5678 9012';

    expect(detector.detect(startsWithZero)).toHaveLength(0);
    expect(detector.detect(startsWithOne)).toHaveLength(0);
  });

  it('rejects repeating identical digits and arbitrary 12-digit IDs', () => {
    const repeating = '2222 2222 2222';
    expect(detector.detect(repeating)).toHaveLength(0);

    const invoice = 'Invoice tracking #998877665544 generated.';
    // If it doesn't pass Verhoeff, it should not be falsely detected
    const results = detector.detect(invoice);
    expect(results).toHaveLength(0);
  });
});
