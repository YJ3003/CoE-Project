import { NerModelProvider, RawNerEntity } from '../types';

// Common English words capitalized at start of sentences to reject from PERSON
const COMMON_NON_PERSON_WORDS = new Set([
  'The', 'This', 'That', 'These', 'Those', 'There', 'Here', 'Where', 'When', 'Why',
  'How', 'What', 'Who', 'Which', 'Please', 'Kindly', 'Thank', 'Thanks', 'Hello',
  'Dear', 'Good', 'Morning', 'Evening', 'Today', 'Tomorrow', 'Yesterday', 'Before',
  'After', 'During', 'Under', 'Above', 'Between', 'Among', 'Through', 'Without',
  'Within', 'Because', 'Although', 'However', 'Therefore', 'Furthermore', 'Moreover'
]);

// Institutional keywords for ORGANIZATION extraction
const ORG_PATTERNS = [
  /\b([A-Z][A-Za-z0-9.'&]+(?:\s+[A-Z][A-Za-z0-9.'&]+)*\s+(?:College(?:\s+of\s+[A-Z][a-zA-Z]+)+|University|Institute(?:\s+of\s+[A-Z][a-zA-Z]+)*|Hospital|Foundation|Laboratories|Technologies|Tech|Solutions|Corporation|Corp\.?|Ltd\.?|Limited|Inc\.?))\b/g,
  /\b(RV\s+College\s+of\s+Engineering|IIT\s+[A-Z][a-z]+|NIT\s+[A-Z][a-z]+|AIIMS(?:\s+[A-Z][a-z]+)?|IIM\s+[A-Z][a-z]+)\b/gi,
];

// Major locations (Indian metros and global capitals/regions)
const KNOWN_LOCATIONS = new Set([
  'bengaluru', 'bangalore', 'mumbai', 'delhi', 'new delhi', 'hyderabad', 'chennai',
  'kolkata', 'pune', 'ahmedabad', 'jaipur', 'gurugram', 'gurgaon', 'noida', 'karnataka',
  'maharashtra', 'tamil nadu', 'telangana', 'kerala', 'india', 'london', 'new york',
  'san francisco', 'california', 'singapore', 'tokyo', 'berlin', 'paris', 'toronto'
]);

export class FastLocalProvider implements NerModelProvider {
  readonly id = 'provider-fast-local-ner';
  readonly name = 'Fast Local Contextual NER Provider';

  isReady(): boolean {
    return true;
  }

  async extractEntities(text: string): Promise<RawNerEntity[]> {
    const results: RawNerEntity[] = [];
    if (!text || text.trim().length === 0) return results;

    // 1. Extract PERSON entities
    this.extractPersons(text, results);

    // 2. Extract ORGANIZATION entities
    this.extractOrganizations(text, results);

    // 3. Extract LOCATION entities
    this.extractLocations(text, results);

    return results;
  }

  private extractPersons(text: string, results: RawNerEntity[]): void {
    // Pattern 1: Strong contextual introductions ("My name is X Y", "I am X Y", "this is X Y", "call me X Y", "Dr. X")
    const introRegex = /\b(?:(?:[Mm]y\s+name\s+is|[Tt]his\s+is|[Cc]all\s+me|[Cc]ontact|[Dd]r\.|[Mm]r\.|[Mm]s\.|[Mm]rs\.)\s+|[Ii]\s+am\s+)([A-Z][a-z]{1,20}(?:\s+[A-Z][a-z]{1,20}){0,3})\b/g;
    for (const match of text.matchAll(introRegex)) {
      if (match.index === undefined) continue;
      const fullMatch = match[0];
      const personName = match[1].trim();
      const start = match.index + (fullMatch.length - personName.length);
      const end = start + personName.length;

      const words = personName.split(/\s+/);
      if (words.some(w => COMMON_NON_PERSON_WORDS.has(w) || KNOWN_LOCATIONS.has(w.toLowerCase()))) continue;

      results.push({
        type: 'PERSON',
        value: personName,
        start,
        end,
        confidence: 0.95,
        metadata: { category: 'personal', contextClue: 'name_intro', detectionMethod: 'rule' }
      });
    }

    // Pattern 2 (Generic two-word capitalized heuristic) is intentionally DISABLED
    // to prevent false-positive hallucinations on phrases like "Beethoven Fifth", "Prestige Lakeside", etc.
  }

  private extractOrganizations(text: string, results: RawNerEntity[]): void {
    for (const pattern of ORG_PATTERNS) {
      for (const match of text.matchAll(pattern)) {
        if (match.index === undefined) continue;
        const val = match[1].trim();
        const start = match.index;
        const end = start + val.length;

        results.push({
          type: 'ORGANIZATION',
          value: val,
          start,
          end,
          confidence: 0.94,
          metadata: { category: 'organization', detectionMethod: 'rule' }
        });
      }
    }
  }

  private extractLocations(text: string, results: RawNerEntity[]): void {
    // Matches location names bounded by word boundaries
    const locRegex = /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\b/g;
    for (const match of text.matchAll(locRegex)) {
      if (match.index === undefined) continue;
      const candidate = match[1].trim();
      const lower = candidate.toLowerCase();

      if (KNOWN_LOCATIONS.has(lower)) {
        const start = match.index;
        const end = start + candidate.length;

        // Skip if this span is part of an address or organization
        const isPartOfOrg = results.some(r => r.type === 'ORGANIZATION' && start >= r.start && end <= r.end);
        if (!isPartOfOrg) {
          results.push({
            type: 'LOCATION',
            value: candidate,
            start,
            end,
            confidence: 0.95,
            metadata: { category: 'location', detectionMethod: 'rule' }
          });
        }
      }
    }
  }
}
