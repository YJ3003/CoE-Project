import React, { useRef, useState } from 'react';
import { ArrowRight, ArrowDownToLine, Clipboard, Trash2 } from 'lucide-react';

interface ScanInputProps {
  text: string;
  onChangeText: (value: string) => void;
  onScan: () => void;
  isScanning: boolean;
}

export const ScanInput: React.FC<ScanInputProps> = ({
  text,
  onChangeText,
  onScan,
  isScanning,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [importStatus, setImportStatus] = useState<string | null>(null);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      onScan();
    }
  };

  const handlePaste = async () => {
    try {
      const clipboardText = await navigator.clipboard.readText();
      if (clipboardText) {
        onChangeText(clipboardText);
      }
    } catch {
      textareaRef.current?.focus();
    }
  };

  const handleImportSelection = async () => {
    setImportStatus(null);

    // If not in a chrome extension environment (e.g. running in standalone dev server)
    if (typeof chrome === 'undefined' || !chrome.tabs?.query) {
      setImportStatus('Available when running as Chrome extension');
      setTimeout(() => setImportStatus(null), 2500);
      return;
    }

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) {
        setImportStatus('No active browser tab found');
        setTimeout(() => setImportStatus(null), 2500);
        return;
      }

      // Check if page is restricted (e.g. chrome://, edge://, about:blank)
      if (tab.url?.startsWith('chrome://') || tab.url?.startsWith('edge://') || tab.url?.startsWith('chrome-extension://')) {
        setImportStatus('Cannot access browser internal pages');
        setTimeout(() => setImportStatus(null), 2500);
        return;
      }

      // Helper function to extract selection from page
      const extractSelectionInPage = () => {
        // 1. Standard window text selection
        const sel = window.getSelection();
        const str = sel ? sel.toString() : '';
        if (str && str.trim().length > 0) {
          return str;
        }

        // 2. Active input/textarea selection
        const active = document.activeElement;
        if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
          const start = active.selectionStart;
          const end = active.selectionEnd;
          if (start !== null && end !== null && start !== end) {
            return active.value.substring(start, end);
          }
        }

        return '';
      };

      // 1. First try messaging the registered content script
      chrome.tabs.sendMessage(
        tab.id,
        { type: 'PRIVACY_SHIELD_GET_SELECTION' },
        async (response) => {
          let selectedText = response?.selectedText || '';

          // 2. Fallback: If content script was not ready (e.g. page was open before extension reloaded),
          // inject using chrome.scripting.executeScript
          if (chrome.runtime.lastError || !selectedText) {
            try {
              if (chrome.scripting?.executeScript && tab.id) {
                const results = await chrome.scripting.executeScript({
                  target: { tabId: tab.id },
                  func: extractSelectionInPage,
                });
                selectedText = results?.[0]?.result || '';
              }
            } catch (err) {
              console.warn('executeScript fallback failed:', err);
            }
          }

          if (selectedText && selectedText.trim().length > 0) {
            onChangeText(selectedText);
            setImportStatus('Selection imported');
            setTimeout(() => setImportStatus(null), 2000);
          } else {
            setImportStatus('No text selected on webpage');
            setTimeout(() => setImportStatus(null), 2500);
          }
        }
      );
    } catch (err) {
      console.error('Error importing selection:', err);
      setImportStatus('Could not read selection');
      setTimeout(() => setImportStatus(null), 2500);
    }
  };

  return (
    <div className="ps-input-area">
      <div className="ps-textarea-wrap">
        <textarea
          ref={textareaRef}
          className="ps-textarea"
          placeholder="Paste or type text..."
          value={text}
          onChange={(e) => onChangeText(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={4}
        />

        <div className="ps-input-utility-row">
          {importStatus ? (
            <span className="ps-status-pill">{importStatus}</span>
          ) : (
            <span className="ps-char-count">{text.length > 0 ? `${text.length} chars` : ''}</span>
          )}

          <div className="ps-utility-actions">
            <button
              type="button"
              className="ps-inline-btn"
              onClick={handlePaste}
              title="Paste clipboard"
            >
              <Clipboard size={11} />
              <span>Paste</span>
            </button>
            {text.length > 0 && (
              <button
                type="button"
                className="ps-inline-btn"
                onClick={() => onChangeText('')}
                title="Clear text"
              >
                <Trash2 size={11} />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="ps-action-row">
        <button
          type="button"
          className="ps-btn-secondary"
          onClick={handleImportSelection}
          title="Import highlighted text from the current browser tab"
        >
          <ArrowDownToLine size={13} />
          <span>Import Selection</span>
        </button>

        <button
          type="button"
          className="ps-btn-primary"
          onClick={onScan}
          disabled={isScanning || text.trim().length === 0}
        >
          <span>{isScanning ? 'Scanning...' : 'Scan for privacy'}</span>
          <ArrowRight size={13} />
        </button>
      </div>
    </div>
  );
};
