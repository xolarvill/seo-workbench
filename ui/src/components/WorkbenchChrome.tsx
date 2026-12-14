import { Search, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import styles from "./WorkbenchChrome.module.css";

export type WorkbenchTab<T extends string> = {
  id: T;
  label: string;
  count?: number;
};

/**
 * The full-height shell shared by the data workbenches: a floating command
 * bar, an optional filter-chip rail, one table surface that owns the
 * remaining viewport, and a fixed footer.
 */
export function WorkbenchFrame({ above, bar, busy = false, children, chips, footer }: {
  above?: ReactNode;
  bar: ReactNode;
  busy?: boolean;
  children: ReactNode;
  chips?: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className={styles.frame} aria-busy={busy}>
      <div className={styles.dock}>{bar}</div>
      <div className={styles.card}>
        {chips ? <div className={styles.chipRail}>{chips}</div> : null}
        {above ? <div className={styles.above}>{above}</div> : null}
        <div className={styles.tableArea}>{children}</div>
        {footer ? <div className={styles.footer}>{footer}</div> : null}
      </div>
    </div>
  );
}

export function WorkbenchTabs<T extends string>({ items, label, onChange, value }: {
  items: WorkbenchTab<T>[];
  label: string;
  onChange: (value: T) => void;
  value: T;
}) {
  const reduce = useReducedMotion();
  return (
    <div className={styles.tabs} role="tablist" aria-label={label}>
      {items.map((item) => {
        const selected = item.id === value;
        return (
          <button key={item.id} type="button" role="tab" aria-selected={selected} className={styles.tab} onClick={() => onChange(item.id)}>
            {selected ? <motion.span layoutId={`workbench-tab-${label}`} className={styles.tabPill} transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 38 }} /> : null}
            <span className={styles.tabText}>{item.label}{item.count === undefined ? null : <b>{item.count.toLocaleString()}</b>}</span>
          </button>
        );
      })}
    </div>
  );
}

export function GhostIconButton({ badge, children, disabled, label, onClick, pressed, title }: {
  badge?: ReactNode;
  children: ReactNode;
  disabled?: boolean;
  label: string;
  onClick: () => void;
  pressed?: boolean;
  title?: string;
}) {
  return (
    <button type="button" className={styles.iconButton} aria-label={label} aria-pressed={pressed} disabled={disabled} title={title ?? label} onClick={onClick}>
      {children}
      {badge ? <b className={styles.countBadge}>{badge}</b> : null}
    </button>
  );
}

export function GhostPopover({ align = "end", badge, buttonClassName, children, label, panelClassName, trigger }: {
  align?: "start" | "end";
  badge?: ReactNode;
  buttonClassName?: string;
  children: ReactNode;
  label: string;
  panelClassName?: string;
  trigger: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div ref={ref} className={styles.menu}>
      <button type="button" className={buttonClassName ?? styles.iconButton} aria-label={label} aria-expanded={open} data-active={open ? "true" : undefined} onClick={() => setOpen((current) => !current)}>
        {trigger}
        {badge ? <b className={styles.countBadge}>{badge}</b> : null}
      </button>
      <AnimatePresence>
        {open ? (
          <motion.div
            className={`${styles.popover} ${panelClassName || ""}`}
            data-align={align}
            initial={reduce ? false : { opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.14, ease: "easeOut" }}
          >
            {children}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/** A ghost search icon that springs open into a field, then folds away when empty. */
export function ExpandingSearch({ label, onChange, placeholder, value }: {
  label: string;
  onChange: (value: string) => void;
  placeholder?: string;
  value: string;
}) {
  const [open, setOpen] = useState(Boolean(value));
  const input = useRef<HTMLInputElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    if (value) setOpen(true);
  }, [value]);

  useEffect(() => {
    if (open) requestAnimationFrame(() => input.current?.focus());
  }, [open]);

  return (
    <div className={styles.search}>
      {open ? (
        <motion.div
          className={styles.searchField}
          initial={reduce ? false : { width: 0, opacity: 0 }}
          animate={{ width: 220, opacity: 1 }}
          transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 380, damping: 34 }}
        >
          <Search aria-hidden="true" size={14} />
          <input
            ref={input}
            aria-label={label}
            value={value}
            placeholder={placeholder}
            onChange={(event) => onChange(event.target.value)}
            onBlur={() => { if (!value) setOpen(false); }}
            onKeyDown={(event) => {
              if (event.key === "Escape") { onChange(""); setOpen(false); }
              if (event.key === "Enter") event.currentTarget.blur();
            }}
          />
          {value ? <button type="button" aria-label={`Clear ${label.toLowerCase()}`} onClick={() => { onChange(""); input.current?.focus(); }}><X aria-hidden="true" size={12} /></button> : null}
        </motion.div>
      ) : (
        <button type="button" className={styles.iconButton} aria-label={label} onClick={() => setOpen(true)}><Search aria-hidden="true" size={15} /></button>
      )}
    </div>
  );
}

export type FilterChip = {
  key: string;
  label: string;
  onRemove: () => void;
  value: string;
};

export function FilterChips({ chips, onClear }: { chips: FilterChip[]; onClear: () => void }) {
  if (!chips.length) return null;
  return (
    <div className={styles.chips}>
      <span className={styles.chipsLabel}>Filters</span>
      {chips.map((chip) => (
        <span key={chip.key} className={styles.chip}>
          {chip.label} <b>{chip.value}</b>
          <button type="button" aria-label={`Remove ${chip.label} filter`} onClick={chip.onRemove}><X aria-hidden="true" size={11} /></button>
        </span>
      ))}
      <button type="button" className={styles.clearChips} onClick={onClear}>Clear all</button>
    </div>
  );
}

export { styles as chrome };
