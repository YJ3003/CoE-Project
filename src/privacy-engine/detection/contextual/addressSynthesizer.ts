import { RawNerEntity } from './types';

// Road, street, layout, block, and stage suffixes found in Indian and international addresses
const ROAD_SUFFIXES = [
  'Road', 'Rd\\.?', 'Street', 'St\\.?', 'Avenue', 'Ave\\.?', 'Marg', 'Lane', 'Ln\\.?',
  'Cross', 'Main', 'Nagar', 'Layout', 'Colony', 'Sector(?:\\s*\\d+)?', 'Phase(?:\\s*\\d+)?', 'Block(?:\\s*\\d+)?', 'Bhavan',
  'Drive', 'Dr\\.?', 'Boulevard', 'Blvd\\.?', 'Way', 'Chowk', 'Salai', 'Path',
  'Stage(?:\\s*\\d+)?', 'Circle', 'Highway', 'Ring\\s+Road', 'Feet\\s+Road'
].join('|');

const PREMISE_INDICATORS = '(?:Flat|Plot|House|Door|#|No\\.?|Apartment|Apt\\.?|Suite|Unit)\\s*(?:No\\.?\\s*)?[0-9A-Za-z]+(?:[/-][0-9A-Za-z]+)?';
const NUMBER_PREFIX = `(?:(?:${PREMISE_INDICATORS}|\\d+(?:st|nd|rd|th)?[A-Za-z]?(?:[/-][0-9A-Za-z]+)?)[,\\s]+)`;

