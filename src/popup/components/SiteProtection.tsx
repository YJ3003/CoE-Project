import React, { useEffect, useState } from 'react';
import { ShieldCheck, AlertCircle, Globe, Activity } from 'lucide-react';
import {
  SITE_DEFINITIONS,
  SiteId,
  getEnabledSites,
  hasSitePermission,
  setSiteEnabled,
} from '../../background/siteAccess';

interface SiteHealthEntry {
  healthy: boolean;
  error?: string;
  checkedAt: string;
}

interface DiagnosticsResult {
  siteId?: string;
  checks: Array<{ label: string; pass: boolean; detail: string }>;
}

export const SiteProtection: React.FC = () => {
  const [enabledSites, setEnabledSites] = useState<SiteId[]>([]);
  const [healthMap, setHealthMap] = useState<Record<string, SiteHealthEntry>>({});
  const [busySite, setBusySite] = useState<SiteId | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsResult | null>(null);

  const isExtensionEnv = typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);

  useEffect(() => {
    if (!isExtensionEnv) return;
    (async () => {
      try {
        const stored = await getEnabledSites();
        const verified: SiteId[] = [];
        for (const siteId of Object.keys(SITE_DEFINITIONS) as SiteId[]) {
          const granted = await hasSitePermission(siteId);
          if (granted || stored.includes(siteId)) {
            if (granted) verified.push(siteId);
          }
        }
        setEnabledSites(verified);
      } catch {
        // Ignore
      }
    })();
    if (chrome.runtime?.sendMessage) {
      chrome.runtime.sendMessage({ type: 'PRIVACY_SHIELD_GET_SITE_HEALTH' }, (res) => {
        if (!chrome.runtime.lastError && res?.success && res.health) {
          setHealthMap(res.health);
        }
      });
    }
  }, [isExtensionEnv]);

  const handleToggle = async (siteId: SiteId) => {
    if (!isExtensionEnv || busySite) return;
    setBusySite(siteId);
    setStatusError(null);
    const currentlyEnabled = enabledSites.includes(siteId);
    try {
      const res = await setSiteEnabled(siteId, !currentlyEnabled);
      setEnabledSites(res.sites);
      if (res.error) setStatusError(res.error);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Failed to update site permission.');
    } finally {
      setBusySite(null);
    }
  };

  const handleRunDiagnostics = async () => {
    if (!isExtensionEnv || !chrome.tabs?.query) return;
    const checks: Array<{ label: string; pass: boolean; detail: string }> = [];

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const url = tab?.url || '';
    const matchedSite = (Object.keys(SITE_DEFINITIONS) as SiteId[]).find((id) =>
      url.includes(SITE_DEFINITIONS[id].hostname)
    );

    const permOk = matchedSite ? await hasSitePermission(matchedSite) : false;
    checks.push({
      label: 'Permission granted',
      pass: permOk,
      detail: matchedSite ? SITE_DEFINITIONS[matchedSite].hostname : 'Not on ChatGPT/Claude/Gemini',
    });

    let scriptRegistered = false;
    if (matchedSite && chrome.scripting?.getRegisteredContentScripts) {
      try {
        const reg = await chrome.scripting.getRegisteredContentScripts({
          ids: [`ps-guard-${matchedSite}`],
        });
        scriptRegistered = reg.length > 0;
      } catch {
        scriptRegistered = false;
      }
    }
    checks.push({
      label: 'Script registered',
      pass: scriptRegistered,
      detail: scriptRegistered ? `ps-guard-${matchedSite}` : 'Not registered',
    });

    const bgReachable = await new Promise<boolean>((resolve) => {
      chrome.runtime.sendMessage({ type: 'PRIVACY_SHIELD_PING' }, (res) => {
        resolve(!chrome.runtime.lastError && res?.status === 'ok');
      });
    });
    checks.push({
      label: 'Background reachable',
      pass: bgReachable,
      detail: bgReachable ? 'OK' : 'Unreachable',
    });

    let scriptRunning = false;
    let composerDetail = 'Not checked';
    let composerOk = false;
    let sendDetail = 'Not checked';
    let sendOk = false;

    if (tab?.id) {
      const pingRes = await new Promise<any>((resolve) => {
        chrome.tabs.sendMessage(tab.id!, { type: 'PRIVACY_SHIELD_GUARD_PING' }, (res) => {
          if (chrome.runtime.lastError) resolve(null);
          else resolve(res);
        });
      });

      if (pingRes?.running) {
        scriptRunning = true;
        const st = pingRes.selfTest;
        composerOk = Boolean(st?.ok);
        composerDetail = st?.ok
          ? `${st.strategy} (${st.tag}, attrs: ${(st.attributeNames || []).join(',')})`
          : 'No composer matched';
        sendOk = Boolean(st?.sendButtonFound);
        sendDetail = sendOk ? 'Found' : 'Not rendered yet (Enter still works)';
      }
    }

    checks.push({
      label: 'Script running (ping)',
      pass: scriptRunning,
      detail: scriptRunning ? 'Active' : 'No response',
    });
    checks.push({
      label: 'Composer matched',
      pass: composerOk,
      detail: composerDetail,
    });
    checks.push({
      label: 'Send button',
      pass: sendOk,
      detail: sendDetail,
    });

    setDiagnostics({ siteId: matchedSite, checks });
  };

  return (
    <section className="ps-site-protection" aria-label="Site protection">
      <button
        type="button"
        className="ps-site-header-btn"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
      >
        <div className="ps-site-header-left">
          <Globe size={13} />
          <span>Site Protection (Send Guard)</span>
        </div>
        <span className="ps-site-count">
          {enabledSites.length > 0 ? `${enabledSites.length} active` : 'Opt-in'}
        </span>
      </button>

      {expanded && (
        <div className="ps-site-body">
          <p className="ps-site-explainer">
            Enabling a site requests browser permission for that domain only. Text is scanned{' '}
            <strong>only when you press Send</strong>, and nothing ever leaves your device.
          </p>

          {!isExtensionEnv && (
            <p className="ps-site-note">
              Site toggles require running as an installed Chrome extension.
            </p>
          )}

          {statusError && <div className="ps-site-error">{statusError}</div>}

          <div className="ps-site-list">
            {(Object.keys(SITE_DEFINITIONS) as SiteId[]).map((siteId) => {
              const def = SITE_DEFINITIONS[siteId];
              const isEnabled = enabledSites.includes(siteId);
              const health = healthMap[siteId];
              const isBroken = isEnabled && health && !health.healthy;
              const isHealthy = isEnabled && health && health.healthy;

              return (
                <div key={siteId} className="ps-site-row-wrap">
                  <div className="ps-site-row">
                    <div className="ps-site-info">
                      <span className="ps-site-name">{def.name}</span>
                      <span className="ps-site-domain">{def.hostname}</span>
                      {isBroken && (
                        <span className="ps-site-badge ps-site-badge-broken" title={health.error}>
                          <AlertCircle size={10} />
                          <span>Adapter broken</span>
                        </span>
                      )}
                      {isHealthy && (
                        <span className="ps-site-badge ps-site-badge-ok">
                          <ShieldCheck size={10} />
                          <span>Healthy</span>
                        </span>
                      )}
                      {isEnabled && !health && (
                        <span className="ps-site-badge ps-site-badge-enabled">Enabled</span>
                      )}
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={isEnabled}
                      aria-label={`Toggle protection for ${def.name}`}
                      className={`ps-toggle ${isEnabled ? 'on' : 'off'}`}
                      disabled={!isExtensionEnv || busySite === siteId}
                      onClick={() => handleToggle(siteId)}
                    >
                      <span className="ps-toggle-thumb" />
                    </button>
                  </div>
                  {isBroken && health.error && (
                    <div className="ps-site-last-error">Last error: {health.error}</div>
                  )}
                </div>
              );
            })}
          </div>

          {isExtensionEnv && (
            <button
              type="button"
              className="ps-btn-secondary ps-diag-btn"
              onClick={handleRunDiagnostics}
            >
              <Activity size={12} />
              <span>Run diagnostics</span>
            </button>
          )}

          {diagnostics && (
            <div className="ps-diag-list">
              {diagnostics.checks.map((c) => (
                <div key={c.label} className="ps-diag-row">
                  <span className={c.pass ? 'ps-diag-pass' : 'ps-diag-fail'}>
                    {c.pass ? 'PASS' : 'FAIL'}
                  </span>
                  <span className="ps-diag-label">{c.label}:</span>
                  <span className="ps-diag-detail">{c.detail}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
