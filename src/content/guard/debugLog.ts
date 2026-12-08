const DEBUG_STORAGE_KEY = 'ps_debug';

let debugEnabled = false;

if (typeof chrome !== 'undefined' && chrome.storage?.local) {
  chrome.storage.local
    .get(DEBUG_STORAGE_KEY)
    .then((res) => {
      debugEnabled = Boolean(res?.[DEBUG_STORAGE_KEY]);
    })
    .catch(() => {});

  chrome.storage.onChanged?.addListener((changes, area) => {
    if (area === 'local' && DEBUG_STORAGE_KEY in changes) {
      debugEnabled = Boolean(changes[DEBUG_STORAGE_KEY].newValue);
    }
  });
}

export function isDebugEnabled(): boolean {
  return debugEnabled;
}

/**
 * Debug logger gated behind `ps_debug` in chrome.storage.local (default off).
 * Never log user text or PII values.
 */
export function psLog(stage: string, detail?: Record<string, unknown>): void {
  if (!debugEnabled) return;
  if (detail) {
    console.log(`[PrivacyShield] ${stage}`, detail);
  } else {
    console.log(`[PrivacyShield] ${stage}`);
  }
}
