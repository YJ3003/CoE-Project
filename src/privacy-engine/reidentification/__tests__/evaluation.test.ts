import { describe, expect, it } from 'vitest';
import { PrivacyEngine } from '../../index';

interface EvalCase {
  id: string;
  group: 'should_warn' | 'should_not_warn' | 'borderline' | 'held_out';
  prompt: string;
  expectedWarn: boolean; // true => expects medium or high; false => expects none or low
}

// 10 held-out prompts written upfront (never tuned on)
const HELD_OUT_CASES: EvalCase[] = [
  { id: 'ho-1', group: 'held_out', prompt: 'Born on 14 July 1992, pincode 110001, I am a surgeon.', expectedWarn: true },
  { id: 'ho-2', group: 'held_out', prompt: 'I am a 34-year-old female software engineer at RV College of Engineering in Bengaluru.', expectedWarn: true },
  { id: 'ho-3', group: 'held_out', prompt: 'My DOB 05/08/1988, I live in Mumbai and work as an advocate.', expectedWarn: true },
  { id: 'ho-4', group: 'held_out', prompt: 'A 45-year-old chartered accountant in Chennai, pincode 600001.', expectedWarn: true },
  { id: 'ho-5', group: 'held_out', prompt: 'I am a 27-year-old woman working at IIT Delhi as a researcher.', expectedWarn: true },
  { id: 'ho-6', group: 'held_out', prompt: 'What is the capital of France?', expectedWarn: false },
  { id: 'ho-7', group: 'held_out', prompt: 'I am a teacher.', expectedWarn: false },
  { id: 'ho-8', group: 'held_out', prompt: 'What is the weather in Bengaluru?', expectedWarn: false },
  { id: 'ho-9', group: 'held_out', prompt: 'Explain binary search in TypeScript.', expectedWarn: false },
  { id: 'ho-10', group: 'held_out', prompt: 'I am 31 years old.', expectedWarn: false },
];

// 30 internal evaluation prompts: 10 should-warn, 10 should-not-warn, 10 borderline
const INTERNAL_EVAL_CASES: EvalCase[] = [
  // 10 should-warn
  { id: 'sw-1', group: 'should_warn', prompt: 'I am a 29-year-old data scientist at RV College of Engineering in Bengaluru.', expectedWarn: true },
  { id: 'sw-2', group: 'should_warn', prompt: 'Born on 12 March 1996, pincode 560059, I work as a pharmacist.', expectedWarn: true },
  { id: 'sw-3', group: 'should_warn', prompt: 'My manager at Infosys in Mysuru, a 41-year-old woman, approved my leave.', expectedWarn: true },
  { id: 'sw-4', group: 'should_warn', prompt: 'DOB 19/11/1990, male, living in Pune.', expectedWarn: true },
  { id: 'sw-5', group: 'should_warn', prompt: 'I work at Apollo Hospital in Hyderabad as a cardiologist, aged 52.', expectedWarn: true },
  { id: 'sw-6', group: 'should_warn', prompt: 'Pincode 400001, Mumbai, 38-year-old investment banker.', expectedWarn: true },
  { id: 'sw-7', group: 'should_warn', prompt: 'Born in 1985, female, working as a professor at IIT Bombay.', expectedWarn: true },
  { id: 'sw-8', group: 'should_warn', prompt: 'I am a 26-year-old UX designer at Acme Solutions in Gurugram.', expectedWarn: true },
  { id: 'sw-9', group: 'should_warn', prompt: 'Date of birth: 01/02/1994, I am a dentist in Kolkata.', expectedWarn: true },
  { id: 'sw-10', group: 'should_warn', prompt: 'Aged 49, male, pincode 500032, working as a civil engineer.', expectedWarn: true },

  // 10 should-not-warn
  { id: 'snw-1', group: 'should_not_warn', prompt: 'I live in Bengaluru.', expectedWarn: false },
  { id: 'snw-2', group: 'should_not_warn', prompt: 'Explain photosynthesis in simple terms.', expectedWarn: false },
  { id: 'snw-3', group: 'should_not_warn', prompt: 'I am a software engineer.', expectedWarn: false },
  { id: 'snw-4', group: 'should_not_warn', prompt: 'Meri umar 29 saal hai.', expectedWarn: false },
  { id: 'snw-5', group: 'should_not_warn', prompt: 'How is the weather in Mumbai today?', expectedWarn: false },
  { id: 'snw-6', group: 'should_not_warn', prompt: 'I am a woman.', expectedWarn: false },
  { id: 'snw-7', group: 'should_not_warn', prompt: 'Write a SQL query to group orders by month.', expectedWarn: false },
  { id: 'snw-8', group: 'should_not_warn', prompt: 'Summarize the key takeaways from this article.', expectedWarn: false },
  { id: 'snw-9', group: 'should_not_warn', prompt: 'I study at RV College of Engineering.', expectedWarn: false },
  { id: 'snw-10', group: 'should_not_warn', prompt: 'Flights from Delhi to Singapore.', expectedWarn: false },

  // 10 borderline
  { id: 'bl-1', group: 'borderline', prompt: 'I am a 29-year-old software engineer.', expectedWarn: false },
  { id: 'bl-2', group: 'borderline', prompt: 'I am a doctor in Bengaluru.', expectedWarn: false },
  { id: 'bl-3', group: 'borderline', prompt: 'A female teacher in Delhi.', expectedWarn: false },
  { id: 'bl-4', group: 'borderline', prompt: 'I work at RV College of Engineering in Bengaluru.', expectedWarn: true },
  { id: 'bl-5', group: 'borderline', prompt: 'Born on 12 March 1996.', expectedWarn: false },
  { id: 'bl-6', group: 'borderline', prompt: 'Pincode 560059 in Bengaluru.', expectedWarn: true },
  { id: 'bl-7', group: 'borderline', prompt: 'I am a 35-year-old male in Pune.', expectedWarn: true },
  { id: 'bl-8', group: 'borderline', prompt: 'I work as a pharmacist at Apollo Hospital.', expectedWarn: true },
  { id: 'bl-9', group: 'borderline', prompt: 'Aged 40, woman, working as a lawyer.', expectedWarn: true },
  { id: 'bl-10', group: 'borderline', prompt: 'I am a 28-year-old woman in Chennai.', expectedWarn: true },
];

