import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, ChevronDown } from 'lucide-react';
import { EXAMPLE_CATEGORIES, EXAMPLE_PROMPTS, ExamplePrompt } from '../examples';

interface ExamplesMenuProps {
  onSelectExample: (example: ExamplePrompt) => void;
}

export const ExamplesMenu: React.FC<ExamplesMenuProps> = ({ onSelectExample }) => {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!open) return;

    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      itemRefs.current[activeIndex]?.focus();
    }
  }, [open, activeIndex]);

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!open) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % EXAMPLE_PROMPTS.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + EXAMPLE_PROMPTS.length) % EXAMPLE_PROMPTS.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = EXAMPLE_PROMPTS[activeIndex];
      if (chosen) {
        onSelectExample(chosen);
        setOpen(false);
      }
    }
  };

  let flatIdx = -1;

  return (
    <div className="ps-examples-wrap" ref={containerRef} onKeyDown={handleMenuKeyDown}>
      <button
        type="button"
        className="ps-btn-secondary ps-examples-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setActiveIndex(0);
          setOpen((prev) => !prev);
        }}
        title="Load a curated demo prompt"
      >
        <BookOpen size={12} />
        <span>Examples</span>
        <ChevronDown size={11} />
      </button>

      {open && (
        <div className="ps-examples-dropdown" role="menu" aria-label="Demo examples">
          {EXAMPLE_CATEGORIES.map((category) => (
            <div key={category} className="ps-examples-group">
              <div className="ps-examples-cat">{category}</div>
              {EXAMPLE_PROMPTS.filter((ex) => ex.category === category).map((ex) => {
                flatIdx++;
                const idx = flatIdx;
                return (
                  <button
                    key={ex.id}
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    type="button"
                    role="menuitem"
                    className={`ps-examples-item ${idx === activeIndex ? 'active' : ''}`}
                    onClick={() => {
                      onSelectExample(ex);
                      setOpen(false);
                    }}
                  >
                    <span className="ps-examples-item-title">{ex.title}</span>
                    <span className="ps-examples-item-hint">{ex.hint}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
