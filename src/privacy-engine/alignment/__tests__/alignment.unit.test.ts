import { describe, it, expect } from 'vitest';
import { DetectedEntity } from '../../types/entity';
import {
  ALIGNMENT_CONFIG,
  AlignmentEngine,
  buildAblationVariants,
  cosineSimilarity,
  decideEntityAlignment,
  getMatrixPrior,
  l2Normalize,
  normalizeDrifts,
  scoreSyntacticCues,
} from '../index';
import { MockHashEmbeddingProvider } from './mockEmbedder';

function makeEntity(overrides: Partial<DetectedEntity> & { type: DetectedEntity['type']; value: string; start: number; end: number }): DetectedEntity {
  return {
    id: `${overrides.type.toLowerCase()}-${overrides.start}-${overrides.end}`,
    confidence: 0.98,
    detectionMethod: 'regex',
    ...overrides,
  };
}

describe('Alignment Unit Tests', () => {
  describe('cosineSimilarity, l2Normalize, and normalizeDrifts', () => {
    it('computes L2-normalized vectors and cosine similarity accurately', () => {
      const v1 = l2Normalize([3, 4]);
      expect(v1[0]).toBeCloseTo(0.6, 5);
      expect(v1[1]).toBeCloseTo(0.8, 5);

      expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1, 5);
      expect(cosineSimilarity([1, 0, 0], [0, 1, 0])).toBeCloseTo(0, 5);
      expect(cosineSimilarity([1, 0], [-1, 0])).toBeCloseTo(-1, 5);
      expect(cosineSimilarity([], [])).toBe(0);
    });

    it('normalizes multi-entity and single-entity drifts cleanly', () => {
      expect(normalizeDrifts([])).toEqual([]);
      expect(normalizeDrifts([0, 0])).toEqual([0, 0]);

      const multi = normalizeDrifts([0.05, 0.20, 0.35]);
      expect(multi[0]).toBeCloseTo(0.05 / 0.35, 4);
      expect(multi[1]).toBeCloseTo(0.20 / 0.35, 4);
      expect(multi[2]).toBe(1);

      const smallRange = normalizeDrifts([0.05, 0.15]);
      expect(smallRange[0]).toBeCloseTo(0.05 / 0.3, 4);
      expect(smallRange[1]).toBeCloseTo(0.15 / 0.3, 4);

      const single = normalizeDrifts([0.15]);
      expect(single[0]).toBeCloseTo(0.5, 4);
    });
  });

  describe('necessityMatrix & syntacticCues', () => {
    it('returns configured matrix priors and defaults', () => {
      expect(getMatrixPrior('local_lookup', 'LOCATION')).toBe(0.9);
      expect(getMatrixPrior('rewrite_edit', 'PAN')).toBe(0.02);
      expect(getMatrixPrior('email_draft', 'PERSON')).toBe(0.5);
      expect(getMatrixPrior('data_validation', 'PAN')).toBe(0.9);
      expect(getMatrixPrior('general_qa', 'CUSTOM')).toBe(0.2);
    });

    it('scores positive and negative syntactic cues around entity spans', () => {
      const posText = 'What is the weather in Bengaluru today?';
      const posEntity = makeEntity({ type: 'LOCATION', value: 'Bengaluru', start: 23, end: 32 });
      expect(scoreSyntacticCues(posText, posEntity)).toBeGreaterThan(0.7);

      const negText = 'My name is Rahul Sharma and my number is 9876543210.';
      const negEntity = makeEntity({ type: 'PERSON', value: 'Rahul Sharma', start: 11, end: 23 });
      expect(scoreSyntacticCues(negText, negEntity)).toBeLessThan(0.3);

      const neutralText = 'The package arrived yesterday.';
      const neutralEntity = makeEntity({ type: 'ORGANIZATION', value: 'package', start: 4, end: 11 });
      expect(scoreSyntacticCues(neutralText, neutralEntity)).toBe(0.5);
    });
  });

  describe('decision policy & neverAutoKeep', () => {
    it('exports expected config thresholds and neverAutoKeep list', () => {
      expect(ALIGNMENT_CONFIG.neverAutoKeep).toEqual(['AADHAAR', 'CREDIT_CARD', 'PAN']);
      expect(ALIGNMENT_CONFIG.thresholds.keepMinNecessity).toBe(0.65);
      expect(ALIGNMENT_CONFIG.thresholds.keepMaxSensitivity).toBe(0.6);
      expect(ALIGNMENT_CONFIG.thresholds.pseudonymiseMinNecessity).toBe(0.42);
      expect(ALIGNMENT_CONFIG.useAblation).toBe(false);
      expect(ALIGNMENT_CONFIG.weights.full).toEqual({ drift: 0, matrix: 0.6, cues: 0.4 });
      expect(ALIGNMENT_CONFIG.weights.rulesOnly).toEqual({ matrix: 0.6, cues: 0.4 });
    });

    it('never decides KEEP for AADHAAR, CREDIT_CARD, or PAN even at necessity 1.0', () => {
      for (const type of ['AADHAAR', 'CREDIT_CARD', 'PAN'] as const) {
        const entity = makeEntity({ type, value: 'TEST12345', start: 0, end: 9 });
        const res = decideEntityAlignment(entity, 1.0, 'public_ai', 'data_validation');
        expect(res.decision).toBe('MASK');
        expect(res.reason.toLowerCase()).toContain('never kept');
      }
    });

    it('respects KEEP, PSEUDONYMISE, and MASK boundaries', () => {
      const loc = makeEntity({ type: 'LOCATION', value: 'Bengaluru', start: 0, end: 9 });
      expect(decideEntityAlignment(loc, 0.65, 'public_ai', 'local_lookup').decision).toBe('KEEP');
      expect(decideEntityAlignment(loc, 0.64, 'public_ai', 'local_lookup').decision).toBe('PSEUDONYMISE');

      // ADDRESS has sensitivity 0.70 > keepMaxSensitivity 0.60, so cannot auto-KEEP
      const addr = makeEntity({ type: 'ADDRESS', value: '42 MG Road', start: 0, end: 10 });
      expect(decideEntityAlignment(addr, 0.9, 'public_ai', 'local_lookup').decision).toBe('PSEUDONYMISE');

      // EMAIL with low necessity -> MASK; with >= 0.42 -> PSEUDONYMISE
      const email = makeEntity({ type: 'EMAIL', value: 'a@b.com', start: 0, end: 7 });
      expect(decideEntityAlignment(email, 0.2, 'public_ai', 'summarize').decision).toBe('MASK');
      expect(decideEntityAlignment(email, 0.42, 'public_ai', 'form_filling').decision).toBe('PSEUDONYMISE');
    });
  });

  describe('ablationScorer variant construction', () => {
    it('builds independent single-entity variants without corrupting indices across multiple entities', () => {
      const text = 'Contact Rahul at rahul@example.com or PAN ABCDE1234F.';
      const e1 = makeEntity({ type: 'PERSON', value: 'Rahul', start: 8, end: 13 });
      const e2 = makeEntity({ type: 'EMAIL', value: 'rahul@example.com', start: 17, end: 34 });
      const e3 = makeEntity({ type: 'PAN', value: 'ABCDE1234F', start: 42, end: 52 });

      const variants = buildAblationVariants(text, [e1, e2, e3]);
      expect(variants).toHaveLength(3);
      expect(variants[0].ablatedText).toBe('Contact [PERSON] at rahul@example.com or PAN ABCDE1234F.');
      expect(variants[1].ablatedText).toBe('Contact Rahul at [EMAIL] or PAN ABCDE1234F.');
      expect(variants[2].ablatedText).toBe('Contact Rahul at rahul@example.com or PAN [PAN].');
    });

    it('caps ablated entities at maxAblationEntities (12)', () => {
      const entities: DetectedEntity[] = [];
      let text = '';
      for (let i = 0; i < 15; i++) {
        const val = `user${i}@test.com`;
        const start = text.length;
        text += val + ' ';
        entities.push(makeEntity({ type: 'EMAIL', value: val, start, end: start + val.length }));
      }
      const variants = buildAblationVariants(text, entities);
      expect(variants).toHaveLength(12);
    });
  });

  describe('AlignmentEngine with mock embedder and rules_only fallback', () => {
    it('runs full mode with MockHashEmbeddingProvider', async () => {
      const engine = new AlignmentEngine();
      const mock = new MockHashEmbeddingProvider();
      const text = 'What is the weather in Bengaluru today?';
      const loc = makeEntity({ type: 'LOCATION', value: 'Bengaluru', start: 23, end: 32 });

      const result = await engine.align(text, [loc], undefined, mock);
      expect(result.mode).toBe('full');
      expect(result.intent).toBe('local_lookup');
      expect(result.perEntity).toHaveLength(1);
      expect(result.perEntity[0].decision).toBe('KEEP');
    });

    it('falls back gracefully to rules_only when embedder fails', async () => {
      const engine = new AlignmentEngine();
      const failingMock = new MockHashEmbeddingProvider({ shouldFail: true, ready: false });
      const text = 'Is ABCDE1234F a valid PAN format?';
      const pan = makeEntity({ type: 'PAN', value: 'ABCDE1234F', start: 3, end: 13 });

      const result = await engine.align(text, [pan], undefined, failingMock);
      expect(result.mode).toBe('rules_only');
      expect(result.intent).toBe('data_validation');
      expect(result.perEntity[0].decision).toBe('MASK');
      expect(result.perEntity[0].drift).toBe(0);
    });
  });
});
