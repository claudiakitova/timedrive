import { useI18n } from '../i18n';
import { useEffect, useRef, type ReactNode } from 'react';
import { IconCheck } from './icons';

export function Card({ title, hint, children, action }: { title?: ReactNode; hint?: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <section className="card">
      {title && (
        <header className="card-head">
          <h2>{title}</h2>
          {action}
        </header>
      )}
      {hint && <p className="card-hint">{hint}</p>}
      {children}
    </section>
  );
}

// A full-width bar for screens without the main top bar (intro, PIN lock).
// iOS blurs the top of a Home Screen app unless it finds a full-width bar
// there with a solid background color, so this one must stay full width.
export function ScreenBar({ children }: { children?: ReactNode }) {
  return (
    <header className="screen-bar">
      <div className="screen-bar-inner">{children}</div>
    </header>
  );
}

export function Check({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      className={`check${checked ? ' on' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
    >
      {checked && <IconCheck width={16} height={16} />}
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  variant = 'dark',
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  variant?: 'dark' | 'light';
  label?: string;
}) {
  return (
    <div className={`seg seg-${variant}`} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className={value === o.value ? 'on' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className={`toggle${checked ? ' on' : ''}`} onClick={() => onChange(!checked)}>
      <span />
    </button>
  );
}

// A bottom sheet on phones, a centered dialog on wide screens.
export function Sheet({
  open,
  onClose,
  title,
  left,
  right,
  children,
  bare = false,
  className = '',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  left?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  bare?: boolean; // the content draws its own bar
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={`sheet ${className}`.trim()}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {open && (
        <div className="sheet-body">
          {!bare && (
            <header className="sheet-bar">
              <div className="sheet-side">{left ?? <CloseButton onClose={onClose} />}</div>
              <h2>{title}</h2>
              <div className="sheet-side right">{right}</div>
            </header>
          )}
          {bare ? children : <div className="sheet-content">{children}</div>}
        </div>
      )}
    </dialog>
  );
}

function CloseButton({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  return (
    <button type="button" className="bar-btn" onClick={onClose} aria-label={t.close}>
      <span aria-hidden="true">✕</span>
    </button>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

// A one-line form: type and press Enter (or the button) to add.
export function QuickAdd({ placeholder, onAdd, label }: { placeholder: string; onAdd: (text: string) => void; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <form
      className="quick-add"
      onSubmit={(e) => {
        e.preventDefault();
        const v = ref.current?.value.trim();
        if (v) {
          onAdd(v);
          ref.current!.value = '';
        }
      }}
    >
      <input ref={ref} placeholder={placeholder} aria-label={placeholder} enterKeyHint="done" />
      <button type="submit" className="link-btn">{label}</button>
    </form>
  );
}
