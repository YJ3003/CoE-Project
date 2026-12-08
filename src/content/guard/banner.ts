import { AlignmentDecision, ScanResult, TaskIntent } from '../../privacy-engine/types';

export type BannerChoice =
  | { action: 'send_protected'; decisions: Record<string, AlignmentDecision> }
  | { action: 'send_original' }
  | { action: 'cancel' };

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

const BANNER_STYLES = `
  :host {
    all: initial;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    z-index: 2147483647;
    position: fixed;
    bottom: 20px;
    left: 50%;
    transform: translateX(-50%);
    width: min(460px, calc(100vw - 24px));
  }
  .ps-card {
    background: #14161b;
    color: #f4f4f5;
    border: 1px solid rgba(255, 255, 255, 0.16);
    border-radius: 12px;
    box-shadow: 0 18px 40px rgba(0, 0, 0, 0.55);
    padding: 14px 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    font-size: 13px;
  }
  .ps-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .ps-title {
    font-weight: 600;
    font-size: 13px;
    color: #fbbf24;
  }
  .ps-task {
    font-size: 11px;
    color: #a1a1aa;
  }
  .ps-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 200px;
    overflow-y: auto;
  }
  .ps-item {
    background: #1c1f26;
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 8px;
    padding: 7px 10px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .ps-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .ps-val {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12px;
    color: #e4e4e7;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ps-controls {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }
  .ps-badge {
    border-radius: 999px;
    padding: 2px 9px;
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
    border: 1px solid transparent;
  }
  .ps-keep { background: rgba(16,185,129,0.16); border-color: rgba(16,185,129,0.4); color: #34d399; }
  .ps-pseudonymise { background: rgba(59,130,246,0.16); border-color: rgba(59,130,246,0.4); color: #60a5fa; }
  .ps-mask { background: rgba(245,158,11,0.16); border-color: rgba(245,158,11,0.4); color: #fbbf24; }
  .ps-why {
    background: transparent;
    border: none;
    color: #9ca3af;
    font-size: 11px;
    cursor: pointer;
    padding: 2px 4px;
  }
  .ps-reason {
    font-size: 11px;
    color: #a1a1aa;
    line-height: 1.35;
  }
  .ps-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    padding-top: 2px;
  }
  .ps-btn {
    border-radius: 8px;
    padding: 7px 12px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: #20232b;
    color: #e4e4e7;
  }
  .ps-btn:focus-visible, .ps-badge:focus-visible, .ps-why:focus-visible {
    outline: 2px solid #60a5fa;
    outline-offset: 1px;
  }
  .ps-btn-primary {
    background: #2563eb;
    border-color: #2563eb;
    color: #ffffff;
  }
`;

