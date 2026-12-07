import React, { useState } from 'react';
import { Copy, Check, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { DetectedEntity, ScanResult } from '../../privacy-engine/types';

interface ScanResultViewProps {
  result: ScanResult;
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

// Formats sensitive values into clean, professional previews matching the Phase 2 specification
function formatMaskedPreview(entity: DetectedEntity): string {
  const val = entity.value.trim();

  switch (entity.type) {
    case 'PERSON':
    case 'ADDRESS':
    case 'LOCATION':
    case 'ORGANIZATION':
      // Clear, concise display as requested in Phase 2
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

export const ScanResultView: React.FC<ScanResultViewProps> = ({ result }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(result.sanitizedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy to clipboard:', err);
    }
  };

  // Safe state: No PII found
  if (!result.hasPii || result.entities.length === 0) {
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

  return (
    <div className="ps-results">
      {/* Warning status header */}
      <div className="ps-alert-header">
        <AlertTriangle size={15} className="ps-alert-icon" />
        <span className="ps-alert-text">{countLabel}</span>
      </div>

      {/* Concise entities list */}
      <div className="ps-entity-table">
        {result.entities.map((entity) => (
          <div key={entity.id} className="ps-entity-row">
            <span className="ps-entity-type">
              {TYPE_DISPLAY_NAMES[entity.type] || entity.type}
            </span>
            <span className="ps-entity-value">
              {formatMaskedPreview(entity)}
            </span>
          </div>
        ))}
      </div>

      {/* Sanitized Text section */}
      <div className="ps-sanitized-section">
        <div className="ps-section-heading">Sanitized text</div>
        <div className="ps-sanitized-box">
          {result.sanitizedText}
        </div>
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
    </div>
  );
};
