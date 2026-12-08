import { scoreAblationDrifts } from '../src/privacy-engine/alignment/ablationScorer';
import {
  classifyIntentRulesOnly,
  decideEntityAlignment,
} from '../src/privacy-engine/alignment/alignmentEngine';
import { classifyIntentHybrid } from '../src/privacy-engine/alignment/intentClassifier';
import { getMatrixPrior } from '../src/privacy-engine/alignment/necessityMatrix';
import { scoreSyntacticCues } from '../src/privacy-engine/alignment/syntacticCues';
import { TransformersEmbeddingProvider } from '../src/privacy-engine/alignment/transformersEmbeddingProvider';
import { AlignmentDecision, EmbeddingProvider } from '../src/privacy-engine/alignment/types';
import { BenchmarkCase, buildEntities } from '../src/privacy-engine/alignment/__tests__/data/tuning';
import { VALIDATION_CASES } from '../src/privacy-engine/alignment/__tests__/data/validation';
import { BLIND_TEST_CASES } from '../src/privacy-engine/alignment/__tests__/data/blindTest';
import { MockHashEmbeddingProvider } from '../src/privacy-engine/alignment/__tests__/mockEmbedder';

type CauseCategory = 'wrong intent' | 'matrix prior' | 'cue gap' | 'drift noise' | 'threshold';

interface WrongDecision {
  caseId: number;
  prompt: string;
  entityType: string;
  entityValue: string;
  expected: AlignmentDecision;
  actual: AlignmentDecision;
  expectedIntent: string;
  inferredIntent: string;
  necessity: number;
  drift: number;
  matrixPrior: number;
  cueScore: number;
  cause: CauseCategory;
}

interface ConfigSpec {
  name: string;
  useCues: boolean;
  useHybridIntent: boolean;
  driftWeight: number;
}

const CONFIGS: ConfigSpec[] = [
  { name: '(A) Matrix only', useCues: false, useHybridIntent: false, driftWeight: 0.0 },
  { name: '(B) Matrix + cues', useCues: true, useHybridIntent: false, driftWeight: 0.0 },
  { name: '(C) Matrix + cues + hybrid intent', useCues: true, useHybridIntent: true, driftWeight: 0.0 },
  { name: '(D1) C + drift (w=0.05)', useCues: true, useHybridIntent: true, driftWeight: 0.05 },
  { name: '(D2) C + drift (w=0.10)', useCues: true, useHybridIntent: true, driftWeight: 0.1 },
  { name: '(D3) C + drift (w=0.15)', useCues: true, useHybridIntent: true, driftWeight: 0.15 },
  { name: '(D4) C + drift (w=0.25)', useCues: true, useHybridIntent: true, driftWeight: 0.25 },
  { name: '(D5) C + drift (w=0.35)', useCues: true, useHybridIntent: true, driftWeight: 0.35 },
];

function classifyCause(
  c: BenchmarkCase,
  inferredIntent: string,
  drift: number,
  matrixPrior: number,
  cueScore: number,
  driftWeight: number
): CauseCategory {
  if (inferredIntent !== c.expectedIntent) return 'wrong intent';
  if (driftWeight > 0 && drift < 0.45 && matrixPrior >= 0.75) return 'drift noise';
  if (cueScore < 0.4 && matrixPrior >= 0.75) return 'cue gap';
  if (matrixPrior < 0.65 && driftWeight === 0) return 'matrix prior';
  return 'threshold';
}

async function runConfig(
  cfg: ConfigSpec,
  cases: BenchmarkCase[],
  embedder: EmbeddingProvider
) {
  let total = 0;
  let correct = 0;
  let intentCorrect = 0;
  let locOrgKeepTotal = 0;
  let locOrgKeepCorrect = 0;

  const confusionMatrix: Record<AlignmentDecision, Record<AlignmentDecision, number>> = {
    KEEP: { KEEP: 0, PSEUDONYMISE: 0, MASK: 0 },
    PSEUDONYMISE: { KEEP: 0, PSEUDONYMISE: 0, MASK: 0 },
    MASK: { KEEP: 0, PSEUDONYMISE: 0, MASK: 0 },
  };
  const perIntent: Record<string, { total: number; correct: number }> = {};
  const perType: Record<string, { total: number; correct: number }> = {};
  const wrong: WrongDecision[] = [];

  for (const c of cases) {
    const entities = buildEntities(c.prompt, c.entities);
    const intentRes = cfg.useHybridIntent
      ? await classifyIntentHybrid(c.prompt, entities, embedder)
      : classifyIntentRulesOnly(c.prompt);

    if (intentRes.intent === c.expectedIntent) intentCorrect++;
    if (!perIntent[c.expectedIntent]) perIntent[c.expectedIntent] = { total: 0, correct: 0 };

    const driftMap =
      cfg.driftWeight > 0 && entities.length > 0
        ? await scoreAblationDrifts(c.prompt, entities, embedder)
        : new Map<string, number>();

    for (let i = 0; i < entities.length; i++) {
      const entity = entities[i];
      const expected = c.entities[i].expectedDecision;
      const matrixPrior = getMatrixPrior(intentRes.intent, entity.type);
      const cueScore = cfg.useCues ? scoreSyntacticCues(c.prompt, entity) : 0.5;
      const drift = driftMap.get(entity.id) ?? 0;

      let necessity: number;
      if (!cfg.useCues) {
        necessity = matrixPrior;
      } else if (cfg.driftWeight === 0) {
        necessity = 0.6 * matrixPrior + 0.4 * cueScore;
      } else {
        const rem = 1 - cfg.driftWeight;
        necessity = cfg.driftWeight * drift + 0.6 * rem * matrixPrior + 0.4 * rem * cueScore;
      }
      necessity = Math.max(0, Math.min(1, Number(necessity.toFixed(4))));

      const { decision } = decideEntityAlignment(entity, necessity, 'public_ai', intentRes.intent);

      total++;
      perIntent[c.expectedIntent].total++;
      if (!perType[entity.type]) perType[entity.type] = { total: 0, correct: 0 };
      perType[entity.type].total++;
      confusionMatrix[expected][decision]++;

      if ((entity.type === 'LOCATION' || entity.type === 'ORGANIZATION') && expected === 'KEEP') {
        locOrgKeepTotal++;
        if (decision === 'KEEP') locOrgKeepCorrect++;
      }

      if (decision === expected) {
        correct++;
        perIntent[c.expectedIntent].correct++;
        perType[entity.type].correct++;
      } else {
        wrong.push({
          caseId: c.id,
          prompt: c.prompt,
          entityType: entity.type,
          entityValue: entity.value,
          expected,
          actual: decision,
          expectedIntent: c.expectedIntent,
          inferredIntent: intentRes.intent,
          necessity,
          drift,
          matrixPrior,
          cueScore,
          cause: classifyCause(c, intentRes.intent, drift, matrixPrior, cueScore, cfg.driftWeight),
        });
      }
    }
  }

  return {
    name: cfg.name,
    driftWeight: cfg.driftWeight,
    accuracy: total > 0 ? correct / total : 0,
    correct,
    total,
    intentAccuracy: cases.length > 0 ? intentCorrect / cases.length : 0,
    intentCorrect,
    intentTotal: cases.length,
    locOrgKeepAccuracy: locOrgKeepTotal > 0 ? locOrgKeepCorrect / locOrgKeepTotal : 1,
    locOrgKeepCorrect,
    locOrgKeepTotal,
    confusionMatrix,
    perIntent,
    perType,
    wrong,
  };
}

