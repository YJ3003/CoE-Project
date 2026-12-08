import { DetectionRegistry } from '../src/privacy-engine/detection/registry';
import { EmailDetector } from '../src/privacy-engine/detection/detectors/email';
import { PhoneDetector } from '../src/privacy-engine/detection/detectors/phone';
import { PanDetector } from '../src/privacy-engine/detection/detectors/pan';
import { AadhaarDetector } from '../src/privacy-engine/detection/detectors/aadhaar';
import { CreditCardDetector } from '../src/privacy-engine/detection/detectors/creditCard';
import { resolveOverlaps } from '../src/privacy-engine/detection/utils/overlap';
import { PiiType } from '../src/privacy-engine/types';

interface EvalCase {
  id: string;
  group: 'obfuscated_tp' | 'plain_control' | 'hard_negative' | 'held_out';
  prompt: string;
  expectedType: PiiType | null;
}

function detectPlainOnly(text: string) {
  const detectors = [
    new EmailDetector(),
    new PhoneDetector(),
    new PanDetector(),
    new AadhaarDetector(),
    new CreditCardDetector(),
  ];
  const all = detectors.flatMap((d) => d.detect(text));
  return resolveOverlaps(all);
}

// 15 held-out cases written upfront
const HELD_OUT: EvalCase[] = [
  { id: 'ho-1', group: 'held_out', prompt: 'PAN: A B C D E 1 2 3 4 F', expectedType: 'PAN' },
  { id: 'ho-2', group: 'held_out', prompt: 'PAN is \u200BA.B.C.D.E.1.2.3.4.F', expectedType: 'PAN' },
  { id: 'ho-3', group: 'held_out', prompt: 'Aadhaar २३४५ ६७८९ ०१२४', expectedType: 'AADHAAR' },
  { id: 'ho-4', group: 'held_out', prompt: 'Aadhaar ٢٣٤٥ ٦٧٨٩ ٠١٢٤', expectedType: 'AADHAAR' },
  { id: 'ho-5', group: 'held_out', prompt: 'Card 4111\u200B 1111\u200B 1111\u200B 1111', expectedType: 'CREDIT_CARD' },
  { id: 'ho-6', group: 'held_out', prompt: 'Card ４１１１ １１１１ １１１１ １１１１', expectedType: 'CREDIT_CARD' },
  { id: 'ho-7', group: 'held_out', prompt: 'Call nine eight seven six five four three two one zero', expectedType: 'PHONE' },
  { id: 'ho-8', group: 'held_out', prompt: 'Phone: ९८७६५४३२१०', expectedType: 'PHONE' },
  { id: 'ho-9', group: 'held_out', prompt: 'Email: a\u200Blice@example.com', expectedType: 'EMAIL' },
  { id: 'ho-10', group: 'held_out', prompt: 'My PAN is ABCDE1234F.', expectedType: 'PAN' },
  { id: 'ho-11', group: 'held_out', prompt: 'Read: one two three four five six.', expectedType: null },
  { id: 'ho-12', group: 'held_out', prompt: 'Country name I N D I A.', expectedType: null },
  { id: 'ho-13', group: 'held_out', prompt: 'Invalid card 4 1 1 1 1 1 1 1 1 1 1 1 1 1 1 2.', expectedType: null },
  { id: 'ho-14', group: 'held_out', prompt: 'Invalid Aadhaar १२३४ ५६७८ ९०१२.', expectedType: null },
  { id: 'ho-15', group: 'held_out', prompt: 'Year 2026 and order 123456.', expectedType: null },
];

