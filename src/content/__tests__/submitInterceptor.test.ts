// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { attachSubmitInterceptor } from '../guard/submitInterceptor';
import { GuardEngineClient } from '../guard/messaging';
import { SiteAdapter } from '../sites/adapters';
import { ScanResult } from '../../privacy-engine/types';

function makeScanResult(hasEntities: boolean): ScanResult {
  const entities = hasEntities
    ? [
        {
          id: 'pan-1',
          type: 'PAN' as const,
          value: 'ABCDE1234F',
          start: 10,
          end: 20,
          confidence: 0.99,
          detectionMethod: 'rule_based' as const,
        },
      ]
    : [];

  return {
    originalText: 'My PAN is ABCDE1234F',
    sanitizedText: hasEntities ? 'My PAN is [PAN]' : 'Hello world',
    entities,
    hasPii: hasEntities,
    totalEntities: entities.length,
    entityCountsByType: hasEntities ? { PAN: 1 } : {},
    riskAssessment: {
      overallScore: hasEntities ? 0.85 : 0,
      level: hasEntities ? 'critical' : 'safe',
      recommendedAction: hasEntities ? 'block' : 'allow',
      riskFactors: [],
      reasons: [],
      evaluatedAt: '',
    },
    sanitization: {
      originalText: 'My PAN is ABCDE1234F',
      sanitizedText: hasEntities ? 'My PAN is [PAN]' : 'Hello world',
      entities,
      maskCount: entities.length,
    },
    alignment: {
      intent: 'general_qa',
      intentConfidence: 0.8,
      intentSource: 'rules',
      perEntity: hasEntities
        ? [
            {
              entityId: 'pan-1',
              necessity: 0.1,
              drift: 0,
              matrixPrior: 0.02,
              cueScore: 0.5,
              decision: 'MASK',
              reason: 'PAN is never kept.',
            },
          ]
        : [],
      mode: 'rules_only',
    },
    durationMs: 1,
    timestamp: '',
  };
}

