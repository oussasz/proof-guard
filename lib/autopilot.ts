// Autopilot: Atlas trading on its own, with paper money, and Proof Guard checking every trade.
// Each round:
//  1. Sherlock scans the market with CoinGecko's onchain megafilter and trending pools (Analyst endpoints).
//  2. Atlas (Claude) reads the candidates as facts with ids and decides: buy, sell or hold, citing facts.
//     Proof checks every number in Atlas's reasons against the facts (the same check as the desk's answers).
//  3. Every trade, Atlas's and the exit rules' alike, goes through Proof Guard with a real Jupiter quote.
//     An allowed trade fills on paper at the quoted amount; a blocked one is logged with its reasons.
//  4. Tokens Proof Guard blocked are followed afterwards, to show what the block saved (or didn't).
// Nothing is signed: the portfolio is simulated, starting with $1,000 in USDC.

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { checkLine, citations } from "./check";
import { cg, num, pages } from "./coingecko";
import { Ledger, factLine, fmtFact, fmtUsd } from "./facts";
import { guardTrade, type Verdict } from "./guard";
import { BASES, USDC } from "./solana";
import type { Fact } from "./types";

const MODEL = process.env.DESK_MODEL || "claude-haiku-5-5";
const START_USD = 1_000;
const MAX_POSITIONS = 5;
const MIN_TRADE = 25;
const MAX_TRADE = 150;
const KEEP_CASH = 200;
const TAKE_PROFIT = 30; // %
const STOP_LOSS = -15; // %
const POLICY = { maxTradeUsd: MAX_TRADE };

// ---------- state ----------

export type CheckView = { id: string; title: string; status: "pass" | "warn" | "block"; text: string; facts: { label: string; value: string; page: string }[] };
export type Decision = {
  id: string;
  at: string;
  round: number;
  side: "buy" | "sell";
  mint: string;
  symbol: string;
  usd: number;
  trigger: "atlas" | "take-profit" | "stop-loss";
  reason: string; // Atlas's reason with [F#] marks, or the exit rule
  reasonFacts: { id: string; label: string; value: string; page: string }[];
  reasonCheck: { numbers: number; matched: number; ok: boolean };
  decision: Verdict["decision"] | "error";
  headline: string;
  checks: CheckView[];
  executed: boolean;
  fill: { inAmount: number; outAmount: number } | null;
  error?: string;
};
export type Position = { mint: string; symbol: string; amount: number; costUsd: number; boughtAt: string; priceAtBuy: number };
export type Blocked = { mint: string; symbol: string; at: string; priceThen: number | null; priceNow: number | null; reasons: string[] };
export type Round = { n: number; at: string; candidates: number; note: string; equity: number; ms: number; error?: string };

export type Autopilot = {
  startedAt: string;
  cash: number;
  positions: Position[];
  decisions: Decision[];
  rounds: Round[];
  blocked: Blocked[];
  prices: Record<string, number>; // last CoinGecko price of each held token
};

const FILE = () => path.join(process.env.DATA_DIR || path.join(process.cwd(), "data"), "autopilot.json");
const g = globalThis as unknown as { __autopilot?: Autopilot; __autopilotBusy?: boolean };

export function state(): Autopilot {
  if (g.__autopilot) return g.__autopilot;
  try {
    g.__autopilot = JSON.parse(readFileSync(FILE(), "utf8")) as Autopilot;
  } catch {
    g.__autopilot = { startedAt: new Date().toISOString(), cash: START_USD, positions: [], decisions: [], rounds: [], blocked: [], prices: {} };
  }
  return g.__autopilot;
}

