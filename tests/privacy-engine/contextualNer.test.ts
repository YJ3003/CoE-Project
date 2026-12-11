import { describe, it, expect, beforeAll } from 'vitest';
import { PrivacyEngine } from '../../src/privacy-engine';
import { ContextualNerDetector } from '../../src/privacy-engine/detection/contextual/contextualDetector';

describe('Phase 2 — Contextual NER Detection', () => {
  const engine = new PrivacyEngine();
  const nerDetector = new ContextualNerDetector();
  let nerModelAvailable = false;

  beforeAll(async () => {
    const provider = nerDetector.getTransformersProvider();
    await provider.initialize();
    nerModelAvailable = provider.isReady();
    if (!nerModelAvailable) {
      console.warn(
        '[Phase 2 NER Test] Skipping pure ML NER assertion because Xenova/bert-base-NER could not be fetched (offline/sandboxed environment).'
      );
    }
  }, 60000);

  it('1. PERSON: detects personal names correctly', async (ctx) => {
    if (!nerModelAvailable) {
      ctx.skip();
      return;
    }
    const text = 'My name is Rahul Sharma.';
    const result = await engine.scan(text);

    expect(result.hasPii).toBe(true);
    expect(result.entityCountsByType.PERSON).toBe(1);

    const personEntity = result.entities.find((e) => e.type === 'PERSON');
    expect(personEntity).toBeDefined();
    expect(personEntity?.value).toBe('Rahul Sharma');
    expect(personEntity?.detectionMethod).toBe('ner');
    expect(result.sanitizedText).toBe('My name is [PERSON].');
  });

  it('2. ADDRESS: detects street address structures with premises and roads', async () => {
    const text = 'I live at 42 MG Road, Bengaluru.';
    const result = await engine.scan(text);

    expect(result.hasPii).toBe(true);

    const addressEntity = result.entities.find((e) => e.type === 'ADDRESS');
    expect(addressEntity).toBeDefined();
    expect(addressEntity?.value).toBe('42 MG Road');

    const locationEntity = result.entities.find((e) => e.type === 'LOCATION');
    expect(locationEntity).toBeDefined();
    expect(locationEntity?.value).toBe('Bengaluru');

    expect(result.sanitizedText).toBe('I live at [ADDRESS], [LOCATION].');
  });

  it('3. LOCATION: detects regional cities and places without full street addresses', async () => {
    const text = 'I am currently in Bengaluru.';
    const result = await engine.scan(text);

    expect(result.hasPii).toBe(true);
    expect(result.entityCountsByType.LOCATION).toBe(1);

    const locEntity = result.entities.find((e) => e.type === 'LOCATION');
    expect(locEntity).toBeDefined();
    expect(locEntity?.value).toBe('Bengaluru');
    expect(result.sanitizedText).toBe('I am currently in [LOCATION].');
  });

  it('4. ORGANIZATION: detects academic and corporate institutions', async () => {
    const text = 'I study at RV College of Engineering.';
    const result = await engine.scan(text);

    expect(result.hasPii).toBe(true);
    expect(result.entityCountsByType.ORGANIZATION).toBe(1);

    const orgEntity = result.entities.find((e) => e.type === 'ORGANIZATION');
    expect(orgEntity).toBeDefined();
    expect(orgEntity?.value).toBe('RV College of Engineering');
    expect(result.sanitizedText).toBe('I study at [ORGANIZATION].');
  });

  it('5. Combined entities: extracts PERSON, ORGANIZATION, and LOCATION together', async () => {
    const text = 'My name is Rahul Sharma. I study at RV College of Engineering and live in Bengaluru.';
    const result = await engine.scan(text);

    expect(result.hasPii).toBe(true);
    expect(result.entityCountsByType.PERSON).toBe(1);
    expect(result.entityCountsByType.ORGANIZATION).toBe(1);
    expect(result.entityCountsByType.LOCATION).toBe(1);

    expect(result.sanitizedText).toContain('[PERSON]');
    expect(result.sanitizedText).toContain('[ORGANIZATION]');
    expect(result.sanitizedText).toContain('[LOCATION]');
    expect(result.sanitizedText).not.toContain('Rahul Sharma');
    expect(result.sanitizedText).not.toContain('RV College of Engineering');
    expect(result.sanitizedText).not.toContain('Bengaluru');
  });

  it('6. Existing structured PII: ensures structured detectors remain unaffected', async () => {
    const text = 'My email is rahul@gmail.com and my PAN is ABCDE1234F.';
    const result = await engine.scan(text);

    expect(result.hasPii).toBe(true);
    expect(result.entityCountsByType.EMAIL).toBe(1);
    expect(result.entityCountsByType.PAN).toBe(1);

    expect(result.sanitizedText).toBe('My email is [EMAIL] and my PAN is [PAN].');
  });

  it('7. Negative / ambiguous cases: does NOT falsely label standard capitalized phrases as persons', async () => {
    const ordinaryText = 'Today is a great day. The weather is pleasant and comfortable.';
    const result = await engine.scan(ordinaryText);

    expect(result.hasPii).toBe(false);
    expect(result.entities).toHaveLength(0);
    expect(result.sanitizedText).toBe(ordinaryText);
  });

  it('8. Overlap resolution: deterministic structured detectors take absolute priority over NER', async () => {
    // "email Rahul@example.com": Even if NER identifies "Rahul" or "Rahul@example.com",
    // the EMAIL detector must remain authoritative for the email span.
    const text = 'Please email Rahul@example.com with the update.';
    const result = await engine.scan(text);

    expect(result.entityCountsByType.EMAIL).toBe(1);
    // Overlapping NER entity should be discarded, preserving the clean email token
    expect(result.sanitizedText).toBe('Please email [EMAIL] with the update.');
    expect(result.sanitizedText).not.toContain('[PERSON]@example.com');
  });

  it('9. Overlap resolution: phone number with overlapping NER text does not corrupt output', async () => {
    const text = 'Call Dr. Sharma at +91 9876543210 immediately.';
    const result = await engine.scan(text);

    expect(result.entityCountsByType.PHONE).toBe(1);
    expect(result.sanitizedText).toContain('[PHONE]');
    expect(result.sanitizedText).not.toContain('+91 9876543210');
  });

  it('10. Configurable confidence thresholds: allows tuning thresholds dynamically', () => {
    const defaultThresholds = nerDetector.getThresholds();
    expect(defaultThresholds.PERSON).toBe(0.70);
    expect(defaultThresholds.ADDRESS).toBe(0.75);

    nerDetector.setThresholds({ PERSON: 0.85 });
    expect(nerDetector.getThresholds().PERSON).toBe(0.85);

    // Reset back
    nerDetector.setThresholds({ PERSON: 0.70 });
  });

  describe('Subword offset reconstruction regression tests', () => {
    it('11. Regression: does not emit partial subword "ta" from "Kavita"', async () => {
      const text = 'Kavita presented the quarterly performance review.';
      const result = await engine.scan(text);

      const taEntity = result.entities.find((e) => e.value.toLowerCase() === 'ta');
      expect(taEntity).toBeUndefined();

      // Ensure no entity has value starting with "##" or is a fragment
      for (const ent of result.entities) {
        expect(ent.value).not.toMatch(/^##/);
        expect(ent.value.length).toBeGreaterThanOrEqual(2);
        expect(ent.value).not.toBe('ta');
        expect(ent.value).not.toBe('pro');
      }

      // If PERSON was detected, it must be the full name "Kavita"
      const person = result.entities.find((e) => e.type === 'PERSON');
      if (person) {
        expect(person.value).toBe('Kavita');
      }
    });

    it('12. Regression: tests Priya, Rahul, Sneha, Ananya for clean reconstruction and no spurious subwords', async () => {
      const testCases = [
        { text: 'Priya submitted the proposal this morning.', expectedName: 'Priya' },
        { text: 'Rahul joined the architecture discussion.', expectedName: 'Rahul' },
        { text: 'Sneha reviewed the pull request.', expectedName: 'Sneha' },
        { text: 'Ananya organized the community workshop.', expectedName: 'Ananya' },
      ];

      for (const tc of testCases) {
        const result = await engine.scan(tc.text);

        // Verify no subword fragments or 'ta'/'pro'
        for (const ent of result.entities) {
          expect(ent.value).not.toMatch(/^##/);
          expect(ent.value).not.toBe('ta');
          expect(ent.value).not.toBe('pro');
          // Start and end offsets must match exact substring in text
          expect(tc.text.slice(ent.start, ent.end)).toBe(ent.value);
        }

        const person = result.entities.find((e) => e.type === 'PERSON');
        if (person) {
          expect(person.value).toBe(tc.expectedName);
        }
      }
    });

    it('13. Heuristics-only mode detects "My friend\'s name is <NAME>" and Indian names without ML model', async () => {
      const heuristicEngine = new PrivacyEngine();
      heuristicEngine.setContextualNerMode('heuristics_only');

      const r1 = await heuristicEngine.scan("My friend's name is Aarav Mehta.");
      expect(r1.entities.some((e) => e.type === 'PERSON' && e.value === 'Aarav Mehta')).toBe(true);

      const r2 = await heuristicEngine.scan("My friend's name is Yug and Zeenat.");
      const names2 = r2.entities.filter((e) => e.type === 'PERSON').map((e) => e.value);
      expect(names2).toContain('Yug');
      expect(names2).toContain('Zeenat');

      const r3 = await heuristicEngine.scan('Please send the report to Diya Kulkarni and Rohan Verma.');
      const names3 = r3.entities.filter((e) => e.type === 'PERSON').map((e) => e.value);
      expect(names3).toContain('Diya Kulkarni');
      expect(names3).toContain('Rohan Verma');

      const r4 = await heuristicEngine.scan("my friend's name is siddharth");
      expect(r4.entities.some((e) => e.type === 'PERSON' && e.value === 'siddharth')).toBe(true);
    });
  });
});