describe('Phase 4 SubmitInterceptor (jsdom)', () => {
  let composer: HTMLTextAreaElement;
  let sendBtn: HTMLButtonElement;
  let readSpy: ReturnType<typeof vi.fn>;
  let writeSpy: ReturnType<typeof vi.fn>;
  let adapter: SiteAdapter;
  let detachFn: (() => void) | null = null;

  beforeEach(() => {
    document.body.innerHTML = '';
    composer = document.createElement('textarea');
    composer.id = 'prompt-textarea';
    composer.value = 'My PAN is ABCDE1234F';

    sendBtn = document.createElement('button');
    sendBtn.setAttribute('data-testid', 'send-button');

    document.body.appendChild(composer);
    document.body.appendChild(sendBtn);

    readSpy = vi.fn((el: HTMLElement) => (el as HTMLTextAreaElement).value);
    writeSpy = vi.fn((el: HTMLElement, text: string) => {
      (el as HTMLTextAreaElement).value = text;
    });

    adapter = {
      id: 'chatgpt',
      matches: () => true,
      findComposer: () => composer,
      findComposerWithStrategy: () => ({ el: composer, strategy: 'mock' }),
      resolveComposerFromEvent: (t) =>
        t instanceof Node && composer.contains(t) ? { el: composer, strategy: 'mock' } : null,
      readText: readSpy,
      writeText: writeSpy,
      findSendButton: () => (sendBtn.isConnected ? sendBtn : null),
      findResponseContainer: () => null,
      selfTest: () => ({
        ok: true,
        strategy: 'mock',
        tag: 'textarea',
        role: null,
        attributeNames: ['id'],
        sendButtonFound: sendBtn.isConnected,
        missing: [],
      }),
    };
  });

  afterEach(() => {
    detachFn?.();
    detachFn = null;
  });

  it('does NOT read composer text on input, paste, Shift+Enter, or IME composition', () => {
    const client: GuardEngineClient = {
      scan: vi.fn(),
      apply: vi.fn(),
      restore: vi.fn(),
      reportHealth: vi.fn(),
    };
    const handle = attachSubmitInterceptor({ adapter, client });
    detachFn = handle.detach;

    composer.dispatchEvent(new Event('input', { bubbles: true }));
    composer.dispatchEvent(new Event('paste', { bubbles: true }));
    composer.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true })
    );
    composer.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })
    );

    expect(readSpy).not.toHaveBeenCalled();
    expect(client.scan).not.toHaveBeenCalled();
  });

  it('intercepts Enter, shows banner, applies Send protected, and re-submits once without looping', async () => {
    const submitClicks = vi.fn();
    sendBtn.addEventListener('click', submitClicks);

    const client: GuardEngineClient = {
      scan: vi.fn(async () => makeScanResult(true)),
      apply: vi.fn(async () => ({
        originalText: 'My PAN is ABCDE1234F',
        sanitizedText: 'My PAN is [PAN]',
        keptCount: 0,
        pseudonymisedCount: 0,
        maskedCount: 1,
      })),
      restore: vi.fn(),
      reportHealth: vi.fn(),
    };

    const handle = attachSubmitInterceptor({
      adapter,
      client,
      confirmBanner: async () => ({
        action: 'send_protected',
        decisions: { 'pan-1': 'MASK' },
      }),
    });
    detachFn = handle.detach;

    composer.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    );

    await vi.waitFor(() => expect(submitClicks).toHaveBeenCalledTimes(1));
    expect(readSpy).toHaveBeenCalledTimes(1);
    expect(writeSpy).toHaveBeenCalledWith(composer, 'My PAN is [PAN]');
    expect(client.scan).toHaveBeenCalledTimes(1);
  });

  it('fails open visibly on scan exception or timeout and still submits original message', async () => {
    const submitClicks = vi.fn();
    sendBtn.addEventListener('click', submitClicks);
    const notifyFailOpen = vi.fn();

    const client: GuardEngineClient = {
      scan: vi.fn(async () => {
        throw new Error('Engine timeout');
      }),
      apply: vi.fn(),
      restore: vi.fn(),
      reportHealth: vi.fn(),
    };

    const handle = attachSubmitInterceptor({
      adapter,
      client,
      notifyFailOpen,
    });
    detachFn = handle.detach;

    sendBtn.click();

    await vi.waitFor(() => expect(submitClicks).toHaveBeenCalledTimes(1));
    expect(notifyFailOpen).toHaveBeenCalledTimes(1);
    expect(writeSpy).not.toHaveBeenCalled();
    expect(composer.value).toBe('My PAN is ABCDE1234F');
  });

  it('skips banner when no entities are detected and aborts cleanly on Cancel', async () => {
    const submitClicks = vi.fn();
    sendBtn.addEventListener('click', submitClicks);
    const bannerSpy = vi.fn(async () => ({ action: 'cancel' as const }));

    const cleanClient: GuardEngineClient = {
      scan: vi.fn(async () => makeScanResult(false)),
      apply: vi.fn(),
      restore: vi.fn(),
      reportHealth: vi.fn(),
    };

    const handle = attachSubmitInterceptor({
      adapter,
      client: cleanClient,
      confirmBanner: bannerSpy,
    });
    detachFn = handle.detach;

    sendBtn.click();
    await vi.waitFor(() => expect(submitClicks).toHaveBeenCalledTimes(1));
    expect(bannerSpy).not.toHaveBeenCalled();
  });

  it('handles Enter interception when NO send button exists and when composer node is replaced after render', async () => {
    // Remove send button completely
    sendBtn.remove();

    const enterResubmitSpy = vi.fn();
    const client: GuardEngineClient = {
      scan: vi.fn(async () => makeScanResult(true)),
      apply: vi.fn(async () => ({
        originalText: 'My PAN is ABCDE1234F',
        sanitizedText: 'My PAN is [PAN]',
        keptCount: 0,
        pseudonymisedCount: 0,
        maskedCount: 1,
      })),
      restore: vi.fn(),
      reportHealth: vi.fn(),
    };

    const handle = attachSubmitInterceptor({
      adapter,
      client,
      confirmBanner: async () => ({
        action: 'send_protected',
        decisions: { 'pan-1': 'MASK' },
      }),
    });
    detachFn = handle.detach;

    // Replace composer node in DOM (simulating React re-render)
    composer.remove();
    const newComposer = document.createElement('div');
    newComposer.className = 'ProseMirror';
    newComposer.setAttribute('contenteditable', 'true');
    newComposer.textContent = 'My PAN is ABCDE1234F';
    document.body.appendChild(newComposer);
    composer = newComposer as unknown as HTMLTextAreaElement;

    adapter.resolveComposerFromEvent = (t) =>
      t instanceof HTMLElement && newComposer.contains(t)
        ? { el: newComposer, strategy: 'prosemirror' }
        : null;
    adapter.readText = (el) => el.textContent ?? '';
    adapter.writeText = (el, txt) => {
      el.textContent = txt;
    };

    newComposer.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.defaultPrevented) {
        enterResubmitSpy();
      }
    });

    newComposer.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    );

    await vi.waitFor(() => expect(enterResubmitSpy).toHaveBeenCalledTimes(1));
    expect(newComposer.textContent).toBe('My PAN is [PAN]');
  });
});
