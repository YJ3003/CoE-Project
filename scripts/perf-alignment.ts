import { AlignmentEngine } from '../src/privacy-engine/alignment/alignmentEngine';
import { TransformersEmbeddingProvider } from '../src/privacy-engine/alignment/transformersEmbeddingProvider';
import { DetectedEntity } from '../src/privacy-engine/types/entity';

function build500CharPrompt(entityCount: number): { text: string; entities: DetectedEntity[] } {
  const sampleEntities: Array<{ type: DetectedEntity['type']; value: string }> = [
    { type: 'PERSON', value: 'Rahul Sharma' },
    { type: 'LOCATION', value: 'Bengaluru' },
    { type: 'ORGANIZATION', value: 'Infosys' },
    { type: 'EMAIL', value: 'rahul@infosys.com' },
    { type: 'PHONE', value: '+91 9876543210' },
    { type: 'PAN', value: 'ABCDE1234F' },
    { type: 'ADDRESS', value: '42 MG Road' },
    { type: 'URL', value: 'https://portal.example.com/profile' },
  ];

  let text = 'Summarize this customer support transcript carefully for internal review: ';
  const entities: DetectedEntity[] = [];

  for (let i = 0; i < entityCount; i++) {
    const spec = sampleEntities[i % sampleEntities.length];
    const start = text.length;
    text += spec.value;
    const end = text.length;
    text += ', ';
    entities.push({
      id: `${spec.type.toLowerCase()}-${start}-${end}-${i}`,
      type: spec.type,
      value: spec.value,
      start,
      end,
      confidence: 0.98,
      detectionMethod: 'regex',
    });
  }

  const filler =
    'Please ensure the summary highlights key action items, timeline updates, and follow-up responsibilities without omitting technical context. ';
  while (text.length < 500) {
    text += filler;
  }
  text = text.slice(0, 500);

  return { text, entities };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

export async function main(): Promise<void> {
  const provider = new TransformersEmbeddingProvider();
  await provider.initialize();

  if (!provider.isReady()) {
    console.error('Model failed to load:', provider.getLoadError()?.message);
    process.exit(1);
  }

  const engine = new AlignmentEngine();

  // Warm-up (builds prototype cache + warms ONNX/WASM kernels)
  const warmup = build500CharPrompt(2);
  await engine.align(warmup.text, warmup.entities, { destination: 'public_ai', analyzedAt: '' }, provider);

  const counts = [1, 4, 8];
  const iterations = 10;

  console.log('\n[Phase 3 Alignment Latency Benchmark — 500-char prompt, post-warmup]');
  for (const count of counts) {
    const { text, entities } = build500CharPrompt(count);
    const timings: number[] = [];

    for (let i = 0; i < iterations; i++) {
      const t0 = performance.now();
      await engine.align(text, entities, { destination: 'public_ai', analyzedAt: '' }, provider);
      timings.push(performance.now() - t0);
    }

    timings.sort((a, b) => a - b);
    const p50 = percentile(timings, 50);
    const p95 = percentile(timings, 95);
    console.log(`  ${count} entities: p50=${p50.toFixed(1)}ms, p95=${p95.toFixed(1)}ms (target < 300ms)`);
  }
}
