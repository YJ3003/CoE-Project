import { describe, it, expect } from 'vitest';
import { UrlDetector } from '../../src/privacy-engine/detection/detectors/url';

describe('UrlDetector', () => {
  const detector = new UrlDetector();

  it('detects standard HTTP and HTTPS web links', () => {
    const text = 'Check out the documentation at https://example.com/docs/api.';
    const results = detector.detect(text);

    expect(results).toHaveLength(1);
    expect(results[0].type).toBe('URL');
    expect(results[0].value).toBe('https://example.com/docs/api');
    expect(results[0].metadata?.category).toBe('digital_identifier');
    expect(results[0].metadata?.isSensitiveUrl).toBe(false);
  });

  it('detects sensitive URLs containing embedded auth tokens or passwords', () => {
    const text = 'Reset link: https://portal.company.com/auth/reset?token=secret9876543210';
    const results = detector.detect(text);

    expect(results).toHaveLength(1);
    expect(results[0].metadata?.isSensitiveUrl).toBe(true);
    expect(results[0].confidence).toBe(0.99);
  });

  it('detects URLs starting with www', () => {
    const text = 'Visit www.privacy-shield.local for configuration.';
    const results = detector.detect(text);

    expect(results).toHaveLength(1);
    expect(results[0].value).toBe('www.privacy-shield.local');
  });

  it('rejects ordinary filenames and dot-separated text (negative testing)', () => {
    const negativeCases = [
      'Read the file notes.txt before beginning.',
      'Software version 1.2.3 was installed.',
      'Check section 4.5.1 of the report.',
      'e.g. this is an example sentence.',
    ];

    for (const testCase of negativeCases) {
      const results = detector.detect(testCase);
      expect(results).toHaveLength(0);
    }
  });
});
