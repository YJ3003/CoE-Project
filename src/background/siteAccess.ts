export type SiteId = 'chatgpt' | 'claude' | 'gemini';

export interface SiteDefinition {
  id: SiteId;
  name: string;
  origin: string;
  hostname: string;
}

export const SITE_DEFINITIONS: Record<SiteId, SiteDefinition> = {
  chatgpt: {
    id: 'chatgpt',
    name: 'ChatGPT',
    origin: 'https://chatgpt.com/*',
    hostname: 'chatgpt.com',
  },
  claude: {
    id: 'claude',
    name: 'Claude',
    origin: 'https://claude.ai/*',
    hostname: 'claude.ai',
  },
  gemini: {
    id: 'gemini',
    name: 'Gemini',
    origin: 'https://gemini.google.com/*',
    hostname: 'gemini.google.com',
  },
};

export const ENABLED_SITES_STORAGE_KEY = 'ps_enabled_sites';

export function siteIdFromOrigin(origin: string): SiteId | null {
  for (const def of Object.values(SITE_DEFINITIONS)) {
    if (def.origin === origin || origin.includes(def.hostname)) {
      return def.id;
    }
  }
  return null;
}

export async function injectIntoOpenTabs(siteId: SiteId): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.tabs?.query || !chrome.scripting?.executeScript) {
    return;
  }
  try {
    const tabs = await chrome.tabs.query({ url: SITE_DEFINITIONS[siteId].origin });
    for (const tab of tabs) {
      if (tab.id !== undefined) {
        chrome.scripting
          .executeScript({ target: { tabId: tab.id }, files: ['guard.js'] })
          .catch(() => {});
      }
    }
  } catch {
    // Non-fatal
  }
}

function scriptIdForSite(siteId: SiteId): string {
  return `ps-guard-${siteId}`;
}

/**
 * Read ONLY the list of enabled site IDs from chrome.storage.local.
 * No user text or mappings are ever stored.
 */
export async function getEnabledSites(): Promise<SiteId[]> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return [];
  const data = await chrome.storage.local.get(ENABLED_SITES_STORAGE_KEY);
  const raw = data?.[ENABLED_SITES_STORAGE_KEY];
  if (!Array.isArray(raw)) return [];
  return raw.filter((id): id is SiteId => id in SITE_DEFINITIONS);
}

export async function saveEnabledSites(sites: SiteId[]): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return;
  await chrome.storage.local.set({ [ENABLED_SITES_STORAGE_KEY]: sites });
}

export async function hasSitePermission(siteId: SiteId): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.permissions?.contains) return false;
  const def = SITE_DEFINITIONS[siteId];
  return chrome.permissions.contains({ origins: [def.origin] });
}

/**
 * Request optional host permission for a single site (must be called from a user gesture).
 */
export async function requestSitePermission(siteId: SiteId): Promise<boolean> {
  if (typeof chrome === 'undefined' || !chrome.permissions?.request) return false;
  const def = SITE_DEFINITIONS[siteId];
  return chrome.permissions.request({ origins: [def.origin] });
}

const registrationLocks = new Map<SiteId, Promise<void>>();

export async function registerSiteScript(siteId: SiteId): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.scripting?.registerContentScripts) return;

  const prev = registrationLocks.get(siteId) ?? Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(async () => {
      const def = SITE_DEFINITIONS[siteId];
      const id = scriptIdForSite(siteId);
      const scriptConfig = {
        id,
        matches: [def.origin],
        js: ['guard.js'],
        runAt: 'document_idle' as const,
      };

      try {
        await chrome.scripting.unregisterContentScripts({ ids: [id] });
      } catch {
        // Not registered yet
      }

      try {
        await chrome.scripting.registerContentScripts([scriptConfig]);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('Duplicate script ID') && chrome.scripting.updateContentScripts) {
          await chrome.scripting.updateContentScripts([scriptConfig]);
        } else {
          throw err;
        }
      }
    });

  registrationLocks.set(siteId, next);
  try {
    await next;
  } finally {
    if (registrationLocks.get(siteId) === next) {
      registrationLocks.delete(siteId);
    }
  }
}

export async function unregisterSiteScript(siteId: SiteId): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.scripting?.unregisterContentScripts) return;
  try {
    await chrome.scripting.unregisterContentScripts({ ids: [scriptIdForSite(siteId)] });
  } catch {
    // Already unregistered
  }
}

/**
 * Enable or disable submit-time protection for a site.
 * Requests optional host permission when enabling; registers/unregisters dynamic script.
 */
export async function setSiteEnabled(
  siteId: SiteId,
  enable: boolean
): Promise<{ enabled: boolean; sites: SiteId[]; error?: string }> {
  const current = await getEnabledSites();

  if (enable) {
    const granted = await requestSitePermission(siteId);
    if (!granted) {
      return {
        enabled: false,
        sites: current,
        error: `Permission denied for ${SITE_DEFINITIONS[siteId].name}.`,
      };
    }
    await registerSiteScript(siteId);
    await injectIntoOpenTabs(siteId);
    const next = Array.from(new Set([...current, siteId]));
    await saveEnabledSites(next);
    return { enabled: true, sites: next };
  }

  await unregisterSiteScript(siteId);
  if (typeof chrome !== 'undefined' && chrome.permissions?.remove) {
    try {
      await chrome.permissions.remove({ origins: [SITE_DEFINITIONS[siteId].origin] });
    } catch {
      // Optional removal may fail if not granted; ignore
    }
  }
  const next = current.filter((id) => id !== siteId);
  await saveEnabledSites(next);
  return { enabled: false, sites: next };
}

/**
 * Re-sync dynamically registered content scripts on startup/install.
 */
export async function syncRegisteredScripts(): Promise<void> {
  const enabled = await getEnabledSites();
  for (const siteId of Object.keys(SITE_DEFINITIONS) as SiteId[]) {
    if (enabled.includes(siteId) && (await hasSitePermission(siteId))) {
      await registerSiteScript(siteId);
    } else {
      await unregisterSiteScript(siteId);
    }
  }
}
