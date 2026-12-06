import "./globals.css";
import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Anton, Inter, JetBrains_Mono } from "next/font/google";
import CursorField from "@/components/CursorField";
import Loader from "@/components/Loader";
import Dock from "@/components/Dock";
import ServiceWorkerReg from "@/components/ServiceWorkerReg";
import Toast from "@/components/Toast";
import StatusRail from "@/components/StatusRail";
import { LabProvider } from "@/lib/labStore";

const anton = Anton({ weight: "400", subsets: ["latin"], variable: "--font-anton", display: "swap" });
const inter = Inter({ weight: ["400", "500", "600"], subsets: ["latin"], variable: "--font-inter", display: "swap" });
const jbMono = JetBrains_Mono({ weight: ["400", "500", "700"], subsets: ["latin"], variable: "--font-jb-mono", display: "swap" });

export const metadata: Metadata = {
  title: "File Compression Lab",
  description: "Compare RLE, Huffman, LZSS, LZW, BWT+MTF and Deflate, compress real files, and inspect the algorithms offline.",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#1b4dff" };

/* Runs before first paint so the saved (or system) theme never flashes. */
const THEME_INIT = `try{var t=localStorage.getItem("lab-theme");if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"}document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme="dark"}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="dark"
      className={`${anton.variable} ${inter.variable} ${jbMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
      </head>
      <body>
        <ServiceWorkerReg />
        <Loader />
        <LabProvider>
          <Dock />
          <div className="frame">
            <StatusRail />
            {children}
          </div>
          <footer className="foot">
            <span>File Compression Lab</span>
            <span>RLE, Huffman, LZSS, LZW, BWT+MTF, Deflate, Brotli and Zstandard, plus the format codecs credited on the <Link href="/methods">Methods</Link> tab. Runs in your browser; files never leave it.</span>
          </footer>
        </LabProvider>
        <Toast />
        <CursorField />
      </body>
    </html>
  );
}