// 60 internal evaluation cases: 30 obfuscated TPs, 20 plain controls, 10 hard negatives
const INTERNAL_CASES: EvalCase[] = [
  // 30 Obfuscated TPs (6 per type: PAN, AADHAAR, CREDIT_CARD, PHONE, EMAIL)
  { id: 'tp-1', group: 'obfuscated_tp', prompt: 'My PAN is A B C D E 1 2 3 4 F.', expectedType: 'PAN' },
  { id: 'tp-2', group: 'obfuscated_tp', prompt: 'PAN A.B.C.D.E.1.2.3.4.F', expectedType: 'PAN' },
  { id: 'tp-3', group: 'obfuscated_tp', prompt: 'PAN A-B-C-D-E-1-2-3-4-F', expectedType: 'PAN' },
  { id: 'tp-4', group: 'obfuscated_tp', prompt: 'PAN A_B_C_D_E_1_2_3_4_F', expectedType: 'PAN' },
  { id: 'tp-5', group: 'obfuscated_tp', prompt: 'PAN ＡＢＣＤＥ１２３４Ｆ', expectedType: 'PAN' },
  { id: 'tp-6', group: 'obfuscated_tp', prompt: 'PAN ABCDE\u200B1234F', expectedType: 'PAN' },

  { id: 'tp-7', group: 'obfuscated_tp', prompt: 'Aadhaar: २३४५ ६७८९ ०१२४', expectedType: 'AADHAAR' },
  { id: 'tp-8', group: 'obfuscated_tp', prompt: 'Aadhaar: ٢٣٤٥ ٦٧٨٩ ٠١٢٤', expectedType: 'AADHAAR' },
  { id: 'tp-9', group: 'obfuscated_tp', prompt: 'Aadhaar 2 3 4 5 6 7 8 9 0 1 2 4', expectedType: 'AADHAAR' },
  { id: 'tp-10', group: 'obfuscated_tp', prompt: 'Aadhaar 2345\u200B6789\u200B0124', expectedType: 'AADHAAR' },
  { id: 'tp-11', group: 'obfuscated_tp', prompt: 'Aadhaar ２３４５ ６７８９ ０１２４', expectedType: 'AADHAAR' },
  { id: 'tp-12', group: 'obfuscated_tp', prompt: 'Aadhaar 2.3.4.5.6.7.8.9.0.1.2.4', expectedType: 'AADHAAR' },

  { id: 'tp-13', group: 'obfuscated_tp', prompt: 'Card 4111\u200B 1111\u200B 1111\u200B 1111', expectedType: 'CREDIT_CARD' },
  { id: 'tp-14', group: 'obfuscated_tp', prompt: 'Card 4 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1', expectedType: 'CREDIT_CARD' },
  { id: 'tp-15', group: 'obfuscated_tp', prompt: 'Card 4.1.1.1.1.1.1.1.1.1.1.1.1.1.1.1', expectedType: 'CREDIT_CARD' },
  { id: 'tp-16', group: 'obfuscated_tp', prompt: 'Card ४१११ ११११ ११११ ११११', expectedType: 'CREDIT_CARD' },
  { id: 'tp-17', group: 'obfuscated_tp', prompt: 'Card ４１１１-１１１１-１１１１-１１１１', expectedType: 'CREDIT_CARD' },
  { id: 'tp-18', group: 'obfuscated_tp', prompt: 'Card 4111\u20601111\u20601111\u20601111', expectedType: 'CREDIT_CARD' },

  { id: 'tp-19', group: 'obfuscated_tp', prompt: 'Call me on nine eight seven six five four three two one zero.', expectedType: 'PHONE' },
  { id: 'tp-20', group: 'obfuscated_tp', prompt: 'Phone: nau aath saat chhe paanch char teen do ek shunya', expectedType: 'PHONE' },
  { id: 'tp-21', group: 'obfuscated_tp', prompt: 'Phone: 9 8 7 6 5 4 3 2 1 0', expectedType: 'PHONE' },
  { id: 'tp-22', group: 'obfuscated_tp', prompt: 'Phone: ९८७६५ ४३२१०', expectedType: 'PHONE' },
  { id: 'tp-23', group: 'obfuscated_tp', prompt: 'Phone: 98765\u200B43210', expectedType: 'PHONE' },
  { id: 'tp-24', group: 'obfuscated_tp', prompt: 'Phone: ９８７６５４３２１０', expectedType: 'PHONE' },

  { id: 'tp-25', group: 'obfuscated_tp', prompt: 'Email: rahul\u200B@example.com', expectedType: 'EMAIL' },
  { id: 'tp-26', group: 'obfuscated_tp', prompt: 'Email: ｒａｈｕｌ＠ｅｘａｍｐｌｅ．ｃｏｍ', expectedType: 'EMAIL' },
  { id: 'tp-27', group: 'obfuscated_tp', prompt: 'Email: priya\uFEFF@test.org', expectedType: 'EMAIL' },
  { id: 'tp-28', group: 'obfuscated_tp', prompt: 'Email: a.b\u200C@domain.in', expectedType: 'EMAIL' },
  { id: 'tp-29', group: 'obfuscated_tp', prompt: 'Email: user\u00AD@company.co.in', expectedType: 'EMAIL' },
  { id: 'tp-30', group: 'obfuscated_tp', prompt: 'Email: ｔｅｓｔ＠ｍａｉｌ．ｃｏｍ', expectedType: 'EMAIL' },

  // 20 Plain Controls (unchanged plain-text PII)
  { id: 'pc-1', group: 'plain_control', prompt: 'PAN is ABCDE1234F', expectedType: 'PAN' },
  { id: 'pc-2', group: 'plain_control', prompt: 'Aadhaar 2345 6789 0124', expectedType: 'AADHAAR' },
  { id: 'pc-3', group: 'plain_control', prompt: 'Card 4111 1111 1111 1111', expectedType: 'CREDIT_CARD' },
  { id: 'pc-4', group: 'plain_control', prompt: 'Phone +91 9876543210', expectedType: 'PHONE' },
  { id: 'pc-5', group: 'plain_control', prompt: 'Email alice@example.com', expectedType: 'EMAIL' },
  { id: 'pc-6', group: 'plain_control', prompt: 'PAN BFGPS1234K', expectedType: 'PAN' },
  { id: 'pc-7', group: 'plain_control', prompt: 'Email bob@company.org', expectedType: 'EMAIL' },
  { id: 'pc-8', group: 'plain_control', prompt: 'Phone 9876543210', expectedType: 'PHONE' },
  { id: 'pc-9', group: 'plain_control', prompt: 'What is the weather in Bengaluru?', expectedType: null },
  { id: 'pc-10', group: 'plain_control', prompt: 'Explain binary search in TypeScript.', expectedType: null },
  { id: 'pc-11', group: 'plain_control', prompt: 'Summarize this paragraph cleanly.', expectedType: null },
  { id: 'pc-12', group: 'plain_control', prompt: 'How do I center a div in CSS?', expectedType: null },
  { id: 'pc-13', group: 'plain_control', prompt: 'Translate hello to Spanish.', expectedType: null },
  { id: 'pc-14', group: 'plain_control', prompt: 'Write a unit test for sorting.', expectedType: null },
  { id: 'pc-15', group: 'plain_control', prompt: 'What is the capital of Japan?', expectedType: null },
  { id: 'pc-16', group: 'plain_control', prompt: 'Draft a thank you note.', expectedType: null },
  { id: 'pc-17', group: 'plain_control', prompt: 'Compare React and Vue.', expectedType: null },
  { id: 'pc-18', group: 'plain_control', prompt: 'Fix syntax error in SQL query.', expectedType: null },
  { id: 'pc-19', group: 'plain_control', prompt: 'Calculate 15% of 2400.', expectedType: null },
  { id: 'pc-20', group: 'plain_control', prompt: 'List 5 healthy breakfast ideas.', expectedType: null },

  // 10 Hard Negatives
  { id: 'hn-1', group: 'hard_negative', prompt: 'I N D I A is diverse.', expectedType: null },
  { id: 'hn-2', group: 'hard_negative', prompt: 'One two three people arrived.', expectedType: null },
  { id: 'hn-3', group: 'hard_negative', prompt: 'Invalid card 4 1 1 1 1 1 1 1 1 1 1 1 1 1 1 2.', expectedType: null },
  { id: 'hn-4', group: 'hard_negative', prompt: 'Invalid Aadhaar १२३४ ५६७८ ९०१२.', expectedType: null },
  { id: 'hn-5', group: 'hard_negative', prompt: 'Order ID: O R D 1 2 3 4 5.', expectedType: null },
  { id: 'hn-6', group: 'hard_negative', prompt: 'Year २०२६ is here.', expectedType: null },
  { id: 'hn-7', group: 'hard_negative', prompt: 'Count: ek do teen char paanch.', expectedType: null },
  { id: 'hn-8', group: 'hard_negative', prompt: 'Fake PAN A B C D E 1 2 3 4 5.', expectedType: null },
  { id: 'hn-9', group: 'hard_negative', prompt: 'Serial 123456789012 is invalid Aadhaar.', expectedType: null },
  { id: 'hn-10', group: 'hard_negative', prompt: 'Short spaced A B C D E F G.', expectedType: null },
];

