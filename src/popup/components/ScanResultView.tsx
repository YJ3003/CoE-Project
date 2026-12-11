import React, { useEffect, useMemo, useState } from 'react';
import { Copy, Check, AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, RotateCw } from 'lucide-react';
import { applyDecisions, defaultPrivacyEngine } from '../../privacy-engine';
import { AlignmentDecision, DetectedEntity, ScanResult, TaskIntent } from '../../privacy-engine/types';

interface ScanResultViewProps {
  result: ScanResult;
  sessionId?: string | null;
  onSessionCreated?: (sessionId: string | null) => void;
}

const TYPE_DISPLAY_NAMES: Record<string, string> = {
  EMAIL: 'Email',
  PHONE: 'Phone',
  PAN: 'PAN',
  AADHAAR: 'Aadhaar',
  CREDIT_CARD: 'Card',
  URL: 'Link',
  PERSON: 'Person',
  ADDRESS: 'Address',
  LOCATION: 'Location',
  ORGANIZATION: 'Organization',
};

const INTENT_LABELS: Record<TaskIntent, string> = {
  summarize: 'Summarize document',
  rewrite_edit: 'Rewrite / edit text',
  translate: 'Translate text',
  code_debug: 'Debug code',
  resume_career: 'Resume / career',
  email_draft: 'Draft email',
  medical_query: 'Medical query',
  legal_query: 'Legal query',
  financial_calc: 'Financial calculation',
  local_lookup: 'Local / geo lookup',
  form_filling: 'Form filling',
  data_validation: 'Data validation',
  general_qa: 'General Q&A',
};

const DECISION_ORDER: AlignmentDecision[] = ['KEEP', 'PSEUDONYMISE', 'MASK'];

const DECISION_LABELS: Record<AlignmentDecision, string> = {
  KEEP: 'Keep',
  PSEUDONYMISE: 'Pseudonymise',
  MASK: 'Mask',
};

function formatMaskedPreview(entity: DetectedEntity): string {
  const val = entity.value.trim();

  switch (entity.type) {
    case 'PERSON':
    case 'ADDRESS':
    case 'LOCATION':
    case 'ORGANIZATION':
      return val;

    case 'EMAIL': {
      const atIndex = val.indexOf('@');
      if (atIndex > 0) {
        const local = val.slice(0, atIndex);
        const domain = val.slice(atIndex);
        const visiblePrefix = local.slice(0, Math.min(4, Math.max(2, local.length - 2)));
        return `${visiblePrefix}•••${domain}`;
      }
      return `${val.slice(0, 4)}•••`;
    }

    case 'PAN': {
      if (val.length === 10) {
        return `${val.slice(0, 4)}••••${val.slice(-1)}`;
      }
      return `${val.slice(0, 4)}••••`;
    }

    case 'PHONE': {
      const clean = val.replace(/\s+/g, ' ');
      if (clean.length > 7) {
        return `${clean.slice(0, 6)}••••${clean.slice(-2)}`;
      }
      return `${clean.slice(0, 4)}••••`;
    }

    case 'CREDIT_CARD': {
      const digits = val.replace(/\D/g, '');
      const last4 = digits.slice(-4);
      return `•••• •••• •••• ${last4}`;
    }

    case 'AADHAAR': {
      const digits = val.replace(/\D/g, '');
      const last4 = digits.slice(-4);
      return `•••• •••• ${last4}`;
    }

    case 'URL': {
      try {
        const url = new URL(val);
        return `${url.hostname}/•••`;
      } catch {
        return `${val.slice(0, 16)}•••`;
      }
    }

    default:
      return val;
  }
}

