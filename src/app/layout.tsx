import type { Metadata, Viewport } from "next";
import { Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { SiteStatusBar } from "@/components/site/statusbar";
import { TouchTips } from "@/components/site/touch-tips";
import "./globals.css";

/*
 * Words and figures: Switzer (Indian Type Foundry, ITF Free Font License), served by
 * Fontshare's CSS API and linked in <head>; tabular figures come from font-variant-numeric.
 * Swap the face by changing the link and --font-sans/--font-num in globals.css
 * (candidates at /lab/fonts). Mono: Geist Mono.
 */
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"], display: "swap", preload: false });

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Scope: why a Solana token moved", template: "%s | Scope" },
  description:
    "Paste any Solana token or wallet. Scope explains what moved it, who holds it, and what could go wrong, in plain English, using CoinGecko onchain data.",
};

export const viewport: Viewport = {
  themeColor: "#09090a",
  width: "device-width",
  initialScale: 1,
  // Draw under the notch and home indicator; fixed bars pad themselves with env(safe-area-inset-*).
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={mono.variable}>
      <head>
        <link rel="preconnect" href="https://api.fontshare.com" crossOrigin="" />
        <link rel="preconnect" href="https://cdn.fontshare.com" crossOrigin="" />
        <link rel="stylesheet" href="https://api.fontshare.com/v2/css?f[]=switzer@1&display=swap" />
      </head>
      <body className="min-h-dvh">
        {children}
        {/* One customisable status bar for every page (1024px and up), so it keeps its data across navigation.
            Phones get its items from the top bar's Market sheet; the five pages sit in the bottom tab bar (topbar.tsx). */}
        <Suspense fallback={null}>
          <SiteStatusBar />
        </Suspense>
        {/* Tap equivalent for the hover-only Term tooltips (phones and tablets). */}
        <TouchTips />
      </body>
    </html>
  );
}
