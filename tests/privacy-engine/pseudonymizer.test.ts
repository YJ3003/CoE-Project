import { describe, it, expect } from 'vitest';
import { LocalSessionPseudonymizer } from '../../src/privacy-engine/anonymization/pseudonymizer';
import { DetectedEntity } from '../../src/privacy-engine/types';

describe('LocalSessionPseudonymizer', () => {
  const pseudonymizer = new LocalSessionPseudonymizer();

  const text = 'John Smith lives at 12 MG Road and his email is john@gmail.com and phone is +91 9876543210';
  const emailVal = 'john@gmail.com';
  const phoneVal = '+91 9876543210';
  const emailStart = text.indexOf(emailVal);
  const phoneStart = text.indexOf(phoneVal);

  const entities: DetectedEntity[] = [
    {
      id: 'e-1',
      type: 'EMAIL',
      value: emailVal,
      start: emailStart,
      end: emailStart + emailVal.length,
      confidence: 0.98,
      detectionMethod: 'regex',
    },
    {
      id: 'e-2',
      type: 'PHONE',
      value: phoneVal,
      start: phoneStart,
      end: phoneStart + phoneVal.length,
      confidence: 0.96,
      detectionMethod: 'rule_based',
    },
  ];

  it('reversibly pseudonymizes text using tokens and restores exact original', () => {
    const result = pseudonymizer.pseudonymize(text, entities);

    expect(result.sanitizedText).toContain('<EMAIL_1>');
    expect(result.sanitizedText).toContain('<PHONE_1>');
    expect(result.sanitizedText).not.toContain('john@gmail.com');
    expect(result.sanitizedText).not.toContain('+91 9876543210');

    // Restore text using depseudonymize
    const restored = pseudonymizer.depseudonymize(result.sanitizedText, result.sessionId);
    expect(restored).toBe(text);
  });

  it('reuses identical pseudonym token for identical sensitive values', () => {
    const text = 'Email once: alice@test.com and email again: alice@test.com';
    const repeatEntities: DetectedEntity[] = [
      {
        id: 'e-1',
        type: 'EMAIL',
        value: 'alice@test.com',
        start: 12,
        end: 26,
        confidence: 0.98,
        detectionMethod: 'regex',
      },
      {
        id: 'e-2',
        type: 'EMAIL',
        value: 'alice@test.com',
        start: 44,
        end: 58,
        confidence: 0.98,
        detectionMethod: 'regex',
      },
    ];

    const result = pseudonymizer.pseudonymize(text, repeatEntities);
    // Both should be mapped to <EMAIL_1>
    expect(result.sanitizedText).toBe('Email once: <EMAIL_1> and email again: <EMAIL_1>');

    const restored = pseudonymizer.depseudonymize(result.sanitizedText, result.sessionId);
    expect(restored).toBe(text);
  });

  it('clears session memory successfully', () => {
    const text = 'Secret: test@test.com';
    const singleEntity: DetectedEntity[] = [
      {
        id: 'e-1',
        type: 'EMAIL',
        value: 'test@test.com',
        start: 8,
        end: 21,
        confidence: 0.98,
        detectionMethod: 'regex',
      },
    ];

    const result = pseudonymizer.pseudonymize(text, singleEntity);
    expect(pseudonymizer.hasActiveSession(result.sessionId)).toBe(true);

    pseudonymizer.clearSession(result.sessionId);
    expect(pseudonymizer.hasActiveSession(result.sessionId)).toBe(false);

    // After clearing session, depseudonymize returns the pseudonymized text without crash
    const afterClear = pseudonymizer.depseudonymize(result.sanitizedText, result.sessionId);
    expect(afterClear).toBe(result.sanitizedText);
  });
});
