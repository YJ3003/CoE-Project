import { describe, it, expect } from 'vitest';
import { EmailDetector } from '../../src/privacy-engine/detection/detectors/email';

describe('EmailDetector', () => {
  const detector = new EmailDetector();

  it('detects simple email addresses as in the prompt specification', () => {
    const text = 'My email is alice@example.com';
    const results = detector.detect(text);

    expect(results).toHaveLength(1);
    expect(results[0].type).toBe('EMAIL');
    expect(results[0].value).toBe('alice@example.com');
    expect(results[0].start).toBe(12);
    expect(results[0].end).toBe(29);
    expect(results[0].confidence).toBeGreaterThanOrEqual(0.95);
    expect(results[0].detectionMethod).toBe('regex');
  });

  it('detects complex email formats with tags and subdomains', () => {
    const text = 'Contact support at dev.team+alerts@cloud.internal.co.uk for inquiries.';
    const results = detector.detect(text);

    expect(results).toHaveLength(1);
    expect(results[0].value).toBe('dev.team+alerts@cloud.internal.co.uk');
  });

  it('correctly trims trailing punctuation in natural language', () => {
    const text = 'Send a message to user@test.org, or admin@test.org.';
    const results = detector.detect(text);

    expect(results).toHaveLength(2);
    expect(results[0].value).toBe('user@test.org');
    expect(results[1].value).toBe('admin@test.org');
  });

  it('rejects invalid email formats (negative testing)', () => {
    const invalidInputs = [
      'This is not an email: user@',
      'Missing username: @example.com',
      'No TLD: alice@localhost',
      'Consecutive dots: bad..email@test.com',
      'Plain text with no symbols: just a sentence',
      'Math expression: 5 @ 10 = 50',
    ];

    for (const input of invalidInputs) {
      const results = detector.detect(input);
      expect(results).toHaveLength(0);
    }
  });

  it('does NOT falsely detect unrelated text', () => {
    const cleanText = 'The quick brown fox jumps over the lazy dog. Version 2.5 is released!';
    const results = detector.detect(cleanText);
    expect(results).toHaveLength(0);
  });
});
