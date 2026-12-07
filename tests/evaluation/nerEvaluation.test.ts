import { describe, it } from 'vitest';
import { TransformersNerProvider } from '../../src/privacy-engine/detection/contextual/providers/transformersProvider';
import { FastLocalProvider } from '../../src/privacy-engine/detection/contextual/providers/fastLocalProvider';
import { ContextualNerDetector } from '../../src/privacy-engine/detection/contextual/contextualDetector';
import { PrivacyEngine } from '../../src/privacy-engine';

describe('Contextual NER Model Evaluation — Pure NER vs Heuristics vs Hybrid', () => {
  it('Evaluates the 8 benchmark sentences across all modes', async () => {
    const sentences = [
      'My name is Rahul Sharma.',
      'I met Priya at the cafe.',
      'My friend Rahul went to Bangalore yesterday.',
      'I work at Microsoft.',
      'I recently joined Infosys in Bengaluru.',
      'I study at RV College of Engineering.',
      'I live at 42 MG Road, Bengaluru.',
      'My address is Flat 302, Prestige Lakeside Habitat, Varthur, Bengaluru.'
    ];

    const transformersProvider = new TransformersNerProvider();
    await transformersProvider.initialize();

    const fastLocalProvider = new FastLocalProvider();

    const pureNerDetector = new ContextualNerDetector({ mode: 'pure_ner' });
    const heuristicsDetector = new ContextualNerDetector({ mode: 'heuristics_only' });
    const hybridEngine = new PrivacyEngine();

    console.log('\n================================================================================');
    console.log('BENCHMARK EVALUATION RESULTS');
    console.log('================================================================================\n');

    const fs = await import('fs');
    const path = await import('path');
    const results: any[] = [];

    for (let i = 0; i < sentences.length; i++) {
      const sentence = sentences[i];
      const rawTokens = await transformersProvider.extractRawTokens(sentence);
      const activeRawTokens = rawTokens.filter(t => t.entity !== 'O');
      const rawNerEntities = await transformersProvider.extractEntities(sentence);
      const pureNerNormalized = await pureNerDetector.detectAsync(sentence);
      const heuristicsEntities = await heuristicsDetector.detectAsync(sentence);
      const hybridResult = await hybridEngine.scan(sentence);

      results.push({
        index: i + 1,
        sentence,
        activeRawTokens,
        rawNerEntities,
        pureNerNormalized,
        heuristicsEntities,
        hybridEntities: hybridResult.entities,
        sanitizedHybrid: hybridResult.sanitizedText
      });
    }

    const outPath = path.resolve('scratch/eval-results.json');
    if (!fs.existsSync(path.resolve('scratch'))) {
      fs.mkdirSync(path.resolve('scratch'), { recursive: true });
    }
    fs.writeFileSync(outPath, JSON.stringify(results, null, 2), 'utf-8');
    console.log(`Saved complete evaluation to ${outPath}`);
  }, 120000);
});
