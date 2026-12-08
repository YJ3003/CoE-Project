import { PiiType } from '../types/entity';
import { QuasiIdentifierKind } from './types';

export interface CombinationBonusRule {
  kinds: QuasiIdentifierKind[];
  bonus: number;
  description: string;
}

export interface ReidentificationConfig {
  label: string;
  weights: Record<QuasiIdentifierKind, number>;
  combinationBonuses: CombinationBonusRule[];
  thresholds: {
    noneMax: number;
    lowMax: number;
    mediumMax: number;
  };
  minDistinctKindsForMediumOrHigh: number;
  directIdentifierTypes: PiiType[];
}

export const REIDENTIFICATION_CONFIG: ReidentificationConfig = {
  label: 'Estimated combination risk (heuristic)',
  weights: {
    DATE_OF_BIRTH: 0.9,
    ADDRESS: 0.85,
    PINCODE: 0.8,
    ORGANIZATION: 0.6,
    RARE_ATTRIBUTE: 0.5,
    JOB_ROLE: 0.4,
    AGE: 0.35,
    LOCATION: 0.3,
    GENDER: 0.1,
  },
  combinationBonuses: [
    {
      kinds: ['ORGANIZATION', 'LOCATION', 'JOB_ROLE'],
      bonus: 0.12,
      description: 'employer + city + job role',
    },
    {
      kinds: ['DATE_OF_BIRTH', 'LOCATION'],
      bonus: 0.08,
      description: 'date of birth + location',
    },
    {
      kinds: ['DATE_OF_BIRTH', 'GENDER'],
      bonus: 0.05,
      description: 'date of birth + gender',
    },
    {
      kinds: ['PINCODE', 'JOB_ROLE'],
      bonus: 0.08,
      description: 'pincode + job role',
    },
    {
      kinds: ['AGE', 'ORGANIZATION', 'LOCATION'],
      bonus: 0.08,
      description: 'age + employer + location',
    },
    {
      kinds: ['AGE', 'GENDER', 'ORGANIZATION'],
      bonus: 0.06,
      description: 'age + gender + employer',
    },
  ],
  thresholds: {
    noneMax: 0.05,
    lowMax: 0.59,
    mediumMax: 0.79,
  },
  minDistinctKindsForMediumOrHigh: 2,
  directIdentifierTypes: ['PERSON', 'AADHAAR', 'PAN', 'EMAIL', 'PHONE'],
};
