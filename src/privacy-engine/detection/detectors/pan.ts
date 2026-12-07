import { Detector, DetectedEntity } from '../../types';

// PAN format: 5 letters, 4 digits, 1 letter
const PAN_REGEX = /\b([a-zA-Z]{5}\d{4}[a-zA-Z])\b/g;

const TAXPAYER_STATUS_MAP: Record<string, string> = {
  P: 'Individual',
  C: 'Company',
  H: 'Hindu Undivided Family (HUF)',
  A: 'Association of Persons (AOP)',
  B: 'Body of Individuals (BOI)',
  G: 'Government Agency',
  J: 'Artificial Juridical Person',
  L: 'Local Authority',
  F: 'Firm / LLP',
  T: 'Trust',
};

export class PanDetector implements Detector {
  readonly id = 'detector-pan';
  readonly name = 'Indian PAN Card Detector';
  readonly supportedType = 'PAN';
  readonly description = 'Detects Indian Income Tax Permanent Account Number (PAN) with taxpayer category validation';
  readonly version = '1.0.0';

  detect(text: string): DetectedEntity[] {
    const results: DetectedEntity[] = [];
    if (!text || text.length < 10) {
      return results;
    }

    const matches = text.matchAll(PAN_REGEX);

    for (const match of matches) {
      if (match.index === undefined) continue;

      const raw = match[0];
      const start = match.index;
      const end = start + raw.length;
      const upper = raw.toUpperCase();

      // Extract 4th character for taxpayer category
      const fourthChar = upper.charAt(3);
      const taxpayerStatus = TAXPAYER_STATUS_MAP[fourthChar];

      // If the 4th character is a valid taxpayer status, confidence is very high
      const isValidStatus = Boolean(taxpayerStatus);
      const confidence = isValidStatus ? 0.99 : 0.85;

      // Reject common false positives (e.g., all identical characters or generic word patterns)
      if (/^([A-Z])\1{4}/.test(upper)) {
        continue;
      }

      results.push({
        id: `pan-${start}-${end}`,
        type: 'PAN',
        value: raw,
        start,
        end,
        confidence,
        detectionMethod: 'rule_based',
        metadata: {
          category: 'government_id',
          panTaxpayerStatus: taxpayerStatus ?? 'Unknown Status',
          validationDetails: isValidStatus
            ? `Verified PAN pattern (Status: ${taxpayerStatus})`
            : 'Standard PAN alphanumeric pattern',
        },
      });
    }

    return results;
  }
}
