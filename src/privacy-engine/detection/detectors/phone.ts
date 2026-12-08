import { Detector, DetectedEntity } from '../../types';

// Matches international, Indian, and North American phone number patterns
const PHONE_PATTERN = /(?:(?:\+|00)\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)?\d{3,4}[\s.-]?\d{3,4}(?:[\s.-]?\d{1,4})?/g;

export class PhoneDetector implements Detector {
  readonly id = 'detector-phone';
  readonly name = 'Phone Number Detector';
  readonly supportedType = 'PHONE';
  readonly description = 'Detects international, Indian mobile, and domestic formatted phone numbers';
  readonly version = '1.0.0';

  detect(text: string): DetectedEntity[] {
    const results: DetectedEntity[] = [];
    if (!text || text.length < 7) {
      return results;
    }

    const matches = text.matchAll(PHONE_PATTERN);

    for (const match of matches) {
      if (match.index === undefined) continue;

      let raw = match[0].trim();
      let start = match.index;

      // Adjust start index if trimmed leading whitespace
      const leadingSpace = match[0].indexOf(raw);
      if (leadingSpace > 0) {
        start += leadingSpace;
      }

      // Trim trailing punctuation like commas, periods, colons
      while (raw.length > 0 && /[.,;:!?)\]>'"\\]$/.test(raw)) {
        raw = raw.slice(0, -1);
      }
      // Trim leading punctuation like colons, commas
      while (raw.length > 0 && /^[:,;]/.test(raw)) {
        raw = raw.slice(1).trim();
        start++;
      }

      const end = start + raw.length;

      // Filter out non-phone numbers
      if (!this.isValidPhoneCandidate(raw, text, start, end)) {
        continue;
      }

      const digitsOnly = raw.replace(/\D/g, '');
      const isIndianMobile = this.isIndianMobileNumber(raw, digitsOnly);
      const hasIntlPrefix = raw.startsWith('+') || raw.startsWith('00');

      let confidence = 0.90;
      if (hasIntlPrefix || isIndianMobile) {
        confidence = 0.96;
      }

      results.push({
        id: `phone-${start}-${end}`,
        type: 'PHONE',
        value: raw,
        start,
        end,
        confidence,
        detectionMethod: 'rule_based',
        metadata: {
          category: 'contact',
          validationDetails: isIndianMobile
            ? 'Indian mobile number format'
            : hasIntlPrefix
            ? 'International E.164 format'
            : 'Standard telephone format',
        },
      });
    }

    return results;
  }

  private isValidPhoneCandidate(raw: string, fullText: string, start: number, end: number): boolean {
    const digitsOnly = raw.replace(/\D/g, '');
    const digitCount = digitsOnly.length;

    // Minimum 10 digits for unbracketed numbers, or 7-15 digits
    if (digitCount < 10 || digitCount > 15) {
      return false;
    }

    // Exclude all-identical digits (e.g. 0000000000, 9999999999)
    if (/^(\d)\1+$/.test(digitsOnly)) {
      return false;
    }

    // Exclude sequential digits (e.g., 1234567890)
    if (digitsOnly === '1234567890' || digitsOnly === '0123456789') {
      return false;
    }

    // Check surrounding text for date-like context: YYYY-MM-DD or DD-MM-YYYY
    const prefix = fullText.slice(Math.max(0, start - 5), start);
    const suffix = fullText.slice(end, Math.min(fullText.length, end + 5));

    if (/\d$/.test(prefix) || /^\d/.test(suffix)) {
      // Part of a larger number sequence
      return false;
    }

    // Exclude 12-digit Aadhaar-like numbers (4-4-4 format or bare 12 digits without +/00 or 91[6-9] prefix)
    if (digitCount === 12 && !raw.startsWith('+') && !raw.startsWith('00')) {
      if (/^\d{4}[\s-]\d{4}[\s-]\d{4}$/.test(raw)) {
        return false;
      }
      if (!/^91[6-9]\d{9}$/.test(digitsOnly)) {
        return false;
      }
    }

    // Exclude numbers explicitly introduced as Aadhaar / UIDAI
    const widerPrefix = fullText.slice(Math.max(0, start - 30), start);
    if (/\b(?:aadhaar|aadhar|uidai)\b/i.test(widerPrefix)) {
      return false;
    }

    // Exclude date patterns (e.g. 2026-10-15 or 15-10-2026)
    if (/^\d{4}[-/.]\d{2}[-/.]\d{2}$/.test(raw) || /^\d{2}[-/.]\d{2}[-/.]\d{4}$/.test(raw)) {
      return false;
    }

    // Exclude IP address-like strings (e.g. 192.168.1.1)
    if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(raw)) {
      return false;
    }

    // Exclude simple mathematical subtraction equations like "100 - 50 = 50"
    if (fullText.includes('=') && (raw.includes('-') || raw.includes('+'))) {
      const lineStart = fullText.lastIndexOf('\n', start);
      const lineEnd = fullText.indexOf('\n', end);
      const line = fullText.slice(lineStart === -1 ? 0 : lineStart, lineEnd === -1 ? fullText.length : lineEnd);
      if (/=\s*\d+/.test(line)) {
        return false;
      }
    }

    return true;
  }

  private isIndianMobileNumber(raw: string, digitsOnly: string): boolean {
    // 10 digits starting with 6, 7, 8, or 9
    if (digitsOnly.length === 10 && /^[6-9]\d{9}$/.test(digitsOnly)) {
      return true;
    }
    // +91 followed by 10 digits starting with 6, 7, 8, or 9
    if (digitsOnly.length === 12 && digitsOnly.startsWith('91') && /^[6-9]/.test(digitsOnly.slice(2))) {
      return true;
    }
    // 0 prefix followed by 10 digits starting with 6-9
    if (digitsOnly.length === 11 && digitsOnly.startsWith('0') && /^[6-9]/.test(digitsOnly.slice(1))) {
      return true;
    }
    return false;
  }
}
