import { DetectedEntity, Detector, PiiType } from '../../types';
import { normalizeForDetection } from './normalizer';
import { NormalizationOptions } from './types';

const DETERMINISTIC_OBFUSCATION_TYPES: ReadonlySet<PiiType> = new Set([
  'EMAIL',
  'PHONE',
  'PAN',
  'AADHAAR',
  'CREDIT_CARD',
]);

function overlapsAny(
  start: number,
  end: number,
  entities: ReadonlyArray<DetectedEntity>
): boolean {
  return entities.some((e) => Math.max(e.start, start) < Math.min(e.end, end));
}

/**
 * Run deterministic detectors on the normalized view, map matches back to original
 * UTF-16 offsets via map/endMap, and drop any match overlapping an original-text entity.
 */
export function detectObfuscated(
  original: string,
  existingEntities: ReadonlyArray<DetectedEntity>,
  detectors: ReadonlyArray<Detector>,
  enabledTypes?: PiiType[],
  options?: NormalizationOptions
): DetectedEntity[] {
  if (!original || original.trim().length === 0) return [];

  const normalized = normalizeForDetection(original, options);
  if (!normalized.text || normalized.notes.length === 0) {
    // No normalization transformations applied, so nothing new can be revealed beyond plain detection
    return [];
  }

  const results: DetectedEntity[] = [];

  for (const detector of detectors) {
    if (!DETERMINISTIC_OBFUSCATION_TYPES.has(detector.supportedType)) {
      continue;
    }
    if (enabledTypes && !enabledTypes.includes(detector.supportedType)) {
      continue;
    }

    try {
      const found = detector.detect(normalized.text);
      for (const match of found) {
        if (match.start < 0 || match.end <= match.start || match.end > normalized.map.length) {
          continue;
        }
        const origStart = normalized.map[match.start];
        const origEnd = normalized.endMap[match.end - 1];
        if (origStart < 0 || origEnd > original.length || origStart >= origEnd) {
          continue;
        }
        if (overlapsAny(origStart, origEnd, existingEntities)) {
          continue;
        }

        results.push({
          ...match,
          id: `${match.id}-obf`,
          value: original.slice(origStart, origEnd),
          start: origStart,
          end: origEnd,
          obfuscated: true,
          normalizationNotes: [...normalized.notes],
        });
      }
    } catch (err) {
      console.error(`Obfuscated detector [${detector.id}] encountered an error:`, err);
    }
  }

  return results;
}
