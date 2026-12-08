import { describe, expect, it } from 'vitest';
import { PrivacyEngine } from '../../index';
import { DetectedEntity } from '../../types/entity';
import { assessReidentification, detectQuasiIdentifiers } from '../index';

function makeEntity(
  type: DetectedEntity['type'],
  value: string,
  text: string,
  id = `${type}-1`
): DetectedEntity {
  const start = text.indexOf(value);
  return {
    id,
    type,
    value,
    start,
    end: start + value.length,
    confidence: 0.95,
    source: 'rule',
  };
}

describe('Re-identification Quasi-Identifier Detectors', () => {
  it('detects age in English and Hinglish, and rejects invalid/percentage numbers', () => {
    const pos1 = 'I am 29 years old and live here.';
    const q1 = detectQuasiIdentifiers(pos1);
    expect(q1.some((q) => q.kind === 'AGE' && q.value === '29 years old')).toBe(true);

    const pos2 = 'Meri umar 29 saal hai.';
    const q2 = detectQuasiIdentifiers(pos2);
    expect(q2.some((q) => q.kind === 'AGE' && q.value === '29')).toBe(true);

    const neg = 'I am 100% sure there are 200 items.';
    const qNeg = detectQuasiIdentifiers(neg);
    expect(qNeg.some((q) => q.kind === 'AGE')).toBe(false);
  });

  it('detects date of birth and avoids false positives on generic dates', () => {
    const pos = 'Born on 12 March 1996, DOB 12/03/1996.';
    const q = detectQuasiIdentifiers(pos);
    const dobs = q.filter((x) => x.kind === 'DATE_OF_BIRTH');
    expect(dobs.length).toBe(2);
    expect(dobs[0].value).toBe('12 March 1996');
    expect(dobs[1].value).toBe('12/03/1996');

    const neg = 'The meeting is scheduled on 12/03/2026.';
    expect(detectQuasiIdentifiers(neg).some((x) => x.kind === 'DATE_OF_BIRTH')).toBe(false);
  });

  it('detects Indian 6-digit pincode only near address/city cues and never overlaps phone/aadhaar', () => {
    const pos = 'My pincode is 560059 in Bengaluru.';
    const q = detectQuasiIdentifiers(pos);
    expect(q.some((x) => x.kind === 'PINCODE' && x.value === '560059')).toBe(true);

    const neg = 'Ticket number 560059 was closed yesterday.';
    expect(detectQuasiIdentifiers(neg).some((x) => x.kind === 'PINCODE')).toBe(false);

    const withPhone = 'Call 987654 in Bengaluru';
    const fakePhone = makeEntity('PHONE', '987654', withPhone);
    expect(detectQuasiIdentifiers(withPhone, [fakePhone]).some((x) => x.kind === 'PINCODE')).toBe(false);
  });

  it('detects job roles and explicit gender cues', () => {
    const text = 'I am a woman working as a data scientist and CA.';
    const q = detectQuasiIdentifiers(text);
    expect(q.some((x) => x.kind === 'GENDER' && x.value === 'woman')).toBe(true);
    expect(q.some((x) => x.kind === 'JOB_ROLE' && x.value === 'data scientist')).toBe(true);
    expect(q.some((x) => x.kind === 'JOB_ROLE' && x.value === 'CA')).toBe(true);

    const negGender = 'The manual explains email headers.';
    expect(detectQuasiIdentifiers(negGender).some((x) => x.kind === 'GENDER')).toBe(false);
  });

  it('preserves exact UTF-16 offsets after Unicode (emoji + Devanagari) text', () => {
    const text = 'नमस्ते 👋 I am a 29-year-old pharmacist.';
    const q = detectQuasiIdentifiers(text);
    for (const item of q) {
      expect(text.slice(item.start, item.end)).toBe(item.value);
    }
    expect(q.some((x) => x.kind === 'AGE')).toBe(true);
    expect(q.some((x) => x.kind === 'JOB_ROLE' && x.value === 'pharmacist')).toBe(true);
  });
});

