import { ImageResponse } from "next/og";
import { LEVEL_TEXT, quickCard } from "@/lib/card";

export const runtime = "nodejs";
export const revalidate = 300;

const TONE = {
  high: { bg: "#fdecea", ink: "#b3261e" },
  medium: { bg: "#fff4dc", ink: "#8a5a00" },
  low: { bg: "#e6f3ea", ink: "#1f7a35" },
  unknown: { bg: "#f1eee7", ink: "#62615a" },
} as const;
const DOT = { red: "#e5483b", amber: "#f0b43c", green: "#34c76f", grey: "#c9c5b9" } as const;

/** The risk card as a picture: the Blink's icon and the share image. 800x800, oovi paper. */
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
      <div style={{ width: 800, height: 800, display: "flex", flexDirection: "column", background: "#fbfaf7", padding: 56, fontFamily: "sans-serif", color: "#171717" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <img src={`${origin}/mark.png`} width={48} height={48} />
          <div style={{ display: "flex", fontSize: 30, fontWeight: 800 }}>Crypto Desk</div>
          <div style={{ display: "flex", fontSize: 22, color: "#62615a", marginLeft: 6 }}>a team from oovi</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 22, marginTop: 52 }}>
          {c.image ? <img src={c.image} width={96} height={96} style={{ borderRadius: 48 }} /> : <div style={{ display: "flex", width: 96, height: 96, borderRadius: 48, background: "#f1eee7" }} />}
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 54, fontWeight: 800 }}>{c.symbol}</div>
            <div style={{ display: "flex", fontSize: 26, color: "#62615a" }}>{[c.price, c.liquidity ? `liquidity ${c.liquidity}` : null].filter(Boolean).join(" · ")}</div>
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
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 22, color: "#62615a" }}>
          <div style={{ display: "flex" }}>Flags worked out from CoinGecko data, not by AI</div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ display: "flex" }}>Data powered by</div>
            <img src={`${origin}/brand/coingecko-api-light.svg`} height={30} width={165} />
          </div>
        </div>
      </div>
    ),
    { width: 800, height: 800, headers: { "access-control-allow-origin": "*", "cache-control": "public, max-age=300" } },
  );
}
