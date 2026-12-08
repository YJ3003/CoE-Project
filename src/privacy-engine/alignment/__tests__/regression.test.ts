import { describe, it, expect } from 'vitest';
import { AlignmentEngine } from '../alignmentEngine';
import { TUNING_CASES, buildEntities } from './data/tuning';
import { VALIDATION_CASES } from './data/validation';
import { MockHashEmbeddingProvider } from './mockEmbedder';

describe('Phase 3.6 Regression Snapshots (Tuning & Validation Sets)', () => {
  it('matches full decision snapshot for TUNING_CASES and VALIDATION_CASES', async () => {
    const engine = new AlignmentEngine();
    const mock = new MockHashEmbeddingProvider();

    const summarizeSet = async (cases: typeof TUNING_CASES) => {
      const out = [];
      for (const c of cases) {
        const entities = buildEntities(c.prompt, c.entities);
        const res = await engine.align(c.prompt, entities, { destination: 'public_ai', analyzedAt: '' }, mock);
        out.push({
          id: c.id,
          intent: res.intent,
          decisions: res.perEntity.map((p) => p.decision),
        });
      }
      return out;
    };

    const tuningSnapshot = await summarizeSet(TUNING_CASES);
    const validationSnapshot = await summarizeSet(VALIDATION_CASES);

    expect(tuningSnapshot).toMatchSnapshot();
    expect(validationSnapshot).toMatchSnapshot();
  });
});
