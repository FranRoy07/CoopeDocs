import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown } from './EditorIcons';

export interface ToolbarOption {
  value: string;
  label: string;
}

export default function ToolbarMenu({
  ariaLabel,
  value,
  valueLabel,
  options,
  onChange,
  title,
}: {
  ariaLabel: string;
  value: string;
  valueLabel: string;
  options: ToolbarOption[];
  onChange: (value: string) => void;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0, minWidth: 128 });
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const updatePosition = () => {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.max(rect.width, 150);
      const estimatedHeight = Math.min(options.length * 34 + 12, 360);
      const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8);
      let top = rect.bottom + 6;
      if (top + estimatedHeight > window.innerHeight - 8) {
        top = Math.max(8, rect.top - estimatedHeight - 6);
      }
      setPosition({ top, left, minWidth: width });
    };
    updatePosition();
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onScrollOrResize = () => setOpen(false);
    const timer = window.setTimeout(() => {
      panelRef.current?.querySelector<HTMLElement>('[role="option"][aria-selected="true"]')?.focus();
    }, 0);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [open, options.length]);

  return (
    <div className="relative inline-flex shrink-0">
      <button
        ref={buttonRef}
        type="button"
        className="toolbar-btn toolbar-menu-trigger"
        aria-label={`${ariaLabel}: ${valueLabel}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={title ?? ariaLabel}
        onClick={() => setOpen((current) => !current)}
      >
        <span>{valueLabel}</span>
        <ChevronDown />
      </button>
      {open
        ? createPortal(
            <div
              ref={panelRef}
              className="toolbar-menu-panel"
              role="listbox"
              aria-label={ariaLabel}
              style={{ top: position.top, left: position.left, minWidth: position.minWidth }}
            >
              {options.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={option.value === value}
                  className={`toolbar-menu-option ${option.value === value ? 'is-selected' : ''}`}
                  onClick={() => {
                    onChange(option.value);
                    setOpen(false);
                    buttonRef.current?.focus();
                  }}
                >
                  {option.label}
                </button>
              ))}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
