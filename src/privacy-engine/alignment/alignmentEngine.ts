import { ContextAnalysis, DestinationCategory } from '../types/context';
import { DetectedEntity, PiiType } from '../types/entity';
import { scoreAblationDrifts } from './ablationScorer';
import { ALIGNMENT_CONFIG } from './config';
import { classifyIntentHybrid } from './intentClassifier';
import { getMatrixPrior } from './necessityMatrix';
import { scoreSyntacticCues } from './syntacticCues';
import {
  AlignmentDecision,
  AlignmentResult,
  EmbeddingProvider,
  EntityAlignment,
  TaskIntent,
} from './types';

const ENTITY_SENSITIVITY_WEIGHTS: Record<string, number> = {
  CREDIT_CARD: 0.95,
  AADHAAR: 0.9,
  PAN: 0.85,
  ADDRESS: 0.7,
  PHONE: 0.55,
  PERSON: 0.5,
  EMAIL: 0.45,
  ORGANIZATION: 0.4,
  LOCATION: 0.35,
};

export function getEntitySensitivityWeight(entity: DetectedEntity): number {
  if (entity.type === 'URL') {
    return entity.metadata?.isSensitiveUrl ? 0.85 : 0.25;
  }
  return ENTITY_SENSITIVITY_WEIGHTS[entity.type] ?? 0.4;
}

const RULE_INTENT_PATTERNS: Array<{ intent: TaskIntent; pattern: RegExp; confidence: number }> = [
  { intent: 'data_validation', pattern: /\b(valid(?:ate)?|verify|format\s+of|check\s+(?:this|if)|checksum|syntax)\b/i, confidence: 0.82 },
  { intent: 'local_lookup', pattern: /\b(weather\s+in|how\s+far|distance|directions?|route\s+to|near\s+|time\s+in|hotels?\s+in|restaurants?\s+in|flights?\s+to)\b/i, confidence: 0.85 },
  { intent: 'resume_career', pattern: /\b(resume|cv|cover\s+letter|linkedin|job\s+description|interview\s+questions)\b/i, confidence: 0.8 },
  { intent: 'summarize', pattern: /\b(summari[sz]e|summary|tldr|key\s+takeaways|condense|bullet\s+points)\b/i, confidence: 0.82 },
  { intent: 'translate', pattern: /\b(translat(?:e|ion)|into\s+(?:spanish|french|german|hindi|japanese|english))\b/i, confidence: 0.85 },
  { intent: 'code_debug', pattern: /\b(debug|stack\s+trace|null\s+reference|syntax\s+error|refactor|sql\s+query|typescript|python|bug)\b/i, confidence: 0.8 },
  { intent: 'email_draft', pattern: /\b(draft\s+(?:an?\s+)?email|compose\s+(?:a\s+)?reply|write\s+(?:an?\s+)?(?:email|reply)|follow-up\s+email)\b/i, confidence: 0.82 },
  { intent: 'rewrite_edit', pattern: /\b(rewrite|proofread|fix\s+(?:the\s+)?grammar|paraphrase|polish|improve\s+readability)\b/i, confidence: 0.8 },
  { intent: 'medical_query', pattern: /\b(blood\s+test|hemoglobin|medication|prescription|diagnosis|symptoms|radiology|doctor)\b/i, confidence: 0.8 },
  { intent: 'legal_query', pattern: /\b(rental\s+agreement|nda|non-disclosure|contract|termination\s+notice|liability|legal\s+notice)\b/i, confidence: 0.8 },
  { intent: 'financial_calc', pattern: /\b(income\s+tax|emi|compound\s+interest|bank\s+statement|salary\s+slip|gst|budget)\b/i, confidence: 0.8 },
  { intent: 'form_filling', pattern: /\b(fill\s+out|kyc|onboarding\s+fields|registration\s+form|application\s+form|auto-complete)\b/i, confidence: 0.78 },
];

export function classifyIntentRulesOnly(text: string): { intent: TaskIntent; confidence: number } {
  for (const rule of RULE_INTENT_PATTERNS) {
    if (rule.pattern.test(text)) {
      return { intent: rule.intent, confidence: rule.confidence };
    }
  }
  return { intent: 'general_qa', confidence: 0.5 };
}

export async function classifyIntent(
  text: string,
  embedder?: EmbeddingProvider
): Promise<{ intent: TaskIntent; confidence: number }> {
  if (!text || text.trim().length === 0) {
    return { intent: 'general_qa', confidence: 0.0 };
  }

  if (!embedder) {
    return classifyIntentRulesOnly(text);
  }

  try {
    const prototypes = await getIntentPrototypes(embedder);
    const [textVec] = await embedder.embed([text]);
    if (!textVec || prototypes.size === 0) {
      return classifyIntentRulesOnly(text);
    }

    const temp = ALIGNMENT_CONFIG.intentSoftmaxTemperature;
    const scores: Array<{ intent: TaskIntent; sim: number }> = [];

    for (const [intent, protoVec] of prototypes.entries()) {
      scores.push({ intent, sim: cosineSimilarity(textVec, protoVec) });
    }

    const maxSim = Math.max(...scores.map((s) => s.sim));
    let sumExp = 0;
    const exps = scores.map((s) => {
      const e = Math.exp((s.sim - maxSim) / temp);
      sumExp += e;
      return { intent: s.intent, exp: e };
    });

    let bestIntent: TaskIntent = 'general_qa';
    let bestConfidence = 0;
    for (const item of exps) {
      const prob = sumExp > 0 ? item.exp / sumExp : 0;
      if (prob > bestConfidence) {
        bestConfidence = prob;
        bestIntent = item.intent;
      }
    }

    const confidence = Number(bestConfidence.toFixed(4));
    if (confidence < ALIGNMENT_CONFIG.thresholds.intentMinConfidence) {
      return { intent: 'general_qa', confidence };
    }

    return { intent: bestIntent, confidence };
  } catch {
    return classifyIntentRulesOnly(text);
  }
}

