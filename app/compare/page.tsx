"use client";
import { useLab } from "@/lib/labStore";
import { PageHead, NeedsFile } from "@/components/PageHead";
import CompareTwoFiles from "@/components/CompareTwoFiles";

export default function Compare() {
  const { data } = useLab();
  return (
    <main>
      <PageHead title="Compare" lede="Put a second file next to the loaded one and see which compresses better, and why." />
      {data ? <CompareTwoFiles key={`${data.name}:${data.size}`} primary={data} /> : <NeedsFile what="Load the first file, then add a second one here." />}
    </main>
  );
}
