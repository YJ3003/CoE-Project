import { SiteId } from '../../background/siteAccess';

export interface SiteSelfTestResult {
  ok: boolean;
  strategy: string | null;
  tag: string | null;
  role: string | null;
  attributeNames: string[];
  sendButtonFound: boolean;
  missing: string[];
}

export interface SiteAdapter {
  id: SiteId;
  matches(url: string): boolean;
  findComposer(root?: ParentNode): HTMLElement | null;
  findComposerWithStrategy(root?: ParentNode): { el: HTMLElement; strategy: string } | null;
  resolveComposerFromEvent(target: EventTarget | null, root?: ParentNode): { el: HTMLElement; strategy: string } | null;
  readText(composer: HTMLElement): string;
  writeText(composer: HTMLElement, text: string): void;
  findSendButton(root?: ParentNode, composer?: HTMLElement | null): HTMLElement | null;
  findResponseContainer(root?: ParentNode): HTMLElement | null;
  selfTest(root?: ParentNode): SiteSelfTestResult;
}

const EXCLUDED_BUTTON_PATTERN =
  /\b(add\s+files|dictate|start\s+voice|voice|attach|upload|microphone|stop\s+generating|search|reason|deep\s+research|canvas|tools|model|copy|edit)\b/i;
const FLOATING_CONTAINER_SELECTOR =
  '[aria-label*="floating chat" i], [data-testid*="floating" i], [class*="floating-chat" i], [class*="floatingChat" i]';

function isElementVisible(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  if (el.hidden) return false;
  if (el.closest('[hidden], [aria-hidden="true"]')) return false;
  if (typeof getComputedStyle === 'function') {
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
  }
  return true;
}

function isFloatingComposer(el: HTMLElement): boolean {
  return Boolean(el.closest(FLOATING_CONTAINER_SELECTOR));
}

function getElementArea(el: HTMLElement): number {
  const rect = el.getBoundingClientRect();
  return rect.width * rect.height;
}

function pickMainComposer(
  candidates: Array<{ el: HTMLElement; strategy: string }>
): { el: HTMLElement; strategy: string } | null {
  const visible = candidates.filter((c) => isElementVisible(c.el));
  if (visible.length === 0) return null;

  // Prefer non-floating composers when available
  const nonFloating = visible.filter((c) => !isFloatingComposer(c.el));
  const pool = nonFloating.length > 0 ? nonFloating : visible;

  // 1. Focused composer wins
  const active = typeof document !== 'undefined' ? document.activeElement : null;
  if (active instanceof HTMLElement) {
    const focused = pool.find((c) => c.el === active || c.el.contains(active));
    if (focused) return focused;
  }

  // 2. Largest visible composer in primary layout (or first if jsdom 0x0 rects)
  let best = pool[0];
  let bestArea = getElementArea(best.el);
  for (let i = 1; i < pool.length; i++) {
    const area = getElementArea(pool[i].el);
    if (area > bestArea) {
      best = pool[i];
      bestArea = area;
    }
  }
  return best;
}

function queryAllCandidates(
  selectors: Array<{ strategy: string; selector: string }>,
  root: ParentNode
): Array<{ el: HTMLElement; strategy: string }> {
  const seen = new Set<HTMLElement>();
  const out: Array<{ el: HTMLElement; strategy: string }> = [];
  for (const { strategy, selector } of selectors) {
    try {
      const nodes = root.querySelectorAll(selector);
      for (const node of nodes) {
        if (node instanceof HTMLElement && !seen.has(node)) {
          seen.add(node);
          out.push({ el: node, strategy });
        }
      }
    } catch {
      // Ignore invalid selector
    }
  }
  return out;
}

function defaultReadText(composer: HTMLElement): string {
  if (composer instanceof HTMLTextAreaElement || composer instanceof HTMLInputElement) {
    return composer.value;
  }
  return composer.innerText ?? composer.textContent ?? '';
}

