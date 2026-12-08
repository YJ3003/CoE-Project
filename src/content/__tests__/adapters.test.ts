// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import {
  chatgptAdapter,
  claudeAdapter,
  geminiAdapter,
  findMatchingAdapter,
} from '../sites/adapters';

/**
 * NOTE: These static HTML snippets are small, hand-written approximations
 * of the real ChatGPT, Claude, and Gemini composer DOM structures.
 */

describe('Phase 4 Site Adapters (Approximated Static HTML Fixtures)', () => {
  it('matches the three target URLs and rejects unrelated origins', () => {
    expect(findMatchingAdapter('https://chatgpt.com/c/123')?.id).toBe('chatgpt');
    expect(findMatchingAdapter('https://claude.ai/chat/abc')?.id).toBe('claude');
    expect(findMatchingAdapter('https://gemini.google.com/app')?.id).toBe('gemini');
    expect(findMatchingAdapter('https://example.com/')).toBeNull();
  });

  it('ChatGPT fixture: finds textarea/contenteditable composer, send button, dispatches input on writeText', () => {
    document.body.innerHTML = `
      <main>
        <div data-message-author-role="assistant">Hello!</div>
        <form>
          <textarea id="prompt-textarea"></textarea>
          <button data-testid="send-button" type="submit">Send</button>
        </form>
      </main>
    `;
    const health = chatgptAdapter.selfTest(document);
    expect(health.ok).toBe(true);
    expect(chatgptAdapter.findResponseContainer(document)).not.toBeNull();

    const composer = chatgptAdapter.findComposer(document)!;
    const inputSpy = vi.fn();
    composer.addEventListener('input', inputSpy);

    chatgptAdapter.writeText(composer, 'Sanitized text');
    expect(chatgptAdapter.readText(composer)).toBe('Sanitized text');
    expect(inputSpy).toHaveBeenCalledTimes(1);
  });

  it('Claude fixture: finds ProseMirror contenteditable composer and send button', () => {
    document.body.innerHTML = `
      <main>
        <div class="font-claude-message">Response</div>
        <fieldset>
          <div class="ProseMirror" contenteditable="true"></div>
          <button aria-label="Send Message" type="button">Send</button>
        </fieldset>
      </main>
    `;
    expect(claudeAdapter.selfTest(document).ok).toBe(true);
    expect(claudeAdapter.findResponseContainer(document)).not.toBeNull();

    const composer = claudeAdapter.findComposer(document)!;
    const inputSpy = vi.fn();
    composer.addEventListener('input', inputSpy);

    claudeAdapter.writeText(composer, 'Hello <PERSON_1>');
    expect(claudeAdapter.readText(composer)).toBe('Hello <PERSON_1>');
    expect(inputSpy).toHaveBeenCalledTimes(1);
  });

  it('Gemini fixture: finds rich-textarea ql-editor composer and send button', () => {
    document.body.innerHTML = `
      <main>
        <model-response>Reply</model-response>
        <rich-textarea>
          <div class="ql-editor" contenteditable="true" role="textbox"></div>
        </rich-textarea>
        <button class="send-button" aria-label="Send message">Send</button>
      </main>
    `;
    expect(geminiAdapter.selfTest(document).ok).toBe(true);
    expect(geminiAdapter.findResponseContainer(document)).not.toBeNull();

    const composer = geminiAdapter.findComposer(document)!;
    geminiAdapter.writeText(composer, 'Test [PAN]');
    expect(geminiAdapter.readText(composer)).toBe('Test [PAN]');
  });

  it('reports broken adapter cleanly when selectors are missing', () => {
    document.body.innerHTML = `<main><p>Changed DOM</p></main>`;
    const res = chatgptAdapter.selfTest(document);
    expect(res.ok).toBe(false);
    expect(res.missing).toEqual(['composer']);
  });

  it('Real-ChatGPT approximation: ProseMirror div with NO #prompt-textarea, NO form, excluded buttons, and floating vs main composer', () => {
    document.body.innerHTML = `
      <div aria-label="Floating chat">
        <div class="ProseMirror" contenteditable="true"></div>
      </div>
      <main>
        <div class="composer-shell">
          <div class="ProseMirror" contenteditable="true" role="textbox"></div>
          <button aria-label="Add files and more">+</button>
          <button aria-label="Dictate">Mic</button>
          <button aria-label="Start Voice">Voice</button>
        </div>
      </main>
    `;

    // Main composer should be picked (not floating), even with no #prompt-textarea and no send button
    const health = chatgptAdapter.selfTest(document);
    expect(health.ok).toBe(true);
    expect(health.strategy).toBe('prosemirror');
    expect(health.tag).toBe('div');
    expect(health.role).toBe('textbox');
    expect(health.attributeNames).toContain('contenteditable');
    expect(health.sendButtonFound).toBe(false);

    const composer = chatgptAdapter.findComposer(document)!;
    expect(composer.closest('[aria-label="Floating chat"]')).toBeNull();

    // Now an unlabelled send button appears after typing
    const unlabelledSend = document.createElement('button');
    unlabelledSend.innerHTML = '<svg></svg>';
    composer.parentElement!.appendChild(unlabelledSend);

    const foundSend = chatgptAdapter.findSendButton(document, composer);
    expect(foundSend).toBe(unlabelledSend);
  });

  it('writeText on ProseMirror dispatches beforeinput/input and updates text when execCommand is unavailable', () => {
    document.body.innerHTML = `<main><div class="ProseMirror" contenteditable="true"></div></main>`;
    const composer = chatgptAdapter.findComposer(document)!;
    const inputSpy = vi.fn();
    composer.addEventListener('input', inputSpy);

    chatgptAdapter.writeText(composer, 'My name is <PERSON_1>');
    expect(chatgptAdapter.readText(composer)).toBe('My name is <PERSON_1>');
    expect(inputSpy).toHaveBeenCalled();
  });
});