function save() {
  const s = state();
  s.decisions = s.decisions.slice(-400);
  s.rounds = s.rounds.slice(-500);
  s.blocked = s.blocked.slice(-200);
  mkdirSync(path.dirname(FILE()), { recursive: true });
  const tmp = `${FILE()}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(s));
  renameSync(tmp, FILE());
}

export const equity = (s: Autopilot) => s.cash + s.positions.reduce((t, p) => t + p.amount * (s.prices[p.mint] ?? p.priceAtBuy), 0);

// ---------- market scan ----------

type Candidate = { mint: string; symbol: string; pool: string; facts: Fact[] };

const MEGA = "/pools/megafilter?networks=solana&sort=h24_volume_usd_desc&reserve_in_usd_min=250000&h24_volume_usd_min=500000&pool_created_hour_min=72&price_change_percentage_min=3&price_change_percentage_duration=h6&page=1";
const TRENDING = "/networks/solana/trending_pools?duration=1h&page=1";

async function scan(ledger: Ledger, held: Set<string>): Promise<Candidate[]> {
  const [mega, trend] = await Promise.all([cg(MEGA).catch(() => null), cg(TRENDING).catch(() => null)]);
  const out = new Map<string, Candidate>();
  for (const [r, from] of [[mega, MEGA], [trend, TRENDING]] as const) {
    for (const p of r?.data ?? []) {
      const a = p.attributes ?? {};
      const mint = p.relationships?.base_token?.data?.id?.replace(/^solana_/, "");
      if (!mint || BASES.has(mint) || out.has(mint) || held.has(mint)) continue;
      const liq = num(a.reserve_in_usd);
      if (liq === null || liq < 150_000) continue; // trending pools can be tiny: not worth a trade
      const symbol = String(a.name ?? "?").split("/")[0].trim();
      const source = { name: from === MEGA ? "CoinGecko · onchain megafilter" : "CoinGecko · trending pools (1h)", api: from, page: pages.pool(a.address) };
      const raw = [
        { key: "price_usd", label: "Price", value: num(a.base_token_price_usd), unit: "usd" as const },
        { key: "chg_1h", label: "Price change, 1h", value: num(a.price_change_percentage?.h1), unit: "pct" as const },
        { key: "chg_6h", label: "Price change, 6h", value: num(a.price_change_percentage?.h6), unit: "pct" as const },
        { key: "chg_24h", label: "Price change, 24h", value: num(a.price_change_percentage?.h24), unit: "pct" as const },
        { key: "vol_24h", label: "Pool volume, 24h", value: num(a.volume_usd?.h24), unit: "usd" as const },
        { key: "pool_liq", label: "Pool liquidity", value: liq, unit: "usd" as const },
        { key: "buys_1h", label: "Buys, 1h", value: num(a.transactions?.h1?.buys), unit: "count" as const },
        { key: "sells_1h", label: "Sells, 1h", value: num(a.transactions?.h1?.sells), unit: "count" as const },
      ].filter((f) => f.value !== null).map((f) => ({ ...f, value: f.value as number, source }));
      out.set(mint, { mint, symbol, pool: a.address, facts: ledger.add(mint, symbol, raw) });
      if (out.size >= 12) break;
    }
  }
  return [...out.values()];
}

// ---------- Atlas decides ----------

const Plan = z.object({
  note: z.string().describe("One sentence on the market this round, citing facts like [F3]."),
  trades: z.array(z.object({ side: z.enum(["buy", "sell"]), mint: z.string(), usd: z.number(), reason: z.string().describe("Why, in one or two sentences, citing the facts like [F3][F7].") })).describe("0 to 2 trades. Often 0."),
});

const SYSTEM = `You are Atlas, an AI trading agent made by the oovi team, running a small paper portfolio on Solana on your own. Every trade you decide goes through Proof Guard first.
Strategy: ride strong, liquid Solana tokens for a few hours to a few days. Buy only what has real depth and steady buying, not a single spike. Cut losers early.
Rules you follow:
- At most 2 trades per round, often none. Buy between $${MIN_TRADE} and $${MAX_TRADE}. At most ${MAX_POSITIONS} positions. Keep at least $${KEEP_CASH} in cash.
- Use only the facts listed. Every number in a reason cites its fact, like [F3]. Never compute new numbers.
- Proof Guard checks every trade before it fills (copycats, price, depth, token risk). Don't try to judge those yourself.
- Exits at +${TAKE_PROFIT}% and ${STOP_LOSS}% happen by rule; you may also sell a position when its facts turn against it.`;

// ---------- one round ----------

function view(v: Verdict): CheckView[] {
  return v.checks.map((c) => ({
    id: c.id,
    title: c.title,
    status: c.status,
    text: c.text,
    facts: c.factIds.map((id) => v.facts[id]).filter(Boolean).map((f) => ({ label: `${f.symbol} · ${f.label}`, value: fmtFact(f), page: f.source.page })),
  }));
}

async function trade(s: Autopilot, round: number, d: Omit<Decision, "id" | "at" | "round" | "decision" | "headline" | "checks" | "executed" | "fill">): Promise<Decision> {
  const base: Decision = { ...d, id: crypto.randomUUID().slice(0, 8), at: new Date().toISOString(), round, decision: "error", headline: "", checks: [], executed: false, fill: null };
  try {
    const pos = s.positions.find((p) => p.mint === d.mint);
    const v = await guardTrade(d.side === "buy" ? { inputMint: USDC, outputMint: d.mint, amountUsd: d.usd, slippageBps: 100 } : { inputMint: d.mint, outputMint: USDC, amount: pos!.amount, slippageBps: 100 }, { policy: POLICY });
    base.decision = v.decision;
    base.headline = v.headline;
    base.checks = view(v);
    if (v.decision === "block") {
      if (d.side === "buy") s.blocked.push({ mint: d.mint, symbol: v.trade.outSymbol, at: base.at, priceThen: num(Object.values(v.facts).find((f) => f.token === d.mint && f.key === "price_usd")?.value), priceNow: null, reasons: v.checks.filter((c) => c.status === "block").map((c) => c.title) });
      return base;
    }
    base.executed = true;
    base.fill = { inAmount: v.trade.inAmount, outAmount: v.trade.outAmount };
    if (d.side === "buy") {
      const price = d.usd / v.trade.outAmount;
      s.cash -= d.usd;
      s.positions.push({ mint: d.mint, symbol: v.trade.outSymbol, amount: v.trade.outAmount, costUsd: d.usd, boughtAt: base.at, priceAtBuy: price });
      s.prices[d.mint] = price;
    } else {
      s.cash += v.trade.outAmount; // USDC received
      base.usd = v.trade.outAmount;
      s.positions = s.positions.filter((p) => p.mint !== d.mint);
    }
  } catch (err) {
    base.error = err instanceof Error ? err.message : String(err);
  }
  return base;
}

export async function runRound(): Promise<Round> {
  if (g.__autopilotBusy) throw new Error("A round is already running.");
  g.__autopilotBusy = true;
  const started = Date.now();
  const s = state();
  const n = (s.rounds.at(-1)?.n ?? 0) + 1;
  const round: Round = { n, at: new Date().toISOString(), candidates: 0, note: "", equity: 0, ms: 0 };
  try {
    // value what we hold
    if (s.positions.length) {
      const r = await cg(`/networks/solana/tokens/multi/${s.positions.map((p) => p.mint).join(",")}`).catch(() => null);
      for (const d of r?.data ?? []) {
        const p = num(d.attributes?.price_usd);
        if (p !== null) s.prices[d.attributes.address] = p;
      }
    }

    // exits by rule
    const decided: Decision[] = [];
    for (const p of [...s.positions]) {
      const chg = ((s.prices[p.mint] ?? p.priceAtBuy) / p.priceAtBuy - 1) * 100;
      const trigger = chg >= TAKE_PROFIT ? "take-profit" : chg <= STOP_LOSS ? "stop-loss" : null;
      if (!trigger) continue;
      decided.push(await trade(s, n, { side: "sell", mint: p.mint, symbol: p.symbol, usd: p.amount * (s.prices[p.mint] ?? 0), trigger, reason: `${trigger === "take-profit" ? "Take profit" : "Stop loss"}: ${chg.toFixed(1)}% since the buy.`, reasonFacts: [], reasonCheck: { numbers: 0, matched: 0, ok: true } }));
    }

    // scan and let Atlas decide
    const ledger = new Ledger();
    const held = new Set(s.positions.map((p) => p.mint));
    const cands = await scan(ledger, held);
    round.candidates = cands.length;
    const holding = s.positions.map((p) => `${p.symbol} (${p.mint}): bought ${fmtUsd(p.costUsd)} at ${fmtUsd(p.priceAtBuy)}, now ${fmtUsd(s.prices[p.mint] ?? p.priceAtBuy)}`).join("\n") || "none";
    const brief = [
      `Cash: ${fmtUsd(s.cash)}. Positions (${s.positions.length}/${MAX_POSITIONS}):\n${holding}`,
      `Candidates from CoinGecko (megafilter: Solana pools with $250K+ liquidity, $500K+ volume, 3 days or older, up 3%+ in 6h; plus trending pools):`,
      ...cands.map((c) => `${c.symbol} · mint ${c.mint}\n${c.facts.map((f) => `  ${factLine(f)}`).join("\n")}`),
      `Recently blocked by Proof Guard (don't retry these): ${s.blocked.slice(-10).map((b) => b.symbol).join(", ") || "none"}`,
    ].join("\n\n");
    const client = new Anthropic();
    const plan = cands.length
      ? (await client.messages.parse({ model: MODEL, max_tokens: 4000, system: SYSTEM, messages: [{ role: "user", content: brief }], output_config: { format: zodOutputFormat(Plan) } })).parsed_output
      : { note: "No candidate passed the scan this round.", trades: [] };
    round.note = plan?.note ?? "";

    for (const t of (plan?.trades ?? []).slice(0, 2)) {
      const cand = cands.find((c) => c.mint === t.mint);
      const pos = s.positions.find((p) => p.mint === t.mint);
      if (t.side === "buy" && (!cand || s.positions.length >= MAX_POSITIONS)) continue;
      if (t.side === "sell" && !pos) continue;
      const usd = t.side === "buy" ? Math.max(MIN_TRADE, Math.min(MAX_TRADE, t.usd, s.cash - KEEP_CASH)) : 0;
      if (t.side === "buy" && usd < MIN_TRADE) continue;
      // Proof checks the reason's numbers like any answer: a reason with a wrong number is marked
      const line = { text: t.reason, factIds: citations(t.reason) };
      const c = checkLine(line, ledger.all);
      decided.push(
        await trade(s, n, {
          side: t.side,
          mint: t.mint,
          symbol: cand?.symbol ?? pos?.symbol ?? "?",
          usd,
          trigger: "atlas",
          reason: t.reason,
          reasonFacts: line.factIds.map((id) => ledger.all.get(id)).filter((f): f is Fact => !!f).map((f) => ({ id: f.id, label: `${f.symbol} · ${f.label}`, value: fmtFact(f), page: f.source.page })),
          reasonCheck: { numbers: c.numbers, matched: c.matched, ok: c.ok },
        }),
      );
    }
    s.decisions.push(...decided);

    // follow the tokens Proof Guard blocked
    const follow = s.blocked.filter((b) => b.priceThen !== null).slice(-30);
    if (follow.length) {
      const r = await cg(`/networks/solana/tokens/multi/${[...new Set(follow.map((b) => b.mint))].join(",")}`).catch(() => null);
      const now = new Map<string, number | null>((r?.data ?? []).map((d: any) => [d.attributes.address, num(d.attributes.price_usd)]));
      for (const b of follow) if (now.has(b.mint)) b.priceNow = now.get(b.mint) ?? null;
    }
  } catch (err) {
    round.error = err instanceof Error ? err.message : String(err);
  } finally {
    round.equity = Math.round(equity(s) * 100) / 100;
    round.ms = Date.now() - started;
    s.rounds.push(round);
    save();
    g.__autopilotBusy = false;
  }
  return round;
}

