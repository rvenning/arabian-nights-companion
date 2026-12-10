// Touch-first controls. Every target is at least 48 px; nothing depends on hover.
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';

export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
  class: cls = '',
}: {
  label: string;
  value: T | undefined;
  options: { value: T; label: ComponentChildren; disabled?: boolean; testid?: string }[];
  onChange: (v: T) => void;
  class?: string;
}) {
  return (
    <div class={`segmented ${cls}`} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          role="radio"
          aria-checked={value === o.value}
          class={value === o.value ? 'on' : ''}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          data-testid={o.testid}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ on, onChange, children, title, testid }: { on: boolean; onChange: (v: boolean) => void; children: ComponentChildren; title?: string; testid?: string }) {
  return (
    <button class={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => onChange(!on)} title={title} data-testid={testid}>
      <span class="chip-tick" aria-hidden="true" />
      {children}
    </button>
  );
}

export function Stepper({ label, value, min = 0, max = 99, onChange, testid }: { label: string; value: number; min?: number; max?: number; onChange: (v: number) => void; testid?: string }) {
  return (
    <div class="stepper" role="group" aria-label={label} data-testid={testid}>
      <button aria-label={`${label}: one less`} disabled={value <= min} onClick={() => onChange(value - 1)}>
        −
      </button>
      <output aria-live="polite" aria-label={label}>
        {value}
      </output>
      <button aria-label={`${label}: one more`} disabled={value >= max} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  );
}

/** Numeric keypad for chart and paragraph numbers. */
export function Keypad({
  label,
  maxDigits,
  validate,
  submitLabel,
  onSubmit,
  testid,
}: {
  label: string;
  maxDigits: number;
  validate: (n: number) => string | null;
  submitLabel: string;
  onSubmit: (n: number) => void;
  testid?: string;
}) {
  const [digits, setDigits] = useState('');
  const n = digits ? Number(digits) : NaN;
  const error = digits ? validate(n) : null;
  const press = (d: string) => setDigits((s) => (s.length >= maxDigits ? s : (s + d).replace(/^0+/, '')));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') setDigits((s) => s.slice(0, -1));
      else if (e.key === 'Enter' && digits && !error) onSubmit(n);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  return (
    <div class="keypad" data-testid={testid}>
      <div class={`keypad-display ${error ? 'bad' : ''}`} aria-live="polite" aria-label={label}>
        <span class="keypad-value">{digits || <span class="placeholder">—</span>}</span>
        <span class="keypad-msg">{error ?? (digits ? '' : label)}</span>
      </div>
      <div class="keypad-keys">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button onClick={() => press(d)} aria-label={d}>
            {d}
          </button>
        ))}
        <button class="key-muted" onClick={() => setDigits('')} aria-label="Clear">
          Clear
        </button>
        <button onClick={() => press('0')} aria-label="0">
          0
        </button>
        <button class="key-muted" onClick={() => setDigits((s) => s.slice(0, -1))} aria-label="Delete last digit">
          ⌫
        </button>
      </div>
      <button class="btn btn-primary btn-block" disabled={!digits || !!error} onClick={() => onSubmit(n)} data-testid={testid && `${testid}-go`}>
        {submitLabel}
      </button>
    </div>
  );
}

/** Modal dialog with focus moved in and Escape to cancel. */
export function Dialog({ title, children, onClose, actions }: { title: string; children?: ComponentChildren; onClose: () => void; actions: ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('button, [href], input')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return onClose();
      if (e.key !== 'Tab' || !ref.current) return;
      // Keep keyboard focus inside the modal (an iPad with a keyboard attached).
      const items = [...ref.current.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])')];
      if (!items.length) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const inside = ref.current.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, []);
  return (
    <div class="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" ref={ref}>
        <h2 id="dialog-title">{title}</h2>
        {children && <div class="dialog-body">{children}</div>}
        <div class="dialog-actions">{actions}</div>
      </div>
    </div>
  );
}

export interface ConfirmOptions {
  title: string;
  body?: ComponentChildren;
  confirm: string;
  danger?: boolean;
}

/** const [dialog, ask] = useConfirm(); if (await ask({...})) … */
export function useConfirm(): [ComponentChildren, (o: ConfirmOptions) => Promise<boolean>] {
  const [pending, setPending] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  const ask = (o: ConfirmOptions) => new Promise<boolean>((resolve) => setPending({ ...o, resolve }));
  const close = (v: boolean) => {
    pending?.resolve(v);
    setPending(null);
  };
  const el = pending ? (
    <Dialog
      title={pending.title}
      onClose={() => close(false)}
      actions={
        <>
          <button class="btn" onClick={() => close(false)}>
            Cancel
          </button>
          <button class={`btn ${pending.danger ? 'btn-danger' : 'btn-primary'}`} onClick={() => close(true)} data-testid="confirm">
            {pending.confirm}
          </button>
        </>
      }
    >
      {pending.body}
    </Dialog>
  ) : null;
  return [el, ask];
}

export function ScreenHeader({ title, subtitle, onBack, backLabel = 'Back', children }: { title: ComponentChildren; subtitle?: ComponentChildren; onBack?: () => void; backLabel?: string; children?: ComponentChildren }) {
  return (
    <header class="screen-header">
      {onBack ? (
        <button class="btn btn-ghost btn-back" onClick={onBack} data-testid="back">
          <span aria-hidden="true">‹</span> {backLabel}
        </button>
      ) : (
        <span />
      )}
      <div class="screen-title">
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      <div class="screen-actions">{children}</div>
    </header>
  );
}
