export type QuasiIdentifierKind =
  | 'LOCATION'
  | 'ADDRESS'
  | 'ORGANIZATION'
  | 'JOB_ROLE'
  | 'AGE'
  | 'DATE_OF_BIRTH'
  | 'PINCODE'
  | 'GENDER'
  | 'RARE_ATTRIBUTE';

export interface QuasiIdentifier {
  kind: QuasiIdentifierKind;
  value: string;
  start: number;
  end: number;
  source: 'entity' | 'pattern';
}

export type ReidentificationLevel = 'none' | 'low' | 'medium' | 'high';

export interface ReidentificationSuggestion {
  kind: QuasiIdentifierKind;
  value: string;
  start: number;
  end: number;
  reason: string;
}

export interface ReidentificationResult {
  level: ReidentificationLevel;
  score: number;
  label: string;
  contributing: QuasiIdentifier[];
  explanation: string;
  suggestion: ReidentificationSuggestion | null;
  directIdentifierPresent: boolean;
}