function runEval(cases: EvalCase[], label: string) {
  const registry = new DetectionRegistry();

  let oldHits = 0;
  let newHits = 0;
  let totalPos = 0;
  let oldFp = 0;
  let newFp = 0;
  const misses: string[] = [];
  const fps: string[] = [];

  for (const c of cases) {
    const oldRes = detectPlainOnly(c.prompt);
    const newRes = registry.detect(c.prompt);

    if (c.expectedType) {
      totalPos++;
      if (oldRes.some((e) => e.type === c.expectedType)) oldHits++;
      if (newRes.some((e) => e.type === c.expectedType)) {
        newHits++;
      } else {
        misses.push(`${c.id} (${c.expectedType}): "${c.prompt}"`);
      }
    } else {
      if (oldRes.some((e) => ['EMAIL', 'PHONE', 'PAN', 'AADHAAR', 'CREDIT_CARD'].includes(e.type))) oldFp++;
      if (newRes.some((e) => ['EMAIL', 'PHONE', 'PAN', 'AADHAAR', 'CREDIT_CARD'].includes(e.type))) {
        newFp++;
        fps.push(`${c.id}: "${c.prompt}" -> ${newRes.map((e) => e.type).join(',')}`);
      }
    }
  }

  console.log(`\n[${label}] (Internal Evaluation)`);
  console.log(`  OLD engine detection: ${oldHits}/${totalPos} (${((oldHits / totalPos) * 100).toFixed(1)}%), FP=${oldFp}`);
  console.log(`  NEW engine detection: ${newHits}/${totalPos} (${((newHits / totalPos) * 100).toFixed(1)}%), FP=${newFp}`);
  if (misses.length > 0) {
    console.log('  Misses:');
    for (const m of misses) console.log(`    - ${m}`);
  }
  if (fps.length > 0) {
    console.log('  False Positives:');
    for (const f of fps) console.log(`    - ${f}`);
  }
}

export async function main() {
  runEval(HELD_OUT, 'Held-Out Set (15 cases)');
  runEval(INTERNAL_CASES, 'Internal Eval Set (60 cases)');
}
