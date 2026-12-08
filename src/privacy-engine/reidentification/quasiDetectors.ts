import { DetectedEntity } from '../types/entity';
import { QuasiIdentifier, QuasiIdentifierKind } from './types';

export const JOB_ROLES: readonly string[] = [
  'software engineer',
  'senior software engineer',
  'staff software engineer',
  'principal engineer',
  'backend engineer',
  'frontend engineer',
  'full stack developer',
  'fullstack developer',
  'web developer',
  'mobile developer',
  'devops engineer',
  'site reliability engineer',
  'cloud architect',
  'solutions architect',
  'data scientist',
  'data analyst',
  'data engineer',
  'machine learning engineer',
  'ai engineer',
  'qa engineer',
  'test engineer',
  'security analyst',
  'cybersecurity analyst',
  'product manager',
  'project manager',
  'program manager',
  'engineering manager',
  'hr manager',
  'marketing manager',
  'sales executive',
  'business analyst',
  'financial analyst',
  'investment banker',
  'chartered accountant',
  'accountant',
  'auditor',
  'tax consultant',
  'management consultant',
  'consultant',
  'doctor',
  'physician',
  'surgeon',
  'dentist',
  'pharmacist',
  'nurse',
  'therapist',
  'psychologist',
  'cardiologist',
  'dermatologist',
  'pediatrician',
  'lawyer',
  'advocate',
  'attorney',
  'paralegal',
  'judge',
  'teacher',
  'professor',
  'assistant professor',
  'lecturer',
  'researcher',
  'scientist',
  'architect',
  'civil engineer',
  'mechanical engineer',
  'electrical engineer',
  'ux designer',
  'ui designer',
  'graphic designer',
  'journalist',
  'editor',
  'pilot',
  'chef',
  'police officer',
  'ias officer',
  'ips officer',
  'banker',
  'recruiter',
  'technician',
  'electrician',
  'mechanic',
  'manager',
  'director',
  'founder',
  'co-founder',
  'ceo',
  'cto',
  'cfo',
  'intern',
];

const JOB_ROLE_SORTED = [...JOB_ROLES].sort((a, b) => b.length - a.length);
const JOB_ROLE_REGEX = new RegExp(
  `\\b(${JOB_ROLE_SORTED.map((r) => r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')).join('|')})\\b`,
  'gi'
);
const CASE_SENSITIVE_ROLE_REGEX = /\b(CA)\b/g;

const PINCODE_CONTEXT_REGEX =
  /\b(?:pincode|pin\s*code|pin\s*:|postal(?:\s+code)?|zip(?:\s+code)?|address|sector|block|road|street|nagar|layout|bengaluru|bangalore|mumbai|delhi|new\s+delhi|chennai|hyderabad|pune|kolkata|mysuru|mysore|jaipur|kochi|ahmedabad|india)\b/i;

function overlapsAny(
  start: number,
  end: number,
  spans: ReadonlyArray<{ start: number; end: number }>
): boolean {
  return spans.some((s) => Math.max(s.start, start) < Math.min(s.end, end));
}

/**
 * Pure regex/keyword detectors for quasi-identifiers that NER does not provide.
 * Returned spans are guaranteed to have exact UTF-16 offsets and not overlap existing entities.
 */
