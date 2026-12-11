import { describe, it, expect } from 'vitest';
import { LocalSessionPseudonymizer } from '../../src/privacy-engine/anonymization/pseudonymizer';
import { applyDecisions } from '../../src/privacy-engine/anonymization/applyDecisions';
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

  it('remembers assigned tokens across multiple prompts in the same session', () => {
    const session = new LocalSessionPseudonymizer();
    const sessionId = session.createSession();

    const p1 = 'Email Rahul Sharma about the meeting.';
    const e1: DetectedEntity = {
      id: 'p1-e1',
      type: 'PERSON',
      value: 'Rahul Sharma',
      start: 6,
      end: 18,
      confidence: 0.9,
      detectionMethod: 'ner',
    };
    const res1 = applyDecisions(p1, [e1], { 'p1-e1': 'PSEUDONYMISE' }, session, sessionId);
    expect(res1.sanitizedText).toBe('Email <PERSON_1> about the meeting.');

    const p2 = 'Also CC Priya Nair and Rahul Sharma.';
    const e2: DetectedEntity = {
      id: 'p2-e1',
      type: 'PERSON',
      value: 'Priya Nair',
      start: 8,
      end: 18,
      confidence: 0.9,
      detectionMethod: 'ner',
    };
    const e3: DetectedEntity = {
      id: 'p2-e2',
      type: 'PERSON',
      value: 'Rahul Sharma',
      start: 23,
      end: 35,
      confidence: 0.9,
      detectionMethod: 'ner',
    };
    const res2 = applyDecisions(
      p2,
      [e2, e3],
      { 'p2-e1': 'PSEUDONYMISE', 'p2-e2': 'PSEUDONYMISE' },
      session,
      sessionId
    );
    expect(res2.sanitizedText).toBe('Also CC <PERSON_2> and <PERSON_1>.');
    expect(session.depseudonymize('<PERSON_1> and <PERSON_2>', sessionId)).toBe(
      'Rahul Sharma and Priya Nair'
    );
  });

  it('exports and imports session mappings across worker restarts', () => {
    const worker1 = new LocalSessionPseudonymizer();
    const sessionId = worker1.createSession();

    const e1: DetectedEntity = {
      id: 'e1',
      type: 'PERSON',
      value: 'Rahul Sharma',
      start: 0,
      end: 12,
      confidence: 0.9,
      detectionMethod: 'ner',
    };
    expect(worker1.getOrCreateToken(sessionId, e1)).toBe('<PERSON_1>');

    const exported = worker1.exportSession(sessionId);
    expect(exported).not.toBeNull();

    // Simulate MV3 service worker restart with a fresh LocalSessionPseudonymizer instance
    const worker2 = new LocalSessionPseudonymizer();
    worker2.importSession(sessionId, exported!);

    const e2: DetectedEntity = {
      id: 'e2',
      type: 'PERSON',
      value: 'Priya Nair',
      start: 0,
      end: 10,
      confidence: 0.9,
      detectionMethod: 'ner',
    };
    expect(worker2.getOrCreateToken(sessionId, e2)).toBe('<PERSON_2>');
    expect(worker2.getOrCreateToken(sessionId, e1)).toBe('<PERSON_1>');
    expect(worker2.depseudonymize('<PERSON_1> met <PERSON_2>', sessionId)).toBe(
      'Rahul Sharma met Priya Nair'
    );
  });
});
