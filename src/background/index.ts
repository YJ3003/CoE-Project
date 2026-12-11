/**
 * Privacy Shield - Background Service Worker (Manifest V3)
 * Operates purely locally. No telemetry, no external network requests.
 * Hosts PrivacyEngine and volatile per-tab pseudonymization sessions.
 */

import { applyDecisions, defaultPrivacyEngine, SerializedSessionMapping } from '../privacy-engine';
import { AlignmentDecision, ScanOptions } from '../privacy-engine/types';
import {
  SiteId,
  getEnabledSites,
  injectIntoOpenTabs,
  registerSiteScript,
  saveEnabledSites,
  siteIdFromOrigin,
  syncRegisteredScripts,
  unregisterSiteScript,
} from './siteAccess';

export interface SiteHealthStatus {
  healthy: boolean;
  error?: string;
  checkedAt: string;
}

// Volatile in-memory state per tab, backed by chrome.storage.session so it survives MV3 worker eviction
// while still staying strictly in RAM (never written to disk, cleared on browser exit or tab close).
const tabSessions = new Map<number, string>();
const tabKeepOverrides = new Map<number, Set<string>>();
const siteHealth = new Map<SiteId, SiteHealthStatus>();

interface PersistedTabState {
  sessionId: string;
  mapping: SerializedSessionMapping | null;
  kept: string[];
}

function tabStorageKey(tabId: number): string {
  return `ps_tab_session_${tabId}`;
}

async function hydrateTabSession(tabId: number): Promise<string | undefined> {
  const existingId = tabSessions.get(tabId);
  const pseudonymizer = defaultPrivacyEngine.getPseudonymizer();
  if (existingId && pseudonymizer.hasActiveSession(existingId)) {
    return existingId;
  }

  const sessionStorage = chrome.storage?.session;
  if (!sessionStorage) {
    return existingId;
  }

  try {
    const key = tabStorageKey(tabId);
    const stored = await sessionStorage.get(key);
    const data = stored?.[key] as PersistedTabState | undefined;
    if (!data?.sessionId) {
      return undefined;
    }

    tabSessions.set(tabId, data.sessionId);
    if (data.mapping) {
      pseudonymizer.importSession(data.sessionId, data.mapping);
    }
    if (Array.isArray(data.kept) && data.kept.length > 0) {
      tabKeepOverrides.set(tabId, new Set(data.kept));
    }
    return data.sessionId;
  } catch {
    return existingId;
  }
}

async function persistTabSession(tabId: number): Promise<void> {
  const sessionStorage = chrome.storage?.session;
  const sessionId = tabSessions.get(tabId);
  if (!sessionStorage || !sessionId) return;

  try {
    const pseudonymizer = defaultPrivacyEngine.getPseudonymizer();
    const payload: PersistedTabState = {
      sessionId,
      mapping: pseudonymizer.exportSession(sessionId),
      kept: Array.from(tabKeepOverrides.get(tabId) ?? []),
    };
    await sessionStorage.set({ [tabStorageKey(tabId)]: payload });
  } catch {
    // Non-fatal: in-memory session still works for the active worker lifetime
  }
}

async function clearTabSession(tabId: number): Promise<void> {
  const sessionId = tabSessions.get(tabId);
  if (sessionId) {
    defaultPrivacyEngine.clearPseudonymSession(sessionId);
    tabSessions.delete(tabId);
  }
  tabKeepOverrides.delete(tabId);

  try {
    await chrome.storage?.session?.remove(tabStorageKey(tabId));
  } catch {
    // Ignore cleanup errors
  }
}

function entityKey(type: string, value: string): string {
  return `${type}:${value}`;
}

// In MV3 Service Workers there is no DOM/window for onnxruntime-web WASM workers.
// Use fast heuristics_only mode in the service worker so scans finish in <5ms with zero runtime errors.
if (typeof document === 'undefined') {
  defaultPrivacyEngine.setContextualNerMode('heuristics_only');
}

console.log('[Privacy Shield] Background service worker initialized in local-only mode.');

// When chrome.permissions.request() is called from the popup, Chrome's permission prompt
// closes the popup before the promise resolves. Handle onAdded/onRemoved here so registration
// and open-tab injection always complete reliably.
chrome.permissions?.onAdded?.addListener(async (permissions) => {
  const origins = permissions.origins || [];
  const current = await getEnabledSites();
  const next = new Set<SiteId>(current);
  for (const origin of origins) {
    const siteId = siteIdFromOrigin(origin);
    if (siteId) {
      next.add(siteId);
      await registerSiteScript(siteId).catch(() => {});
      await injectIntoOpenTabs(siteId).catch(() => {});
    }
  }
  await saveEnabledSites(Array.from(next));
});

chrome.permissions?.onRemoved?.addListener(async (permissions) => {
  const origins = permissions.origins || [];
  const current = await getEnabledSites();
  let next = [...current];
  for (const origin of origins) {
    const siteId = siteIdFromOrigin(origin);
    if (siteId) {
      next = next.filter((id) => id !== siteId);
      await unregisterSiteScript(siteId).catch(() => {});
    }
  }
  await saveEnabledSites(next);
});

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    console.log('[Privacy Shield] Installed successfully.');
  }
  void syncRegisteredScripts();
});

