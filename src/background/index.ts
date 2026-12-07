/**
 * Privacy Shield - Background Service Worker (Manifest V3)
 * Operates purely locally. No telemetry, no external network requests.
 */

import { defaultPrivacyEngine } from '../privacy-engine';
import { ScanOptions } from '../privacy-engine/types';

console.log('[Privacy Shield] Background service worker initialized in local-only mode.');

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    console.log('[Privacy Shield] Installed successfully. Phase 1 active.');
  }
});

// Handle incoming messages from popup or content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== 'object') {
    return false;
  }

  if (message.type === 'PRIVACY_SHIELD_PING') {
    sendResponse({
      status: 'ok',
      version: '0.1.0',
      phase: 'Phase 1 - Deterministic Foundation',
      mode: 'local-first',
    });
    return false;
  }

  if (message.type === 'PRIVACY_SHIELD_SCAN') {
    const text = message.payload?.text || '';
    const options: ScanOptions = message.payload?.options || {};

    defaultPrivacyEngine
      .scan(text, options)
      .then((result) => {
        sendResponse({ success: true, result });
      })
      .catch((error) => {
        sendResponse({
          success: false,
          error: error instanceof Error ? error.message : 'Unknown scanning error',
        });
      });

    return true; // Keep channel open for async response
  }

  return false;
});
