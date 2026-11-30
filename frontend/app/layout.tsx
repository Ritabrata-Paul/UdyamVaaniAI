import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/manrope";
import "@fontsource/noto-sans-bengali/400.css";
import "@fontsource/noto-sans-bengali/700.css";
import "@fontsource/noto-sans-devanagari/400.css";
import "@fontsource/noto-sans-devanagari/700.css";
import "@fontsource-variable/noto-sans-ol-chiki";
import "@fontsource-variable/noto-sans-meetei-mayek";
import "./globals.css";

export const metadata: Metadata = {
  title: "UdyamVaani AI · Run your shop in your own language",
  description: "Run your shop in your own language. Record sales, manage stock and plan your cash flow.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon-192.png" },
};

export const viewport: Viewport = { themeColor: "#153b2e" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en-IN"><body>{children}</body></html>;
}

