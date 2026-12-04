"use client";
import { useCallback, useEffect, useState } from "react";

export default function ServiceWorkerReg() {
  const [update, setUpdate] = useState(false);

  const reload = useCallback(() => {
    navigator.serviceWorker.controller?.postMessage({ type: "SKIP_WAITING" });
    window.location.reload();
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    navigator.serviceWorker.register("/sw.js").catch(() => undefined);

    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "UPDATE_AVAILABLE") setUpdate(true);
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, []);

  if (!update) return null;

  return (
    <div
      style={{
        background: "var(--blue)",
        color: "var(--on-blue)",
        padding: "0.6rem var(--pad)",
        font: "500 0.68rem var(--mono)",
        textTransform: "uppercase",
        letterSpacing: "0.08em",
        textAlign: "center",
      }}
    >
      New version available&nbsp;
      <button
        onClick={reload}
        style={{
          background: "transparent",
          border: "1px solid var(--on-blue)",
          color: "var(--on-blue)",
          cursor: "pointer",
          font: "inherit",
          marginLeft: "0.6rem",
          padding: "0.15rem 0.6rem",
        }}
      >
        Reload
      </button>
    </div>
  );
}