function defaultWriteText(composer: HTMLElement, text: string): void {
  if (composer instanceof HTMLTextAreaElement || composer instanceof HTMLInputElement) {
    const proto =
      composer instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) {
      setter.call(composer, text);
    } else {
      composer.value = text;
    }
    composer.dispatchEvent(new Event('input', { bubbles: true }));
    composer.dispatchEvent(new Event('change', { bubbles: true }));
    return;
  }

  // Contenteditable / ProseMirror / Quill:
  // Primary: focus + selectAll + execCommand('insertText')
  composer.focus();
  let insertedViaExec = false;
  try {
    if (typeof document.execCommand === 'function') {
      document.execCommand('selectAll', false);
    }
    const sel = window.getSelection();
    if (sel && sel.toString() !== defaultReadText(composer)) {
      const range = document.createRange();
      range.selectNodeContents(composer);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    if (typeof document.execCommand === 'function') {
      insertedViaExec = document.execCommand('insertText', false, text);
    }
  } catch {
    insertedViaExec = false;
  }

  if (insertedViaExec && defaultReadText(composer).trim() === text.trim()) {
    try {
      composer.dispatchEvent(
        new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text })
      );
    } catch {
      composer.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return;
  }

  // Fallback: beforeinput + ProseMirror <p> nodes + input events
  try {
    composer.dispatchEvent(
      new InputEvent('beforeinput', {
        bubbles: true,
        cancelable: true,
        inputType: 'insertReplacementText',
        data: text,
      })
    );
  } catch {
    // Older jsdom may not support InputEvent options
  }

  const lines = text.split('\n');
  const paragraphs = lines.map((line) => {
    const p = document.createElement('p');
    p.textContent = line;
    return p;
  });
  composer.replaceChildren(...paragraphs);

  try {
    composer.dispatchEvent(
      new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text })
    );
  } catch {
    composer.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

function isExcludedButton(btn: HTMLElement): boolean {
  const label = [
    btn.getAttribute('aria-label') || '',
    btn.getAttribute('title') || '',
    btn.textContent || '',
  ].join(' ');
  return EXCLUDED_BUTTON_PATTERN.test(label);
}

function findStructuralSendButton(
  root: ParentNode,
  composer?: HTMLElement | null
): HTMLElement | null {
  if (!composer) return null;

  // Walk up a few levels from the composer to search its action bar
  let container: HTMLElement | null = composer.parentElement;
  for (let depth = 0; depth < 5 && container; depth++) {
    const buttons = Array.from(container.querySelectorAll('button')).filter(
      (b): b is HTMLButtonElement =>
        b instanceof HTMLButtonElement &&
        isElementVisible(b) &&
        !b.disabled &&
        !isExcludedButton(b)
    );

    // Prefer a button appearing after the composer in DOM order
    const following = buttons.filter(
      (b) => (composer.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    );
    if (following.length > 0) {
      return following[following.length - 1];
    }
    container = container.parentElement;
  }

  void root;
  return null;
}

function createAdapter(config: {
  id: SiteId;
  hostSuffix: string;
  composerSelectors: Array<{ strategy: string; selector: string }>;
  sendSelectors: string[];
  responseSelectors: string[];
}): SiteAdapter {
  const findComposerWithStrategy = (root: ParentNode = document) => {
    const candidates = queryAllCandidates(config.composerSelectors, root);
    return pickMainComposer(candidates);
  };

  return {
    id: config.id,
    matches(url: string): boolean {
      try {
        const hostname = new URL(url).hostname.toLowerCase();
        return hostname === config.hostSuffix || hostname.endsWith(`.${config.hostSuffix}`);
      } catch {
        return false;
      }
    },
    findComposerWithStrategy,
    findComposer(root: ParentNode = document): HTMLElement | null {
      return findComposerWithStrategy(root)?.el ?? null;
    },
    resolveComposerFromEvent(
      target: EventTarget | null,
      root: ParentNode = document
    ): { el: HTMLElement; strategy: string } | null {
      if (!(target instanceof Element)) return null;
      const candidate = target.closest(
        'div.ProseMirror, [contenteditable="true"], [role="textbox"], textarea'
      );
      if (!(candidate instanceof HTMLElement) || !isElementVisible(candidate)) {
        return null;
      }
      if (isFloatingComposer(candidate)) {
        const main = findComposerWithStrategy(root);
        if (main && main.el !== candidate) return null;
      }
      const matched = config.composerSelectors.find((s) => {
        try {
          return candidate.matches(s.selector);
        } catch {
          return false;
        }
      });
      return {
        el: candidate,
        strategy: matched?.strategy ?? 'event-closest-fallback',
      };
    },
    readText: defaultReadText,
    writeText: defaultWriteText,
    findSendButton(root: ParentNode = document, composer?: HTMLElement | null): HTMLElement | null {
      for (const sel of config.sendSelectors) {
        try {
          const nodes = root.querySelectorAll(sel);
          for (const el of nodes) {
            if (
              el instanceof HTMLElement &&
              isElementVisible(el) &&
              !(el as HTMLButtonElement).disabled &&
              !isExcludedButton(el)
            ) {
              return el;
            }
          }
        } catch {
          // Ignore invalid selector
        }
      }
      return findStructuralSendButton(root, composer ?? findComposerWithStrategy(root)?.el);
    },
    findResponseContainer(root: ParentNode = document): HTMLElement | null {
      for (const sel of config.responseSelectors) {
        try {
          const nodes = root.querySelectorAll(sel);
          if (nodes.length > 0) {
            const last = nodes[nodes.length - 1];
            if (last instanceof HTMLElement) return last;
          }
        } catch {
          // Ignore
        }
      }
      return null;
    },
    selfTest(root: ParentNode = document): SiteSelfTestResult {
      const found = findComposerWithStrategy(root);
      const sendBtn = this.findSendButton(root, found?.el ?? null);
      const missing: string[] = [];
      if (!found) missing.push('composer');

      return {
        ok: Boolean(found), // Send button is optional (may not render until text is typed)
        strategy: found?.strategy ?? null,
        tag: found ? found.el.tagName.toLowerCase() : null,
        role: found ? found.el.getAttribute('role') : null,
        attributeNames: found ? Array.from(found.el.attributes).map((a) => a.name) : [],
        sendButtonFound: Boolean(sendBtn),
        missing,
      };
    },
  };
}

export const chatgptAdapter = createAdapter({
  id: 'chatgpt',
  hostSuffix: 'chatgpt.com',
  composerSelectors: [
    { strategy: 'prosemirror', selector: 'div.ProseMirror[contenteditable="true"]' },
    { strategy: 'prosemirror-any', selector: 'div.ProseMirror' },
    { strategy: 'main-contenteditable', selector: 'main [contenteditable="true"]' },
    { strategy: 'role-textbox', selector: '[role="textbox"][contenteditable="true"]' },
    { strategy: 'any-contenteditable', selector: '[contenteditable="true"]' },
    { strategy: 'textarea', selector: 'textarea' },
  ],
  sendSelectors: [
    'button[data-testid="send-button"]',
    'button[aria-label*="Send" i]',
    'form button[type="submit"]',
  ],
  responseSelectors: [
    'main div[data-message-author-role="assistant"]',
    'main [data-testid^="conversation-turn"]',
    'main article',
    'main',
  ],
});

export const claudeAdapter = createAdapter({
  id: 'claude',
  hostSuffix: 'claude.ai',
  composerSelectors: [
    { strategy: 'prosemirror', selector: 'div.ProseMirror[contenteditable="true"]' },
    { strategy: 'aria-prompt', selector: 'div[contenteditable="true"][aria-label*="Write your prompt" i]' },
    { strategy: 'fieldset-ce', selector: 'fieldset div[contenteditable="true"]' },
    { strategy: 'any-contenteditable', selector: '[contenteditable="true"]' },
    { strategy: 'textarea', selector: 'textarea' },
  ],
  sendSelectors: [
    'button[aria-label*="Send Message" i]',
    'button[aria-label*="Send" i]',
    'button[type="submit"]',
  ],
  responseSelectors: [
    'div[data-is-streaming]',
    'main .font-claude-message',
    'main',
  ],
});

export const geminiAdapter = createAdapter({
  id: 'gemini',
  hostSuffix: 'gemini.google.com',
  composerSelectors: [
    { strategy: 'rich-ql-editor', selector: 'rich-textarea div.ql-editor[contenteditable="true"]' },
    { strategy: 'ql-editor', selector: 'div.ql-editor[contenteditable="true"]' },
    { strategy: 'role-textbox', selector: '[contenteditable="true"][role="textbox"]' },
    { strategy: 'textarea', selector: 'textarea' },
  ],
  sendSelectors: [
    'button.send-button',
    'button[aria-label*="Send message" i]',
    'button[aria-label*="Send" i]',
    'button[mattooltip*="Send" i]',
  ],
  responseSelectors: ['model-response', 'message-content', 'main'],
});

export const ALL_SITE_ADAPTERS: SiteAdapter[] = [
  chatgptAdapter,
  claudeAdapter,
  geminiAdapter,
];

export function findMatchingAdapter(url: string): SiteAdapter | null {
  return ALL_SITE_ADAPTERS.find((a) => a.matches(url)) ?? null;
}