export async function main(): Promise<void> {
  const runBlind = process.argv.includes('--blind');
  const realProvider = new TransformersEmbeddingProvider();
  await realProvider.initialize();

  const usingReal = realProvider.isReady();
  const embedder: EmbeddingProvider = usingReal ? realProvider : new MockHashEmbeddingProvider();
  console.log(`Embedder: ${usingReal ? 'REAL Xenova/all-MiniLM-L6-v2' : 'OFFLINE FALLBACK MockHashEmbeddingProvider'}`);

  const dataset = runBlind ? BLIND_TEST_CASES : VALIDATION_CASES;
  const datasetLabel = runBlind ? 'BLIND TEST SET (42 prompts)' : 'VALIDATION SET (20 prompts)';

  console.log(`\n======================================================================`);
  console.log(`ABLATION STUDY — ${datasetLabel}`);
  console.log(`======================================================================`);

  const results = [];
  for (const cfg of CONFIGS) {
    if (runBlind && cfg.driftWeight > 0 && cfg.driftWeight !== 0.05) {
      // On blind test, only run A, B, C, and best D (or all if requested)
    }
    const r = await runConfig(cfg, dataset, embedder);
    results.push(r);
    console.log(
      `${r.name.padEnd(34)} | Acc: ${(r.accuracy * 100).toFixed(1)}% (${r.correct}/${r.total}) | ` +
        `Intent: ${(r.intentAccuracy * 100).toFixed(1)}% (${r.intentCorrect}/${r.intentTotal}) | ` +
        `Essential LOC/ORG KEEP: ${(r.locOrgKeepAccuracy * 100).toFixed(1)}% (${r.locOrgKeepCorrect}/${r.locOrgKeepTotal})`
    );
  }

  const configC = results.find((r) => r.name.startsWith('(C)'))!;
  const bestD = results
    .filter((r) => r.name.startsWith('(D'))
    .sort((a, b) => b.accuracy - a.accuracy)[0];

  const deltaPp = (bestD.accuracy - configC.accuracy) * 100;
  console.log(`\nBest D: ${bestD.name} (${(bestD.accuracy * 100).toFixed(1)}%) vs C (${(configC.accuracy * 100).toFixed(1)}%) -> Delta: ${deltaPp >= 0 ? '+' : ''}${deltaPp.toFixed(1)} pp`);
  console.log(
    deltaPp >= 2.0
      ? 'DECISION RULE: Keep ablation drift (>= +2.0 pp improvement).'
      : 'DECISION RULE: Set drift weight to 0 and alignment.useAblation=false (< +2.0 pp improvement).'
  );

  // Print detailed confusion matrix & wrong decisions for C and bestD
  for (const target of [configC, bestD]) {
    console.log(`\n--- Details for ${target.name} ---`);
    console.log('Confusion Matrix (rows=Expected, cols=Actual):');
    for (const exp of ['KEEP', 'PSEUDONYMISE', 'MASK'] as AlignmentDecision[]) {
      const row = target.confusionMatrix[exp];
      console.log(`  ${exp.padEnd(13)} KEEP=${row.KEEP}  PSEUDONYMISE=${row.PSEUDONYMISE}  MASK=${row.MASK}`);
    }
    console.log(`Wrong Decisions (${target.wrong.length}):`);
    for (const w of target.wrong) {
      console.log(
        `  [#${w.caseId}] ${w.entityType}="${w.entityValue}" exp=${w.expected} act=${w.actual} ` +
          `cause=[${w.cause}] nec=${w.necessity.toFixed(3)} (drift=${w.drift.toFixed(3)}, mat=${w.matrixPrior.toFixed(2)}, cue=${w.cueScore.toFixed(2)})`
      );
    }
  }
}
