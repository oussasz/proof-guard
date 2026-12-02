// What counts as a change worth waking someone up for. Pure code, tested in tests/rules.test.ts.
// A snapshot is the facts of each watched token at one moment, by key.

import { fmtFact } from "./facts";
import type { Unit } from "./types";

export type Snapshot = Record<string, { symbol: string; values: Record<string, number | string>; at: string }>;

export type Change = {
  token: string;
  symbol: string;
  key: string;
  label: string;
  unit: Unit;
  from: number | string;
  to: number | string;
  /** Percent change for amounts, points for shares; null for yes/no. */
  delta: number | null;
  severity: "red" | "amber";
  headline: string;
};

type Rule = {
  key: string;
  label: string;
  unit: Unit;
  test: (from: number | string, to: number | string) => { delta: number | null; severity: Change["severity"]; headline: string } | null;
};

const pct = (a: number, b: number) => (a === 0 ? 0 : ((b - a) / Math.abs(a)) * 100);
const show = (v: number | string, unit: Unit) => fmtFact({ value: v, unit });

const drop = (key: string, label: string, amber: number, red: number, what: string): Rule => ({
  key,
  label,
  unit: "usd",
  test: (a, b) => {
    if (typeof a !== "number" || typeof b !== "number" || a <= 0) return null;
    const d = pct(a, b);
    if (d > -amber) return null;
    return { delta: d, severity: d <= -red ? "red" : "amber", headline: `${what} fell ${Math.abs(d).toFixed(1)}%` };
  },
});

const turnedOn = (key: string, label: string, headline: string): Rule => ({
  key,
  label,
  unit: "yesno",
  test: (a, b) => (a !== "yes" && b === "yes" ? { delta: null, severity: "red", headline } : null),
});

const share = (key: string, label: string, points: number, up: string, down: string | null): Rule => ({
  key,
  label,
  unit: "pct",
  test: (a, b) => {
    if (typeof a !== "number" || typeof b !== "number") return null;
    const d = b - a;
    if (d >= points) return { delta: d, severity: d >= points * 2 ? "red" : "amber", headline: `${up} (+${d.toFixed(1)} points)` };
    if (down && d <= -points) return { delta: d, severity: "amber", headline: `${down} (${d.toFixed(1)} points)` };
    return null;
  },
});

export const RULES: Rule[] = [
  drop("liquidity_usd", "Liquidity in all pools", 25, 50, "Liquidity"),
  drop("top_pool_liquidity_usd", "Liquidity in the biggest pool", 30, 60, "Liquidity in the biggest pool"),
  drop("price_usd", "Price", 20, 40, "Price"),
  turnedOn("mint_authority", "Creator can still mint new tokens", "The creator can mint new tokens again"),
  turnedOn("freeze_authority", "Creator can freeze holders' tokens", "The creator can now freeze holders' tokens"),
  turnedOn("honeypot", "Flagged as a honeypot (can't sell)", "Now flagged as a honeypot: selling may be blocked"),
  share("top10_pct", "Share held by the top 10 wallets", 5, "The top 10 wallets are buying up supply", "The top 10 wallets are selling"),
  share("dev_holding_pct", "Share held by the creator", 3, "The creator's share went up", "The creator is selling"),
  {
    key: "gt_score",
    label: "GeckoTerminal trust score (0-100)",
    unit: "score",
    test: (a, b) => (typeof a === "number" && typeof b === "number" && a - b >= 15 ? { delta: b - a, severity: "amber", headline: `Trust score dropped from ${a.toFixed(0)} to ${b.toFixed(0)}` } : null),
  },
];

export function compare(before: Snapshot, after: Snapshot): Change[] {
  const out: Change[] = [];
  for (const [token, b] of Object.entries(before)) {
    const a = after[token];
    if (!a) continue;
    for (const r of RULES) {
      const from = b.values[r.key];
      const to = a.values[r.key];
      if (from === undefined || to === undefined) continue;
      const hit = r.test(from, to);
      if (hit) out.push({ token, symbol: a.symbol, key: r.key, label: r.label, unit: r.unit, from, to, ...hit });
    }
  }
  // Price and pool liquidity often move together with total liquidity: keep the strongest signal per token.
  return out.filter((c) => !(c.key === "top_pool_liquidity_usd" && out.some((o) => o.token === c.token && o.key === "liquidity_usd")));
}

/** "was $1.42M, now $900.0K" */
export const fromTo = (c: Change) => `was ${show(c.from, c.unit)}, now ${show(c.to, c.unit)}`;
