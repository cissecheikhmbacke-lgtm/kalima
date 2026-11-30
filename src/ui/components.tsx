/*
  components.tsx: the base UI kit (Button, Chip, Card, Banner, Tabs, inputs,
  Modal, Toast, EmptyState, TypingDots, Progress). Styles live in base.css.
  Components are thin wrappers: they add the right class names and accessibility
  attributes, and leave layout to the screens that use them.
*/
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';
import { BookOpen, Check, PencilLine, X, type LucideIcon } from 'lucide-react';

const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ');

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent';
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  icon?: LucideIcon;
  iconRight?: LucideIcon;
};

export function Button({
  variant = 'primary',
  size = 'md',
  icon: Icon,
  iconRight: IconRight,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        'k-btn',
        `k-btn--${variant}`,
        size !== 'md' && `k-btn--${size}`,
        !children && 'k-iconbtn',
        className,
      )}
      {...rest}
    >
      {Icon && <Icon aria-hidden />}
      {children}
      {IconRight && <IconRight aria-hidden />}
    </button>
  );
}

export type ChipTone = 'default' | 'ink' | 'ember' | 'sage' | 'ok' | 'danger' | 'quiet' | 'tag' | 'blue';
type ChipProps = {
  tone?: ChipTone;
  icon?: LucideIcon;
  dot?: boolean;
  children: ReactNode;
  onClick?: () => void;
  title?: string;
  className?: string;
  'aria-label'?: string;
  'aria-expanded'?: boolean;
};
export function Chip({ tone = 'default', icon: Icon, dot, children, onClick, className, ...rest }: ChipProps) {
  const cls = cx('k-chip', tone !== 'default' && `k-chip--${tone}`, className);
  const inner = (
    <>
      {dot && <span className="k-dot" aria-hidden />}
      {Icon && <Icon aria-hidden />}
      {children}
    </>
  );
  return onClick ? (
    <button type="button" className={cls} onClick={onClick} {...rest}>
      {inner}
    </button>
  ) : (
    <span className={cls} {...rest}>
      {inner}
    </span>
  );
}

export function Card({
  children,
  pad = true,
  className,
  ...rest
}: { children: ReactNode; pad?: boolean; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx('k-card', pad && 'k-card--pad', className)} {...rest}>
      {children}
    </div>
  );
}

/** Mode banner. The current mode must always be visible (spec section 3). */
export function Banner({
  kind,
  title,
  sub,
  icon,
  children,
}: {
  kind: 'assignment' | 'revision' | 'info' | 'warn';
  title?: ReactNode;
  sub?: ReactNode;
  icon?: LucideIcon;
  children?: ReactNode;
}) {
  const Icon = icon ?? (kind === 'assignment' ? PencilLine : kind === 'revision' ? BookOpen : undefined);
  return (
    <div className={`k-banner k-banner--${kind}`} role={kind === 'warn' ? 'alert' : undefined}>
      {Icon && <Icon aria-hidden />}
      {title && <span>{title}</span>}
      {sub && <span className="k-banner__sub">{sub}</span>}
      {/* One text block, so inline <strong> or links don't split the line into flex items. */}
      {children && <span className="k-banner__body">{children}</span>}
    </div>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: Array<{ id: T; label: string; count?: number; icon?: LucideIcon }>;
  value: T;
  onChange: (id: T) => void;
  label: string;
}) {
  return (
    <div className="k-tabs" role="tablist" aria-label={label}>
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          type="button"
          aria-selected={t.id === value}
          className="k-tab"
          onClick={() => onChange(t.id)}
        >
          {t.icon && <t.icon size={16} strokeWidth={1.75} aria-hidden />}
          {t.label}
          {t.count !== undefined && <span className="k-count">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Field({
  label,
  help,
  children,
  htmlFor,
}: {
  label: string;
  help?: ReactNode;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="k-field">
      <label className="k-label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {help && <div className="k-help">{help}</div>}
    </div>
  );
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx('k-input', props.className)} />;
}

export function TextArea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cx('k-textarea', props.className)} />;
}

/**
 * WorkBox: a textarea with numbered lines. The numbers matter: the tutor's step
 * feedback refers to "line 2", and the Sheet annotates the same numbers.
 */
export function WorkBox({
  value,
  onChange,
  placeholder,
  label,
  minLines = 6,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  label: string;
  minLines?: number;
}) {
  const id = useId();
  const gutter = useRef<HTMLDivElement>(null);
  const lines = Math.max(minLines, value.split('\n').length);
  return (
    <div className="k-work">
      <div className="k-work__gutter" ref={gutter} aria-hidden>
        {Array.from({ length: lines }, (_, i) => (
          <div key={i}>{i + 1}</div>
        ))}
      </div>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <textarea
        id={id}
        className="k-work__area"
        value={value}
        spellCheck={false}
        placeholder={placeholder}
        rows={lines}
        onChange={(e) => onChange(e.target.value)}
        onScroll={(e) => {
          if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop;
        }}
      />
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
  width,
}: {
  open: boolean;
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  width?: number;
}) {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="k-modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="k-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        ref={ref}
        style={width ? { width: `min(${width}px, 100%)` } : undefined}
      >
        <div className="k-modal__head">
          <h2 id={titleId} style={{ fontSize: 18 }}>
            {title}
          </h2>
          <Button variant="ghost" icon={X} aria-label="Close" onClick={onClose} />
        </div>
        <div className="k-modal__body">{children}</div>
      </div>
    </div>
  );
}

/* ---------- Toasts ---------- */
type Toast = { id: number; text: string };
const ToastCtx = createContext<(text: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="k-toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="k-toast">
            <Check aria-hidden />
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  text,
  action,
}: {
  icon: LucideIcon;
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="k-empty">
      <div className="k-empty__icon">
        <Icon aria-hidden />
      </div>
      <strong>{title}</strong>
      {text && <p className="muted small" style={{ maxWidth: 380 }}>{text}</p>}
      {action}
    </div>
  );
}

/** The quiet "the tutor is writing" indicator. Never a spinner over the page. */
export function TypingDots({ label = 'Kalima is thinking' }: { label?: string }) {
  return (
    <span className="k-typing" role="status" aria-label={label}>
      <span />
      <span />
      <span />
    </span>
  );
}

export function Progress({ value, label }: { value: number; label: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div
      className="k-progress"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
    >
      <div style={{ width: `${pct}%` }} />
    </div>
  );
}

export { cx };