const ADDRESS_PATTERNS = [
  // 1. Structured premise / number + road name + road suffix + optional layout extension
  new RegExp(
    `\\b(${NUMBER_PREFIX}[A-Z][a-zA-Z0-9.'\\s]{1,40}?\\s+(?:${ROAD_SUFFIXES})(?:\\s*,(?:\\s*[A-Z][a-zA-Z0-9.'\\s]{1,30}?(?:Phase\\s*\\d+|Stage\\s*\\d+|Block\\s*\\d+)))?)\\b`,
    'gi'
  ),

  // 2. Cross and Main street layout (e.g. "7th Cross, 4th Main, Indiranagar", "12th Main Road, HAL 2nd Stage", "100 Feet Road, Indiranagar")
  /\b((?:\d+(?:st|nd|rd|th)?\s+Cross(?:(?:\s+Road)?(?:,|\s+and)\s+\d+(?:st|nd|rd|th)?\s+Main(?:(?:\s+Road)?(?:,\s+[A-Za-z0-9\s]+)?)?)?|\d+(?:st|nd|rd|th)?\s+Main\s+Road(?:,\s+[A-Za-z0-9\s]+)?|\d+\s+Feet\s+Road(?:,\s+[A-Za-z0-9\s]+)?))\b/gi,

  // 3. Indian block / sector layout (e.g. "Koramangala 4th Block")
  /\b([A-Z][a-zA-Z0-9\s]{2,25}?\s+\d+(?:st|nd|rd|th)?\s+Block)\b/g,

  // 4. Locality + Compass Direction preceded by address context (e.g. "apartment in Bandra West")
  /(?:apartment in|living in|reside in|stays in|flat in|house in)\s+([A-Z][a-zA-Z]{2,15}\s+(?:East|West|North|South))\b/gi,

  // 5. Gated apartments & residential projects preceded by address cues (e.g. "Prestige Shantiniketan, Whitefield", "Sobha Dream Acres, Panathur")
  /(?:reside at|deliver groceries to|stays at|living at|apartment at|flat at)\s+([A-Z][a-zA-Z0-9\s]{2,30}?(?:Shantiniketan|Lakeside|Acres|Habitat|Meadows|Enclave|Heights|Towers|Apartments?|Residency)(?:,\s+[A-Z][a-zA-Z0-9\s]{2,20})?)\b/gi,

  // 6. Premise + Apartment complex (e.g. "Flat 204, Palm Meadows", "Flat 302, Prestige Lakeside Habitat")
  new RegExp(
    `\\b(${PREMISE_INDICATORS}[,\\s]+[A-Z][a-zA-Z0-9\\s]{2,35}?(?:Shantiniketan|Lakeside(?:\\s+Habitat)?|Acres|Meadows|Enclave|Heights|Towers|Apartments?|Residency|Layout|Colony))\\b`,
    'gi'
  ),

  // 7. Landmark relative address (e.g. "near City Hospital, Outer Ring Road")
  /\b((?:near|opposite|behind|beside|next to)\s+[A-Z][a-zA-Z\s]+,\s+[A-Z][a-zA-Z0-9\s]+?\s+(?:Road|Street|Marg|Nagar|Cross|Main|Ring\s+Road|Highway|Salai))\b/gi,

  // 8. Informal address (e.g. "#54, 3rd cross road near bus stop")
  /\b(#[0-9A-Za-z]+(?:[/-][0-9A-Za-z]+)?(?:,\s*|\s+)[^.\n]+?\b(?:road|street|cross|main|nagar|lane|block|bus\s+stop)[^.\n]*)\b/gi,
];

export class AddressSynthesizer {
  /**
   * Synthesizes ADDRESS entities from text and merges with existing model entities if applicable.
   */
  synthesize(text: string, existingEntities: RawNerEntity[] = []): RawNerEntity[] {
    const addressEntities: RawNerEntity[] = [];

    // Helper to add address entity with deduplication
    const addAddress = (val: string, start: number, end: number, format: string) => {
      let cleanVal = val.trim();
      let cleanStart = start;

      // Clean leading prepositions if captured
      if (/^(at|on|in)\s+/i.test(cleanVal)) {
        const prepLen = cleanVal.match(/^(at|on|in)\s+/i)![0].length;
        cleanVal = cleanVal.slice(prepLen).trim();
        cleanStart += prepLen;
      }

      // Clean trailing punctuation
      while (cleanVal.length > 0 && /[,;.:!]$/.test(cleanVal)) {
        cleanVal = cleanVal.slice(0, -1).trim();
      }

      if (cleanVal.length < 5) return;
      const cleanEnd = cleanStart + cleanVal.length;

      // Check if already covered
      const exists = addressEntities.some(
        (a) => Math.abs(a.start - cleanStart) <= 2 || Math.abs(a.end - cleanEnd) <= 2
      );
      if (!exists) {
        addressEntities.push({
          type: 'ADDRESS',
          value: cleanVal,
          start: cleanStart,
          end: cleanEnd,
          confidence: 0.94,
          metadata: {
            category: 'location',
            addressFormat: format,
            detectionMethod: 'address',
          },
        });
      }
    };

    // 1. Run address pattern matchers
    for (const pattern of ADDRESS_PATTERNS) {
      for (const match of text.matchAll(pattern)) {
        if (match.index === undefined) continue;
        const captured = match[1] || match[0];
        const offset = match[0].indexOf(captured);
        const start = match.index + (offset >= 0 ? offset : 0);
        addAddress(captured, start, start + captured.length, 'pattern_match');
      }
    }

    // 2. Synthesize with existing NER LOCATION entities
    // If a model detected a street like "MG Road" or "Cunningham Road" as LOCATION,
    // and it is preceded by a premise/door/street number (e.g. "42", "14", "Flat 302, "),
    // elevate the combined span into an ADDRESS entity while preserving any following city as LOCATION.
    for (const entity of existingEntities) {
      if (entity.type === 'LOCATION') {
        const precedingText = text.slice(Math.max(0, entity.start - 25), entity.start);
        const numberMatch = precedingText.match(
          new RegExp(`(?:(?:at|near|on|in)\\s+)?(${NUMBER_PREFIX})$`, 'i')
        );

        const hasRoadSuffix = new RegExp(`(?:${ROAD_SUFFIXES})$`, 'i').test(entity.value);
        const isKnownRoadPrefix = /^(?:MG|Brigade|Ring|Park|Commercial|Church|Downing|Nehru|Cunningham)/i.test(entity.value);

        if (numberMatch && (hasRoadSuffix || isKnownRoadPrefix)) {
          const numberPart = numberMatch[1];
          const newStart = entity.start - numberPart.length;
          const combinedVal = text.slice(newStart, entity.end).trim();

          addAddress(combinedVal, newStart, entity.end, 'synthesized_premise_location');
        }
      }
    }

    return addressEntities;
  }
}
