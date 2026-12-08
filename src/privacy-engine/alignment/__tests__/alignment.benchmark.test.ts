import { describe, it, expect } from 'vitest';
import { AlignmentEngine } from '../alignmentEngine';
import { MockHashEmbeddingProvider } from './mockEmbedder';
import { TUNING_CASES as BENCHMARK_CASES, buildEntities } from './data/tuning';

describe('Phase 3 Alignment Internal Benchmark (>= 40 labelled prompts)', () => {
  it('evaluates per-intent and per-entity decision accuracy with MockHashEmbeddingProvider', async () => {
    expect(BENCHMARK_CASES.length).toBeGreaterThanOrEqual(40);

    const engine = new AlignmentEngine();
    const embedder = new MockHashEmbeddingProvider();

    const intentStats: Record<string, { total: number; correct: number }> = {};
    const typeStats: Record<string, { total: number; correct: number }> = {};

    let totalEntities = 0;
    let correctEntities = 0;

    for (const c of BENCHMARK_CASES) {
      const entities = buildEntities(c.prompt, c.entities);
      const result = await engine.align(
        c.prompt,
        entities,
        { destination: 'public_ai', analyzedAt: '' },
        embedder
      );

      if (!intentStats[c.expectedIntent]) {
        intentStats[c.expectedIntent] = { total: 0, correct: 0 };
      }

      for (let i = 0; i < entities.length; i++) {
        const expected = c.entities[i].expectedDecision;
        const actual = result.perEntity[i].decision;
        const type = c.entities[i].type;

        totalEntities++;
        intentStats[c.expectedIntent].total++;

        if (!typeStats[type]) typeStats[type] = { total: 0, correct: 0 };
        typeStats[type].total++;

        if (actual === expected) {
          correctEntities++;
          intentStats[c.expectedIntent].correct++;
          typeStats[type].correct++;
        }

        // Assert canonical required cases strictly
        if (c.id === 1 && type === 'PERSON') expect(actual).toBe('PSEUDONYMISE');
        if (c.id === 1 && type === 'PAN') expect(actual).toBe('MASK');
        if (c.id === 2 && type === 'LOCATION') expect(actual).toBe('KEEP');
        if (c.id === 3 && type === 'PAN') {
          expect(actual).toBe('MASK');
          expect(result.perEntity[i].reason.toLowerCase()).toContain('dummy');
        }
        if (c.id === 4 && type === 'PERSON') expect(actual).toBe('PSEUDONYMISE');
      }
    }

    const overallAccuracy = correctEntities / totalEntities;

    console.log('\n[Phase 3 Internal Alignment Benchmark]');
    console.log(
      `Overall Entity Decision Accuracy: ${(overallAccuracy * 100).toFixed(1)}% (${correctEntities}/${totalEntities})`
    );
    console.log('Per-Intent Accuracy:');
    for (const [intent, s] of Object.entries(intentStats)) {
      console.log(
        `  - ${intent}: ${((s.correct / s.total) * 100).toFixed(1)}% (${s.correct}/${s.total})`
      );
    }
    console.log('Per-Entity-Type Accuracy:');
    for (const [type, s] of Object.entries(typeStats)) {
      console.log(
        `  - ${type}: ${((s.correct / s.total) * 100).toFixed(1)}% (${s.correct}/${s.total})`
      );
    }

    expect(overallAccuracy).toBeGreaterThanOrEqual(0.8);
  });
});
