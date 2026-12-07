import { Anonymizer, DetectedEntity, MaskingOptions, SanitizationResult } from '../types';

export class MaskingEngine implements Anonymizer {
  /**
   * Sanitizes text by masking detected PII entities.
   * Entities MUST be non-overlapping.
   */
  mask(text: string, entities: DetectedEntity[], options: MaskingOptions = {}): SanitizationResult {
    if (!text || entities.length === 0) {
      return {
        originalText: text,
        sanitizedText: text,
        entities: [],
        maskCount: 0,
      };
    }

    const style = options.style ?? 'token';
    const typeCounters: Record<string, number> = {};

    // Sort entities descending by start index to replace backwards safely without index shift
    const sorted = [...entities].sort((a, b) => b.start - a.start);

    // First, calculate indices if style is 'indexed' (needs forward order for counting)
    const entityIndexMap = new Map<string, number>();
    if (style === 'indexed') {
      const forward = [...entities].sort((a, b) => a.start - b.start);
      for (const entity of forward) {
        typeCounters[entity.type] = (typeCounters[entity.type] || 0) + 1;
        entityIndexMap.set(entity.id, typeCounters[entity.type]);
      }
    }

    let sanitized = text;

    for (const entity of sorted) {
      let maskToken: string;

      if (options.customMasker) {
        const idx = entityIndexMap.get(entity.id) ?? 1;
        maskToken = options.customMasker(entity, idx);
      } else {
        switch (style) {
          case 'descriptive':
            maskToken = `[REDACTED: ${entity.type}]`;
            break;
          case 'indexed': {
            const index = entityIndexMap.get(entity.id) ?? 1;
            maskToken = `[${entity.type}_${index}]`;
            break;
          }
          case 'asterisks':
            maskToken = '*'.repeat(Math.max(4, entity.end - entity.start));
            break;
          case 'token':
          default:
            maskToken = `[${entity.type}]`;
            break;
        }
      }

      sanitized = sanitized.slice(0, entity.start) + maskToken + sanitized.slice(entity.end);
    }

    return {
      originalText: text,
      sanitizedText: sanitized,
      entities,
      maskCount: entities.length,
    };
  }
}
