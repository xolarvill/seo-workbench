import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { MouseEvent, ReactNode } from "react";

import { cn } from "@/lib/utils";

import styles from "./TableHover.module.css";

type Highlight = { top: number; height: number };

/**
 * Fluid row highlight adapted from Fluid Functionalism's table: one rounded
 * wash glides between body rows while the active row's rules fade, instead of
 * painting each row's hover independently. Tokens stay workbench-owned.
 */
export function TableHover({ children, className }: { children: ReactNode; className?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLTableRowElement | null>(null);
  const [highlight, setHighlight] = useState<Highlight | null>(null);
  const reduceMotion = useReducedMotion();

  const measure = useCallback((row: HTMLTableRowElement | null) => {
    const host = hostRef.current;
    if (!row || !host) {
      setHighlight(null);
      return;
    }
    const hostRect = host.getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();
    setHighlight({ top: rowRect.top - hostRect.top, height: rowRect.height });
  }, []);

  const activate = useCallback(
    (row: HTMLTableRowElement | null) => {
      if (rowRef.current === row) return;
      if (rowRef.current) delete rowRef.current.dataset.hoverActive;
      rowRef.current = row;
      if (row) row.dataset.hoverActive = "true";
      measure(row);
    },
    [measure],
  );

  useEffect(() => {
    if (!highlight) return;
    const refit = () => measure(rowRef.current);
    window.addEventListener("resize", refit);
    return () => window.removeEventListener("resize", refit);
  }, [highlight, measure]);

  useEffect(
    () => () => {
      if (rowRef.current) delete rowRef.current.dataset.hoverActive;
    },
    [],
  );

  const handleMouseOver = (event: MouseEvent<HTMLDivElement>) => {
    const row = (event.target as HTMLElement).closest<HTMLTableRowElement>("tbody tr");
    if (!row || !hostRef.current?.contains(row)) return;
    activate(row);
  };

  return (
    <div ref={hostRef} className={cn("relative", styles.host, className)} onMouseOver={handleMouseOver} onMouseLeave={() => activate(null)}>
      <motion.span
        aria-hidden="true"
        initial={false}
        animate={{ y: highlight?.top ?? 0, height: highlight?.height ?? 0, opacity: highlight ? 1 : 0 }}
        transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 300, damping: 30 }}
        className="pointer-events-none absolute inset-x-0 top-0 z-0 rounded-[6px] bg-primary-wash"
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
