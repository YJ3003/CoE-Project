import React, { useState } from 'react';
import { defaultPrivacyEngine } from '../privacy-engine';
import { ScanResult } from '../privacy-engine/types';
import { Header } from './components/Header';
import { ScanInput } from './components/ScanInput';
import { ScanResultView } from './components/ScanResultView';
import { Lock } from 'lucide-react';

export const App: React.FC = () => {
  const [inputText, setInputText] = useState('');
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [isScanning, setIsScanning] = useState(false);

  const handleScan = async () => {
    if (!inputText.trim()) {
      setScanResult(null);
      return;
    }

    setIsScanning(true);
    try {
      const result = await defaultPrivacyEngine.scan(inputText, {
        masking: { style: 'token' },
      });
      setScanResult(result);
    } catch (err) {
      console.error('Scan error:', err);
    } finally {
      setIsScanning(false);
    }
  };

  const handleReset = () => {
    setInputText('');
    setScanResult(null);
  };

  const handleTextChange = (newText: string) => {
    setInputText(newText);
    // If user completely clears text, reset results
    if (!newText.trim() && scanResult) {
      setScanResult(null);
    }
  };

  const hasContent = inputText.length > 0 || scanResult !== null;

  return (
    <div className="ps-app">
      <Header onReset={handleReset} showReset={hasContent} />

      <main className="ps-main">
        <ScanInput
          text={inputText}
          onChangeText={handleTextChange}
          onScan={handleScan}
          isScanning={isScanning}
        />

        {scanResult && <ScanResultView result={scanResult} />}
      </main>

      <footer className="ps-footer">
        <Lock size={10} className="ps-footer-lock" />
        <span>100% On-Device Privacy</span>
      </footer>
    </div>
  );
};

export default App;
