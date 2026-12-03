import { ImageResponse } from "next/og";
import { LEVEL_TEXT, quickCard } from "@/lib/card";

export const runtime = "nodejs";
export const revalidate = 300;

const TONE = {
  high: { bg: "rgba(255,77,94,0.14)", ink: "#ff4d5e" },
  medium: { bg: "rgba(245,185,74,0.14)", ink: "#f5b94a" },
  low: { bg: "rgba(20,241,149,0.12)", ink: "#14f195" },
  unknown: { bg: "rgba(255,255,255,0.06)", ink: "#a3a7b5" },
} as const;
const DOT = { red: "#ff4d5e", amber: "#f5b94a", green: "#14f195", grey: "#6b7080" } as const;

/** The risk card as a picture: the Blink's icon and the share image. 800x800, in the Proof Guard look. */
export async function GET(req: Request, ctx: { params: Promise<{ mint: string }> }) {
  const { mint } = await ctx.params;
  const origin = new URL(req.url).origin;
  let c;
  try {
    c = await quickCard(mint);
  } catch {
    return new Response("Not found", { status: 404 });
  }
  const tone = TONE[c.level];
  return new ImageResponse(
    (
      <div style={{ width: 800, height: 800, display: "flex", flexDirection: "column", background: "#0b0d10", padding: 56, fontFamily: "sans-serif", color: "#f4f5f7" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <img src={`${origin}/bots/proof.png`} width={52} height={52} />
          <div style={{ display: "flex", fontSize: 32, fontWeight: 700 }}>Proof Guard</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 22, marginTop: 52 }}>
          {c.image ? <img src={c.image} width={96} height={96} style={{ borderRadius: 48 }} /> : <div style={{ display: "flex", width: 96, height: 96, borderRadius: 48, background: "#171c24" }} />}
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 54, fontWeight: 800 }}>{c.symbol}</div>
            <div style={{ display: "flex", fontSize: 26, color: "#a3a7b5" }}>{[c.price, c.liquidity ? `liquidity ${c.liquidity}` : null].filter(Boolean).join(" · ")}</div>
          </div>
        </div>
        <div style={{ display: "flex", marginTop: 34 }}>
          <div style={{ display: "flex", padding: "12px 28px", borderRadius: 999, background: tone.bg, color: tone.ink, fontSize: 38, fontWeight: 800 }}>{LEVEL_TEXT[c.level]}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 34, flexGrow: 1 }}>
          {c.flags.slice(0, 4).map((f, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 27 }}>
              <div style={{ display: "flex", width: 18, height: 18, borderRadius: 9, background: DOT[f.level], flexShrink: 0 }} />
              <div style={{ display: "flex" }}>{f.text}</div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 22, color: "#a3a7b5" }}>
          <div style={{ display: "flex" }}>Flags worked out from CoinGecko data, not by AI</div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ display: "flex" }}>Data powered by</div>
            <img src={`${origin}/brand/coingecko-api-dark.svg`} height={30} width={165} />
          </div>
        </div>
      </div>
    ),
    { width: 800, height: 800, headers: { "access-control-allow-origin": "*", "cache-control": "public, max-age=300" } },
  );
}
