/**
 * Privacy Shield - Content Script (Manifest V3)
 *
 * Strictly non-intrusive:
 * - NO automatic keystroke interception
 * - NO background DOM mutation
 * - NO telemetry or external network calls
 * - Only extracts text when explicitly requested by user clicking "Import Selection" in the popup.
 */

function getSelectionText(): string {
  // 1. Standard window selection (works for regular page text, articles, ChatGPT/Claude/Gemini rendered text)
  const sel = window.getSelection();
  const text = sel ? sel.toString() : '';
  if (text && text.trim().length > 0) {
    return text;
  }

  // 2. Input or textarea selection (works if user highlighted text inside form inputs, textareas, code editors)
  const activeEl = document.activeElement;
  if (
    activeEl instanceof HTMLInputElement ||
    activeEl instanceof HTMLTextAreaElement
  ) {
    const start = activeEl.selectionStart;
    const end = activeEl.selectionEnd;
    if (start !== null && end !== null && start !== end) {
      return activeEl.value.substring(start, end);
    }
  }

  return '';
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'PRIVACY_SHIELD_GET_SELECTION') {
    const selectedText = getSelectionText();
    sendResponse({ selectedText });
    return false;
  }

  if (message?.type === 'PRIVACY_SHIELD_PING') {
    sendResponse({ status: 'active', url: window.location.href });
    return false;
  }

  return false;
});
