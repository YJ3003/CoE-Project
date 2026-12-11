import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  defaultPrivacyEngine,
  defaultEmbeddingProvider,
  SerializedSessionMapping,
} from '../privacy-engine';
import { ScanResult } from '../privacy-engine/types';
import { Header } from './components/Header';
import { ScanInput } from './components/ScanInput';
import { ScanResultView } from './components/ScanResultView';
import { SiteProtection } from './components/SiteProtection';
import { ExamplePrompt } from './examples';
import { Lock } from 'lucide-react';

type ModelStatus = 'lightweight' | 'loading' | 'ready' | 'fallback';

const POPUP_SESSION_KEY = 'ps_popup_session';

interface PersistedPopupSession {
  sessionId: string;
  mapping: SerializedSessionMapping | null;
}

export const App: React.FC = () => {
  const [inputText, setInputText] = useState('');
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [selectedExample, setSelectedExample] = useState<ExamplePrompt | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const sessionStorage = typeof chrome !== 'undefined' ? chrome.storage?.session : undefined;
    if (!sessionStorage) return;

    sessionStorage
      .get(POPUP_SESSION_KEY)
      .then((stored) => {
        const data = stored?.[POPUP_SESSION_KEY] as PersistedPopupSession | undefined;
        if (!data?.sessionId) return;
        const pseudonymizer = defaultPrivacyEngine.getPseudonymizer();
        if (data.mapping) {
          pseudonymizer.importSession(data.sessionId, data.mapping);
        }
        setActiveSessionId(data.sessionId);
      })
      .catch(() => {});
  }, []);

  const handleSessionUpdate = useCallback((sessionId: string | null) => {
    setActiveSessionId(sessionId);
    const sessionStorage = typeof chrome !== 'undefined' ? chrome.storage?.session : undefined;
    if (!sessionStorage) return;

    if (!sessionId) {
      sessionStorage.remove(POPUP_SESSION_KEY).catch(() => {});
      return;
    }

    const mapping = defaultPrivacyEngine.getPseudonymizer().exportSession(sessionId);
    const payload: PersistedPopupSession = { sessionId, mapping };
    sessionStorage.set({ [POPUP_SESSION_KEY]: payload }).catch(() => {});
  }, []);

  // Stay lightweight by default (0MB download, <5ms rules_only + heuristics_only).
  // Users can optionally load the ~23MB MiniLM model if desired.
  const [modelStatus, setModelStatus] = useState<ModelStatus>(
    defaultEmbeddingProvider.isReady() ? 'ready' : 'lightweight'
  );

  const handleLoadSemanticModel = () => {
    if (modelStatus === 'loading' || modelStatus === 'ready') return;
    setModelStatus('loading');
    defaultEmbeddingProvider
      .initialize()
      .then(() => {
        setModelStatus(defaultEmbeddingProvider.isReady() ? 'ready' : 'fallback');
      })
      .catch(() => {
        setModelStatus('fallback');
      });
  };

  const runScanWithText = async (textToScan: string) => {
    if (!textToScan.trim()) {
      setScanResult(null);
      return;
    }

    setIsScanning(true);
    try {
      // Keep popup lightweight unless semantic model was explicitly loaded
      defaultPrivacyEngine.setContextualNerMode(
        modelStatus === 'ready' ? 'hybrid' : 'heuristics_only'
      );
      const result = await defaultPrivacyEngine.scan(textToScan, {
        masking: { style: 'token' },
        runAlignment: true,
        embeddingProvider: defaultEmbeddingProvider.isReady()
          ? defaultEmbeddingProvider
          : undefined,
      });
      setScanResult(result);
    } catch (err) {
      console.error('Scan error:', err);
    } finally {
      setIsScanning(false);
    }
  };

  const handleScan = () => runScanWithText(inputText);

  const handleReset = () => {
    if (activeSessionId) {
      defaultPrivacyEngine.clearPseudonymSession(activeSessionId);
      handleSessionUpdate(null);
    }
    setInputText('');
    setScanResult(null);
    setSelectedExample(null);
  };

  const handleTextChange = (newText: string) => {
    setInputText(newText);
    if (!newText.trim()) {
      setScanResult(null);
      setSelectedExample(null);
    }
  };

  const handleSelectExample = (example: ExamplePrompt) => {
    if (activeSessionId) {
      defaultPrivacyEngine.clearPseudonymSession(activeSessionId);
      handleSessionUpdate(null);
    }
    setScanResult(null);
    setInputText(example.prompt);
    setSelectedExample(example);
    setTimeout(() => {
      textareaRef.current?.focus();
    }, 0);
  };

  const hasContent = inputText.length > 0 || scanResult !== null;

  return (
    <div className="ps-app">
      <Header onReset={handleReset} showReset={hasContent} />

      {modelStatus === 'lightweight' && (
        <div className="ps-model-notice" role="status">
          <span className="ps-model-dot ps-model-dot-ready" />
          <span>Lightweight fast mode active (0 MB).</span>
          <button
            type="button"
            className="ps-inline-btn"
            onClick={handleLoadSemanticModel}
            title="Optional: download ~23MB on-device MiniLM intent model"
          >
            Load AI model
          </button>
        </div>
      )}
      {modelStatus === 'loading' && (
        <div className="ps-model-notice" role="status">
          <span className="ps-model-dot ps-model-dot-loading" />
          <span>Loading MiniLM (~23MB one-time download)...</span>
        </div>
      )}
      {modelStatus === 'fallback' && (
        <div className="ps-model-notice" role="status">
          <span className="ps-model-dot ps-model-dot-fallback" />
          <span>Offline mode: using fast rules-only alignment.</span>
        </div>
      )}

      <main className="ps-main">
        <ScanInput
          textareaRef={textareaRef}
          text={inputText}
          onChangeText={handleTextChange}
          onScan={handleScan}
          onScanText={runScanWithText}
          isScanning={isScanning}
          onSelectExample={handleSelectExample}
          selectedExample={selectedExample}
          onDismissHint={() => setSelectedExample(null)}
          onClear={handleReset}
        />

        {scanResult && (
          <ScanResultView
            result={scanResult}
            sessionId={activeSessionId}
            onSessionCreated={handleSessionUpdate}
          />
        )}

        <SiteProtection />
      </main>

      <footer className="ps-footer">
        <Lock size={10} className="ps-footer-lock" />
        <span>100% On-Device Privacy</span>
      </footer>
    </div>
  );
};

export default App;