export function showGuardBanner(scanResult: ScanResult): Promise<BannerChoice> {
  return new Promise<BannerChoice>((resolve) => {
    const existing = document.getElementById('privacy-shield-guard-host');
    if (existing) existing.remove();

    const host = document.createElement('div');
    host.id = 'privacy-shield-guard-host';
    const shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = BANNER_STYLES;
    shadow.appendChild(style);

    const card = document.createElement('div');
    card.className = 'ps-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-label', 'Privacy Shield pre-send check');

    const decisions: Record<string, AlignmentDecision> = {};
    const reasonsById = new Map<string, string>();
    for (const entity of scanResult.entities) {
      const aligned = scanResult.alignment?.perEntity.find((p) => p.entityId === entity.id);
      decisions[entity.id] = aligned?.decision ?? 'MASK';
      reasonsById.set(entity.id, aligned?.reason ?? 'Masked by default privacy policy.');
    }

    const top = document.createElement('div');
    top.className = 'ps-top';

    const title = document.createElement('span');
    title.className = 'ps-title';
    title.textContent = `Privacy Shield: ${scanResult.entities.length} sensitive ${
      scanResult.entities.length === 1 ? 'item' : 'items'
    }`;

    const task = document.createElement('span');
    task.className = 'ps-task';
    if (scanResult.alignment) {
      const label = INTENT_LABELS[scanResult.alignment.intent] ?? scanResult.alignment.intent;
      const src = scanResult.alignment.intentSource ?? scanResult.alignment.mode;
      const pct = Math.round(scanResult.alignment.intentConfidence * 100);
      task.textContent = `Task: ${label} (${src} · ${pct}%)`;
    }

    top.appendChild(title);
    top.appendChild(task);
    card.appendChild(top);

    const list = document.createElement('div');
    list.className = 'ps-list';

    for (const entity of scanResult.entities) {
      const item = document.createElement('div');
      item.className = 'ps-item';

      const row = document.createElement('div');
      row.className = 'ps-row';

      const val = document.createElement('span');
      val.className = 'ps-val';
      val.textContent = `${entity.type}: ${entity.value}`;

      const controls = document.createElement('div');
      controls.className = 'ps-controls';

      const badge = document.createElement('button');
      badge.type = 'button';
      const applyBadgeStyle = (d: AlignmentDecision) => {
        badge.className = `ps-badge ps-${d.toLowerCase()}`;
        badge.textContent = DECISION_LABELS[d];
      };
      applyBadgeStyle(decisions[entity.id]);
      badge.addEventListener('click', () => {
        const cur = decisions[entity.id];
        const next = DECISION_ORDER[(DECISION_ORDER.indexOf(cur) + 1) % DECISION_ORDER.length];
        decisions[entity.id] = next;
        applyBadgeStyle(next);
      });

      const whyBtn = document.createElement('button');
      whyBtn.type = 'button';
      whyBtn.className = 'ps-why';
      whyBtn.textContent = 'Why?';
      whyBtn.setAttribute('aria-expanded', 'false');

      const reasonDiv = document.createElement('div');
      reasonDiv.className = 'ps-reason';
      reasonDiv.textContent = reasonsById.get(entity.id) ?? '';
      reasonDiv.hidden = true;

      whyBtn.addEventListener('click', () => {
        const nextHidden = !reasonDiv.hidden;
        reasonDiv.hidden = nextHidden;
        whyBtn.setAttribute('aria-expanded', String(!nextHidden));
      });

      controls.appendChild(badge);
      controls.appendChild(whyBtn);
      row.appendChild(val);
      row.appendChild(controls);
      item.appendChild(row);
      item.appendChild(reasonDiv);
      list.appendChild(item);
    }
    card.appendChild(list);

    const actions = document.createElement('div');
    actions.className = 'ps-actions';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'ps-btn';
    cancelBtn.textContent = 'Cancel';

    const originalBtn = document.createElement('button');
    originalBtn.type = 'button';
    originalBtn.className = 'ps-btn';
    originalBtn.textContent = 'Send original';

    const protectedBtn = document.createElement('button');
    protectedBtn.type = 'button';
    protectedBtn.className = 'ps-btn ps-btn-primary';
    protectedBtn.textContent = 'Send protected';

    const cleanup = (choice: BannerChoice) => {
      document.removeEventListener('keydown', onKeyDown, true);
      host.remove();
      resolve(choice);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cleanup({ action: 'cancel' });
      }
    };

    cancelBtn.addEventListener('click', () => cleanup({ action: 'cancel' }));
    originalBtn.addEventListener('click', () => cleanup({ action: 'send_original' }));
    protectedBtn.addEventListener('click', () =>
      cleanup({ action: 'send_protected', decisions: { ...decisions } })
    );

    actions.appendChild(cancelBtn);
    actions.appendChild(originalBtn);
    actions.appendChild(protectedBtn);
    card.appendChild(actions);

    shadow.appendChild(card);
    document.body.appendChild(host);
    document.addEventListener('keydown', onKeyDown, true);
    protectedBtn.focus();
  });
}

export function showFailOpenNotice(message: string): void {
  const host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = `
    :host { all: initial; position: fixed; bottom: 16px; right: 16px; z-index: 2147483647; font-family: system-ui, sans-serif; }
    .ps-toast { background: #181a1f; color: #e4e4e7; border: 1px solid rgba(255,255,255,0.16); border-radius: 8px; padding: 8px 12px; font-size: 12px; box-shadow: 0 8px 24px rgba(0,0,0,0.45); }
  `;
  const toast = document.createElement('div');
  toast.className = 'ps-toast';
  toast.setAttribute('role', 'status');
  toast.textContent = message;
  shadow.appendChild(style);
  shadow.appendChild(toast);
  document.body.appendChild(host);
  setTimeout(() => host.remove(), 3500);
}
