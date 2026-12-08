import { describe, it, expect } from 'vitest';
import { DetectedEntity } from '../../types/entity';
import { classifyIntentHybrid, maskEntitiesForIntent, scoreIntentRules } from '../intentClassifier';
import { MockHashEmbeddingProvider } from './mockEmbedder';

describe('Hybrid Intent Classifier (Stage 1 Rules + Stage 2 Masked Embeddings + Stage 3 Fusion)', () => {
  it('masks detected entities before embedding so entity-heavy prompts do not wash out intent', () => {
    const prompt = 'Summarize notes for Rahul Sharma at Infosys in Bengaluru.';
    const entities: DetectedEntity[] = [
      { id: '1', type: 'PERSON', value: 'Rahul Sharma', start: 20, end: 32, confidence: 0.99, detectionMethod: 'ner' },
      { id: '2', type: 'ORGANIZATION', value: 'Infosys', start: 36, end: 43, confidence: 0.99, detectionMethod: 'ner' },
      { id: '3', type: 'LOCATION', value: 'Bengaluru', start: 47, end: 56, confidence: 0.99, detectionMethod: 'ner' },
    ];
    expect(maskEntitiesForIntent(prompt, entities)).toBe(
      'Summarize notes for [PERSON] at [ORGANIZATION] in [LOCATION].'
    );
  });

  it('classifies strong English and Hinglish rules with source="rules"', async () => {
    const mock = new MockHashEmbeddingProvider();

    const r1 = await classifyIntentHybrid('Bengaluru mein aaj weather kaisa hai?', [], mock);
    expect(r1.intent).toBe('local_lookup');
    expect(r1.source).toBe('rules');

    const r2 = await classifyIntentHybrid('Mera naam Amitabh hai aur mera PAN ABCDE1234F check karo.', [], mock);
    expect(r2.intent).toBe('data_validation');
    expect(r2.source).toBe('rules');

    const r3 = await classifyIntentHybrid('Priya ko ek leave email draft kar do kal ke liye.', [], mock);
    expect(r3.intent).toBe('email_draft');
    expect(r3.source).toBe('rules');
  });

  it('uses Stage 2 embedding when rules have zero signal', async () => {
    const mock = new MockHashEmbeddingProvider();
    const res = await classifyIntentHybrid('Make this text much clearer and fix grammar errors.', [], mock);
    // Notice: "grammar" matches rewrite_edit rule; let's test a pure paraphrase without rule keywords
    const pureEmb = await classifyIntentHybrid('Condense the key takeaways from this meeting.', [], mock);
    expect(res.intent).toBe('rewrite_edit');
    expect(pureEmb.intent).toBe('summarize');
  });

  it('falls back to general_qa when neither rules nor embeddings are confident', async () => {
    const failingMock = new MockHashEmbeddingProvider({ shouldFail: true, ready: false });
    const res = await classifyIntentHybrid('Zyxwvut 123456', [], failingMock);
    expect(res.intent).toBe('general_qa');
    expect(res.source).toBe('fallback');
  });

  it('scores Hinglish intents in Stage 1 rule bank', () => {
    const scores = scoreIntentRules('Is report ko summarize karo');
    expect(scores.summarize).toBeGreaterThanOrEqual(0.75);
  });
});
