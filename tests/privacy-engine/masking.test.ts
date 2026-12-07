import { describe, it, expect } from 'vitest';
import { MaskingEngine } from '../../src/privacy-engine/anonymization/masking';
import { DetectedEntity } from '../../src/privacy-engine/types';

describe('MaskingEngine', () => {
  const engine = new MaskingEngine();

  const original = 'John Smith lives at 12 MG Road and his email is john@gmail.com';
  const emailVal = 'john@gmail.com';
  const emailStart = original.indexOf(emailVal);
  const emailEnd = emailStart + emailVal.length;

  const mockEntities: DetectedEntity[] = [
    {
      id: 'email-1',
      type: 'EMAIL',
      value: emailVal,
      start: emailStart,
      end: emailEnd,
      confidence: 0.98,
      detectionMethod: 'regex',
    },
  ];

  it('masks text with default token style matching prompt example', () => {
    // Prompt example: "John Smith lives at 12 MG Road and his email is john@gmail.com"
    // becomes something like: "John Smith lives at 12 MG Road and his email is [EMAIL]"
    const result = engine.mask(original, mockEntities, { style: 'token' });

    expect(result.sanitizedText).toBe('John Smith lives at 12 MG Road and his email is [EMAIL]');
    expect(result.maskCount).toBe(1);
    expect(result.originalText).toBe(original);
  });

  it('supports descriptive masking style', () => {
    const original = 'Contact: john@gmail.com';
    const entities: DetectedEntity[] = [
      {
        id: 'email-1',
        type: 'EMAIL',
        value: 'john@gmail.com',
        start: 9,
        end: 23,
        confidence: 0.98,
        detectionMethod: 'regex',
      },
    ];

    const result = engine.mask(original, entities, { style: 'descriptive' });
    expect(result.sanitizedText).toBe('Contact: [REDACTED: EMAIL]');
  });

  it('supports indexed masking style for multiple occurrences', () => {
    const original = 'Primary: user1@test.com, secondary: user2@test.com';
    const entities: DetectedEntity[] = [
      {
        id: 'e-1',
        type: 'EMAIL',
        value: 'user1@test.com',
        start: 9,
        end: 23,
        confidence: 0.98,
        detectionMethod: 'regex',
      },
      {
        id: 'e-2',
        type: 'EMAIL',
        value: 'user2@test.com',
        start: 36,
        end: 50,
        confidence: 0.98,
        detectionMethod: 'regex',
      },
    ];

    const result = engine.mask(original, entities, { style: 'indexed' });
    expect(result.sanitizedText).toBe('Primary: [EMAIL_1], secondary: [EMAIL_2]');
  });

  it('returns original text untouched when no entities are detected', () => {
    const cleanText = 'Clean message with no sensitive elements.';
    const result = engine.mask(cleanText, []);
    expect(result.sanitizedText).toBe(cleanText);
    expect(result.maskCount).toBe(0);
  });
});
