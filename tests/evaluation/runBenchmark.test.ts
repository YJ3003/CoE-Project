import { describe, it } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { BENCHMARK_DATASET, BenchmarkExample, ExpectedEntity } from './dataset';
import { TransformersNerProvider } from '../../src/privacy-engine/detection/contextual/providers/transformersProvider';
import { ContextualNerDetector } from '../../src/privacy-engine/detection/contextual/contextualDetector';
import { AddressSynthesizer } from '../../src/privacy-engine/detection/contextual/addressSynthesizer';
import { PrivacyEngine } from '../../src/privacy-engine';
import { DetectedEntity, PiiType } from '../../src/privacy-engine/types';

interface EvaluationMetrics {
  tp: number;
  fp: number;
  fn: number;
  precision: number;
  recall: number;
  f1: number;
}

interface ModeResult {
  modeName: string;
  byCategory: Record<string, EvaluationMetrics>;
  overallContextual: EvaluationMetrics;
  overallAll: EvaluationMetrics;
  records: Array<{
    id: number;
    text: string;
    category: string;
    expected: ExpectedEntity[];
    predicted: DetectedEntity[];
    tp: Array<{ expected: ExpectedEntity; predicted: DetectedEntity }>;
    fp: DetectedEntity[];
    fn: ExpectedEntity[];
  }>;
}

function computeMetrics(tp: number, fp: number, fn: number): EvaluationMetrics {
  const precision = tp + fp > 0 ? Number((tp / (tp + fp)).toFixed(4)) : (fn === 0 ? 1.0 : 0.0);
  const recall = tp + fn > 0 ? Number((tp / (tp + fn)).toFixed(4)) : (fp === 0 ? 1.0 : 0.0);
  const f1 = precision + recall > 0 ? Number(((2 * precision * recall) / (precision + recall)).toFixed(4)) : 0.0;
  return { tp, fp, fn, precision, recall, f1 };
}

function evaluatePredictions(
  expectedList: ExpectedEntity[],
  predictedList: DetectedEntity[],
  targetTypes?: PiiType[]
): {
  matched: Array<{ expected: ExpectedEntity; predicted: DetectedEntity }>;
  unmatchedPred: DetectedEntity[];
  unmatchedExp: ExpectedEntity[];
} {
  const filteredExp = targetTypes ? expectedList.filter(e => targetTypes.includes(e.type)) : expectedList;
  const filteredPred = targetTypes ? predictedList.filter(p => targetTypes.includes(p.type)) : predictedList;

  const matched: Array<{ expected: ExpectedEntity; predicted: DetectedEntity }> = [];
  const matchedExpIdx = new Set<number>();
  const matchedPredIdx = new Set<number>();

  for (let pi = 0; pi < filteredPred.length; pi++) {
    const pred = filteredPred[pi];

    let bestExpIdx = -1;
    let bestOverlap = 0;

    for (let ei = 0; ei < filteredExp.length; ei++) {
      if (matchedExpIdx.has(ei)) continue;
      const exp = filteredExp[ei];

      if (exp.type !== pred.type) continue;

      const overlapStart = Math.max(exp.start, pred.start);
      const overlapEnd = Math.min(exp.end, pred.end);
      const overlapLen = Math.max(0, overlapEnd - overlapStart);

      if (overlapLen > 0) {
        const unionLen = Math.max(exp.end, pred.end) - Math.min(exp.start, pred.start);
        const iou = unionLen > 0 ? overlapLen / unionLen : 0;
        if (iou > bestOverlap && iou >= 0.3) {
          bestOverlap = iou;
          bestExpIdx = ei;
        }
      }
    }

    if (bestExpIdx !== -1) {
      matched.push({ expected: filteredExp[bestExpIdx], predicted: pred });
      matchedExpIdx.add(bestExpIdx);
      matchedPredIdx.add(pi);
    }
  }

  const unmatchedPred = filteredPred.filter((_, i) => !matchedPredIdx.has(i));
  const unmatchedExp = filteredExp.filter((_, i) => !matchedExpIdx.has(i));

  return { matched, unmatchedPred, unmatchedExp };
}

