// Every real check Proof Guard has made, in one feed: the verdict log (website, HTTP API, MCP agents,
// Blinks, vault) plus Atlas's decisions from the Autopilot. Feeds the home page's live board and /api/live.
import { readLog } from "./guardlog";
import { state } from "./autopilot";

export type FeedRow = { id: string; at: string; from: string; source: string; trade: string; usd: number; decision: "allow" | "warn" | "block"; blocked: string[]; warned: string[] | null; note: string };

export type Feed = {
  since: string | null;
  total: number;
  stopped: number;
  through: number;
  usdStopped: number;
  reasons: { id: string; n: number }[];
  sources: { from: string; n: number }[];
  rows: FeedRow[]; // newest first
};

const SOURCE: Record<string, string> = { atlas: "Atlas · oovi", mcp: "MCP agent", api: "HTTP API", page: "website", sign: "website", vault: "guarded vault", "blink-buy": "Blink", "blink-sell": "Blink" };
export const sourceName = (from: string) => SOURCE[from] ?? from;

export function liveFeed(limit = 40): Feed {
  const log: FeedRow[] = readLog()
    .filter((r) => r.from !== "atlas")
    .map((r) => ({
      id: `${r.at}|${r.from}|${r.trade}`,
      at: r.at,
      from: r.from,
      source: sourceName(r.from),
      trade: r.trade,
      usd: r.usd,
      decision: r.decision,
      blocked: r.blocked,
      warned: (r as { warned?: string[] }).warned ?? null,
      note: "",
    }));
  let atlas: FeedRow[] = [];
  try {
    atlas = state()
      .decisions.filter((d) => d.decision !== "error")
      .map((d) => ({
        id: `atlas|${d.id}`,
        at: d.at,
        from: "atlas",
        source: sourceName("atlas"),
        trade: d.headline.match(/([^\s]+ → [^\s:.,]+)/)?.[1] ?? `${d.side === "buy" ? "→ " : ""}${d.symbol}`,
        usd: Math.round(d.usd * 100) / 100,
        decision: d.decision as FeedRow["decision"],
        blocked: d.checks.filter((c) => c.status === "block").map((c) => c.id),
        warned: d.checks.filter((c) => c.status === "warn").map((c) => c.id),
        note: d.trigger === "atlas" ? d.reason.replace(/\s*\[F\d+\]/g, "") : d.reason,
      }));
  } catch {}
  const all = [...log, ...atlas].sort((a, b) => b.at.localeCompare(a.at));
  const count = <T extends string>(xs: T[]) => [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<T, number>())].sort((a, b) => b[1] - a[1]);
  const stopped = all.filter((r) => r.decision === "block");
  return {
    since: all.at(-1)?.at ?? null,
    total: all.length,
    stopped: stopped.length,
    through: all.length - stopped.length,
    usdStopped: Math.round(stopped.reduce((t, r) => t + r.usd, 0) * 100) / 100,
    reasons: count(stopped.flatMap((r) => r.blocked)).map(([id, n]) => ({ id, n })),
    sources: count(all.map((r) => sourceName(r.from))).map(([from, n]) => ({ from, n })),
    rows: all.slice(0, limit),
  };
}
