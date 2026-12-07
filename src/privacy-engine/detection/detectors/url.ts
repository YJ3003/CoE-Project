import { Detector, DetectedEntity } from '../../types';

// Regex for URLs with http/https/ftp protocol or www prefix
const URL_REGEX = /\b(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>"'{}|\\^`[\]]+/gi;

const SENSITIVE_PARAM_PATTERN = /(?:token|api[_-]?key|auth|secret|password|access[_-]?token|bearer|session[_-]?id|private[_-]?key)=([^&\s]+)/i;

export class UrlDetector implements Detector {
  readonly id = 'detector-url';
  readonly name = 'URL & Web Link Detector';
  readonly supportedType = 'URL';
  readonly description = 'Detects web URLs and identifies embedded sensitive authentication tokens or credentials';
  readonly version = '1.0.0';

  detect(text: string): DetectedEntity[] {
    const results: DetectedEntity[] = [];
    if (!text || text.length < 5) {
      return results;
    }

    const matches = text.matchAll(URL_REGEX);

    for (const match of matches) {
      if (match.index === undefined) continue;

      let raw = match[0];
      let start = match.index;

      // Clean trailing punctuation frequently attached in sentences
      while (raw.length > 0 && /[.,;:!?)\]>'"\\]$/.test(raw)) {
        raw = raw.slice(0, -1);
      }

      if (raw.length < 6) continue;

      const end = start + raw.length;

      // Check for sensitive query parameters or auth tokens
      const hasSensitiveParam = SENSITIVE_PARAM_PATTERN.test(raw);
      const confidence = hasSensitiveParam ? 0.99 : 0.92;

      results.push({
        id: `url-${start}-${end}`,
        type: 'URL',
        value: raw,
        start,
        end,
        confidence,
        detectionMethod: 'regex',
        metadata: {
          category: 'digital_identifier',
          isSensitiveUrl: hasSensitiveParam,
          validationDetails: hasSensitiveParam
            ? 'Warning: URL contains potential sensitive authentication tokens or credentials'
            : 'Standard web link',
        },
      });
    }

    return results;
  }
}
