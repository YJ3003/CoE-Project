import { describe, it, expect } from 'vitest';
import {
  LocalSessionPseudonymizer,
  PrivacyEngine,
  applyDecisions,
  decideEntityAlignment,
} from '../../index';
import { DestinationCategory } from '../../types/context';
import { DetectedEntity, PiiType } from '../../types/entity';
import { AlignmentDecision, TaskIntent } from '../types';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ALL_INTENTS: TaskIntent[] = [
  'summarize',
  'rewrite_edit',
  'translate',
  'code_debug',
  'resume_career',
  'email_draft',
  'medical_query',
  'legal_query',
  'financial_calc',
  'local_lookup',
  'form_filling',
  'general_qa',
  'data_validation',
];

const DESTINATIONS: DestinationCategory[] = [
  'public_ai',
  'coding_assistant',
  'search_engine',
  'external_form',
  'internal_tool',
  'unknown',
];

describe('Phase 3.6 Property Tests (Seeded Reproducible Invariants)', () => {
  it('Invariant: AADHAAR, CREDIT_CARD, and PAN are NEVER decided KEEP across 2,000 generated cases', () => {
    const rng = mulberry32(20260401);
    const neverKeepTypes: PiiType[] = ['AADHAAR', 'CREDIT_CARD', 'PAN'];

    for (let i = 0; i < 2000; i++) {
      const type = neverKeepTypes[Math.floor(rng() * neverKeepTypes.length)];
      const intent = ALL_INTENTS[Math.floor(rng() * ALL_INTENTS.length)];
      const dest = DESTINATIONS[Math.floor(rng() * DESTINATIONS.length)];
      const necessity = rng();

      const entity: DetectedEntity = {
        id: `ent-${i}`,
        type,
        value: 'VALUE1234',
        start: 0,
        end: 9,
        confidence: 0.99,
        detectionMethod: 'rule_based',
      };

      const { decision } = decideEntityAlignment(entity, necessity, dest, intent);
      expect(decision).not.toBe('KEEP');
      expect(decision).toBe('MASK');
    }
  });

  it('Invariants: outside-span preservation, PSEUDONYMISE round-trip, length/index consistency, and idempotence', () => {
    const rng = mulberry32(424242);
    const decisionsList: AlignmentDecision[] = ['KEEP', 'PSEUDONYMISE', 'MASK'];
    const sampleValues: Array<{ type: PiiType; val: string }> = [
      { type: 'PERSON', val: 'Rahul Sharma' },
      { type: 'LOCATION', val: 'Bengaluru' },
      { type: 'EMAIL', val: 'test@example.com' },
      { type: 'PAN', val: 'ABCDE1234F' },
      { type: 'ORGANIZATION', val: 'Infosys' },
    ];

    for (let trial = 0; trial < 200; trial++) {
      const count = 1 + Math.floor(rng() * 5);
      const chunks: string[] = [];
      const entities: DetectedEntity[] = [];
      const decisionMap: Record<string, AlignmentDecision> = {};
      let text = '';

      for (let j = 0; j < count; j++) {
        const prefix = ` part${trial}_${j}: `;
        chunks.push(prefix);
        text += prefix;

        const spec = sampleValues[Math.floor(rng() * sampleValues.length)];
        const start = text.length;
        text += spec.val;
        const end = text.length;
        const id = `e-${trial}-${j}`;

        entities.push({
          id,
          type: spec.type,
          value: spec.val,
          start,
          end,
          confidence: 0.98,
          detectionMethod: 'regex',
        });
        decisionMap[id] = decisionsList[Math.floor(rng() * decisionsList.length)];
      }
      const suffix = ' end.';
      chunks.push(suffix);
      text += suffix;

      const session = new LocalSessionPseudonymizer();
      const res = applyDecisions(text, entities, decisionMap, session);

      // 1. Outside-span text is preserved
      for (const chunk of chunks) {
        expect(res.sanitizedText).toContain(chunk);
      }

      // 2. Round-trip when all entities are PSEUDONYMISE
      const allPseudoMap = Object.fromEntries(entities.map((e) => [e.id, 'PSEUDONYMISE' as const]));
      const pseudoSession = new LocalSessionPseudonymizer();
      const pseudoRes = applyDecisions(text, entities, allPseudoMap, pseudoSession);
      expect(pseudoSession.depseudonymize(pseudoRes.sanitizedText, pseudoRes.sessionId!)).toBe(text);

      // 3. Idempotence: applying empty/re-detected entities on masked/pseudonymized text never double-wraps
      const pe = new PrivacyEngine();
      const secondPass = applyDecisions(res.sanitizedText, [], decisionMap, session);
      expect(secondPass.sanitizedText).toBe(res.sanitizedText);
      expect(res.sanitizedText).not.toMatch(/\[\[[A-Z_]+\]\]/);
      expect(res.sanitizedText).not.toMatch(/<<[A-Z_]+_\d+>>/);
      void pe;
    }
  });

  it('Invariants: determinism and non-increasing entity count after sanitising', async () => {
    const engine = new PrivacyEngine();
    const text = 'My PAN is ABCDE1234F, email rahul@example.com, phone +91 9876543210.';
    const r1 = await engine.scan(text, { runAlignment: true });
    const r2 = await engine.scan(text, { runAlignment: true });

    expect(r1.alignment?.intent).toBe(r2.alignment?.intent);
    expect(r1.alignment?.perEntity.map((p) => p.decision)).toEqual(
      r2.alignment?.perEntity.map((p) => p.decision)
    );

    const applied = applyDecisions(text, r1.entities, r1.alignment!);
    const afterScan = await engine.scan(applied.sanitizedText, { runAlignment: true });
    expect(afterScan.totalEntities).toBeLessThanOrEqual(r1.totalEntities);
  }, 20000);
});
