import { ScanResult } from '../../privacy-engine/types';
import { SiteAdapter } from '../sites/adapters';
import { BannerChoice, showFailOpenNotice, showGuardBanner } from './banner';
import { psLog } from './debugLog';
import { GuardEngineClient } from './messaging';

export interface InterceptorOptions {
  adapter: SiteAdapter;
  client: GuardEngineClient;
  confirmBanner?: (scanResult: ScanResult) => Promise<BannerChoice>;
  notifyFailOpen?: (message: string) => void;
  root?: Document | HTMLElement;
}

export interface InterceptorHandle {
  detach(): void;
}

/**
 * Attach capture-phase submit-time listeners on document (Enter without Shift/IME, or Send click).
 * Resolves composer at event time (never cached) so React re-renders never detach it.
 * NEVER attaches input/keyup/paste listeners and NEVER reads composer text until submit.
 */
export function attachSubmitInterceptor(options: InterceptorOptions): InterceptorHandle {
  const {
    adapter,
    client,
    confirmBanner = showGuardBanner,
    notifyFailOpen = showFailOpenNotice,
    root = document,
  } = options;

  let isResubmitting = false;
  let isProcessing = false;

  const triggerProgrammaticSubmit = (composer: HTMLElement) => {
    isResubmitting = true;
    try {
      const sendBtn = adapter.findSendButton(root, composer);
      if (sendBtn && !(sendBtn as HTMLButtonElement).disabled) {
        psLog('resubmit:click', { strategy: 'send-button' });
        sendBtn.click();
      } else {
        psLog('resubmit:enter', { strategy: 'keyboard-enter' });
        composer.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Enter',
            code: 'Enter',
            keyCode: 13,
            which: 13,
            bubbles: true,
            cancelable: true,
          })
        );
      }
    } finally {
      isResubmitting = false;
    }
  };

  const handleSubmitTrigger = async (composer: HTMLElement) => {
    if (isProcessing) return;
    isProcessing = true;

    try {
      // Read composer text ONCE on submit
      const text = adapter.readText(composer);
      if (!text || text.trim().length === 0) {
        triggerProgrammaticSubmit(composer);
        return;
      }

      const url = typeof window !== 'undefined' ? window.location.href : '';
      psLog('message:to-background', { siteId: adapter.id, length: text.length });
      const scanResult = await client.scan(text, url);
      psLog('message:reply', { entities: scanResult.entities.length });

      if (!scanResult || scanResult.entities.length === 0) {
        triggerProgrammaticSubmit(composer);
        return;
      }

      const choice = await confirmBanner(scanResult);
      if (choice.action === 'cancel') {
        return;
      }

      if (choice.action === 'send_original') {
        triggerProgrammaticSubmit(composer);
        return;
      }

      const applied = await client.apply(text, scanResult.entities, choice.decisions);
      // Use [[TYPE_N]] wire format so Markdown/HTML renderers on ChatGPT/Claude/Gemini never strip <TYPE_N> as an HTML tag
      const wireText = applied.sanitizedText.replace(/<([A-Z]+(?:_[A-Z]+)*_\d+)>/g, '[[$1]]');
      adapter.writeText(composer, wireText);
      // Allow ProseMirror / Quill / React one tick to flush the updated text before submitting
      await new Promise((resolve) => setTimeout(resolve, 40));
      triggerProgrammaticSubmit(composer);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown guard error';
      psLog('exception:fail-open', { error: msg });
      client.reportHealth(adapter.id, false, msg);
      notifyFailOpen('Privacy Shield could not protect this message');
      triggerProgrammaticSubmit(composer);
    } finally {
      isProcessing = false;
    }
  };

  const onKeyDown = (e: Event) => {
    if (isResubmitting) return;
    const ke = e as KeyboardEvent;
    if (ke.key !== 'Enter' || ke.shiftKey || ke.isComposing || ke.keyCode === 229) {
      return;
    }

    const resolved = adapter.resolveComposerFromEvent(ke.target, root);
    if (!resolved) return;

    psLog('intercept:enter', { strategy: resolved.strategy });
    ke.preventDefault();
    ke.stopPropagation();
    if (typeof ke.stopImmediatePropagation === 'function') {
      ke.stopImmediatePropagation();
    }

    void handleSubmitTrigger(resolved.el);
  };

  const onClick = (e: Event) => {
    if (isResubmitting) return;
    const target = e.target as Node | null;
    if (!target) return;

    const composerInfo = adapter.findComposerWithStrategy(root);
    const sendBtn = adapter.findSendButton(root, composerInfo?.el ?? null);
    if (!sendBtn || !sendBtn.contains(target)) {
      return;
    }

    if (!composerInfo) {
      psLog('exception:no-composer-on-click');
      client.reportHealth(adapter.id, false, 'Composer not found on send click');
      notifyFailOpen('Privacy Shield could not protect this message');
      return;
    }

    psLog('intercept:click', { strategy: composerInfo.strategy });
    e.preventDefault();
    e.stopPropagation();
    if (typeof e.stopImmediatePropagation === 'function') {
      e.stopImmediatePropagation();
    }

    void handleSubmitTrigger(composerInfo.el);
  };

  root.addEventListener('keydown', onKeyDown, true);
  root.addEventListener('click', onClick, true);
  psLog('listeners:attached', { siteId: adapter.id });

  return {
    detach() {
      root.removeEventListener('keydown', onKeyDown, true);
      root.removeEventListener('click', onClick, true);
    },
  };
}
