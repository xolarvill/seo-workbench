import * as DialogPrimitive from "@radix-ui/react-dialog";
import { AppWindow, ExternalLink, PanelRight, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { cn } from "@/lib/utils";
import { useDrawerStackEntry, useOverlayMode } from "@/lib/overlayMode";

import styles from "./Drawer.module.css";

export type DrawerSize = "sm" | "md" | "lg" | "xl";

export type DrawerProps = {
  open?: boolean;
  children: ReactNode;
  closeLabel?: string;
  description?: ReactNode;
  eyebrow?: ReactNode;
  footer?: ReactNode;
  headerExtra?: ReactNode;
  label: string;
  onClose: () => void;
  size?: DrawerSize;
  surface?: "surface" | "canvas";
  title?: ReactNode;
  url?: string;
  bodyClassName?: string;
  contentClassName?: string;
};

/**
 * Unified overlay container supporting both an inset right-side drawer and a
 * centered popup dialog (user-selectable in Settings or from the header).
 * Radix Dialog supplies modal semantics, focus trap, Escape dismissal, and
 * opener focus restoration.
 */
export function Drawer({
  open = true,
  children,
  closeLabel = "Close details",
  description,
  eyebrow,
  footer,
  headerExtra,
  label,
  onClose,
  size = "lg",
  surface = "surface",
  title,
  url,
  bodyClassName,
  contentClassName,
}: DrawerProps) {
  const { mode, toggleMode } = useOverlayMode();
  const stackId = useId();
  const descriptionId = useId();
  const nestedCount = useDrawerStackEntry(stackId, open);

  const prevOpenRef = useRef(false);
  const restoreRef = useRef<HTMLElement | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [scrollEdges, setScrollEdges] = useState({ top: false, bottom: false });

  if (open && !prevOpenRef.current) {
    restoreRef.current = typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;
  }
  prevOpenRef.current = open;

  useEffect(() => {
    if (!open) {
      setScrollEdges({ top: false, bottom: false });
      return;
    }
    const el = bodyRef.current;
    if (!el) return;
    const updateEdges = () => {
      const top = el.scrollTop > 2;
      const bottom = el.scrollTop + el.clientHeight < el.scrollHeight - 2;
      setScrollEdges((current) => (current.top === top && current.bottom === bottom ? current : { top, bottom }));
    };
    updateEdges();
    el.addEventListener("scroll", updateEdges, { passive: true });
    window.addEventListener("resize", updateEdges);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(updateEdges);
    observer?.observe(el);
    return () => {
      el.removeEventListener("scroll", updateEdges);
      window.removeEventListener("resize", updateEdges);
      observer?.disconnect();
    };
  }, [open, mode, children]);

  const modeLabel = mode === "drawer" ? "Switch to dialog view" : "Switch to side drawer";
  const nestedStyle = nestedCount > 0 ? ({ "--nested-drawers": nestedCount } as CSSProperties) : undefined;

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Close asChild>
          <button type="button" className={styles.backdrop} aria-label={closeLabel} />
        </DialogPrimitive.Close>
        <DialogPrimitive.Content
          aria-label={label}
          aria-describedby={description ? descriptionId : undefined}
          data-mode={mode}
          data-size={size}
          data-surface={surface}
          data-nested-drawer-open={nestedCount > 0 ? "true" : undefined}
          style={nestedStyle}
          className={cn(styles.drawer, contentClassName)}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            closeRef.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            restoreRef.current?.focus();
          }}
        >
          <header className={styles.header} data-compact={title === undefined ? "true" : undefined}>
            <div className={styles.headerRow}>
              <div className={styles.headerCopy}>
                {eyebrow ? <span className={styles.eyebrow}>{eyebrow}</span> : null}
                {title !== undefined ? (
                  <DialogPrimitive.Title asChild aria-label={label}>
                    <h2 data-content-heading className={styles.title}>{title}</h2>
                  </DialogPrimitive.Title>
                ) : (
                  <DialogPrimitive.Title className="srOnly">{label}</DialogPrimitive.Title>
                )}
                {description ? (
                  <DialogPrimitive.Description id={descriptionId} className={styles.description}>
                    {description}
                  </DialogPrimitive.Description>
                ) : null}
              </div>
              <div className={styles.headerActions}>
                {headerExtra}
                <button
                  type="button"
                  className={styles.iconBtn}
                  aria-label={modeLabel}
                  title={modeLabel}
                  onClick={toggleMode}
                >
                  {mode === "drawer" ? <AppWindow aria-hidden="true" size={16} /> : <PanelRight aria-hidden="true" size={16} />}
                </button>
                <DialogPrimitive.Close asChild>
                  <button
                    ref={closeRef}
                    type="button"
                    className={cn(styles.iconBtn, styles.closeBtn)}
                    aria-label={closeLabel}
                    title={closeLabel}
                  >
                    <X aria-hidden="true" size={17} />
                  </button>
                </DialogPrimitive.Close>
              </div>
            </div>
            {url ? (
              <a className={styles.url} href={url} target="_blank" rel="noreferrer">
                {url}
                <ExternalLink aria-hidden="true" size={13} />
              </a>
            ) : null}
          </header>

          <div
            className={styles.bodyWrap}
            data-scroll-top={scrollEdges.top ? "true" : undefined}
            data-scroll-bottom={scrollEdges.bottom ? "true" : undefined}
          >
            <div ref={bodyRef} className={cn(styles.body, bodyClassName)}>
              {children}
            </div>
          </div>

          {footer ? <footer className={styles.footer}>{footer}</footer> : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
