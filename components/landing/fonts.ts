import localFont from "next/font/local";

// Geist and Geist Mono (SIL Open Font License), stored in the repo so a build never depends on downloading them.
// A modern grotesk in the family of the fonts Solana and the big trading sites use, and a mono for figures.
export const sans = localFont({ src: "../../app/fonts/geist.woff2", weight: "300 700", variable: "--pg-sans", display: "swap" });
export const mono = localFont({ src: "../../app/fonts/geist-mono.woff2", weight: "400 600", variable: "--pg-mono", display: "swap" });