describe('Privacy Shield Comprehensive Evaluation Benchmark (115 Examples)', () => {
  it('Runs complete evaluation across Pure NER, Heuristics, Address Parser, and Hybrid', async () => {
    // 1. Initialize models & detectors
    const transformersProvider = new TransformersNerProvider();
    await transformersProvider.initialize();

    const pureNerDetector = new ContextualNerDetector({ mode: 'pure_ner' });
    const heuristicsDetector = new ContextualNerDetector({ mode: 'heuristics_only' });
    const addressSynthesizer = new AddressSynthesizer();
    const hybridEngine = new PrivacyEngine();

    const CONTEXTUAL_TYPES: PiiType[] = ['PERSON', 'LOCATION', 'ORGANIZATION', 'ADDRESS'];

    async function runModeEvaluation(
      modeName: string,
      predictFn: (text: string) => Promise<DetectedEntity[]>
    ): Promise<ModeResult> {
      const records: ModeResult['records'] = [];
      const countsByCategory: Record<string, { tp: number; fp: number; fn: number }> = {
        PERSON: { tp: 0, fp: 0, fn: 0 },
        LOCATION: { tp: 0, fp: 0, fn: 0 },
        ORGANIZATION: { tp: 0, fp: 0, fn: 0 },
        ADDRESS: { tp: 0, fp: 0, fn: 0 },
        STRUCTURED: { tp: 0, fp: 0, fn: 0 },
      };

      let overallContextualTp = 0;
      let overallContextualFp = 0;
      let overallContextualFn = 0;

      let overallAllTp = 0;
      let overallAllFp = 0;
      let overallAllFn = 0;

      for (const example of BENCHMARK_DATASET) {
        const predicted = await predictFn(example.text);
        const { matched, unmatchedPred, unmatchedExp } = evaluatePredictions(example.expected, predicted);

        records.push({
          id: example.id,
          text: example.text,
          category: example.category,
          expected: example.expected,
          predicted,
          tp: matched,
          fp: unmatchedPred,
          fn: unmatchedExp,
        });

        // Tally per type
        for (const m of matched) {
          const type = m.expected.type;
          if (countsByCategory[type]) {
            countsByCategory[type].tp++;
          } else {
            countsByCategory.STRUCTURED.tp++;
          }
          if (CONTEXTUAL_TYPES.includes(type)) overallContextualTp++;
          overallAllTp++;
        }

        for (const fp of unmatchedPred) {
          const type = fp.type;
          if (countsByCategory[type]) {
            countsByCategory[type].fp++;
          } else {
            countsByCategory.STRUCTURED.fp++;
          }
          if (CONTEXTUAL_TYPES.includes(type)) overallContextualFp++;
          overallAllFp++;
        }

        for (const fn of unmatchedExp) {
          const type = fn.type;
          if (countsByCategory[type]) {
            countsByCategory[type].fn++;
          } else {
            countsByCategory.STRUCTURED.fn++;
          }
          if (CONTEXTUAL_TYPES.includes(type)) overallContextualFn++;
          overallAllFn++;
        }
      }

      const byCategory: Record<string, EvaluationMetrics> = {};
      for (const [cat, counts] of Object.entries(countsByCategory)) {
        byCategory[cat] = computeMetrics(counts.tp, counts.fp, counts.fn);
      }

      const overallContextual = computeMetrics(overallContextualTp, overallContextualFp, overallContextualFn);
      const overallAll = computeMetrics(overallAllTp, overallAllFp, overallAllFn);

      return {
        modeName,
        byCategory,
        overallContextual,
        overallAll,
        records,
      };
    }

    console.log('\n================================================================================');
    console.log(`RUNNING BENCHMARK EVALUATION ON ${BENCHMARK_DATASET.length} EXAMPLES`);
    console.log('================================================================================\n');

    // A. Pure BERT NER
    const pureNerResult = await runModeEvaluation('Pure BERT NER', async (text) => {
      return await pureNerDetector.detectAsync(text);
    });

    // B. Heuristics Only
    const heuristicsResult = await runModeEvaluation('Heuristics Only', async (text) => {
      return await heuristicsDetector.detectAsync(text);
    });

    // C. Address Parser Alone
    const addressResult = await runModeEvaluation('Address Parser Alone', async (text) => {
      const rawAddrs = addressSynthesizer.synthesize(text, []);
      return rawAddrs.map((item) => ({
        id: `addr-${item.start}-${item.end}`,
        type: 'ADDRESS' as PiiType,
        value: item.value,
        start: item.start,
        end: item.end,
        confidence: item.confidence,
        detectionMethod: 'rule_based' as const,
      }));
    });

    // D. Current Hybrid Pipeline
    const hybridResult = await runModeEvaluation('Current Hybrid Pipeline', async (text) => {
      const scanRes = await hybridEngine.scan(text);
      return scanRes.entities;
    });

    // Save full JSON records
    const outDir = path.resolve('scratch');
    if (!fs.existsSync(outDir)) {
      fs.mkdirSync(outDir, { recursive: true });
    }
    const reportData = {
      timestamp: new Date().toISOString(),
      datasetSize: BENCHMARK_DATASET.length,
      pureNer: {
        byCategory: pureNerResult.byCategory,
        overallContextual: pureNerResult.overallContextual,
      },
      heuristics: {
        byCategory: heuristicsResult.byCategory,
        overallContextual: heuristicsResult.overallContextual,
      },
      addressParser: {
        byCategory: addressResult.byCategory,
      },
      hybrid: {
        byCategory: hybridResult.byCategory,
        overallContextual: hybridResult.overallContextual,
        overallAll: hybridResult.overallAll,
      },
      records: hybridResult.records,
    };
    fs.writeFileSync(path.join(outDir, 'benchmark-evaluation-full.json'), JSON.stringify(reportData, null, 2));

    console.log('Benchmark evaluation completed and saved to scratch/benchmark-evaluation-full.json');
  }, 180000);
});
