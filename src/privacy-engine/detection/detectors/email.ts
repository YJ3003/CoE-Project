import { Detector, DetectedEntity } from '../../types';

// RFC 5322 simplified pattern with word boundaries and valid TLD constraints
const EMAIL_REGEX = /[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+/g;

export class EmailDetector implements Detector {
  readonly id = 'detector-email';
  readonly name = 'Email Address Detector';
  readonly supportedType = 'EMAIL';
  readonly description = 'Detects RFC-compliant email addresses with TLD validation and punctuation trimming';
  readonly version = '1.0.0';

  detect(text: string): DetectedEntity[] {
    const results: DetectedEntity[] = [];
    if (!text || !text.includes('@')) {
      return results;
    }

    const matches = text.matchAll(EMAIL_REGEX);

    for (const match of matches) {
      if (match.index === undefined) continue;

      let raw = match[0];
      let start = match.index;

      // Clean trailing punctuation commonly attached in natural text
      while (raw.length > 0 && /[.,;:!?)\]>'"\\]$/.test(raw)) {
        raw = raw.slice(0, -1);
      }
      // Clean leading angle brackets or quotes if captured
      while (raw.length > 0 && /^[<('"/\\]/.test(raw)) {
        raw = raw.slice(1);
        start++;
      }

      const end = start + raw.length;

      // Validation checks
      const parts = raw.split('@');
      if (parts.length !== 2) continue;

      const [local, domain] = parts;
      if (!local || !domain) continue;

      // Reject consecutive dots in local part or domain
      if (local.includes('..') || domain.includes('..')) continue;

      // Domain must contain at least one dot with valid TLD (2+ alphabetic chars)
      const domainParts = domain.split('.');
      const tld = domainParts[domainParts.length - 1];
      if (!tld || tld.length < 2 || !/^[a-zA-Z]+$/.test(tld)) {
        continue;
      }

      results.push({
        id: `email-${start}-${end}`,
        type: 'EMAIL',
        value: raw,
        start,
        end,
        confidence: 0.98,
        detectionMethod: 'regex',
        metadata: {
          category: 'contact',
          validationDetails: `Valid domain: ${domain}`,
        },
      });
    }

    return results;
  }
}
