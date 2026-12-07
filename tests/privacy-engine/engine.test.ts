import { describe, it, expect } from 'vitest';
import { PrivacyEngine } from '../../src/privacy-engine';

describe('PrivacyEngine (Full Integration)', () => {
  const engine = new PrivacyEngine();

  it('runs complete end-to-end scan on text with multiple PII entities', async () => {
    const text = 'Contact Alice at alice@example.com or +91 9876543210. Tax ID: ABCDE1234F.';
    const result = await engine.scan(text);

    expect(result.hasPii).toBe(true);
    expect(result.totalEntities).toBe(4);
    expect(result.entityCountsByType.EMAIL).toBe(1);
    expect(result.entityCountsByType.PHONE).toBe(1);
    expect(result.entityCountsByType.PAN).toBe(1);
    expect(result.entityCountsByType.PERSON).toBe(1);

    // Sanitized output check
    expect(result.sanitizedText).toContain('[EMAIL]');
    expect(result.sanitizedText).toContain('[PHONE]');
    expect(result.sanitizedText).toContain('[PAN]');
    expect(result.sanitizedText).toContain('[PERSON]');
    expect(result.sanitizedText).not.toContain('alice@example.com');
    expect(result.sanitizedText).not.toContain('+91 9876543210');
    expect(result.sanitizedText).not.toContain('ABCDE1234F');
    expect(result.sanitizedText).not.toContain('Alice');

    // Risk assessment check
    expect(result.riskAssessment.level).toMatch(/high|critical/);
    expect(result.riskAssessment.reasons.length).toBeGreaterThan(0);
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('handles clean text without false positives or alterations', async () => {
    const cleanText = 'The quick brown fox jumps over the lazy dog. Today is sunny and warm.';
    const result = await engine.scan(cleanText);

    expect(result.hasPii).toBe(false);
    expect(result.totalEntities).toBe(0);
    expect(result.sanitizedText).toBe(cleanText);
    expect(result.riskAssessment.level).toBe('safe');
    expect(result.riskAssessment.recommendedAction).toBe('allow');
  });

  it('supports pseudonymization workflow', () => {
    const text = 'Send invoice to bob@company.com with phone +91 9123456789.';
    const pseudoResult = engine.pseudonymize(text);

    expect(pseudoResult.sanitizedText).toContain('<EMAIL_1>');
    expect(pseudoResult.sanitizedText).toContain('<PHONE_1>');

    const restored = engine.depseudonymize(pseudoResult.sanitizedText, pseudoResult.sessionId);
    expect(restored).toBe(text);
  });
});
