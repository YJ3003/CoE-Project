import { SiteAdapter } from '../sites/adapters';
import { psLog } from './debugLog';
import { GuardEngineClient } from './messaging';

// Matches [[TYPE_1]], \[\[TYPE\_1\]\], <TYPE_1>, &lt;TYPE_1&gt;, \<TYPE_1\>, and \<TYPE\_1\>
const TOKEN_REGEX =
  /(?:\[\[|\\\[\\\[|<|&lt;|\\<)([A-Z]+(?:_[A-Z]+)*\\?_\d+)(?:\]\]|\\\]\\\]|>|&gt;|\\>)/g;

export interface RestorerHandle {
  restoreOnce(): Promise<number>;
  disconnect(): void;
}

export interface RestorerOptions {
  adapter: SiteAdapter;
  client: GuardEngineClient;
  root?: Document | HTMLElement;
  throttleMs?: number;
}

function canonicalizeToken(capturedInner: string): string {
  return `<${capturedInner.replace(/\\/g, '')}>`;
}

function createRestoredSpan(originalValue: string): HTMLSpanElement {
  const span = document.createElement('span');
  span.setAttribute('data-ps-restored', 'true');
  span.setAttribute('title', 'Restored locally');
  span.style.textDecoration = 'underline dotted rgba(52, 211, 153, 0.8)';
  span.style.textUnderlineOffset = '2px';
  span.textContent = originalValue;
  return span;
}

function collectTextNodes(container: Node): Text[] {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (parent.closest('[data-ps-restored="true"]')) return NodeFilter.FILTER_REJECT;
      if (parent.closest('[contenteditable="true"], textarea, input, script, style')) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  let current = walker.nextNode();
  while (current) {
    nodes.push(current as Text);
    current = walker.nextNode();
  }
  return nodes;
}

/**
 * Restore pseudonym tokens inside `container` by walking text nodes (never using innerHTML).
 * Handles single text nodes, adjacent split text nodes, nested elements, and HTML/markdown escapes.
 */
export async function restoreTokensInContainer(
  container: Node,
  client: GuardEngineClient
): Promise<number> {
  const textNodes = collectTextNodes(container);
  if (textNodes.length === 0) return 0;

  // Build virtual concatenated text across text nodes to detect tokens split across nodes/elements
  const segments: Array<{ node: Text; start: number; end: number }> = [];
  let combined = '';
  for (const node of textNodes) {
    const val = node.nodeValue ?? '';
    const start = combined.length;
    combined += val;
    segments.push({ node, start, end: combined.length });
  }

  const matches = Array.from(combined.matchAll(TOKEN_REGEX));
  if (matches.length === 0) return 0;

  // Resolve unique canonical tokens from volatile session memory
  const tokenToOriginal = new Map<string, string>();
  for (const m of matches) {
    const canonical = canonicalizeToken(m[1]);
    if (!tokenToOriginal.has(canonical)) {
      try {
        const res = await client.restore(canonical);
        if (res.hasSession && res.restoredText !== canonical) {
          tokenToOriginal.set(canonical, res.restoredText);
        }
      } catch {
        // Graceful degradation if worker evicted or unavailable
      }
    }
  }

  if (tokenToOriginal.size === 0) return 0;

  let restoredCount = 0;

  // Process matches in reverse order so earlier segment offsets stay valid
  for (let i = matches.length - 1; i >= 0; i--) {
    const m = matches[i];
    if (m.index === undefined) continue;
    const canonical = canonicalizeToken(m[1]);
    const original = tokenToOriginal.get(canonical);
    if (!original) continue;

    const matchStart = m.index;
    const matchEnd = matchStart + m[0].length;

    const touched = segments.filter((s) => s.end > matchStart && s.start < matchEnd);
    if (touched.length === 0) continue;

    const first = touched[0];
    const firstNode = first.node;
    const firstParent = firstNode.parentNode;
    if (!firstParent) continue;

    const firstText = firstNode.nodeValue ?? '';
    const localStart = matchStart - first.start;
    const localEndInFirst = Math.min(firstText.length, matchEnd - first.start);

    const beforeText = firstText.slice(0, localStart);
    const afterTextInFirst = firstText.slice(localEndInFirst);

    if (touched.length === 1) {
      // Token lies within a single text node
      firstNode.nodeValue = beforeText;
      const span = createRestoredSpan(original);
      const afterNode = afterTextInFirst ? document.createTextNode(afterTextInFirst) : null;
      const ref = firstNode.nextSibling;
      firstParent.insertBefore(span, ref);
      if (afterNode) firstParent.insertBefore(afterNode, ref);
    } else {
      // Token spans multiple text nodes / nested elements
      firstNode.nodeValue = beforeText;
      const span = createRestoredSpan(original);
      firstParent.insertBefore(span, firstNode.nextSibling);

      for (let k = 1; k < touched.length; k++) {
        const seg = touched[k];
        const segText = seg.node.nodeValue ?? '';
        const cutEnd = Math.min(segText.length, matchEnd - seg.start);
        seg.node.nodeValue = segText.slice(cutEnd);
      }
    }

    restoredCount++;
  }

  return restoredCount;
}

/**
 * Attach a throttled MutationObserver to the site's response container.
 * Disconnects when the tab is hidden and never sends restored text anywhere.
 */
export function attachResponseRestorer(options: RestorerOptions): RestorerHandle {
  const { adapter, client, root = document, throttleMs = 150 } = options;

  let observer: MutationObserver | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let isRestoring = false;

  const restoreOnce = async (): Promise<number> => {
    if (isRestoring) return 0;
    const container = adapter.findResponseContainer(root);
    if (!container) return 0;
    isRestoring = true;
    try {
      const count = await restoreTokensInContainer(container, client);
      if (count > 0) {
        psLog('restorer:applied', { count });
      }
      return count;
    } finally {
      isRestoring = false;
    }
  };

  const scheduleRestore = () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      void restoreOnce();
    }, throttleMs);
  };

  const connect = () => {
    if (observer || typeof MutationObserver === 'undefined') return;
    const target = adapter.findResponseContainer(root) ?? (root instanceof Document ? root.body : root);
    if (!target) return;
    observer = new MutationObserver(() => {
      if (!isRestoring) scheduleRestore();
    });
    observer.observe(target, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  };

  const disconnect = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    observer?.disconnect();
    observer = null;
  };

  const onVisibilityChange = () => {
    if (document.hidden) {
      disconnect();
    } else {
      connect();
      void restoreOnce();
    }
  };

  connect();
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  return {
    restoreOnce,
    disconnect() {
      disconnect();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    },
  };
}