export const ScanResultView: React.FC<ScanResultViewProps> = ({
  result,
  sessionId,
  onSessionCreated,
}) => {
  const [copied, setCopied] = useState(false);
  const [overrides, setOverrides] = useState<Record<string, AlignmentDecision>>({});
  const [expandedReasons, setExpandedReasons] = useState<Record<string, boolean>>({});
  const [aiOutputText, setAiOutputText] = useState('');
  const [restoredText, setRestoredText] = useState<string | null>(null);
  const [maskedSuggestion, setMaskedSuggestion] = useState(false);

  useEffect(() => {
    setOverrides({});
    setExpandedReasons({});
    setAiOutputText('');
    setRestoredText(null);
    setMaskedSuggestion(false);
  }, [result]);

  const alignmentById = useMemo(() => {
    const map = new Map<string, { decision: AlignmentDecision; reason: string }>();
    if (result.alignment) {
      for (const item of result.alignment.perEntity) {
        map.set(item.entityId, { decision: item.decision, reason: item.reason });
      }
    }
    return map;
  }, [result.alignment]);

  const effectiveDecisions = useMemo(() => {
    const map: Record<string, AlignmentDecision> = {};
    for (const entity of result.entities) {
      map[entity.id] =
        overrides[entity.id] ?? alignmentById.get(entity.id)?.decision ?? 'MASK';
    }
    return map;
  }, [result.entities, overrides, alignmentById]);

  const reid = result.reidentification;
  const showReidCard = Boolean(reid && reid.level !== 'none');

  const applied = useMemo(() => {
    const baseEntities = [...result.entities];
    const decisionsMap: Record<string, AlignmentDecision> = { ...effectiveDecisions };

    if (maskedSuggestion && reid?.suggestion) {
      const sug = reid.suggestion;
      const existingMatch = baseEntities.find(
        (e) => e.start === sug.start && e.end === sug.end
      );
      if (existingMatch) {
        decisionsMap[existingMatch.id] = 'MASK';
      } else {
        const syntheticId = 'reid-suggested-detail';
        baseEntities.push({
          id: syntheticId,
          type: sug.kind as DetectedEntity['type'],
          value: sug.value,
          start: sug.start,
          end: sug.end,
          confidence: 1,
          source: 'rule',
        });
        decisionsMap[syntheticId] = 'MASK';
      }
    }

    if (baseEntities.length === 0) {
      return null;
    }

    return applyDecisions(
      result.originalText,
      baseEntities,
      decisionsMap,
      defaultPrivacyEngine.getPseudonymizer(),
      sessionId ?? undefined
    );
  }, [result, effectiveDecisions, maskedSuggestion, reid, sessionId]);

  useEffect(() => {
    if (applied?.sessionId) {
      onSessionCreated?.(applied.sessionId);
    }
  }, [applied, onSessionCreated]);

  const residualRisk = useMemo(() => {
    if (!result.hasPii || result.entities.length === 0) {
      return result.riskAssessment.residualRisk;
    }
    return defaultPrivacyEngine
      .getRiskEngine()
      .computeResidualRisk(result.entities, effectiveDecisions);
  }, [result, effectiveDecisions]);

  const displaySanitizedText = applied?.sanitizedText ?? result.sanitizedText;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(displaySanitizedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy to clipboard:', err);
    }
  };

  const toggleDecision = (entityId: string) => {
    const current = effectiveDecisions[entityId] ?? 'MASK';
    const next = DECISION_ORDER[(DECISION_ORDER.indexOf(current) + 1) % DECISION_ORDER.length];
    setOverrides((prev) => ({ ...prev, [entityId]: next }));
  };

  const toggleReason = (entityId: string) => {
    setExpandedReasons((prev) => ({ ...prev, [entityId]: !prev[entityId] }));
  };

  const handleRestore = () => {
    if (!applied?.sessionId || !aiOutputText.trim()) return;
    const restored = defaultPrivacyEngine.depseudonymize(aiOutputText, applied.sessionId);
    setRestoredText(restored);
  };

  const handleMaskSuggestedDetail = () => {
    if (!reid?.suggestion) return;
    const sug = reid.suggestion;
    const existingMatch = result.entities.find(
      (e) => e.start === sug.start && e.end === sug.end
    );
    if (existingMatch) {
      setOverrides((prev) => ({ ...prev, [existingMatch.id]: 'MASK' }));
    }
    setMaskedSuggestion(true);
  };

  if ((!result.hasPii || result.entities.length === 0) && !showReidCard) {
    return (
      <div className="ps-clean-state">
        <CheckCircle2 size={16} className="ps-clean-icon" />
        <div>
          <div className="ps-clean-title">No sensitive information found</div>
          <div className="ps-clean-desc">Your text is safe to share.</div>
        </div>
      </div>
    );
  }

  const count = result.entities.length;
  const countLabel = count === 1 ? '1 sensitive item found' : `${count} sensitive items found`;
  const rawPct = Math.round(result.riskAssessment.overallScore * 100);
  const resPct = Math.round((residualRisk?.overallScore ?? 0) * 100);

  return (
    <div className="ps-results">
      {/* Warning status header */}
      <div className="ps-alert-header">
        <AlertTriangle size={15} className="ps-alert-icon" />
        <span className="ps-alert-text">{countLabel}</span>
      </div>

      {/* Detected Task & Source/Confidence Mode */}
      {result.alignment && (
        <div className="ps-task-bar">
          <span className="ps-task-label">
            Task: {INTENT_LABELS[result.alignment.intent] ?? result.alignment.intent}
          </span>
          <span className="ps-task-mode" title="Intent classification source & confidence">
            {result.alignment.intentSource ?? result.alignment.mode} ·{' '}
            {Math.round(result.alignment.intentConfidence * 100)}%
          </span>
        </div>
      )}

      {/* Before / After Risk Meter */}
      <div className="ps-risk-meter">
        <div className="ps-risk-row">
          <span className="ps-risk-label">Raw risk: {rawPct}% ({result.riskAssessment.level})</span>
          <span className="ps-risk-label ps-risk-after">
            After: {resPct}% ({residualRisk?.level ?? 'safe'})
          </span>
        </div>
        <div className="ps-risk-track">
          <div className="ps-risk-fill-raw" style={{ width: `${rawPct}%` }} />
          <div className="ps-risk-fill-after" style={{ width: `${resPct}%` }} />
        </div>
      </div>

      {/* Entities list with per-entity decision toggle + Why? */}
      {result.entities.length > 0 && (
        <div className="ps-entity-table">
          {result.entities.map((entity) => {
            const decision = effectiveDecisions[entity.id] ?? 'MASK';
            const reason =
              alignmentById.get(entity.id)?.reason ??
              'Masked by default privacy policy.';
            const isExpanded = Boolean(expandedReasons[entity.id]);

            return (
              <div key={entity.id} className="ps-entity-item">
                <div className="ps-entity-row">
                  <div className="ps-entity-left">
                    <span className="ps-entity-type">
                      {TYPE_DISPLAY_NAMES[entity.type] || entity.type}
                    </span>
                    <span className="ps-entity-value">
                      {formatMaskedPreview(entity)}
                    </span>
                    {entity.obfuscated && (
                      <span className="ps-obfuscated-tag">Obfuscated</span>
                    )}
                  </div>

                  <div className="ps-entity-actions">
                    <button
                      type="button"
                      className={`ps-decision-badge ps-decision-${decision.toLowerCase()}`}
                      onClick={() => toggleDecision(entity.id)}
                      title="Click to override decision (Keep / Pseudonymise / Mask)"
                    >
                      {DECISION_LABELS[decision]}
                    </button>
                    <button
                      type="button"
                      className="ps-why-btn"
                      onClick={() => toggleReason(entity.id)}
                      aria-expanded={isExpanded}
                    >
                      <span>Why?</span>
                      {isExpanded ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="ps-entity-reason">
                    {reason}
                    {entity.obfuscated && (
                      <div className="ps-entity-obf-note">
                        Found after removing spaces and hidden characters
                        {entity.normalizationNotes?.length
                          ? ` (${entity.normalizationNotes.join(', ')})`
                          : ''}.
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Combination Risk (Re-identification) Card */}
      {showReidCard && reid && (
        <div className="ps-reid-card" data-testid="reidentification-card">
          <div className="ps-reid-header">
            <div className="ps-reid-title-group">
              <span className="ps-reid-title">Combination risk</span>
              <span className="ps-reid-subtitle">Estimated combination risk (heuristic)</span>
            </div>
            <span className={`ps-reid-badge ps-reid-${reid.level}`}>
              {reid.level}
            </span>
          </div>

          {reid.contributing.length > 0 && (
            <div className="ps-reid-chips">
              {reid.contributing.map((item, idx) => (
                <span key={`${item.kind}-${item.start}-${idx}`} className="ps-reid-chip">
                  {item.kind.replace(/_/g, ' ').toLowerCase()}: {item.value}
                </span>
              ))}
            </div>
          )}

          <div className="ps-reid-explanation">{reid.explanation}</div>

          {reid.suggestion && (
            <div className="ps-reid-suggestion-row">
              <span className="ps-reid-suggestion-text">{reid.suggestion.reason}</span>
              <button
                type="button"
                className="ps-reid-mask-btn"
                onClick={handleMaskSuggestedDetail}
                disabled={maskedSuggestion}
              >
                {maskedSuggestion ? 'Masked' : 'Mask this detail'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Sanitized Text section */}
      <div className="ps-sanitized-section">
        <div className="ps-section-heading">Sanitized text</div>
        <div className="ps-sanitized-box">{displaySanitizedText}</div>
      </div>

      {/* Primary copy button */}
      <button
        type="button"
        className={`ps-btn-copy ${copied ? 'copied' : ''}`}
        onClick={handleCopy}
      >
        {copied ? (
          <>
            <Check size={14} />
            <span>Copied to clipboard</span>
          </>
        ) : (
          <>
            <Copy size={14} />
            <span>Copy sanitized text</span>
          </>
        )}
      </button>

      {/* Restore AI Output (shown when at least one entity is pseudonymised) */}
      {applied?.sessionId && (
        <div className="ps-restore-section">
          <div className="ps-section-heading">Restore AI output</div>
          <textarea
            className="ps-restore-input"
            rows={2}
            placeholder="Paste AI response containing <TYPE_1> tokens..."
            value={aiOutputText}
            onChange={(e) => setAiOutputText(e.target.value)}
          />
          <button
            type="button"
            className="ps-btn-secondary ps-restore-btn"
            onClick={handleRestore}
            disabled={!aiOutputText.trim()}
          >
            <RotateCw size={12} />
            <span>Restore</span>
          </button>
          {restoredText !== null && (
            <div className="ps-sanitized-box">{restoredText}</div>
          )}
        </div>
      )}
    </div>
  );
};
