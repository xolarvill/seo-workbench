import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

export type OverlayMode = "drawer" | "dialog";
export const OVERLAY_MODE_STORAGE_KEY = "seo-workbench:overlay-mode";
const OVERLAY_MODE_EVENT = "seo-workbench:overlay-mode-change";

export function readStoredOverlayMode(): OverlayMode {
  try {
    return window.localStorage.getItem(OVERLAY_MODE_STORAGE_KEY) === "dialog" ? "dialog" : "drawer";
  } catch {
    return "drawer";
  }
}

function writeStoredOverlayMode(next: OverlayMode) {
  try {
    window.localStorage.setItem(OVERLAY_MODE_STORAGE_KEY, next);
  } catch {
    // Ignore storage failures in restricted contexts.
  }
}

type OverlayModeContextValue = {
  mode: OverlayMode;
  setMode: (next: OverlayMode) => void;
  toggleMode: () => void;
};

const OverlayModeContext = createContext<OverlayModeContextValue | null>(null);

export function OverlayModeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<OverlayMode>(readStoredOverlayMode);

  const setMode = useCallback((next: OverlayMode) => {
    setModeState(next);
    writeStoredOverlayMode(next);
    window.dispatchEvent(new CustomEvent<OverlayMode>(OVERLAY_MODE_EVENT, { detail: next }));
  }, []);

  const toggleMode = useCallback(() => {
    setModeState((current) => {
      const next: OverlayMode = current === "drawer" ? "dialog" : "drawer";
      writeStoredOverlayMode(next);
      window.dispatchEvent(new CustomEvent<OverlayMode>(OVERLAY_MODE_EVENT, { detail: next }));
      return next;
    });
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === OVERLAY_MODE_STORAGE_KEY) {
        setModeState(event.newValue === "dialog" ? "dialog" : "drawer");
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  return (
    <OverlayModeContext.Provider value={{ mode, setMode, toggleMode }}>
      {children}
    </OverlayModeContext.Provider>
  );
}

/**
 * Reads and updates the user's overlay presentation preference ("drawer" vs "dialog").
 * Falls back cleanly outside OverlayModeProvider so isolated tests stay self-contained.
 */
export function useOverlayMode(): OverlayModeContextValue {
  const context = useContext(OverlayModeContext);
  const [fallbackMode, setFallbackMode] = useState<OverlayMode>(readStoredOverlayMode);

  useEffect(() => {
    if (context) return;
    const onSync = (event: Event) => {
      const detail = (event as CustomEvent<OverlayMode>).detail;
      setFallbackMode(detail === "dialog" ? "dialog" : "drawer");
    };
    window.addEventListener(OVERLAY_MODE_EVENT, onSync);
    return () => window.removeEventListener(OVERLAY_MODE_EVENT, onSync);
  }, [context]);

  const setFallback = useCallback((next: OverlayMode) => {
    setFallbackMode(next);
    writeStoredOverlayMode(next);
    window.dispatchEvent(new CustomEvent<OverlayMode>(OVERLAY_MODE_EVENT, { detail: next }));
  }, []);

  const toggleFallback = useCallback(() => {
    setFallbackMode((current) => {
      const next: OverlayMode = current === "drawer" ? "dialog" : "drawer";
      writeStoredOverlayMode(next);
      window.dispatchEvent(new CustomEvent<OverlayMode>(OVERLAY_MODE_EVENT, { detail: next }));
      return next;
    });
  }, []);

  return context ?? { mode: fallbackMode, setMode: setFallback, toggleMode: toggleFallback };
}

type DrawerStackStore = {
  register: (id: string) => () => void;
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => readonly string[];
};

function createDrawerStackStore(): DrawerStackStore {
  let stack: string[] = [];
  const listeners = new Set<() => void>();

  const emit = () => {
    listeners.forEach((listener) => listener());
  };

  return {
    register(id: string) {
      if (!stack.includes(id)) {
        stack = [...stack, id];
        emit();
      }
      return () => {
        if (stack.includes(id)) {
          stack = stack.filter((item) => item !== id);
          emit();
        }
      };
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot() {
      return stack;
    },
  };
}

const fallbackStackStore = createDrawerStackStore();
const DrawerStackContext = createContext<DrawerStackStore | null>(null);

export function DrawerStackProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createDrawerStackStore);
  return <DrawerStackContext.Provider value={store}>{children}</DrawerStackContext.Provider>;
}

/**
 * Registers an active drawer in the stack and returns how many child drawers
 * are currently layered above it (0 when it is the topmost or only drawer).
 */
export function useDrawerStackEntry(id: string, active: boolean): number {
  const store = useContext(DrawerStackContext) ?? fallbackStackStore;

  useEffect(() => {
    if (!active) return;
    return store.register(id);
  }, [active, id, store]);

  const stack = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  if (!active) return 0;
  const index = stack.indexOf(id);
  return index === -1 ? 0 : Math.max(0, stack.length - 1 - index);
}