async function evaluateSet(cases: EvalCase[], label: string) {
  const engine = new PrivacyEngine();
  engine.setContextualNerMode('heuristics_only');

  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;
  const wrong: Array<{ id: string; expectedWarn: boolean; actualLevel: string; score: number; prompt: string }> = [];

  for (const c of cases) {
    const res = await engine.scan(c.prompt);
    const level = res.reidentification?.level ?? 'none';
    const score = res.reidentification?.score ?? 0;
    const predictedWarn = level === 'medium' || level === 'high';

    if (c.expectedWarn && predictedWarn) tp++;
    else if (!c.expectedWarn && predictedWarn) {
      fp++;
      wrong.push({ id: c.id, expectedWarn: c.expectedWarn, actualLevel: level, score, prompt: c.prompt });
    } else if (c.expectedWarn && !predictedWarn) {
      fn++;
      wrong.push({ id: c.id, expectedWarn: c.expectedWarn, actualLevel: level, score, prompt: c.prompt });
    } else {
      tn++;
    }
  }

  const precision = tp + fp > 0 ? tp / (tp + fp) : 1;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 1;

  console.log(`\n[${label}] TP=${tp} FP=${fp} FN=${fn} TN=${tn} | Precision=${(precision * 100).toFixed(1)}% Recall=${(recall * 100).toFixed(1)}%`);
  if (wrong.length > 0) {
    console.log(`[${label}] Wrong cases:`);
    for (const w of wrong) {
      console.log(`  - ${w.id}: expectedWarn=${w.expectedWarn}, got=${w.actualLevel} (score=${w.score}) | "${w.prompt}"`);
    }
  }

  return { tp, fp, fn, tn, precision, recall, wrong };
}

describe('Re-identification Internal & Held-Out Evaluation', () => {
  it('evaluates 10 held-out prompts and 30 labelled prompts honestly', async () => {
    const heldOut = await evaluateSet(HELD_OUT_CASES, 'Held-Out (10 prompts)');
    const internal = await evaluateSet(INTERNAL_EVAL_CASES, 'Internal Eval (30 prompts)');

    expect(heldOut.precision).toBeGreaterThanOrEqual(0.7);
    expect(heldOut.recall).toBeGreaterThanOrEqual(0.7);
    expect(internal.precision).toBeGreaterThanOrEqual(0.7);
    expect(internal.recall).toBeGreaterThanOrEqual(0.7);
  });
});