export function decideEntityAlignment(
  entity: DetectedEntity,
  necessity: number,
  destination: DestinationCategory = 'unknown',
  intent: TaskIntent = 'general_qa'
): { decision: AlignmentDecision; reason: string; exposureRisk: number } {
  const sensitivityWeight = getEntitySensitivityWeight(entity);
  const destMult = ALIGNMENT_CONFIG.destinationMultipliers[destination] ?? 1.0;
  const exposureRisk = Number((sensitivityWeight * (1 - necessity) * destMult).toFixed(4));

  const { neverAutoKeep, thresholds } = ALIGNMENT_CONFIG;
  const isNeverAutoKeep = neverAutoKeep.includes(entity.type as PiiType);

  if (isNeverAutoKeep) {
    const reason =
      intent === 'data_validation' || necessity >= thresholds.pseudonymiseMinNecessity
        ? `High-sensitivity ${entity.type} is never kept automatically; this ${intent.replace('_', ' ')} request can be answered using a masked placeholder or dummy value.`
        : `High-sensitivity ${entity.type} is not required for ${intent.replace('_', ' ')} and is masked to prevent exposure.`;
    return { decision: 'MASK', reason, exposureRisk };
  }

  if (
    necessity >= thresholds.keepMinNecessity &&
    sensitivityWeight <= thresholds.keepMaxSensitivity
  ) {
    return {
      decision: 'KEEP',
      reason: `Real ${entity.type} value is needed for ${intent.replace('_', ' ')} (necessity ${(necessity * 100).toFixed(0)}%, sensitivity ${sensitivityWeight.toFixed(2)}).`,
      exposureRisk,
    };
  }

  if (
    necessity >= thresholds.pseudonymiseMinNecessity ||
    thresholds.pseudonymiseTypes.includes(entity.type)
  ) {
    return {
      decision: 'PSEUDONYMISE',
      reason: `Replaced with a reversible session token so ${intent.replace('_', ' ')} preserves structure without exposing the real ${entity.type}.`,
      exposureRisk,
    };
  }

  return {
    decision: 'MASK',
    reason: `Real ${entity.type} is unnecessary for ${intent.replace('_', ' ')} (necessity ${(necessity * 100).toFixed(0)}%) and is masked.`,
    exposureRisk,
  };
}

export class AlignmentEngine {
  async align(
    text: string,
    entities: DetectedEntity[],
    context?: ContextAnalysis,
    embedder?: EmbeddingProvider
  ): Promise<AlignmentResult> {
    const destination: DestinationCategory = context?.destination ?? 'unknown';

    let activeEmbedder: EmbeddingProvider | undefined = embedder;
    let mode: 'full' | 'rules_only' = activeEmbedder ? 'full' : 'rules_only';

    if (activeEmbedder?.initialize && activeEmbedder.isReady && !activeEmbedder.isReady()) {
      try {
        await activeEmbedder.initialize();
        if (!activeEmbedder.isReady()) {
          activeEmbedder = undefined;
          mode = 'rules_only';
        }
      } catch {
        activeEmbedder = undefined;
        mode = 'rules_only';
      }
    }

    const {
      intent,
      confidence: intentConfidence,
      source: intentSource,
      runnerUp: intentRunnerUp,
    } = await classifyIntentHybrid(text, entities, activeEmbedder);

    let driftMap = new Map<string, number>();
    const useAblation = ALIGNMENT_CONFIG.useAblation !== false && ALIGNMENT_CONFIG.weights.full.drift > 0;
    if (activeEmbedder && entities.length > 0 && useAblation) {
      try {
        driftMap = await scoreAblationDrifts(text, entities, activeEmbedder);
      } catch {
        mode = 'rules_only';
        driftMap = new Map<string, number>();
      }
    }

    const perEntity: EntityAlignment[] = entities.map((entity) => {
      const matrixPrior = getMatrixPrior(intent, entity.type);
      const cueScore = scoreSyntacticCues(text, entity);
      const hasDrift = mode === 'full' && driftMap.has(entity.id);
      const drift = hasDrift ? driftMap.get(entity.id)! : 0;

      let rawNecessity: number;
      if (hasDrift) {
        const w = ALIGNMENT_CONFIG.weights.full;
        rawNecessity = w.drift * drift + w.matrix * matrixPrior + w.cues * cueScore;
      } else {
        const w = ALIGNMENT_CONFIG.weights.rulesOnly;
        rawNecessity = w.matrix * matrixPrior + w.cues * cueScore;
      }

      const necessity = Math.max(0, Math.min(1, Number(rawNecessity.toFixed(4))));
      const { decision, reason } = decideEntityAlignment(entity, necessity, destination, intent);

      return {
        entityId: entity.id,
        necessity,
        drift: Number(drift.toFixed(4)),
        matrixPrior: Number(matrixPrior.toFixed(4)),
        cueScore: Number(cueScore.toFixed(4)),
        decision,
        reason,
      };
    });

    return {
      intent,
      intentConfidence,
      intentSource,
      intentRunnerUp,
      perEntity,
      mode,
    };
  }
}
