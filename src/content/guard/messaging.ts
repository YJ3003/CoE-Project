import { AlignmentDecision, DetectedEntity, ScanResult } from '../../privacy-engine/types';
import { ApplyDecisionsResult } from '../../privacy-engine/anonymization/applyDecisions';
import { SiteId } from '../../background/siteAccess';

import { psLog } from './debugLog';

export const GUARD_TIMEOUT_MS = 3000;

export interface GuardEngineClient {
  scan(text: string, url: string): Promise<ScanResult>;
  apply(
    text: string,
    entities: DetectedEntity[],
    decisions: Record<string, AlignmentDecision>
  ): Promise<ApplyDecisionsResult>;
  restore(text: string): Promise<{ restoredText: string; hasSession: boolean }>;
  reportHealth(siteId: SiteId, healthy: boolean, error?: string): void;
}

function sendMessageWithTimeout<T>(message: unknown, timeoutMs = GUARD_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
      reject(new Error('Chrome runtime messaging unavailable'));
      return;
    }

    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error(`Privacy Shield engine timed out after ${timeoutMs}ms`));
      }
    }, timeoutMs);

    try {
      chrome.runtime.sendMessage(message, (response) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);

        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (!response || response.success === false) {
          reject(new Error(response?.error || 'Engine request failed'));
          return;
        }
        resolve(response as T);
      });
    } catch (err) {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    }
  });
}

export const chromeGuardClient: GuardEngineClient = {
  async scan(text: string, url: string): Promise<ScanResult> {
    const res = await sendMessageWithTimeout<{ success: true; result: ScanResult }>({
      type: 'PRIVACY_SHIELD_GUARD_SCAN',
      payload: { text, url },
    });
    return res.result;
  },

  async apply(
    text: string,
    entities: DetectedEntity[],
    decisions: Record<string, AlignmentDecision>
  ): Promise<ApplyDecisionsResult> {
    const res = await sendMessageWithTimeout<{ success: true; applied: ApplyDecisionsResult }>({
      type: 'PRIVACY_SHIELD_GUARD_APPLY',
      payload: { text, entities, decisions },
    });
    return res.applied;
  },

  async restore(text: string): Promise<{ restoredText: string; hasSession: boolean }> {
    const res = await sendMessageWithTimeout<{
      success: true;
      restoredText: string;
      hasSession: boolean;
    }>({
      type: 'PRIVACY_SHIELD_GUARD_RESTORE',
      payload: { text },
    });
    return { restoredText: res.restoredText, hasSession: res.hasSession };
  },

  reportHealth(siteId: SiteId, healthy: boolean, error?: string): void {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
    try {
      chrome.runtime.sendMessage({
        type: 'PRIVACY_SHIELD_SITE_HEALTH',
        payload: { siteId, healthy, error },
      });
    } catch {
      // Non-blocking health report
    }
  },
};
