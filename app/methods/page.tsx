import type { Metadata } from "next";
import { PageHead } from "@/components/PageHead";
import { Credit, FORMAT_METHODS, LAB_METHODS } from "@/lib/methods";

export const metadata: Metadata = { title: "Methods · Compression Lab" };

function Credits({ list }: { list: Credit[] }) {
  return (
    <ul className="m-credits">
      {list.map((c) => (
        <li key={c.href}><a href={c.href} target="_blank" rel="noreferrer">{c.name}</a></li>
      ))}
    </ul>
  );
}

export default function Methods() {
  return (
    <main className="methods">
      <PageHead
        title="Methods"
        lede="Every algorithm and codec the lab uses, who wrote it, and where to find their code. All of it runs in your browser."
      />

      <section className="panel m-section" aria-labelledby="m-lab">
        <div className="m-head">
          <h2 id="m-lab" className="sub-h">Raced on every file</h2>
          <p className="note">The Results tab runs all {LAB_METHODS.length} on your bytes and checks each one decompresses back exactly.</p>
        </div>
        <div className="m-table" role="table" aria-label="Lab algorithms">
          <div className="m-row m-th" role="row">
            <span role="columnheader">Algorithm</span><span role="columnheader">How it works</span>
            <span role="columnheader">Code</span><span role="columnheader">Licence</span>
          </div>
          {LAB_METHODS.map((m) => (
            <div className="m-row" role="row" key={m.name}>
              <b className="m-name" role="cell">{m.name}</b>
              <p role="cell">{m.how}</p>
              <div role="cell"><Credits list={m.source} /></div>
              <span className="m-lic" role="cell">{m.licence}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="panel m-section" aria-labelledby="m-fmt">
        <div className="m-head">
          <h2 id="m-fmt" className="sub-h">Format codecs</h2>
          <p className="note">Used on the Formats tab. Each WebAssembly codec downloads only the first time you use it.</p>
        </div>
        <div className="m-table" role="table" aria-label="Format codecs">
          <div className="m-row m-th" role="row">
            <span role="columnheader">Formats</span><span role="columnheader">Method</span>
            <span role="columnheader">Code</span><span role="columnheader">Licence</span>
          </div>
          {FORMAT_METHODS.map((m) => (
            <div className="m-row" role="row" key={m.formats + m.method}>
              <b className="m-name" role="cell">{m.formats}</b>
              <div role="cell">
                <strong className="m-method">{m.method}</strong>
                <p>{m.detail}</p>
              </div>
              <div role="cell"><Credits list={m.credits} /></div>
              <span className="m-lic" role="cell">{m.licence}</span>
            </div>
          ))}
        </div>
      </section>

      <p className="note m-foot">
        Ghostscript is licensed under the AGPL-3.0, so this site, which ships it, is distributed under compatible terms.
        Thanks to every author above for publishing their work.
      </p>
    </main>
  );
}
