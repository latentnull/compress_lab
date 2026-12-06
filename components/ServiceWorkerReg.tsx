"use client";
import { useCallback, useEffect, useState } from "react";

export default function ServiceWorkerReg() {
  const [update, setUpdate] = useState(false);

  // The worker calls skipWaiting() on install, so a plain reload picks up the new version.
  const reload = useCallback(() => {
    window.location.reload();
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    // Only an update if an older worker already controlled this page; on a first visit
    // the newly installed worker also broadcasts UPDATE_AVAILABLE, which we ignore.
    const hadController = !!navigator.serviceWorker.controller;

    navigator.serviceWorker.register("/sw.js").catch(() => undefined);

    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "UPDATE_AVAILABLE" && hadController) setUpdate(true);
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
