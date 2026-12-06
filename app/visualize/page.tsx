"use client";
import { useState } from "react";
import { useLab } from "@/lib/labStore";
import { PageHead, NeedsFile } from "@/components/PageHead";
import HuffmanTree from "@/components/HuffmanTree";
import LzssVisualizer from "@/components/LzssVisualizer";
import BwtVisualizer from "@/components/BwtVisualizer";

const VIEWS = [
  { id: "huffman", label: "Huffman tree" },
  { id: "lzss", label: "LZSS window" },
  { id: "bwt", label: "BWT pipeline" },
] as const;
type View = (typeof VIEWS)[number]["id"];

export default function Visualize() {
  const { data } = useLab();
  const [view, setView] = useState<View>("huffman");

  return (
    <main>
      <PageHead title="Visualize" lede="Step through how three of the methods actually encode your file." />
      {!data ? <NeedsFile what="Load a file or sample to watch the algorithms work on it." /> : (
        <>
          <div className="seg" role="tablist" aria-label="Algorithm">
            {VIEWS.map((v) => (
              <button key={v.id} role="tab" aria-selected={view === v.id} className={"seg-btn" + (view === v.id ? " on" : "")} onClick={() => setView(v.id)}>
                {v.label}
              </button>
            ))}
          </div>

          {view === "huffman" && (data.root ? (
            <section className="panel">
              <h2 className="sub-h">Huffman tree</h2>
              <p className="note top0">{data.simplified ? `Showing the 12 most common of ${data.unique} symbols.` : `${data.unique} symbols.`} The two rarest nodes merge at each step.</p>
              <div className="two tree-row">
                <ol className="steps" start={0}>
                  {data.steps.length === 0 && <li>One symbol, so its code is 0.</li>}
                  {data.steps.slice(0, 20).map((s, i) => <li key={i}>{s}</li>)}
                  {data.steps.length > 20 && <li>…and {data.steps.length - 20} more merges</li>}
                </ol>
                <HuffmanTree root={data.root} richSteps={data.richSteps} />
              </div>
            </section>
          ) : <div className="needs-file"><p>This file is empty, so there is no tree to draw.</p></div>)}
          {view === "lzss" && <LzssVisualizer bytes={data.bytes} tokens={data.lzssTokens} />}
          {view === "bwt" && <BwtVisualizer bytes={data.bytes} />}
        </>
      )}
    </main>
  );
}
