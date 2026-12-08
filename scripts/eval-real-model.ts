import { AlignmentEngine } from '../src/privacy-engine/alignment/alignmentEngine';
import { TransformersEmbeddingProvider } from '../src/privacy-engine/alignment/transformersEmbeddingProvider';
import {
  TUNING_CASES as BENCHMARK_CASES,
  BenchmarkCase,
  buildEntities,
} from '../src/privacy-engine/alignment/__tests__/data/tuning';
import { VALIDATION_CASES as HELD_OUT_CASES } from '../src/privacy-engine/alignment/__tests__/data/validation';
import { AlignmentDecision, EmbeddingProvider } from '../src/privacy-engine/alignment/types';

interface ConfusionItem {
  caseId: number;
  prompt: string;
  expectedIntent: string;
  inferredIntent: string;
  intentConfidence: number;
  entityType: string;
  entityValue: string;
  expectedDecision: AlignmentDecision;
  actualDecision: AlignmentDecision;
  necessity: number;
  drift: number;
  matrixPrior: number;
  cueScore: number;
  reason: string;
}

interface EvalSummary {
  label: string;
  totalEntities: number;
  correctEntities: number;
  overallAccuracy: number;
  intentCorrect: number;
  intentTotal: number;
  intentStats: Record<string, { total: number; correct: number }>;
  typeStats: Record<string, { total: number; correct: number }>;
  confusions: ConfusionItem[];
}

async function evaluateDataset(
  label: string,
  cases: BenchmarkCase[],
  embedder?: EmbeddingProvider
): Promise<EvalSummary> {
  const engine = new AlignmentEngine();
  const intentStats: Record<string, { total: number; correct: number }> = {};
  const typeStats: Record<string, { total: number; correct: number }> = {};
  const confusions: ConfusionItem[] = [];

  let totalEntities = 0;
  let correctEntities = 0;
  let intentCorrect = 0;

  for (const c of cases) {
    const entities = buildEntities(c.prompt, c.entities);
    const result = await engine.align(
      c.prompt,
      entities,
      { destination: 'public_ai', analyzedAt: '' },
      embedder
    );

    if (result.intent === c.expectedIntent) {
      intentCorrect++;
    }

    if (!intentStats[c.expectedIntent]) {
      intentStats[c.expectedIntent] = { total: 0, correct: 0 };
    }

    for (let i = 0; i < entities.length; i++) {
      const expected = c.entities[i].expectedDecision;
      const aligned = result.perEntity[i];
      const type = c.entities[i].type;

      totalEntities++;
      intentStats[c.expectedIntent].total++;
      if (!typeStats[type]) typeStats[type] = { total: 0, correct: 0 };
      typeStats[type].total++;

      if (aligned.decision === expected) {
        correctEntities++;
        intentStats[c.expectedIntent].correct++;
        typeStats[type].correct++;
      } else {
        confusions.push({
          caseId: c.id,
          prompt: c.prompt,
          expectedIntent: c.expectedIntent,
          inferredIntent: result.intent,
          intentConfidence: result.intentConfidence,
          entityType: type,
          entityValue: c.entities[i].value,
          expectedDecision: expected,
          actualDecision: aligned.decision,
          necessity: aligned.necessity,
          drift: aligned.drift,
          matrixPrior: aligned.matrixPrior,
          cueScore: aligned.cueScore,
          reason: aligned.reason,
        });
      }
    }
  }

  return {
    label,
    totalEntities,
    correctEntities,
    overallAccuracy: totalEntities > 0 ? correctEntities / totalEntities : 0,
    intentCorrect,
    intentTotal: cases.length,
    intentStats,
    typeStats,
    confusions,
  };
}

function printSummary(summary: EvalSummary): void {
  console.log(`\n======================================================================`);
  console.log(`${summary.label}`);
  console.log(`======================================================================`);
  console.log(
    `Decision Accuracy: ${(summary.overallAccuracy * 100).toFixed(1)}% (${summary.correctEntities}/${summary.totalEntities})`
  );
  console.log(
    `Intent Accuracy:   ${((summary.intentCorrect / summary.intentTotal) * 100).toFixed(1)}% (${summary.intentCorrect}/${summary.intentTotal})`
  );

  console.log(`\nPer-Intent Decision Accuracy:`);
  for (const [intent, s] of Object.entries(summary.intentStats)) {
    console.log(`  - ${intent.padEnd(16)} ${((s.correct / s.total) * 100).toFixed(1)}% (${s.correct}/${s.total})`);
  }

  console.log(`\nPer-Entity-Type Decision Accuracy:`);
  for (const [type, s] of Object.entries(summary.typeStats)) {
    console.log(`  - ${type.padEnd(16)} ${((s.correct / s.total) * 100).toFixed(1)}% (${s.correct}/${s.total})`);
  }

  console.log(`\nConfusions (${summary.confusions.length}):`);
  for (const c of summary.confusions) {
    console.log(
      `  [#${c.caseId}] ${c.entityType}="${c.entityValue}" | expected=${c.expectedDecision} actual=${c.actualDecision} | ` +
        `intent=${c.inferredIntent}(${c.intentConfidence.toFixed(2)}, exp=${c.expectedIntent}) | ` +
        `nec=${c.necessity.toFixed(3)} (drift=${c.drift.toFixed(3)}, mat=${c.matrixPrior.toFixed(2)}, cue=${c.cueScore.toFixed(2)})`
    );
    console.log(`     Prompt: ${c.prompt}`);
  }
}

export async function main(): Promise<void> {
  const realProvider = new TransformersEmbeddingProvider();
  console.log('Initializing real Xenova/all-MiniLM-L6-v2 provider...');
  const t0 = performance.now();
  await realProvider.initialize();
  const loadMs = performance.now() - t0;

  if (!realProvider.isReady()) {
    console.error('Failed to load real model:', realProvider.getLoadError()?.message);
  } else {
    console.log(`Model ready in ${loadMs.toFixed(0)}ms.`);
  }

  const realSummary = await evaluateDataset(
    '42-Prompt Benchmark — REAL Xenova/all-MiniLM-L6-v2 (full mode)',
    BENCHMARK_CASES,
    realProvider.isReady() ? realProvider : undefined
  );
  printSummary(realSummary);

  const rulesSummary = await evaluateDataset(
    '42-Prompt Benchmark — rules_only mode (no embedder)',
    BENCHMARK_CASES,
    undefined
  );
  printSummary(rulesSummary);

  const delta = (realSummary.overallAccuracy - rulesSummary.overallAccuracy) * 100;
  console.log(
    `\n>>> Ablation Delta (full vs rules_only on 42 prompts): ${delta >= 0 ? '+' : ''}${delta.toFixed(1)} percentage points`
  );

  if (process.argv.includes('--held-out')) {
    const heldOutReal = await evaluateDataset(
      '20-Prompt HELD-OUT Set — REAL Xenova/all-MiniLM-L6-v2 (full mode)',
      HELD_OUT_CASES,
      realProvider.isReady() ? realProvider : undefined
    );
    printSummary(heldOutReal);

    const heldOutRules = await evaluateDataset(
      '20-Prompt HELD-OUT Set — rules_only mode',
      HELD_OUT_CASES,
      undefined
    );
    printSummary(heldOutRules);
  }
}
