import { Detector, DetectedEntity } from '../../types';
import { validateLuhn, identifyCardBrand } from '../validators/luhn';

// Matches 13-19 digit card candidates with optional spaces or hyphens
const CARD_REGEX = /\b(?:\d[ -]*?){13,19}\b/g;

export class CreditCardDetector implements Detector {
  readonly id = 'detector-credit-card';
  readonly name = 'Payment Card Detector';
  readonly supportedType = 'CREDIT_CARD';
  readonly description = 'Detects Visa, Mastercard, Amex, Discover, and RuPay cards validated with the Luhn algorithm';
  readonly version = '1.0.0';

  detect(text: string): DetectedEntity[] {
    const results: DetectedEntity[] = [];
    if (!text || text.length < 13) {
      return results;
    }

    const matches = text.matchAll(CARD_REGEX);

    for (const match of matches) {
      if (match.index === undefined) continue;

      const raw = match[0].trim();
      const start = match.index;
      const end = start + raw.length;
      const digitsOnly = raw.replace(/\D/g, '');

      // Check digit length bounds for major payment cards (13 to 19 digits)
      if (digitsOnly.length < 13 || digitsOnly.length > 19) {
        continue;
      }

      // Check Luhn checksum
      if (!validateLuhn(digitsOnly)) {
        continue;
      }

      // Identify brand - must match a known payment network (Visa, MC, Amex, Discover, RuPay, etc.)
      const brand = identifyCardBrand(digitsOnly);
      if (brand === 'Unknown Card') {
        continue;
      }

      results.push({
        id: `card-${start}-${end}`,
        type: 'CREDIT_CARD',
        value: raw,
        start,
        end,
        confidence: 0.99,
        detectionMethod: 'checksum_luhn',
        metadata: {
          category: 'financial',
          cardBrand: brand,
          validationDetails: `Verified ${brand} with Luhn checksum`,
        },
      });
    }

    return results;
  }
}
