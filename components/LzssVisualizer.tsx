"use client";
import { useMemo, useState } from "react";
import { LzssToken, symLabel } from "@/lib/compress";

function formatSlice(bytes: Uint8Array, start: number, len: number): string {
  const end = Math.min(bytes.length, start + len);
  let out = "";
  for (let i = start; i < end; i++) {
    const b = bytes[i];
    out += b >= 32 && b < 127 ? String.fromCharCode(b) : b === 10 ? "↵" : b === 9 ? "⇥" : "·";
  }
  return out;
}

export default function LzssVisualizer({
  bytes,
  tokens,
}: {
  bytes: Uint8Array;
  tokens: LzssToken[];
}) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const stats = useMemo(() => {
    let lits = 0, matches = 0, matchedBytes = 0;
    for (const t of tokens) {
      if (t.type === "lit") lits++;
      else { matches++; matchedBytes += t.length; }
    }
    return { lits, matches, matchedBytes };
  }, [tokens]);

  const selected = selectedIdx !== null ? tokens[selectedIdx] : null;
  const sourceRange = selected && selected.type === "match"
    ? { start: selected.pos - selected.offset, end: selected.pos - selected.offset + selected.length }
    : null;

  return (
    <section className="panel">
      <div className="sec-head">
        <div>
          <p className="sec-label lbl"><b>07b</b> / Sliding window</p>
          <h2 className="glitch">LZSS token stream</h2>
        </div>
        <span className="lbl">
          First {Math.min(bytes.length, 1200)} bytes · {stats.matches} matches ({stats.matchedBytes} B) · {stats.lits} literals
        </span>
      </div>
      <p className="note top0">
        Click any blue <code>[offset, length]</code> back-reference to inspect the earlier window bytes it copies from.
      </p>

      {selected && selected.type === "match" && sourceRange && (
        <div className="tip lzss-detail">
          <strong>Match at byte {selected.pos}:</strong> copies <code>{selected.length}</code> bytes from{" "}
          <code>-{selected.offset}</code> (index {sourceRange.start}..{sourceRange.end - 1}):{" "}
          <code>&quot;{formatSlice(bytes, sourceRange.start, selected.length)}&quot;</code>
        </div>
      )}

      <div className="lzss-stream" role="list">
        {tokens.map((t, idx) => {
          if (t.type === "lit") {
            const isHighlighted = sourceRange !== null && t.pos >= sourceRange.start && t.pos < sourceRange.end;
            return (
              <span
                key={idx}
                className={"lzss-tok lit" + (isHighlighted ? " src-hi" : "")}
                title={`Literal at ${t.pos}: ${symLabel(t.byte)}`}
              >
                {symLabel(t.byte)}
              </span>
            );
          }
          const isSrcOverlap =
            sourceRange !== null &&
            t.pos < sourceRange.end &&
            t.pos + t.length > sourceRange.start &&
            idx !== selectedIdx;
          return (
            <button
              key={idx}
              type="button"
              className={
                "lzss-tok match" +
                (selectedIdx === idx ? " selected" : "") +
                (isSrcOverlap ? " src-hi" : "")
              }
              onClick={() => setSelectedIdx((cur) => (cur === idx ? null : idx))}
              title={`Copies ${t.length} bytes from -${t.offset}: "${formatSlice(bytes, t.pos - t.offset, t.length)}"`}
            >
              [{t.offset},{t.length}]
            </button>
          );
        })}
      </div>
    </section>
  );
}
