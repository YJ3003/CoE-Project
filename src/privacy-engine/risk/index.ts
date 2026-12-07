import { ContextAnalysis, DetectedEntity, PrivacyAction, RiskAssessment, RiskEngine, RiskFactor, RiskLevel } from '../types';

/**
 * Baseline Risk Engine (Phase 1 Foundation)
 * Calculates structured privacy risk scores from detected entity categories and sensitivity.
 * Advanced Data-Purpose Alignment policies will be integrated in Phase 3.
 */
export class BaselineRiskEngine implements RiskEngine {
  readonly id = 'baseline-risk-engine';
  readonly name = 'Baseline Privacy Risk Engine';

  assess(entities: DetectedEntity[], context?: ContextAnalysis): RiskAssessment {
    if (entities.length === 0) {
      return {
        overallScore: 0.0,
        level: 'safe',
        recommendedAction: 'allow',
        riskFactors: [],
        reasons: ['No personal or sensitive information detected.'],
        evaluatedAt: new Date().toISOString(),
      };
    }

    const riskFactors: RiskFactor[] = [];
    const reasons: string[] = [];
    let maxSeverity = 0;

    for (const entity of entities) {
      switch (entity.type) {
        case 'CREDIT_CARD': {
          const factor: RiskFactor = {
            name: 'Payment Card Exposure',
            weight: 0.95,
            description: `Payment card number detected (${entity.metadata?.cardBrand ?? 'Card'}). Extreme financial exposure.`,
          };
          riskFactors.push(factor);
          reasons.push(`Contains payment card credentials (${entity.metadata?.cardBrand ?? 'Card'}).`);
          maxSeverity = Math.max(maxSeverity, 0.95);
          break;
        }
        case 'AADHAAR': {
          const factor: RiskFactor = {
            name: 'National ID Exposure',
            weight: 0.90,
            description: '12-digit Indian Aadhaar number detected. High identity compromise risk.',
          };
          riskFactors.push(factor);
          reasons.push('Contains Indian national identity number (Aadhaar).');
          maxSeverity = Math.max(maxSeverity, 0.90);
          break;
        }
        case 'PAN': {
          const factor: RiskFactor = {
            name: 'Tax Identifier Exposure',
            weight: 0.85,
            description: `Indian PAN number detected (Category: ${entity.metadata?.panTaxpayerStatus ?? 'Taxpayer'}).`,
          };
          riskFactors.push(factor);
          reasons.push(`Contains Indian PAN identifier (${entity.metadata?.panTaxpayerStatus ?? 'Taxpayer'}).`);
          maxSeverity = Math.max(maxSeverity, 0.85);
          break;
        }
        case 'URL': {
          const isSensitive = entity.metadata?.isSensitiveUrl;
          const weight = isSensitive ? 0.85 : 0.25;
          const factor: RiskFactor = {
            name: isSensitive ? 'Sensitive URL with Authentication Token' : 'Web Link',
            weight,
            description: isSensitive
              ? 'URL contains potential API keys, session tokens, or auth parameters.'
              : 'Web link reference.',
          };
          riskFactors.push(factor);
          if (isSensitive) {
            reasons.push('URL contains sensitive credentials or session tokens.');
          }
          maxSeverity = Math.max(maxSeverity, weight);
          break;
        }
        case 'PHONE': {
          const factor: RiskFactor = {
            name: 'Phone Number Exposure',
            weight: 0.55,
            description: 'Direct telephone contact number detected.',
          };
          riskFactors.push(factor);
          reasons.push('Contains direct telephone or mobile number.');
          maxSeverity = Math.max(maxSeverity, 0.55);
          break;
        }
        case 'EMAIL': {
          const factor: RiskFactor = {
            name: 'Email Address Exposure',
            weight: 0.45,
            description: 'Personal or work email address detected.',
          };
          riskFactors.push(factor);
          reasons.push('Contains personal/work email address.');
          maxSeverity = Math.max(maxSeverity, 0.45);
          break;
        }
        case 'ADDRESS': {
          const factor: RiskFactor = {
            name: 'Physical Address Exposure',
            weight: 0.70,
            description: 'Physical residential or office address detected.',
          };
          riskFactors.push(factor);
          reasons.push('Contains physical street address.');
          maxSeverity = Math.max(maxSeverity, 0.70);
          break;
        }
        case 'PERSON': {
          const factor: RiskFactor = {
            name: 'Person Name Exposure',
            weight: 0.50,
            description: 'Identifiable personal name detected.',
          };
          riskFactors.push(factor);
          reasons.push('Contains personal name.');
          maxSeverity = Math.max(maxSeverity, 0.50);
          break;
        }
        case 'LOCATION': {
          const factor: RiskFactor = {
            name: 'Location Exposure',
            weight: 0.35,
            description: 'Geographic city or regional location detected.',
          };
          riskFactors.push(factor);
          reasons.push('Contains geographic location.');
          maxSeverity = Math.max(maxSeverity, 0.35);
          break;
        }
        case 'ORGANIZATION': {
          const factor: RiskFactor = {
            name: 'Organization Affiliation Exposure',
            weight: 0.40,
            description: 'Company, university, or institutional affiliation detected.',
          };
          riskFactors.push(factor);
          reasons.push('Contains organizational or educational affiliation.');
          maxSeverity = Math.max(maxSeverity, 0.40);
          break;
        }
        default: {
          const factor: RiskFactor = {
            name: 'Generic Entity Exposure',
            weight: 0.40,
            description: `Entity of type ${entity.type} detected.`,
          };
          riskFactors.push(factor);
          maxSeverity = Math.max(maxSeverity, 0.40);
        }
      }
    }

    // Volume multiplier: multiple distinct sensitive entities increase risk compound
    const volumeMultiplier = Math.min(1.0, 1.0 + (entities.length - 1) * 0.05);
    const overallScore = Math.min(1.0, Number((maxSeverity * volumeMultiplier).toFixed(2)));

    // Categorize risk level
    let level: RiskLevel = 'low';
    let recommendedAction: PrivacyAction = 'warn';

    if (overallScore >= 0.85) {
      level = 'critical';
      recommendedAction = 'block';
    } else if (overallScore >= 0.65) {
      level = 'high';
      recommendedAction = 'mask';
    } else if (overallScore >= 0.35) {
      level = 'medium';
      recommendedAction = 'mask';
    } else {
      level = 'low';
      recommendedAction = 'warn';
    }

    // If destination is a public AI, upgrade recommended action from warn to mask
    if (context?.destination === 'public_ai' && recommendedAction === 'warn') {
      recommendedAction = 'mask';
      reasons.push('Elevated recommendation because destination is an external public AI.');
    }

    return {
      overallScore,
      level,
      recommendedAction,
      riskFactors,
      reasons,
      evaluatedAt: new Date().toISOString(),
    };
  }
}

export * from '../types/risk';
