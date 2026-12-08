/**
 * Privacy Shield - Core Entity Types
 * Standard structured representation for detected PII entities.
 * Designed to support deterministic detectors (Phase 1) and future Contextual NER models.
 */

export type PiiType =
  | 'EMAIL'
  | 'PHONE'
  | 'PAN'
  | 'AADHAAR'
  | 'CREDIT_CARD'
  | 'URL'
  // Contextual NER entity types (Phase 2)
  | 'PERSON'
  | 'ADDRESS'
  | 'LOCATION'
  | 'ORGANIZATION'
  | 'API_KEY'
  | 'IP_ADDRESS'
  | 'SSN'
  | 'CUSTOM';

export type DetectionMethod =
  | 'regex'
  | 'rule_based'
  | 'rule'
  | 'address'
  | 'checksum_luhn'
  | 'checksum_verhoeff'
  | 'heuristic'
  | 'contextual_ner'
  | 'ner'
  | 'dictionary';

export type PiiCategory =
  | 'contact'
  | 'financial'
  | 'government_id'
  | 'digital_identifier'
  | 'personal'
  | 'security'
  | 'location'
  | 'organization';

export interface EntityMetadata {
  category: PiiCategory;
  cardBrand?: string;
  panTaxpayerStatus?: string;
  isSensitiveUrl?: boolean;
  validationDetails?: string;
  [key: string]: unknown;
}

export interface DetectedEntity {
  /**
   * Unique identifier for the entity instance in a scan session
   */
  id: string;

  /**
   * PII classification
   */
  type: PiiType;

  /**
   * Exact matched substring from the original text
   */
  value: string;

  /**
   * Zero-based character start index in original text (inclusive)
   */
  start: number;

  /**
   * Zero-based character end index in original text (exclusive)
   */
  end: number;

  /**
   * Confidence level from 0.0 (uncertain) to 1.0 (verified by checksum/rule)
   */
  confidence: number;

  /**
   * Method that produced the detection
   */
  detectionMethod: DetectionMethod;

  /**
   * Optional contextual metadata (e.g., card brand, taxpayer type)
   */
  metadata?: EntityMetadata;

  /**
   * True when this entity was recovered after text normalization/de-obfuscation
   */
  obfuscated?: boolean;

  /**
   * Human-readable notes describing which normalizations revealed this entity
   */
  normalizationNotes?: string[];
}
