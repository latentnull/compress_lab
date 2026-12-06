"use client";
import { useMemo } from "react";
import { useLab } from "@/lib/labStore";
import { PageHead } from "@/components/PageHead";
import FormatLab from "@/components/FormatLab";
import FormatCatalog from "@/components/FormatCatalog";

export default function Formats() {
  const { data, multi } = useLab();
  const files = useMemo(() => (data ? [{ name: data.name, bytes: data.bytes }] : []), [data]);

  return (
    <main>
      <PageHead title="Formats" lede="Shrink real files with format-aware tools: image re-encoding, PDF cleanup, minifiers, MP3, WOFF and ZIP repacking." />
      {multi && <FormatLab key={multi.map((f) => `${f.name}:${f.bytes.length}`).join("|")} files={multi} />}
      {!multi && data && <FormatLab key={`${data.name}:${data.size}`} files={files} />}
      <FormatCatalog />
    </main>
  );
}
