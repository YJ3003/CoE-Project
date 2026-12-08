import { NerModelProvider, RawNerEntity } from '../types';

// Common English words, adjectives, participles, and roles to reject from PERSON
const COMMON_NON_PERSON_WORDS = new Set([
  'The', 'This', 'That', 'These', 'Those', 'There', 'Here', 'Where', 'When', 'Why',
  'How', 'What', 'Who', 'Which', 'Please', 'Kindly', 'Thank', 'Thanks', 'Hello',
  'Dear', 'Good', 'Morning', 'Evening', 'Today', 'Tomorrow', 'Yesterday', 'Before',
  'After', 'During', 'Under', 'Above', 'Between', 'Among', 'Through', 'Without',
  'Within', 'Because', 'Although', 'However', 'Therefore', 'Furthermore', 'Moreover',
  'Sorry', 'Fine', 'Great', 'Happy', 'Sure', 'Ready', 'Looking', 'Writing', 'Working',
  'Trying', 'Calling', 'Asking', 'Currently', 'Back', 'Later', 'Now', 'Available',
  'Unable', 'Interested', 'Indian', 'American', 'Software', 'Senior', 'Junior',
  'Student', 'Engineer', 'Doctor', 'Manager', 'Developer', 'Support', 'Sales',
  'Admin', 'Service', 'Team', 'Urgent', 'Important', 'Confidential', 'Test', 'Demo',
  'Sample', 'Example', 'Draft', 'Final', 'True', 'False', 'Null', 'Undefined',
  'Error', 'Bug', 'Issue', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday',
  'Saturday', 'Sunday', 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]);

const NON_LOCATION_WORDS = new Set([
  ...COMMON_NON_PERSON_WORDS,
  'English', 'Hindi', 'Spanish', 'French', 'German', 'Japanese', 'Chinese',
  'Home', 'Work', 'Office', 'School', 'College', 'Hospital', 'Town', 'City',
]);

const LOWERCASE_NAME_STOPWORDS = new Set([
  'and', 'or', 'but', 'from', 'in', 'at', 'for', 'with', 'by', 'to', 'of', 'on',
  'my', 'your', 'our', 'i', 'me', 'please', 'can', 'could', 'would', 'should',
  'what', 'how', 'where', 'when', 'who', 'is', 'am', 'are', 'was', 'were',
  'the', 'a', 'an', 'here', 'there', 'today', 'now', 'currently', 'working',
]);

// Institutional keywords for ORGANIZATION extraction
const ORG_PATTERNS = [
  /\b([A-Z][A-Za-z0-9.'&]+(?:\s+[A-Z][A-Za-z0-9.'&]+)*\s+(?:College(?:\s+of\s+[A-Z][a-zA-Z]+)+|University|Institute(?:\s+of\s+[A-Z][a-zA-Z]+)*|Hospital|Foundation|Laboratories|Labs|Technologies|Tech|Solutions|Systems|Enterprises|Associates|Diagnostics|Clinic|Medical\s+Center|Bank|Corporation|Corp\.?|Pvt\.?\s+Ltd\.?|Ltd\.?|Limited|Inc\.?|LLP|PLC|GmbH))\b/g,
  /\b(RV\s+College\s+of\s+Engineering)\b/gi,
  /\b(IIT\s+[A-Z][a-z]+|NIT\s+[A-Z][a-z]+|AIIMS(?:\s+[A-Z][a-z]+)?|IIM\s+[A-Z][a-z]+)\b/g,
];

// Major locations (Indian metros, states, tourist hubs, and global cities/countries)
const KNOWN_LOCATIONS = new Set([
  'bengaluru', 'bangalore', 'mumbai', 'delhi', 'new delhi', 'hyderabad', 'chennai',
  'kolkata', 'pune', 'ahmedabad', 'jaipur', 'gurugram', 'gurgaon', 'noida',
  'greater noida', 'faridabad', 'ghaziabad', 'thane', 'navi mumbai', 'mysuru', 'mysore',
  'kochi', 'cochin', 'coimbatore', 'indore', 'bhopal', 'lucknow', 'chandigarh',
  'surat', 'nagpur', 'visakhapatnam', 'vizag', 'patna', 'bhubaneswar',
  'thiruvananthapuram', 'trivandrum', 'mangalore', 'mangaluru', 'vadodara', 'goa',
  'shimla', 'manali', 'udaipur', 'jodhpur', 'varanasi', 'agra', 'amritsar',
  'dehradun', 'guwahati', 'ranchi', 'raipur', 'madurai', 'nashik', 'rajkot',
  'kanpur', 'pondicherry', 'puducherry', 'ooty', 'coorg', 'kodagu', 'ladakh', 'leh',
  'srinagar', 'rishikesh', 'haridwar', 'tirupati', 'vijayawada',
  'karnataka', 'maharashtra', 'tamil nadu', 'telangana', 'kerala', 'gujarat',
  'rajasthan', 'uttar pradesh', 'madhya pradesh', 'west bengal', 'punjab',
  'haryana', 'bihar', 'odisha', 'assam', 'india',
  'london', 'new york', 'san francisco', 'california', 'singapore', 'tokyo',
  'berlin', 'paris', 'toronto', 'vancouver', 'seattle', 'boston', 'chicago',
  'los angeles', 'austin', 'miami', 'dallas', 'houston', 'sydney', 'melbourne',
  'amsterdam', 'zurich', 'geneva', 'frankfurt', 'munich', 'seoul', 'beijing',
  'shanghai', 'hong kong', 'bangkok', 'kuala lumpur', 'dublin', 'dubai',
  'abu dhabi', 'doha', 'riyadh', 'cairo', 'cape town', 'rome', 'milan',
  'madrid', 'barcelona', 'lisbon', 'vienna', 'prague', 'united states',
  'united kingdom', 'canada', 'germany', 'france', 'japan', 'australia',
  'spain', 'italy', 'switzerland', 'netherlands', 'sweden', 'norway', 'ireland',
  'new zealand', 'south korea', 'thailand', 'indonesia', 'vietnam', 'uae', 'usa',
]);

