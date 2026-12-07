import { Detector, DetectedEntity } from '../../types';
import { validateVerhoeff } from '../validators/verhoeff';

// Matches 12-digit sequences formatted as XXXX XXXX XXXX, XXXX-XXXX-XXXX, or contiguous 12 digits
// Starting strictly with 2-9 per UIDAI specifications
const AADHAAR_REGEX = /\b([2-9]\d{3}[\s-]?[0-9]{4}[\s-]?[0-9]{4})\b/g;

export class AadhaarDetector implements Detector {
  readonly id = 'detector-aadhaar';
  readonly name = 'Indian Aadhaar Number Detector';
  readonly supportedType = 'AADHAAR';
  readonly description = 'Detects 12-digit Indian Aadhaar numbers validated using the Verhoeff checksum algorithm';
  readonly version = '1.0.0';

  detect(text: string): DetectedEntity[] {
    const results: DetectedEntity[] = [];
    if (!text || text.length < 12) {
      return results;
    }

    const matches = text.matchAll(AADHAAR_REGEX);

    for (const match of matches) {
      if (match.index === undefined) continue;

      const raw = match[0];
      const start = match.index;
      const end = start + raw.length;
      const digitsOnly = raw.replace(/\D/g, '');

      // Aadhaar must be exactly 12 digits
      if (digitsOnly.length !== 12) {
        continue;
      }

      // First digit cannot be 0 or 1
      const firstDigit = digitsOnly.charAt(0);
      if (firstDigit === '0' || firstDigit === '1') {
        continue;
      }

      // Reject all-identical digits (e.g. 222222222222)
      if (/^(\d)\1+$/.test(digitsOnly)) {
        continue;
      }

      // Reject trivial sequences (e.g. 234567890123)
      if (digitsOnly === '234567890123') {
        continue;
      }

      // Verify checksum using Verhoeff algorithm
      const passesVerhoeff = validateVerhoeff(digitsOnly);

      if (passesVerhoeff) {
        results.push({
          id: `aadhaar-${start}-${end}`,
          type: 'AADHAAR',
          value: raw,
          start,
          end,
          confidence: 0.99,
          detectionMethod: 'checksum_verhoeff',
          metadata: {
            category: 'government_id',
            validationDetails: 'Verified 12-digit format & Verhoeff checksum',
          },
        });
      }
    }

    return results;
  }
}
