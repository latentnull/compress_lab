"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import StatusRail from "@/components/StatusRail";

export const TABS = [
  { href: "/", label: "Start" },
  { href: "/results", label: "Results" },
  { href: "/visualize", label: "Visualize" },
  { href: "/formats", label: "Formats" },
  { href: "/restore", label: "Restore" },
  { href: "/compare", label: "Compare" },
];

type Theme = "light" | "dark";
const useIsoLayout = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Tab bar with a sliding signal-blue indicator, theme toggle, and the status rail underneath. */
export default function Dock() {
  const path = usePathname() || "/";
  const [theme, setTheme] = useState<Theme>("dark");
  const nav = useRef<HTMLDivElement>(null);
  const [ind, setInd] = useState<{ x: number; w: number } | null>(null);

  const activeHref = TABS.find((t) => (t.href === "/" ? path === "/" : path.startsWith(t.href)))?.href ?? "/";

  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
  }, []);

  // Measure the active tab so the indicator can slide to it.
  useIsoLayout(() => {
    const place = () => {
      const el = nav.current?.querySelector<HTMLElement>(`[data-href="${activeHref}"]`);
      if (!el || !nav.current) return;
      setInd({ x: el.offsetLeft, w: el.offsetWidth });
      // On narrow screens the tab row scrolls sideways: keep the active tab visible.
      const n = nav.current;
      if (el.offsetLeft < n.scrollLeft || el.offsetLeft + el.offsetWidth > n.scrollLeft + n.clientWidth) {
        n.scrollTo({ left: el.offsetLeft - 16 });
      }
    };
    place();
    const ro = new ResizeObserver(place);
    if (nav.current) ro.observe(nav.current);
    document.fonts?.ready.then(place);
    return () => ro.disconnect();
  }, [activeHref]);

  const toggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("lab-theme", next); } catch {}
  };

  return (
    <header className="dock-wrap">
      <nav className="dock" aria-label="Primary">
        <Link className="dk-brand" href="/" aria-label="Compression Lab, start page">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" aria-hidden>
            <path d="M3 4l7 8-7 8M21 4l-7 8 7 8" />
          </svg>
          <span>Compression Lab</span>
        </Link>
        <div className="dk-tabs" ref={nav}>
          {TABS.map((t) => (
            <Link
              key={t.href}
              href={t.href}
              data-href={t.href}
              className={"dk-tab" + (activeHref === t.href ? " on" : "")}
              aria-current={activeHref === t.href ? "page" : undefined}
            >
              {t.label}
            </Link>
          ))}
          {ind && <i className="dk-ind" style={{ transform: `translateX(${ind.x}px)`, width: ind.w }} aria-hidden />}
        </div>
        <button className="dk-theme" onClick={toggle} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`} title="Toggle theme">
          {theme === "dark" ? (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
              <circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z" />
            </svg>
          )}
        </button>
      </nav>
      <StatusRail />
    </header>
  );
}