export function detectQuasiIdentifiers(
  text: string,
  existingEntities: ReadonlyArray<DetectedEntity> = []
): QuasiIdentifier[] {
  if (!text || text.length === 0) return [];

  const entitySpans = existingEntities.map((e) => ({ start: e.start, end: e.end }));
  const found: QuasiIdentifier[] = [];

  const tryAdd = (kind: QuasiIdentifierKind, value: string, start: number) => {
    const end = start + value.length;
    if (start < 0 || end > text.length || value.length === 0) return;
    if (text.slice(start, end) !== value) return;
    if (overlapsAny(start, end, entitySpans)) return;
    if (overlapsAny(start, end, found)) return;
    found.push({ kind, value, start, end, source: 'pattern' });
  };

  // 1. DATE_OF_BIRTH (run before AGE/PINCODE so dates are not split)
  const dobPatterns: RegExp[] = [
    /\b(?:born\s+on|date\s+of\s+birth\s*:?|dob\s*:?|birthday\s*(?:is|:)?)\s*(\d{1,2}\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{4})\b/gi,
    /\b(?:born\s+on|born|date\s+of\s+birth\s*:?|dob\s*:?|birthday\s*(?:is|:)?)\s*(\d{1,4}[/-]\d{1,2}[/-]\d{2,4})\b/gi,
    /\b(born\s+in\s+(?:19\d{2}|20[0-2]\d))\b/gi,
  ];
  for (const pattern of dobPatterns) {
    for (const match of text.matchAll(pattern)) {
      if (match.index === undefined) continue;
      const val = match[1] ?? match[0];
      const offset = match[0].indexOf(val);
      tryAdd('DATE_OF_BIRTH', val, match.index + (offset >= 0 ? offset : 0));
    }
  }

  // 2. AGE (English + Hinglish)
  const agePatterns: Array<{ regex: RegExp; group: number }> = [
    { regex: /\b(\d{1,3})\s*[-]?\s*(?:years?\s+old|yrs?\s+old|year-old|yr-old)\b/gi, group: 0 },
    { regex: /\b(?:i\s+am|i'm|aged?|age\s*:?)\s+(\d{1,3})(?!%)(?:\s*(?:years?|yrs?))?\b/gi, group: 1 },
    { regex: /\b(?:meri\s+)?umar\s+(\d{1,3})\s*(?:saal)?(?:\s+hai)?\b/gi, group: 1 },
    { regex: /\b(\d{1,3})\s+saal\s+(?:ka|ki|ke|old)\b/gi, group: 0 },
  ];
  for (const { regex, group } of agePatterns) {
    for (const match of text.matchAll(regex)) {
      if (match.index === undefined) continue;
      const numStr = match[1];
      const ageNum = Number(numStr);
      if (!Number.isInteger(ageNum) || ageNum < 1 || ageNum > 120) continue;

      const val = group === 0 ? match[0] : numStr;
      const offset = group === 0 ? 0 : match[0].indexOf(val);
      tryAdd('AGE', val, match.index + (offset >= 0 ? offset : 0));
    }
  }

  // 3. PINCODE (Indian 6-digit pincode only near address/city/pincode cues)
  const pincodeRegex = /\b([1-9]\d{5})\b/g;
  for (const match of text.matchAll(pincodeRegex)) {
    if (match.index === undefined) continue;
    const val = match[1];
    const start = match.index;
    const end = start + val.length;
    const windowStart = Math.max(0, start - 50);
    const windowEnd = Math.min(text.length, end + 50);
    const contextWindow = text.slice(windowStart, windowEnd);
    if (PINCODE_CONTEXT_REGEX.test(contextWindow)) {
      tryAdd('PINCODE', val, start);
    }
  }

  // 4. JOB_ROLE
  for (const match of text.matchAll(JOB_ROLE_REGEX)) {
    if (match.index === undefined) continue;
    tryAdd('JOB_ROLE', match[1], match.index);
  }
  for (const match of text.matchAll(CASE_SENSITIVE_ROLE_REGEX)) {
    if (match.index === undefined) continue;
    tryAdd('JOB_ROLE', match[1], match.index);
  }

  // 5. GENDER (explicit framing or unambiguous demographic terms)
  const genderPatterns: RegExp[] = [
    /\b(?:i\s+am\s+a|i'm\s+a|as\s+a|gender\s*:|sex\s*:)\s*(woman|man|female|male|non-binary|transgender|lady|gentleman)\b/gi,
    /\b(?:\d{1,3}[- ]years?[- ]old|\d{1,3}-year-old|aged\s+\d{1,3})\s+(woman|man|female|male|girl|boy|lady|gentleman)\b/gi,
    /\b(woman|female|male|non-binary|transgender)\b/gi,
  ];
  for (const pattern of genderPatterns) {
    for (const match of text.matchAll(pattern)) {
      if (match.index === undefined) continue;
      const val = match[1];
      const offset = match[0].lastIndexOf(val);
      tryAdd('GENDER', val, match.index + (offset >= 0 ? offset : 0));
    }
  }

  return found.sort((a, b) => a.start - b.start);
}
