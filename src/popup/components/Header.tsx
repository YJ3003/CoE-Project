import React from 'react';
import { Shield, RotateCcw } from 'lucide-react';

interface HeaderProps {
  onReset: () => void;
  showReset: boolean;
}

export const Header: React.FC<HeaderProps> = ({ onReset, showReset }) => {
  return (
    <header className="ps-header">
      <div className="ps-brand">
        <div className="ps-brand-icon">
          <Shield size={16} strokeWidth={2.2} />
        </div>
        <div>
          <h1 className="ps-title">Privacy Shield</h1>
          <p className="ps-subtitle">Your text stays on this device.</p>
        </div>
      </div>

      {showReset && (
        <button
          type="button"
          className="ps-reset-btn"
          onClick={onReset}
          title="Reset input and results"
        >
          <RotateCcw size={12} />
          <span>Reset</span>
        </button>
      )}
    </header>
  );
};