describe('Re-identification Scorer & Invariants', () => {
  it('keeps single attribute at low, and three narrowing attributes reach high', () => {
    const singleText = 'I live in Bengaluru.';
    const single = assessReidentification(singleText, [makeEntity('LOCATION', 'Bengaluru', singleText)]);
    expect(single.level).toBe('low');

    const tripleText = 'Born on 12 March 1996, pincode 560059, I work as a pharmacist.';
    const triple = assessReidentification(tripleText, []);
    expect(triple.level).toBe('high');
    expect(triple.label).toBe('Estimated combination risk (heuristic)');
  });

  it('is monotonic, deterministic, and suggests the attribute with the largest drop', () => {
    const t1 = 'I live in Bengaluru.';
    const r1 = assessReidentification(t1, [makeEntity('LOCATION', 'Bengaluru', t1)]);

    const t2 = 'I am a data scientist in Bengaluru.';
    const r2 = assessReidentification(t2, [makeEntity('LOCATION', 'Bengaluru', t2)]);

    const t3 = 'I am a 29-year-old data scientist at RV College of Engineering in Bengaluru.';
    const r3 = assessReidentification(t3, [
      makeEntity('ORGANIZATION', 'RV College of Engineering', t3),
      makeEntity('LOCATION', 'Bengaluru', t3),
    ]);
    const r3Repeat = assessReidentification(t3, [
      makeEntity('ORGANIZATION', 'RV College of Engineering', t3),
      makeEntity('LOCATION', 'Bengaluru', t3),
    ]);

    expect(r2.score).toBeGreaterThanOrEqual(r1.score);
    expect(r3.score).toBeGreaterThanOrEqual(r2.score);
    expect(r3).toEqual(r3Repeat);
    expect(r3.suggestion?.kind).toBe('ORGANIZATION');
  });

  it('flags directIdentifierPresent without double-counting into score', () => {
    const tWithout = 'I am a pharmacist in Bengaluru.';
    const tWith = 'My email is a@b.com. I am a pharmacist in Bengaluru.';
    const rWithout = assessReidentification(tWithout, [makeEntity('LOCATION', 'Bengaluru', tWithout)]);
    const rWith = assessReidentification(tWith, [
      makeEntity('EMAIL', 'a@b.com', tWith),
      makeEntity('LOCATION', 'Bengaluru', tWith),
    ]);

    expect(rWithout.directIdentifierPresent).toBe(false);
    expect(rWith.directIdentifierPresent).toBe(true);
    expect(rWith.score).toBe(rWithout.score);
  });

  it('never throws on empty, 10k-char, or unicode inputs, never mutates entities, and enforces <2 distinct kinds <= low', () => {
    const empty = assessReidentification('', []);
    expect(empty.level).toBe('none');
    expect(empty.score).toBe(0);

    const huge = 'hello world '.repeat(900);
    const hugeRes = assessReidentification(huge, []);
    expect(hugeRes.level).toBe('none');

    const unicode = '🚀 नमस्ते '.repeat(50) + 'I am a doctor.';
    const uniEntities: DetectedEntity[] = [];
    Object.freeze(uniEntities);
    const uniRes = assessReidentification(unicode, uniEntities);
    expect(uniRes.level).toBe('low');

    // Duplicate same kind should still stay <= low when distinct kinds < 2
    const dupText = 'A doctor and a pharmacist.';
    const dupRes = assessReidentification(dupText, []);
    expect(dupRes.level).toBe('low');
  });

  it('integrates cleanly with PrivacyEngine.scan() without altering entities or alignment', async () => {
    const engine = new PrivacyEngine();
    engine.setContextualNerMode('heuristics_only');
    const res = await engine.scan(
      'I am a 29-year-old data scientist at RV College of Engineering in Bengaluru.',
      { runAlignment: true }
    );
    expect(res.reidentification).toBeDefined();
    expect(['medium', 'high']).toContain(res.reidentification?.level);
    expect(res.reidentification?.label).toBe('Estimated combination risk (heuristic)');
  });
});