const KNOWN_LOCATIONS_SORTED = Array.from(KNOWN_LOCATIONS).sort((a, b) => b.length - a.length);
const KNOWN_LOCATION_REGEX = new RegExp(
  `\\b(${KNOWN_LOCATIONS_SORTED.map((l) => l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')).join('|')})\\b`,
  'gi'
);

const CONTEXTUAL_LOCATION_REGEX = /\b(?:weather(?:\s+like)?\s+(?:in|at|for)|forecast\s+(?:in|for)|temperature\s+(?:in|at)|aqi\s+(?:in|at)|traffic\s+(?:in|at)|time\s+in|hotels?\s+(?:in|near)|restaurants?\s+(?:in|near)|cafes?\s+(?:in|near)|flights?\s+(?:to|from)|trains?\s+(?:to|from)|directions?\s+to|route\s+to|how\s+far\s+is|distance\s+(?:to|from)|live\s+in|reside\s+in|staying\s+in|based\s+in|located\s+in)\s+([A-Z][a-z]{2,20}(?:\s+[A-Z][a-z]{2,20}){0,2})\b/g;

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
    const addPerson = (personName: string, start: number, clue: string) => {
      const end = start + personName.length;
      if (results.some((r) => Math.max(r.start, start) < Math.min(r.end, end))) return;
      results.push({
        type: 'PERSON',
        value: personName,
        start,
        end,
        confidence: 0.95,
        metadata: { category: 'personal', contextClue: clue, detectionMethod: 'rule' },
      });
    };

    // Pattern 1: Capitalized contextual introductions ("My name is X Y", "I am X Y", "I'm X Y", "Name: X Y", "Dr. X")
    const introRegex = /\b(?:(?:[Mm]y\s+name\s+is|[Tt]his\s+is|[Cc]all\s+me|[Cc]ontact|[Dd]r\.|[Mm]r\.|[Mm]s\.|[Mm]rs\.|(?:[Ff]ull\s+)?[Nn]ame\s*:|[Pp]atient(?:\s+[Nn]ame)?\s*:|[Aa]pplicant(?:\s+[Nn]ame)?\s*:|[Ee]mployee(?:\s+[Nn]ame)?\s*:)\s+|[Ii](?:'m|\s+am)\s+)([A-Z][a-z]{1,20}(?:\s+[A-Z][a-z]{1,20}){0,3})\b/g;
    for (const match of text.matchAll(introRegex)) {
      if (match.index === undefined) continue;
      const fullMatch = match[0];
      const personName = match[1].trim();
      const start = match.index + (fullMatch.length - personName.length);

      const words = personName.split(/\s+/);
      if (words.some((w) => COMMON_NON_PERSON_WORDS.has(w) || KNOWN_LOCATIONS.has(w.toLowerCase()))) continue;

      addPerson(personName, start, 'name_intro');
    }

    // Pattern 2: Lowercase explicit "my name is <first> [<last>]" (strictly 1-2 non-stopword tokens)
    const lowerIntroRegex = /\bmy\s+name\s+is\s+([a-z]{2,20}(?:\s+[a-z]{2,20})?)\b/g;
    for (const match of text.matchAll(lowerIntroRegex)) {
      if (match.index === undefined) continue;
      const fullMatch = match[0];
      const rawSpan = match[1].trim();
      const tokens = rawSpan.split(/\s+/);
      const keptTokens: string[] = [];
      for (const tok of tokens) {
        if (LOWERCASE_NAME_STOPWORDS.has(tok) || KNOWN_LOCATIONS.has(tok)) break;
        keptTokens.push(tok);
      }
      if (keptTokens.length === 0) continue;
      const personName = keptTokens.join(' ');
      const start = match.index + (fullMatch.length - rawSpan.length);
      addPerson(personName, start, 'name_intro_lowercase');
    }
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
    const addLocation = (candidate: string, start: number, confidence: number) => {
      const end = start + candidate.length;
      const overlapsExisting = results.some(
        (r) =>
          (r.type === 'ORGANIZATION' || r.type === 'PERSON' || r.type === 'LOCATION') &&
          Math.max(r.start, start) < Math.min(r.end, end)
      );
      if (!overlapsExisting) {
        results.push({
          type: 'LOCATION',
          value: candidate,
          start,
          end,
          confidence,
          metadata: { category: 'location', detectionMethod: 'rule' },
        });
      }
    };

    // 1. Known cities, states, and countries (case-insensitive, longest match first)
    for (const match of text.matchAll(KNOWN_LOCATION_REGEX)) {
      if (match.index === undefined) continue;
      const candidate = match[1];
      addLocation(candidate, match.index, 0.95);
    }

    // 2. Contextual fallback for capitalized local/smaller places (e.g. "weather in Koramangala")
    for (const match of text.matchAll(CONTEXTUAL_LOCATION_REGEX)) {
      if (match.index === undefined) continue;
      const candidate = match[1].trim();
      const words = candidate.split(/\s+/);
      if (words.some((w) => NON_LOCATION_WORDS.has(w))) continue;
      const start = match.index + match[0].lastIndexOf(candidate);
      addLocation(candidate, start, 0.88);
    }
  }
}
