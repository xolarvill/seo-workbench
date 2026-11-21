import { CircleHelp } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { FocusEvent, MouseEvent, ReactNode, TouchEvent } from "react";
import { createPortal } from "react-dom";

import { cn } from "@/lib/utils";

/**
 * Aceternity tooltip-card behavior: the card follows the pointer inside the
 * trigger, offset 12px, flips at the viewport edge, and springs open from zero
 * height. Workbench tokens supply color and type; Radix-free, but the trigger
 * keeps keyboard focus, Escape, and aria-describedby.
 */
const POINTER_OFFSET = 12;
const EDGE_PADDING = 8;
const TRIGGER_OFFSET = 10;
const FALLBACK_WIDTH = 240;
const FALLBACK_HEIGHT = 48;
const TOUCH_HIDE_DELAY = 2000;
const TOUCH_CLICK_GRACE = 500;

type Anchor =
  | { mode: "pointer"; x: number; y: number }
  | { mode: "trigger"; top: number; left: number; width: number; height: number };

type Size = { width: number; height: number };

type Align = "left" | "center" | "right";

function place(anchor: Anchor, size: Size, align: Align) {
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  let x: number;
  let y: number;

  if (anchor.mode === "pointer") {
    x = anchor.x + POINTER_OFFSET;
    y = anchor.y + POINTER_OFFSET;
    if (x + size.width > viewportWidth - EDGE_PADDING) x = anchor.x - size.width - POINTER_OFFSET;
    if (y + size.height > viewportHeight - EDGE_PADDING) y = anchor.y - size.height - POINTER_OFFSET;
  } else {
    x =
      align === "left"
        ? anchor.left
        : align === "center"
          ? anchor.left + anchor.width / 2 - size.width / 2
          : anchor.left + anchor.width - size.width;
    y = anchor.top + anchor.height + TRIGGER_OFFSET;
    if (y + size.height > viewportHeight - EDGE_PADDING) y = anchor.top - size.height - TRIGGER_OFFSET;
  }

  x = Math.min(Math.max(x, EDGE_PADDING), Math.max(viewportWidth - size.width - EDGE_PADDING, EDGE_PADDING));
  y = Math.min(Math.max(y, EDGE_PADDING), Math.max(viewportHeight - size.height - EDGE_PADDING, EDGE_PADDING));
  return { x, y };
}

/** Shared help bubble: pointer-following tooltip card with workbench bubble styling. */
export function HelpTooltip({ label, children, align = "left" }: { label: string; children: ReactNode; align?: Align }) {
  const tooltipId = useId();
  const cardRef = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<number | null>(null);
  const lastTouchAt = useRef(0);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [size, setSize] = useState<Size>({ width: FALLBACK_WIDTH, height: FALLBACK_HEIGHT });
  const open = anchor !== null;

  const clearHideTimer = useCallback(() => {
    if (hideTimer.current !== null) {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  }, []);

  const showAtPointer = useCallback(
    (x: number, y: number) => {
      clearHideTimer();
      setAnchor({ mode: "pointer", x, y });
    },
    [clearHideTimer],
  );

  const hide = useCallback(() => {
    clearHideTimer();
    setAnchor(null);
  }, [clearHideTimer]);

  useLayoutEffect(() => {
    if (!open) return;
    const card = cardRef.current;
    if (!card) return;
    const measure = () => {
      const rect = card.getBoundingClientRect();
      const width = rect.width || card.offsetWidth || FALLBACK_WIDTH;
      const height = card.scrollHeight || FALLBACK_HEIGHT;
      setSize((current) => (current.width === width && current.height === height ? current : { width, height }));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(card);
    return () => observer.disconnect();
  }, [open, children]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") hide();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, hide]);

  useEffect(() => clearHideTimer, [clearHideTimer]);

  const handleMouseEnter = (event: MouseEvent<HTMLSpanElement>) => showAtPointer(event.clientX, event.clientY);

  const handleMouseMove = (event: MouseEvent<HTMLSpanElement>) => {
    if (open) showAtPointer(event.clientX, event.clientY);
  };

  const handleFocus = (event: FocusEvent<HTMLSpanElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setAnchor((current) => current ?? { mode: "trigger", left: rect.left, top: rect.top, width: rect.width, height: rect.height });
  };

  const handleClick = (event: MouseEvent<HTMLSpanElement>) => {
    if (typeof window.matchMedia !== "function" || !window.matchMedia("(hover: none)").matches) return;
    if (Date.now() - lastTouchAt.current < TOUCH_CLICK_GRACE) return;
    event.preventDefault();
    if (open) hide();
    else showAtPointer(event.clientX, event.clientY);
  };

  const handleTouchStart = (event: TouchEvent<HTMLSpanElement>) => {
    const touch = event.touches[0];
    if (!touch) return;
    lastTouchAt.current = Date.now();
    clearHideTimer();
    showAtPointer(touch.clientX, touch.clientY);
  };

  const handleTouchEnd = () => {
    lastTouchAt.current = Date.now();
    clearHideTimer();
    hideTimer.current = window.setTimeout(() => {
      hideTimer.current = null;
      setAnchor(null);
    }, TOUCH_HIDE_DELAY);
  };

  const position = anchor ? place(anchor, size, align) : null;

  return (
    <>
      <span
        role="img"
        tabIndex={0}
        aria-label={`Help: ${label}`}
        aria-describedby={open ? tooltipId : undefined}
        onMouseEnter={handleMouseEnter}
        onMouseMove={handleMouseMove}
        onMouseLeave={hide}
        onFocus={handleFocus}
        onBlur={hide}
        onClick={handleClick}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className={cn(
          "helpTooltip inline-flex size-6 shrink-0 cursor-help items-center justify-center rounded-full text-muted-foreground",
          align === "right" && "helpTooltipRight",
          align === "center" && "helpTooltipCenter",
        )}
      >
        <CircleHelp aria-hidden="true" size={14} strokeWidth={1.8} />
      </span>
      {createPortal(
        <AnimatePresence>
          {open && position ? (
            <motion.div
              key="card"
              ref={cardRef}
              role="tooltip"
              id={tooltipId}
              initial={{ height: 0, opacity: 1 }}
              animate={{ height: size.height, opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ type: "spring", stiffness: 200, damping: 20 }}
              style={{ position: "fixed", top: position.y, left: position.x }}
              className="pointer-events-none z-50 min-w-[15rem] max-w-[min(320px,calc(100vw-32px))] overflow-hidden rounded-md border border-separator-strong bg-surface text-left text-[12px]/[1.5] font-normal tracking-normal whitespace-normal normal-case text-ink shadow-[0_12px_28px_rgb(0_0_0/0.14)] [&_li]:m-0 [&_li]:pl-0.5 [&_li]:text-ink-muted [&_strong]:mb-[7px] [&_strong]:block [&_strong]:font-bold [&_strong]:text-ink [&_ul]:m-0 [&_ul]:grid [&_ul]:gap-[5px] [&_ul]:pl-4"
            >
              <div className="px-3 py-[11px]">
                {children}
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
