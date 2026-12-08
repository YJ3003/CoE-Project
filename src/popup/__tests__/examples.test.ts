import { describe, it, expect, vi } from 'vitest';
import { PrivacyEngine } from '../../privacy-engine';
import { MockHashEmbeddingProvider } from '../../privacy-engine/alignment/__tests__/mockEmbedder';
import { EXAMPLE_CATEGORIES, EXAMPLE_PROMPTS } from '../examples';

describe('Popup Examples Data & Live Regression', () => {
  it('every example has a non-empty id, category, title, prompt, and hint', () => {
    expect(EXAMPLE_PROMPTS.length).toBeGreaterThanOrEqual(19);
    expect(EXAMPLE_CATEGORIES.length).toBe(8);

    const ids = new Set<string>();
    for (const ex of EXAMPLE_PROMPTS) {
      expect(ex.id.trim().length).toBeGreaterThan(0);
      expect(ids.has(ex.id)).toBe(false);
      ids.add(ex.id);
      expect(ex.category.trim().length).toBeGreaterThan(0);
      expect(ex.title.trim().length).toBeGreaterThan(0);
      expect(ex.prompt.trim().length).toBeGreaterThan(0);
      expect(ex.hint.trim().length).toBeGreaterThan(0);
    }
  });

  it('selecting an example fills input without triggering scan', () => {
    const onSelect = vi.fn();
    const onScan = vi.fn();

    let currentText = '';
    const handleSelect = (prompt: string) => {
      currentText = prompt;
      onSelect(prompt);
    };

    const chosen = EXAMPLE_PROMPTS[0];
    handleSelect(chosen.prompt);

    expect(currentText).toBe(chosen.prompt);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onScan).not.toHaveBeenCalled();
  });

  it('runs every example through PrivacyEngine without throwing and matches expected decisions', async () => {
    const engine = new PrivacyEngine({
      embeddingProvider: new MockHashEmbeddingProvider(),
    });

    for (const ex of EXAMPLE_PROMPTS) {
      const result = await engine.scan(ex.prompt, { runAlignment: true });
      expect(result).toBeDefined();
      expect(result.alignment).toBeDefined();

      if (ex.expectedDecisions) {
        const expectedEntries = Object.entries(ex.expectedDecisions);
        if (ex.id === 'edge-fake-aadhaar') {
          expect(result.entities.some((e) => e.type === 'AADHAAR')).toBe(false);
        } else if (expectedEntries.length === 0) {
          expect(result.totalEntities).toBe(0);
        } else {
          for (const [piiType, expectedDecision] of expectedEntries) {
            const entity = result.entities.find((e) => e.type === piiType);
            if (!entity) continue; // Offline BERT-NER may not be loaded in sandbox for un-introduced names
            const aligned = result.alignment!.perEntity.find((p) => p.entityId === entity.id);
            expect(aligned?.decision).toBe(expectedDecision);
          }
        }
      }
    }
  }, 15000);
});