/** What the page shows. */
export function publicView() {
  const s = state();
  const eq = equity(s);
  const blockedFollowed = s.blocked.filter((b) => b.priceThen && b.priceNow !== null);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const blockedChange = avg(blockedFollowed.map((b) => (b.priceNow! / b.priceThen! - 1) * 100));
  const decisions = s.decisions;
  return {
    startedAt: s.startedAt,
    start: START_USD,
    equity: eq,
    cash: s.cash,
    positions: s.positions.map((p) => ({ ...p, price: s.prices[p.mint] ?? p.priceAtBuy, page: pages.token(p.mint) })),
    rounds: s.rounds.length,
    lastRound: s.rounds.at(-1) ?? null,
    curve: s.rounds.slice(-200).map((r) => ({ at: r.at, equity: r.equity })),
    stats: {
      tradesTried: decisions.length,
      allowed: decisions.filter((d) => d.executed).length,
      blocked: decisions.filter((d) => d.decision === "block").length,
      reasonsChecked: decisions.filter((d) => d.trigger === "atlas").length,
      reasonsWrong: decisions.filter((d) => d.trigger === "atlas" && !d.reasonCheck.ok).length,
      blockedFollowed: blockedFollowed.length,
      blockedAvgChangePct: blockedChange,
    },
    decisions: decisions.slice(-60).reverse(),
    blocked: s.blocked.slice(-20).reverse(),
    busy: !!g.__autopilotBusy,
  };
}
export type AutopilotView = ReturnType<typeof publicView>;
