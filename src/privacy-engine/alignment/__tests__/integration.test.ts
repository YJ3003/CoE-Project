import { describe, it, expect } from 'vitest';
import { PrivacyEngine, applyDecisions, LocalSessionPseudonymizer } from '../../index';
import { MockHashEmbeddingProvider } from './mockEmbedder';

describe('Phase 3 Integration: PrivacyEngine + Risk + applyDecisions', () => {
  it('runs alignment when EmbeddingProvider is configured and computes residualRisk', async () => {
    const engine = new PrivacyEngine({
      embeddingProvider: new MockHashEmbeddingProvider(),
    });

    const text = 'Summarize this resume for Rahul Sharma, PAN ABCDE1234F.';
    const result = await engine.scan(text);

    expect(result.alignment).toBeDefined();
    expect(result.alignment?.mode).toBe('full');
    expect(result.riskAssessment.residualRisk).toBeDefined();
    expect(result.riskAssessment.overallScore).toBeGreaterThanOrEqual(0.85);
    expect(result.riskAssessment.residualRisk!.overallScore).toBeLessThan(0.2);
  });

  it('preserves existing ScanResult behavior when no EmbeddingProvider is configured', async () => {
    const engine = new PrivacyEngine();
    const result = await engine.scan('Contact alice@example.com');
    expect(result.alignment).toBeUndefined();
    expect(result.riskAssessment.residualRisk).toBeUndefined();
  });

  it('applies KEEP, PSEUDONYMISE, and MASK in one reverse-order pass and restores pseudonyms', async () => {
    const engine = new PrivacyEngine({
      embeddingProvider: new MockHashEmbeddingProvider(),
    });
    const text = 'What is the weather in Bengaluru? My name is Rahul Sharma, PAN ABCDE1234F.';
    const result = await engine.scan(text);

    const session = new LocalSessionPseudonymizer();
    const decisions: Record<string, 'KEEP' | 'PSEUDONYMISE' | 'MASK'> = {};
    for (const entity of result.entities) {
      if (entity.type === 'LOCATION') decisions[entity.id] = 'KEEP';
      else if (entity.type === 'PERSON') decisions[entity.id] = 'PSEUDONYMISE';
      else decisions[entity.id] = 'MASK';
    }

    const applied = applyDecisions(text, result.entities, decisions, session);
    expect(applied.sanitizedText).toContain('Bengaluru');
    expect(applied.sanitizedText).toContain('<PERSON_1>');
    expect(applied.sanitizedText).toContain('[PAN]');
    expect(applied.sanitizedText).not.toContain('Rahul Sharma');
    expect(applied.sanitizedText).not.toContain('ABCDE1234F');
    expect(applied.keptCount).toBe(1);
    expect(applied.pseudonymisedCount).toBe(1);
    expect(applied.maskedCount).toBe(1);

    const aiOutput = 'In Bengaluru, <PERSON_1> can expect sunny weather.';
    const restored = session.depseudonymize(aiOutput, applied.sessionId!);
    expect(restored).toBe('In Bengaluru, Rahul Sharma can expect sunny weather.');
  });
});
