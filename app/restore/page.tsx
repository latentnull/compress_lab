"use client";
import { useLab } from "@/lib/labStore";
import { PageHead } from "@/components/PageHead";
import DecompressInspector from "@/components/DecompressInspector";

export default function Restore() {
  const { inspectFile, process } = useLab();
  return (
    <main>
      <PageHead title="Restore" lede="Decompress files made here or with GZIP, and browse what is inside ZIP, EPUB and Office files." />
      <DecompressInspector
        key={inspectFile ? `${inspectFile.name}:${inspectFile.seq}` : "empty-inspector"}
        initialFile={inspectFile}
        onSendToLab={(bytes, name) => { void process(bytes, name); }}
      />
    </main>
  );
}
