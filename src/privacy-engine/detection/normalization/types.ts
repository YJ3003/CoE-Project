export interface NormalizedText {
  text: string;
  /** map[i] = original start index (inclusive) of normalized character i */
  map: number[];
  /** endMap[i] = original end index (exclusive) of normalized character i */
  endMap: number[];
  notes: string[];
}

export interface NormalizationOptions {
  /** Skip spelled-out digit word conversion (automatically skipped above 20,000 chars) */
  skipSpelledOutDigits?: boolean;
  /** Maximum input length for spelled-out digit pass (default 20,000) */
  maxSpelledOutLength?: number;
}
