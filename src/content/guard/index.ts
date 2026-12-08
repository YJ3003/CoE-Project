import { findMatchingAdapter } from '../sites/adapters';
import { showFailOpenNotice } from './banner';
import { psLog } from './debugLog';
import { chromeGuardClient } from './messaging';
import { attachResponseRestorer } from './responseRestorer';
import { attachSubmitInterceptor } from './submitInterceptor';

declare global {
  interface Window {
    __psGuardAttached?: boolean;
  }
}

/**
 * Entry point for the dynamically registered Phase 4 submit-time guard script.
 * Only injected into sites where the user explicitly granted optional host permission.
 */
function initGuard(): void {
  if (window.__psGuardAttached) return;
  const adapter = findMatchingAdapter(window.location.href);
  if (!adapter) return;
  window.__psGuardAttached = true;

  psLog('script:loaded', { siteId: adapter.id });

  const reportSelfTest = () => {
    const health = adapter.selfTest(document);
    psLog('composer:selftest', {
      ok: health.ok,
      strategy: health.strategy,
      tag: health.tag,
      role: health.role,
      attributeNames: health.attributeNames,
      sendButtonFound: health.sendButtonFound,
    });
    chromeGuardClient.reportHealth(
      adapter.id,
      health.ok,
      health.ok ? undefined : `Missing selectors: ${health.missing.join(', ')}`
    );
    return health;
  };

  const initial = reportSelfTest();
  if (!initial.ok) {
    setTimeout(() => {
      const retry = reportSelfTest();
      if (!retry.ok) {
        showFailOpenNotice('Privacy Shield could not protect this message');
      }
    }, 2500);
  }

  attachSubmitInterceptor({
    adapter,
    client: chromeGuardClient,
  });

  attachResponseRestorer({
    adapter,
    client: chromeGuardClient,
  });

  if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type === 'PRIVACY_SHIELD_GUARD_PING') {
        const selfTest = adapter.selfTest(document);
        sendResponse({
          running: true,
          siteId: adapter.id,
          selfTest,
        });
        return false;
      }
      return false;
    });
  }
}

initGuard();
