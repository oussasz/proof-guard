import localFont from "next/font/local";

// Stored in the repo (SIL Open Font License) so a build never depends on downloading them.
export const serif = localFont({
  src: [
    { path: "../../app/fonts/instrument-serif.woff2", style: "normal", weight: "400" },
    { path: "../../app/fonts/instrument-serif-italic.woff2", style: "italic", weight: "400" },
  ],
  variable: "--pg-serif",
  display: "swap",
});
export const mono = localFont({ src: "../../app/fonts/jetbrains-mono.woff2", weight: "100 800", variable: "--pg-mono", display: "swap" });
