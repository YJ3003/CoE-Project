import React, { useRef, useState } from 'react';
import { ArrowRight, ArrowDownToLine, Clipboard, FileUp, Trash2, X } from 'lucide-react';
import { ExamplePrompt } from '../examples';
import { extractTextFromPdfBuffer, validatePdfFile } from '../pdfExtractor';
import { ExamplesMenu } from './ExamplesMenu';

interface ScanInputProps {
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  text: string;
  onChangeText: (value: string) => void;
  onScan: () => void;
  onScanText?: (text: string) => void;
  isScanning: boolean;
  onSelectExample: (example: ExamplePrompt) => void;
  selectedExample: ExamplePrompt | null;
  onDismissHint: () => void;
  onClear: () => void;
}

export const ScanInput: React.FC<ScanInputProps> = ({
  textareaRef: externalRef,
  text,
  onChangeText,
  onScan,
  onScanText,
  isScanning,
  onSelectExample,
  selectedExample,
  onDismissHint,
  onClear,
}) => {
  const internalRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = externalRef ?? internalRef;
  const [importStatus, setImportStatus] = useState<string | null>(null);

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validationError = validatePdfFile(file);
    if (validationError) {
      setImportStatus(validationError);
      setTimeout(() => setImportStatus(null), 3500);
      return;
    }

    setImportStatus('Reading PDF...');
    try {
      const buffer = await file.arrayBuffer();
      const extracted = await extractTextFromPdfBuffer(buffer);
      onChangeText(extracted.text);
      setImportStatus(`PDF loaded (${extracted.text.length} chars)`);
      setTimeout(() => setImportStatus(null), 2500);
      if (onScanText) {
        onScanText(extracted.text);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to read PDF';
      setImportStatus(msg);
      setTimeout(() => setImportStatus(null), 4000);
    }
  };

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

      if (
        tab.url?.startsWith('chrome://') ||
        tab.url?.startsWith('edge://') ||
        tab.url?.startsWith('chrome-extension://')
      ) {
        setImportStatus('Cannot access browser internal pages');
        setTimeout(() => setImportStatus(null), 2500);
        return;
      }

      const extractSelectionInPage = () => {
        const sel = window.getSelection();
        const str = sel ? sel.toString() : '';
        if (str && str.trim().length > 0) return str;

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

      chrome.tabs.sendMessage(
        tab.id,
        { type: 'PRIVACY_SHIELD_GET_SELECTION' },
        async (response) => {
          let selectedText = response?.selectedText || '';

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
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf"
              onChange={handlePdfUpload}
              style={{ display: 'none' }}
              aria-label="Upload PDF up to 1 MB"
            />
            <button
              type="button"
              className="ps-inline-btn"
              onClick={() => fileInputRef.current?.click()}
              title="Upload a PDF (max 1 MB) to extract text, scan, and mask locally"
            >
              <FileUp size={11} />
              <span>PDF ≤1MB</span>
            </button>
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
                onClick={onClear}
                title="Clear input and results"
              >
                <Trash2 size={11} />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {selectedExample && (
        <div className="ps-example-hint" role="note">
          <span className="ps-example-hint-text">{selectedExample.hint}</span>
          <div className="ps-example-hint-actions">
            <button
              type="button"
              className="ps-scan-now-btn"
              onClick={onScan}
              disabled={isScanning}
            >
              Scan now
            </button>
            <button
              type="button"
              className="ps-hint-dismiss-btn"
              onClick={onDismissHint}
              aria-label="Dismiss hint"
              title="Dismiss hint"
            >
              <X size={11} />
            </button>
          </div>
        </div>
      )}

      <div className="ps-action-row">
        <button
          type="button"
          className="ps-btn-secondary"
          onClick={handleImportSelection}
          title="Import highlighted text from the current browser tab"
        >
          <ArrowDownToLine size={13} />
          <span>Import</span>
        </button>

        <ExamplesMenu onSelectExample={onSelectExample} />

        <button
          type="button"
          className="ps-btn-primary"
          onClick={onScan}
          disabled={isScanning || text.trim().length === 0}
        >
          <span>{isScanning ? 'Scanning...' : 'Scan'}</span>
          <ArrowRight size={13} />
        </button>
      </div>
    </div>
  );
};
