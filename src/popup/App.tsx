import React, { useEffect, useRef, useState } from 'react';
import { defaultPrivacyEngine, defaultEmbeddingProvider } from '../privacy-engine';
import { ScanResult } from '../privacy-engine/types';
import { Header } from './components/Header';
import { ScanInput } from './components/ScanInput';
import { ScanResultView } from './components/ScanResultView';
import { ExamplePrompt } from './examples';
import { Lock } from 'lucide-react';

type ModelStatus = 'idle' | 'loading' | 'ready' | 'fallback';

export const App: React.FC = () => {
  const [inputText, setInputText] = useState('');
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [selectedExample, setSelectedExample] = useState<ExamplePrompt | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const [modelStatus, setModelStatus] = useState<ModelStatus>(
    defaultEmbeddingProvider.isReady() ? 'ready' : 'loading'
  );

  useEffect(() => {
    let cancelled = false;
    if (defaultEmbeddingProvider.isReady()) {
      setModelStatus('ready');
      return;
    }

    setModelStatus('loading');
    defaultEmbeddingProvider
      .initialize()
      .then(() => {
        if (cancelled) return;
        setModelStatus(defaultEmbeddingProvider.isReady() ? 'ready' : 'fallback');
      })
      .catch(() => {
        if (!cancelled) setModelStatus('fallback');
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const runScanWithText = async (textToScan: string) => {
    if (!textToScan.trim()) {
      setScanResult(null);
      return;
    }

    setIsScanning(true);
    try {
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
      setActiveSessionId(null);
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
      setActiveSessionId(null);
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

      {modelStatus === 'loading' && (
        <div className="ps-model-notice" role="status">
          <span className="ps-model-dot ps-model-dot-loading" />
          <span>
            Loading alignment model (~23MB one-time download, cached locally). Scanning works in
            rules-only mode.
          </span>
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
          isScanning={isScanning}
          onSelectExample={handleSelectExample}
          selectedExample={selectedExample}
          onDismissHint={() => setSelectedExample(null)}
          onClear={handleReset}
        />

        {scanResult && (
          <ScanResultView
            result={scanResult}
            onSessionCreated={setActiveSessionId}
          />
        )}
      </main>

      <footer className="ps-footer">
        <Lock size={10} className="ps-footer-lock" />
        <span>100% On-Device Privacy</span>
      </footer>
    </div>
  );
};

export default App;
