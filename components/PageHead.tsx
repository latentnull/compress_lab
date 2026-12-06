import Link from "next/link";
import type { ReactNode } from "react";

/** Title block shared by every tab: Anton title inside corner brackets, one plain line of context on the right. */
export function PageHead({ title, lede, children }: { title: string; lede?: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-head">
      <h1 className="page-title">{title}</h1>
      {lede && <p className="page-lede">{lede}</p>}
      {children && <div className="page-actions">{children}</div>}
    </header>
  );
}

/** Shown on tabs that need an analysed file before they have anything to show. */
export function NeedsFile({ what }: { what: string }) {
  return (
    <div className="needs-file" role="status">
      <p>{what}</p>
      <Link className="pill dark" href="/">Choose a file or sample</Link>
    </div>
  );
}
