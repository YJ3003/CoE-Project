import { describe, expect, it } from 'vitest';
import { PrivacyEngine } from '../../index';

function createLightweightEngine(): PrivacyEngine {
  const engine = new PrivacyEngine();
  engine.setContextualNerMode('heuristics_only');
  return engine;
}

describe('Lightweight Identification & Context-Aware Alignment (All Input Cases)', () => {
  it('detects lowercase, capitalized, and contextual locations and KEEPs them for public queries', async () => {
    const engine = createLightweightEngine();

    const publicLocationPrompts = [
      'how is the weather in bangalore',
      "what's the weather like in Mumbai today?",
      'bangalore weather forecast',
      'is it raining in pune?',
      'aqi in delhi',
      'traffic in hyderabad',
      'best cafes in kochi',
      'places to visit in jaipur',
      'history of chennai',
      'weather in Koramangala',
    ];

    for (const prompt of publicLocationPrompts) {
      const res = await engine.scan(prompt, {
        runAlignment: true,
        contextMetadata: { destinationUrl: 'https://chatgpt.com/' },
      });

      const locEntities = res.entities.filter((e) => e.type === 'LOCATION');
      expect(locEntities.length, `Expected LOCATION in: "${prompt}"`).toBeGreaterThanOrEqual(1);

      for (const loc of locEntities) {
        const aligned = res.alignment?.perEntity.find((p) => p.entityId === loc.id);
        expect(aligned?.decision, `Expected KEEP for "${loc.value}" in "${prompt}"`).toBe('KEEP');
      }
    }
  });

  it('detects both origin and destination in travel queries and KEEPs them', async () => {
    const engine = createLightweightEngine();
    const res = await engine.scan('flights from bengaluru to singapore', {
      runAlignment: true,
      contextMetadata: { destinationUrl: 'https://claude.ai/' },
    });

    const locs = res.entities.filter((e) => e.type === 'LOCATION');
    expect(locs.map((l) => l.value.toLowerCase())).toEqual(['bengaluru', 'singapore']);
    for (const loc of locs) {
      const aligned = res.alignment?.perEntity.find((p) => p.entityId === loc.id);
      expect(aligned?.decision).toBe('KEEP');
    }
  });

  it('does NOT KEEP personal location or address disclosures', async () => {
    const engine = createLightweightEngine();

    const personalPrompts = [
      'I live in bangalore',
      'I am from Mumbai',
      'My hometown is pune',
      'My address is Flat 204, Palm Meadows, Bangalore',
    ];

    for (const prompt of personalPrompts) {
      const res = await engine.scan(prompt, {
        runAlignment: true,
        contextMetadata: { destinationUrl: 'https://chatgpt.com/' },
      });

      expect(res.entities.length, `Expected entities in "${prompt}"`).toBeGreaterThanOrEqual(1);
      for (const entity of res.entities) {
        const aligned = res.alignment?.perEntity.find((p) => p.entityId === entity.id);
        expect(aligned?.decision, `Expected non-KEEP for "${entity.value}" in "${prompt}"`).not.toBe('KEEP');
      }
    }
  });

  it('prevents false-positive PERSON detections on common words and captures lowercase/contraction intros', async () => {
    const engine = createLightweightEngine();

    const noPersonRes = await engine.scan('I am Looking for restaurants in bangalore');
    expect(noPersonRes.entities.some((e) => e.type === 'PERSON')).toBe(false);
    expect(noPersonRes.entities.some((e) => e.type === 'LOCATION' && e.value === 'bangalore')).toBe(true);

    const sorryRes = await engine.scan('I am Sorry, can you check the weather in delhi?');
    expect(sorryRes.entities.some((e) => e.type === 'PERSON')).toBe(false);
    expect(sorryRes.entities.some((e) => e.type === 'LOCATION' && e.value === 'delhi')).toBe(true);

    const lowerNameRes = await engine.scan('my name is rahul sharma and i live in bangalore', {
      runAlignment: true,
    });
    const person = lowerNameRes.entities.find((e) => e.type === 'PERSON');
    expect(person?.value).toBe('rahul sharma');
    const personDecision = lowerNameRes.alignment?.perEntity.find((p) => p.entityId === person?.id)?.decision;
    expect(personDecision).toBe('PSEUDONYMISE');

    const contractionRes = await engine.scan("I'm Priya Nair, draft an email to support", {
      runAlignment: true,
    });
    expect(contractionRes.entities.some((e) => e.type === 'PERSON' && e.value === 'Priya Nair')).toBe(true);
  });

  it('never classifies Aadhaar as PHONE and never auto-KEEPs PAN/AADHAAR, while KEEPing valid email checks', async () => {
    const engine = createLightweightEngine();

    const aadhaarPrompt = await engine.scan('My Aadhaar is 2345 6789 0125, is it valid?', {
      runAlignment: true,
    });
    expect(aadhaarPrompt.entities.some((e) => e.type === 'PHONE')).toBe(false);
    for (const p of aadhaarPrompt.alignment?.perEntity ?? []) {
      expect(p.decision).not.toBe('KEEP');
    }

    const panPrompt = await engine.scan('Validate PAN ABCDE1234F', { runAlignment: true });
    const pan = panPrompt.entities.find((e) => e.type === 'PAN');
    expect(pan).toBeDefined();
    expect(panPrompt.alignment?.perEntity.find((p) => p.entityId === pan?.id)?.decision).toBe('MASK');

    const emailPrompt = await engine.scan('Check whether alice@example.com is a valid email', {
      runAlignment: true,
    });
    const email = emailPrompt.entities.find((e) => e.type === 'EMAIL');
    expect(email).toBeDefined();
    expect(emailPrompt.alignment?.perEntity.find((p) => p.entityId === email?.id)?.decision).toBe('KEEP');
  });
});
