import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Nunito (SIL Open Font License), kept in the repo so a build never depends on downloading it.
const nunito = localFont({ src: "./fonts/nunito-latin.woff2", weight: "200 1000", variable: "--font-sans", display: "swap" });

export const metadata: Metadata = {
  title: "Proof Guard · Crypto Desk, an oovi team",
  description: "Atlas trades on Solana, and Proof Guard checks every trade against CoinGecko before your wallet signs: copycats, unfair quotes, thin pools and traps are blocked, with sources.",
  icons: { icon: "/mark.png" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: [{ media: "(prefers-color-scheme: light)", color: "#fbfaf7" }, { media: "(prefers-color-scheme: dark)", color: "#151513" }] };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={nunito.variable}>
      <body>{children}</body>
    </html>
  );
}
