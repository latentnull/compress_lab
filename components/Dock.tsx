"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLab } from "@/lib/labStore";

export const TABS = [
  { href: "/", label: "Start" },
  { href: "/results", label: "Results" },
  { href: "/visualize", label: "Visualize" },
  { href: "/formats", label: "Formats" },
  { href: "/restore", label: "Restore" },
  { href: "/compare", label: "Compare" },
  { href: "/methods", label: "Methods" },
];

/** Floating mode hides itself after this long without scrolling or pointer activity near the top. */
const HIDE_AFTER_MS = 5000;
/** Moving the pointer within this many pixels of the top edge brings the bar back. */
const REVEAL_ZONE_PX = 80;
const SCROLL_THRESHOLD = 24;

type Theme = "light" | "dark";
const useIsoLayout = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Full-width tab bar at the top of the page; once you scroll it shrinks into a floating pill that follows you.
 * The pill tucks away after 5 s idle and returns on scroll, on hover near the top edge, or on keyboard focus.
 */
export default function Dock() {
  const path = usePathname() || "/";
  const { busy, progress } = useLab();
  const [theme, setTheme] = useState<Theme>("dark");
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);
  const nav = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const pointerHold = useRef(false); // pointer is in the top reveal zone or over the bar
  const focusHold = useRef(false); // keyboard focus is inside the bar
  const scrolledRef = useRef(false);
  const [ind, setInd] = useState<{ x: number; w: number } | null>(null);

  const activeHref = TABS.find((t) => (t.href === "/" ? path === "/" : path.startsWith(t.href)))?.href ?? "/";

  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
  }, []);

  /** Show the bar and restart the 5 s countdown (only counts down while floating and not being held). */
  const wake = useCallback(() => {
    setHidden(false);
    window.clearTimeout(timer.current);
    if (scrolledRef.current && !pointerHold.current && !focusHold.current) {
      timer.current = window.setTimeout(() => setHidden(true), HIDE_AFTER_MS);
    }
  }, []);

  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const s = window.scrollY > SCROLL_THRESHOLD;
        if (s !== scrolledRef.current) { scrolledRef.current = s; setScrolled(s); }
        wake();
      });
    };
    // The bar stays out while the pointer is near the top edge (or over the pill itself) and counts down once it leaves.
    const onMove = (e: MouseEvent) => {
      const r = bar.current?.getBoundingClientRect();
      const near = e.clientY <= Math.max(REVEAL_ZONE_PX, r ? r.bottom + 8 : 0);
      if (near === pointerHold.current) return;
      pointerHold.current = near;
      wake();
    };
    const onLeaveWindow = () => { if (pointerHold.current) { pointerHold.current = false; wake(); } };
    onScroll();
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("mousemove", onMove, { passive: true });
    document.documentElement.addEventListener("mouseleave", onLeaveWindow);
    return () => {
      removeEventListener("scroll", onScroll);
      removeEventListener("mousemove", onMove);
      document.documentElement.removeEventListener("mouseleave", onLeaveWindow);
      if (raf) cancelAnimationFrame(raf);
      window.clearTimeout(timer.current);
    };
  }, [wake]);

  // A new page starts at the top, so show the bar there.
  useEffect(() => { wake(); }, [path, wake]);


  // Slide the indicator to the active tab; re-measure as the bar morphs between full width and pill.
  useIsoLayout(() => {
    const place = () => {
      const el = nav.current?.querySelector<HTMLElement>(`[data-href="${activeHref}"]`);
      if (!el || !nav.current) return;
      setInd({ x: el.offsetLeft, w: el.offsetWidth });
      const n = nav.current;
      if (el.offsetLeft < n.scrollLeft || el.offsetLeft + el.offsetWidth > n.scrollLeft + n.clientWidth) {
        n.scrollTo({ left: el.offsetLeft - 16 });
      }
    };
    place();
    const ro = new ResizeObserver(place);
    if (nav.current) {
      ro.observe(nav.current);
      nav.current.querySelectorAll(".dk-tab").forEach((t) => ro.observe(t));
    }
    document.fonts?.ready.then(place);
    return () => ro.disconnect();
  }, [activeHref, scrolled]);

  const toggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("lab-theme", next); } catch {}
  };

  return (
    <header className={"dock-wrap" + (scrolled ? " scrolled" : "") + (hidden ? " tucked" : "")}>
      <nav
        ref={bar}
        className="dock"
        aria-label="Primary"
        // Tabbing into the bar keeps it out; a mouse click leaves focus behind but not :focus-visible.
        onFocus={(e) => { if ((e.target as HTMLElement).matches(":focus-visible")) { focusHold.current = true; wake(); } }}
        onBlur={() => window.setTimeout(() => {
          focusHold.current = !!bar.current?.querySelector(":focus-visible");
          wake();
        }, 0)}
      >
        <Link className="dk-brand" href="/" aria-label="Compression Lab, start page">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" aria-hidden>
            <path d="M3 4l7 8-7 8M21 4l-7 8 7 8" />
          </svg>
          <span>Compression Lab</span>
        </Link>
        <div className="dk-tabs" ref={nav}>
          {ind && <i className="dk-ind" style={{ transform: `translateX(${ind.x}px)`, width: ind.w }} aria-hidden />}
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
        {busy && <i className="dk-progress" style={{ transform: `scaleX(${progress.pct / 100})` }} aria-hidden />}
      </nav>
    </header>
  );
}
