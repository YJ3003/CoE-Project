import { DetectedEntity } from './entity';
import { ContextAnalysis } from './context';
import { AlignmentResult } from '../alignment/types';

/**
 * Privacy Shield - Privacy Risk Engine Interfaces (Phase 3 Architecture)
 *
 * Evaluates the sensitivity of detected data in conjunction with the destination and purpose
 * to decide whether to Allow, Mask, Pseudonymise, or Block.
 */

export type PrivacyAction = 'allow' | 'warn' | 'mask' | 'pseudonymise' | 'block';

export type RiskLevel = 'safe' | 'low' | 'medium' | 'high' | 'critical';

export interface RiskFactor {
  name: string;
  weight: number;
  description: string;
}

export interface ResidualRiskAssessment {
  overallScore: number;
  level: RiskLevel;
  remainingExposedCount: number;
  summary: string;
}

export interface RiskAssessment {
  overallScore: number; // 0.0 (safe) to 1.0 (extreme risk)
  level: RiskLevel;
  recommendedAction: PrivacyAction;
  riskFactors: RiskFactor[];
  reasons: string[];
  residualRisk?: ResidualRiskAssessment;
  evaluatedAt: string;
}

export interface RiskEngine {
  readonly id: string;
  readonly name: string;
  assess(
    entities: DetectedEntity[],
    context?: ContextAnalysis,
    alignment?: AlignmentResult
  ): RiskAssessment;
}