chrome.runtime.onStartup?.addListener(() => {
  void syncRegisteredScripts();
});

chrome.tabs?.onRemoved?.addListener((tabId) => {
  void clearTabSession(tabId);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message !== 'object') {
    return false;
  }

  const tabId = sender.tab?.id;

  if (message.type === 'PRIVACY_SHIELD_PING') {
    sendResponse({
      status: 'ok',
      version: '0.2.0',
      phase: 'Phase 4 - Opt-In Submit-Time Guard',
      mode: 'local-first',
    });
    return false;
  }

  if (message.type === 'PRIVACY_SHIELD_SCAN') {
    const text = message.payload?.text || '';
    const options: ScanOptions = message.payload?.options || {};

    defaultPrivacyEngine
      .scan(text, options)
      .then((result) => sendResponse({ success: true, result }))
      .catch((error) =>
        sendResponse({
          success: false,
          error: error instanceof Error ? error.message : 'Unknown scanning error',
        })
      );
    return true;
  }

  if (message.type === 'PRIVACY_SHIELD_GUARD_SCAN') {
    const text: string = message.payload?.text || '';
    const destinationUrl: string | undefined = message.payload?.url;

    defaultPrivacyEngine
      .scan(text, {
        runAlignment: true,
        contextMetadata: destinationUrl ? { destinationUrl } : undefined,
      })
      .then(async (result) => {
        // Remember user's KEEP choices for this tab session only
        if (tabId !== undefined && result.alignment) {
          await hydrateTabSession(tabId);
          const kept = tabKeepOverrides.get(tabId);
          if (kept && kept.size > 0) {
            for (const entity of result.entities) {
              if (kept.has(entityKey(entity.type, entity.value))) {
                const aligned = result.alignment.perEntity.find((p) => p.entityId === entity.id);
                if (aligned) {
                  aligned.decision = 'KEEP';
                  aligned.reason = 'Remembered your Keep choice for this tab session.';
                }
              }
            }
          }
        }
        sendResponse({ success: true, result });
      })
      .catch((error) =>
        sendResponse({
          success: false,
          error: error instanceof Error ? error.message : 'Guard scan failed',
        })
      );
    return true;
  }

  if (message.type === 'PRIVACY_SHIELD_GUARD_APPLY') {
    (async () => {
      const text: string = message.payload?.text || '';
      const entities = message.payload?.entities || [];
      const decisions: Record<string, AlignmentDecision> = message.payload?.decisions || {};
      const pseudonymizer = defaultPrivacyEngine.getPseudonymizer();

      let sessionId = tabId !== undefined ? await hydrateTabSession(tabId) : undefined;
      if (!sessionId) {
        sessionId = pseudonymizer.createSession();
        if (tabId !== undefined) {
          tabSessions.set(tabId, sessionId);
        }
      }

      // Remember any KEEP choices for the current tab session
      if (tabId !== undefined) {
        let keptSet = tabKeepOverrides.get(tabId);
        if (!keptSet) {
          keptSet = new Set<string>();
          tabKeepOverrides.set(tabId, keptSet);
        }
        for (const entity of entities) {
          if (decisions[entity.id] === 'KEEP') {
            keptSet.add(entityKey(entity.type, entity.value));
          }
        }
      }

      const applied = applyDecisions(text, entities, decisions, pseudonymizer, sessionId);
      if (tabId !== undefined) {
        await persistTabSession(tabId);
      }
      sendResponse({ success: true, applied });
    })().catch((error) => {
      sendResponse({
        success: false,
        error: error instanceof Error ? error.message : 'Apply decisions failed',
      });
    });
    return true;
  }

  if (message.type === 'PRIVACY_SHIELD_GUARD_RESTORE') {
    (async () => {
      const text: string = message.payload?.text || '';
      const sessionId = tabId !== undefined ? await hydrateTabSession(tabId) : undefined;
      if (!sessionId) {
        sendResponse({ success: true, restoredText: text, hasSession: false });
        return;
      }
      const restoredText = defaultPrivacyEngine.depseudonymize(text, sessionId);
      sendResponse({ success: true, restoredText, hasSession: true });
    })().catch(() => {
      sendResponse({
        success: true,
        restoredText: message.payload?.text || '',
        hasSession: false,
      });
    });
    return true;
  }

  if (message.type === 'PRIVACY_SHIELD_SITE_HEALTH') {
    const siteId = message.payload?.siteId as SiteId | undefined;
    if (siteId) {
      siteHealth.set(siteId, {
        healthy: Boolean(message.payload?.healthy),
        error: message.payload?.error,
        checkedAt: new Date().toISOString(),
      });
    }
    sendResponse({ success: true });
    return false;
  }

  if (message.type === 'PRIVACY_SHIELD_GET_SITE_HEALTH') {
    const snapshot: Record<string, SiteHealthStatus> = {};
    for (const [k, v] of siteHealth.entries()) {
      snapshot[k] = v;
    }
    sendResponse({ success: true, health: snapshot });
    return false;
  }

  return false;
});
