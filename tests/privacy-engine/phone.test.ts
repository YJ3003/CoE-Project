import { describe, it, expect } from 'vitest';
import { PhoneDetector } from '../../src/privacy-engine/detection/detectors/phone';

describe('PhoneDetector', () => {
  const detector = new PhoneDetector();

  it('detects Indian mobile number with country code as in prompt specification', () => {
    const text = 'My phone number is +91 9876543210';
    const results = detector.detect(text);

    expect(results).toHaveLength(1);
    expect(results[0].type).toBe('PHONE');
    expect(results[0].value).toBe('+91 9876543210');
    expect(results[0].confidence).toBeGreaterThanOrEqual(0.95);
    expect(results[0].metadata?.category).toBe('contact');
  });

  it('detects raw 10-digit Indian mobile number', () => {
    const text = 'Reach out at 9876543210 today';
    const results = detector.detect(text);

    expect(results).toHaveLength(1);
    expect(results[0].value).toBe('9876543210');
  });

  it('detects North American phone format with area code', () => {
    const text = 'Call our helpdesk at (555) 123-4567 or +1-800-555-0199.';
    const results = detector.detect(text);

    expect(results.length).toBeGreaterThanOrEqual(2);
    expect(results[0].value).toBe('(555) 123-4567');
  });

  it('detects UK / international phone numbers', () => {
    const text = 'London office: +44 20 7946 0958';
    const results = detector.detect(text);

    expect(results).toHaveLength(1);
    expect(results[0].value).toBe('+44 20 7946 0958');
  });

  it('rejects dates, mathematical equations, and short numbers (negative testing)', () => {
    const negativeCases = [
      'The date is 2026-10-15 today.',
      'Born on 15/10/2026 in London.',
      'Calculation: 100 - 50 = 50 in simple math.',
      'Postal code 90210 in Beverly Hills.',
      'Pin code 560001 in Bangalore.',
      'Release v1.2.3.4 was deployed.',
      'IP address 192.168.1.1 is local.',
      'Sequential dummy digits: 1234567890',
      'All repeating digits: 0000000000 or 9999999999',
      'Aadhaar 1234 5678 9012 should not be phone.',
      'My Aadhaar is 2345 6789 0125.',
    ];

    for (const testCase of negativeCases) {
      const results = detector.detect(testCase);
      expect(results).toHaveLength(0);
    }
  });
});
