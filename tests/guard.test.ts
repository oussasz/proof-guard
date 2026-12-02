import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_POLICY, decide, type Side, type Trade } from "../lib/guard.ts";
import { tokenFlags } from "../lib/flags.ts";
import type { Fact, Unit } from "../lib/types.ts";

const SOL = "So11111111111111111111111111111111111111112";
const TKN = "TKNxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";
let n = 0;
const fact = (token: string, key: string, value: number | string, unit: Unit = "usd"): Fact => ({ id: `F${++n}`, key, token, symbol: "TKN", label: key, value, unit, source: { name: "test", api: "test", page: "test" }, fetchedAt: "" });

function side(mint: string, values: Record<string, number | string>, coinId: string | null = "tkn"): Side {
  const facts = Object.entries(values).map(([k, v]) => fact(mint, k, v, typeof v === "string" ? "yesno" : k.endsWith("_pct") ? "pct" : k.endsWith("days") ? "days" : "usd"));
  const { level, flags } = mint === SOL ? { level: "low" as const, flags: [] } : tokenFlags(facts);
  return { mint, symbol: mint === SOL ? "SOL" : "TKN", price: facts.find((f) => f.key === "price_usd"), facts, coinId, level, flags };
}

const SAFE = { price_usd: 1, liquidity_usd: 5_000_000, top10_pct: 20, mint_authority: "no", freeze_authority: "no", honeypot: "no", oldest_pool_age_days: 400, volume_24h_usd: 2_000_000 };

function run(o: { out?: Record<string, number | string>; coinId?: string | null; gap?: number; worst?: number; impact?: number; usd?: number; slippageBps?: number; copycat?: [number, number]; expectSymbol?: string }) {
  const inSide = side(SOL, { price_usd: 100 });
  const outSide = side(TKN, { ...SAFE, ...o.out }, o.coinId === undefined ? "tkn" : o.coinId);
  const trade: Trade = { side: "buy", inMint: SOL, outMint: TKN, inSymbol: "SOL", outSymbol: "TKN", inAmount: 0.2, outAmount: 20, minOut: 19.9, usd: o.usd ?? 20, slippageBps: o.slippageBps ?? 50, route: "test" };
  const copycat = o.copycat ? { mine: fact(TKN, "volume_24h_usd", o.copycat[0]), main: fact("MAIN", "volume_24h_usd", o.copycat[1]), mainMint: "MAIN" } : null;
  return decide({
    policy: DEFAULT_POLICY,
    trade,
    inSide,
    outSide,
    expectedOut: 20,
    impactPct: o.impact ?? 0.1,
    facts: { quotedOut: fact("trade", "quoted_out", 20, "amount"), minOut: fact("trade", "min_out", 19.9, "amount"), usd: fact("trade", "trade_usd", trade.usd), impact: fact("trade", "impact_pct", o.impact ?? 0.1, "pct"), gap: fact("trade", "gap_pct", o.gap ?? 0.2, "pct"), worst: fact("trade", "worst_pct", o.worst ?? 0.7, "pct") },
    copycat,
    expectSymbol: o.expectSymbol,
  });
}
const status = (cs: ReturnType<typeof run>, id: string) => cs.find((c) => c.id === id)?.status;
const blocked = (cs: ReturnType<typeof run>) => cs.filter((c) => c.status === "block").map((c) => c.id);

test("a normal trade on a deep, safe token passes every check", () => {
  assert.deepEqual(blocked(run({})), []);
});

test("copycat: far less traded than a namesake and not listed on CoinGecko", () => {
  assert.equal(status(run({ coinId: null, copycat: [1_000, 5_000_000] }), "identity"), "block");
});

test("a listed coin sharing a ticker with a bigger one gets a warning, not a block", () => {
  assert.equal(status(run({ coinId: "goatcoin", copycat: [30_000, 400_000] }), "identity"), "warn");
});

test("the agent meant another ticker", () => {
  assert.equal(status(run({ expectSymbol: "$JUP" }), "identity"), "block");
  assert.equal(status(run({ expectSymbol: "tkn" }), "identity"), "pass");
});

test("a quote worse than CoinGecko's price is blocked", () => {
  assert.equal(status(run({ gap: 4 }), "price"), "block");
  assert.equal(status(run({ gap: 2 }), "price"), "warn");
});

test("high slippage is blocked", () => {
  assert.equal(status(run({ worst: 25, slippageBps: 2500 }), "worst"), "block");
});

test("a trade too big for the pool is blocked", () => {
  assert.equal(status(run({ impact: 6 }), "depth"), "block");
  assert.equal(status(run({ usd: 900, out: { liquidity_usd: 30_000 } }), "depth"), "block");
});

test("honeypots and high-risk tokens are never bought", () => {
  assert.equal(status(run({ out: { honeypot: "yes" } }), "risk"), "block");
  assert.equal(status(run({ out: { mint_authority: "yes", oldest_pool_age_days: 1 } }), "risk"), "block");
});

test("over the owner's limit", () => {
  assert.equal(status(run({ usd: 5_000 }), "size"), "block");
});
