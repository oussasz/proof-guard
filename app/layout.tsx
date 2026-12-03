import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Nunito (SIL Open Font License), kept in the repo so a build never depends on downloading it.
const nunito = localFont({ src: "./fonts/nunito-latin.woff2", weight: "200 1000", variable: "--font-sans", display: "swap" });

const SITE = process.env.PUBLIC_URL || "https://proofguard.conuron.com";
const DESCRIPTION = "A guard for AI agents that trade on Solana. Every trade is checked against CoinGecko and a live Jupiter quote before a transaction exists: copycats, bad prices, thin pools and traps are blocked, with sources. Works with any agent over MCP.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: "Proof Guard · nothing leaves without proof",
  description: DESCRIPTION,
  icons: { icon: "/bots/proof.png", apple: "/bots/proof.png" },
  openGraph: { type: "website", siteName: "Proof Guard", title: "Proof Guard · nothing leaves without proof", description: DESCRIPTION, images: [{ url: "/og.png", width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image", title: "Proof Guard · nothing leaves without proof", description: DESCRIPTION, images: ["/og.png"] },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0b0d10" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={nunito.variable}>
      <body>{children}</body>
    </html>
  );
}
