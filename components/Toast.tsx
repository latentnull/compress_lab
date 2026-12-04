"use client";
import { useCallback, useEffect, useState } from "react";

export type ToastKind = "success" | "error" | "info";

export interface Toast {
  id: string;
  kind: ToastKind;
  message: string;
  duration?: number;
}

let listeners: Array<(t: Toast) => void> = [];
let nextId = 0;

/** Imperative toast API usable from event handlers and effects. */
export function toast(kind: ToastKind, message: string, duration = 4000): string {
  const id = String(++nextId);
  const t: Toast = { id, kind, message, duration };
  for (const fn of listeners) fn(t);
  return id;
}

export function useToast() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    const onToast = (t: Toast) => {
      setToasts((prev) => [...prev, t]);
      if (t.duration && t.duration > 0) {
        const timer = setTimeout(() => {
          setToasts((prev) => prev.filter((x) => x.id !== t.id));
        }, t.duration);
        return () => clearTimeout(timer);
      }
    };
    listeners.push(onToast);
    return () => {
      listeners = listeners.filter((fn) => fn !== onToast);
    };
  }, []);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((x) => x.id !== id));
  }, []);

  return { toasts, dismiss };
}

const kindClass: Record<ToastKind, string> = {
  success: "toast-item toast-success",
  error: "toast-item toast-error",
  info: "toast-item toast-info",
};

export default function Toast() {
  const { toasts, dismiss } = useToast();
  if (toasts.length === 0) return null;
  return (
    <div className="toast" aria-live="polite" aria-label="Notifications">
      {toasts.map((t) => (
        <div key={t.id} className={kindClass[t.kind]} role="alert">
          <span className="toast-message">{t.message}</span>
          <button type="button" className="toast-dismiss" onClick={() => dismiss(t.id)} aria-label="Dismiss">
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
