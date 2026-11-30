import { useEffect, useId, useRef } from 'react';

export type BackHandlerFn = () => boolean;

interface BackHandlerEntry {
  id: string;
  getHandler: () => BackHandlerFn;
}

const backHandlerStack: BackHandlerEntry[] = [];

export function registerBackHandler(id: string, getHandler: () => BackHandlerFn): () => void {
  const existingIdx = backHandlerStack.findIndex((entry) => entry.id === id);
  if (existingIdx !== -1) {
    backHandlerStack.splice(existingIdx, 1);
  }
  backHandlerStack.push({ id, getHandler });

  return () => {
    const idx = backHandlerStack.findIndex((entry) => entry.id === id);
    if (idx !== -1) {
      backHandlerStack.splice(idx, 1);
    }
  };
}

/**
 * Invokes registered screen/modal back handlers in LIFO order.
 * Returns true if any handler consumed the back event.
 */
export function dispatchBackHandlers(): boolean {
  for (let i = backHandlerStack.length - 1; i >= 0; i--) {
    const entry = backHandlerStack[i];
    if (!entry) continue;
    try {
      const handled = entry.getHandler()();
      if (handled) {
        return true;
      }
    } catch {
      // Continue down the stack cleanly
    }
  }
  return false;
}

/**
 * Registers a hardware/system back handler while `enabled` is true.
 * Handlers registered later (deeper sub-views or modals) run first.
 */
export function useBackHandler(handler: BackHandlerFn, enabled = true): void {
  const id = useId();
  const handlerRef = useRef<BackHandlerFn>(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!enabled) return;
    return registerBackHandler(id, () => handlerRef.current);
  }, [id, enabled]);
}
