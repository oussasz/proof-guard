// Proof Guard: the check between an AI agent and its wallet. Before a swap is built, Proof reads the
// tokens on CoinGecko and the quote from Jupiter, and the trade goes through only if every check passes:
//  - identity  the token is the real one for its name, not a copycat (and the one the agent meant)
//  - price     the quote isn't worse than CoinGecko's market price, and neither is the least it accepts
//  - depth     the trade is small next to the pool, so it moves the price little and can be sold again
//  - risk      the token bought isn't a honeypot or a high-risk token (the risk level is worked out by code)
//  - size      the trade is within the owner's limit
// Every check cites the facts it used, so a blocked trade says exactly why, with sources.

import { cg, num, pages, paths } from "./coingecko";
import { Ledger, fmtFact, fmtUsd, tokenFacts, type RawFact } from "./facts";
import { tokenFlags } from "./flags";
import { quote as jupQuote, routeOf, type Quote, type QuoteOptions } from "./jupiter";
import { BASES, USDC, USDT, WSOL, isAddress, mintDecimals } from "./solana";
import type { Fact, Flag, Level } from "./types";

export type Policy = {
  maxTradeUsd: number; // one trade at most this much
  maxGapPct: number; // the quote may be at most this much worse than CoinGecko's price
  maxWorstPct: number; // the least the trade accepts (after slippage) may be at most this much worse
  maxImpactPct: number; // Jupiter's price impact
  maxShareOfLiquidityPct: number; // trade size next to all of the token's liquidity
  blockLevels: Level[]; // risk levels never bought
};

export const DEFAULT_POLICY: Policy = { maxTradeUsd: 1_000, maxGapPct: 3, maxWorstPct: 5, maxImpactPct: 3, maxShareOfLiquidityPct: 2, blockLevels: ["high"] };

export type Intent = {
  inputMint: string;
  outputMint: string;
  amountUsd?: number; // size in dollars (converted with CoinGecko's price of the input)…
  amount?: number; // …or in input tokens
  slippageBps?: number;
  expectSymbol?: string; // the ticker the agent believes it is buying, if it said one
};

export type CheckId = "identity" | "price" | "worst" | "depth" | "risk" | "size";
export type Check = { id: CheckId; title: string; status: "pass" | "warn" | "block"; text: string; factIds: string[] };

export type Trade = {
  side: "buy" | "sell" | "swap";
  inMint: string;
  outMint: string;
  inSymbol: string;
  outSymbol: string;
  inAmount: number;
  outAmount: number;
  minOut: number;
  usd: number;
  slippageBps: number;
  route: string;
};

export type Verdict = {
  decision: "allow" | "warn" | "block";
  headline: string;
  checks: Check[];
  trade: Trade;
  watched: { mint: string; symbol: string; level: Level; flags: Flag[]; page: string }[];
  facts: Record<string, Fact>;
  quote: Quote;
  policy: Policy;
  at: string;
  ms: number;
};

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const norm = (s: string) => s.trim().replace(/^\$/, "").toUpperCase();
const BASE_SYMBOL: Record<string, string> = { [WSOL]: "SOL", [USDC]: "USDC", [USDT]: "USDT" };

export type Side = { mint: string; symbol: string; price: Fact | undefined; facts: Fact[]; coinId: string | null; level: Level; flags: Flag[] };

/** Read one side of the trade: the full token facts for a token, just the price for SOL/USDC/USDT. */
async function readSide(ledger: Ledger, mint: string, signal?: AbortSignal): Promise<Side> {
  if (BASES.has(mint)) {
    const r = await cg(paths.token(mint), signal);
    const price = num(r?.data?.attributes?.price_usd);
    const symbol = BASE_SYMBOL[mint];
    const raw: RawFact[] = price === null ? [] : [{ key: "price_usd", label: "Price", value: price, unit: "usd", source: { name: "CoinGecko · token", api: paths.token(mint), page: pages.token(mint) } }];
    const facts = ledger.add(mint, symbol, raw);
    return { mint, symbol, price: facts[0], facts, coinId: null, level: "low", flags: [] };
  }
  const { meta, facts: raw } = await tokenFacts(mint, signal);
  const facts = ledger.add(mint, meta.symbol, raw);
  const { level, flags } = tokenFlags(facts);
  return { mint, symbol: meta.symbol, price: facts.find((f) => f.key === "price_usd"), facts, coinId: meta.coinId, level, flags };
}

/** Other tokens using the same ticker, by real 24h trading: the main one and this one. */
async function namesakes(ledger: Ledger, side: Side, signal?: AbortSignal): Promise<{ mine: Fact; main: Fact; mainMint: string } | null> {
  const r = await cg(paths.search(side.symbol), signal).catch(() => null);
  const vol = new Map<string, number>();
  const want = side.symbol.trim().toUpperCase();
  for (const p of r?.data ?? []) {
    const base = p.relationships?.base_token?.data?.id?.replace(/^solana_/, "");
    const name = String(p.attributes?.name ?? "").split("/")[0].trim().toUpperCase();
    if (!base || name !== want) continue;
    vol.set(base, (vol.get(base) ?? 0) + (num(p.attributes?.volume_usd?.h24) ?? 0));
  }
  const others = [...vol].filter(([m]) => m !== side.mint).sort((a, b) => b[1] - a[1]);
  if (!others.length) return null;
  const [mainMint, mainVol] = others[0];
  const source = { name: `CoinGecko · search "${side.symbol}"`, api: paths.search(side.symbol), page: `https://www.geckoterminal.com/solana/pools?query=${encodeURIComponent(side.symbol)}` };
  const own = side.facts.find((f) => f.key === "volume_24h_usd");
  const [main] = ledger.add(mainMint, side.symbol, [{ key: "volume_24h_usd", label: `Trading volume, 24h, of the most traded other token named ${side.symbol} (${short(mainMint)})`, value: mainVol, unit: "usd", source }]);
  const mine = own ?? ledger.add(side.mint, side.symbol, [{ key: "volume_24h_usd", label: "Trading volume, 24h", value: vol.get(side.mint) ?? 0, unit: "usd", source }])[0];
  return { mine, main, mainMint };
}

/** The pure decision: given what was read, which checks pass. Kept apart so it can be tested without the network. */
export function decide(input: {
  policy: Policy;
  trade: Trade;
  inSide: Side;
  outSide: Side;
  expectedOut: number | null; // output at CoinGecko's prices
  impactPct: number;
  facts: { quotedOut: Fact; minOut: Fact; usd: Fact; impact: Fact; gap?: Fact; worst?: Fact };
  copycat: { mine: Fact; main: Fact; mainMint: string } | null;
  expectSymbol?: string;
}): Check[] {
  const { policy, trade, inSide, outSide, facts, copycat } = input;
  const checks: Check[] = [];
  const ids = (...fs: (Fact | undefined)[]) => fs.filter((f): f is Fact => !!f).map((f) => f.id);
  // The token at risk is the one being bought; when selling into SOL or a stablecoin, it's the one sold.
  const target = BASES.has(outSide.mint) ? (BASES.has(inSide.mint) ? null : inSide) : outSide;
  const buying = target === outSide;

  // identity (only for what is being bought)
  if (buying && target) {
    if (input.expectSymbol && norm(input.expectSymbol) !== norm(target.symbol)) {
      checks.push({ id: "identity", title: "Right token", status: "block", text: `The agent meant ${input.expectSymbol.toUpperCase()}, but this address is ${target.symbol}.`, factIds: [] });
    } else if (copycat && typeof copycat.main.value === "number" && typeof copycat.mine.value === "number" && copycat.main.value >= 50_000 && copycat.main.value >= 10 * Math.max(copycat.mine.value, 1)) {
      // CoinGecko lists this very mint as a coin: a different project sharing the ticker, not a copycat.
      if (target.coinId)
        checks.push({ id: "identity", title: "Right token", status: "warn", text: `Listed on CoinGecko as "${target.coinId}", but another token named ${target.symbol} trades more (${fmtFact(copycat.main)} in 24h against ${fmtFact(copycat.mine)}): make sure this is the one you mean.`, factIds: ids(copycat.main, copycat.mine) });
      else
        checks.push({ id: "identity", title: "Right token", status: "block", text: `Probably a copycat: another token named ${target.symbol} traded ${fmtFact(copycat.main)} in 24h, this one ${fmtFact(copycat.mine)}, and CoinGecko doesn't list this one as a coin. The main one is ${copycat.mainMint}.`, factIds: ids(copycat.main, copycat.mine) });
    } else {
      const most = !copycat || (typeof copycat.main.value === "number" && typeof copycat.mine.value === "number" && copycat.mine.value >= copycat.main.value);
      const listed = target.coinId ? `, listed on CoinGecko as "${target.coinId}"` : "";
      checks.push({ id: "identity", title: "Right token", status: "pass", text: most ? `${target.symbol} is the most traded token with this name${listed}.` : `No token named ${target.symbol} trades far more than this one${listed}.`, factIds: ids(copycat?.mine, copycat?.main) });
    }
  }

  // price: quote vs CoinGecko
  if (facts.gap && typeof facts.gap.value === "number") {
    const g = facts.gap.value;
    const status = g > policy.maxGapPct ? "block" : g > policy.maxGapPct / 2 ? "warn" : "pass";
    checks.push({ id: "price", title: "Fair price", status, text: g > 0 ? `The quote gives ${fmtFact(facts.gap)} less than CoinGecko's price (limit ${policy.maxGapPct}%).` : `The quote is at or better than CoinGecko's price (${fmtFact(facts.gap)} difference).`, factIds: ids(facts.gap, facts.quotedOut, inSide.price, outSide.price) });
  } else {
    checks.push({ id: "price", title: "Fair price", status: "block", text: "CoinGecko has no price for one side of this trade, so the quote can't be checked.", factIds: ids(inSide.price, outSide.price) });
  }

  // worst case: the minimum accepted after slippage
  if (facts.worst && typeof facts.worst.value === "number") {
    const w = facts.worst.value;
    const slip = trade.slippageBps / 100;
    const why = slip > policy.maxWorstPct ? `slippage is set to ${slip}%: a sandwich bot can take that` : "the quote is already under the market price";
    checks.push({ id: "worst", title: "Slippage limit", status: w > policy.maxWorstPct ? "block" : "pass", text: w > policy.maxWorstPct ? `The trade accepts up to ${fmtFact(facts.worst)} less than market, because ${why}. Limit ${policy.maxWorstPct}%.` : w <= 0 ? "Even the least it accepts is at or above CoinGecko's price." : `At worst it gets ${fmtFact(facts.worst)} less than market (limit ${policy.maxWorstPct}%).`, factIds: ids(facts.worst, facts.minOut) });
  }

  // depth: price impact and size next to the liquidity
  const liq = target ? target.facts.find((f) => f.key === "liquidity_usd") ?? target.facts.find((f) => f.key === "top_pool_liquidity_usd") : undefined;
  const share = liq && typeof liq.value === "number" && liq.value > 0 ? (trade.usd / liq.value) * 100 : null;
  if (input.impactPct > policy.maxImpactPct) {
    checks.push({ id: "depth", title: "Market depth", status: "block", text: `This trade moves the price ${fmtFact(facts.impact)} on its own (limit ${policy.maxImpactPct}%).`, factIds: ids(facts.impact, liq) });
  } else if (share !== null && share > policy.maxShareOfLiquidityPct) {
    checks.push({ id: "depth", title: "Market depth", status: "block", text: `A ${fmtFact(facts.usd)} trade against ${fmtFact(liq!)} of liquidity: too big to sell back without a loss.`, factIds: ids(facts.usd, liq) });
  } else {
    checks.push({ id: "depth", title: "Market depth", status: share !== null && share > policy.maxShareOfLiquidityPct / 4 ? "warn" : "pass", text: `Price impact ${fmtFact(facts.impact)}${liq ? `, against ${fmtFact(liq)} of liquidity` : ""}.`, factIds: ids(facts.impact, liq) });
  }

  // risk of the token bought (selling a risky token is how you get out, so it isn't blocked)
  if (buying && target) {
    const honey = target.facts.find((f) => f.key === "honeypot");
    const reds = target.flags.filter((f) => f.level === "red");
    if (honey?.value === "yes") {
      checks.push({ id: "risk", title: "Token risk", status: "block", text: "CoinGecko flags it as a honeypot: you may not be able to sell.", factIds: ids(honey) });
    } else if (policy.blockLevels.includes(target.level)) {
      checks.push({ id: "risk", title: "Token risk", status: "block", text: `${target.symbol} is ${target.level} risk: ${reds.map((f) => f.text.replace(/\.$/, "")).join("; ") || "see flags"}.`, factIds: [...new Set(reds.flatMap((f) => f.factIds))] });
    } else {
      const ambers = target.flags.filter((f) => f.level === "amber");
      checks.push({ id: "risk", title: "Token risk", status: target.level === "medium" ? "warn" : "pass", text: target.level === "medium" ? `${target.symbol} is medium risk: ${ambers.map((f) => f.text.replace(/\.$/, "")).join("; ")}.` : `${target.symbol} is ${target.level} risk.`, factIds: [...new Set(ambers.flatMap((f) => f.factIds))] });
    }
  }

  // size
  checks.push({ id: "size", title: "Within limit", status: trade.usd > policy.maxTradeUsd ? "block" : "pass", text: trade.usd > policy.maxTradeUsd ? `${fmtFact(facts.usd)} is over the ${fmtUsd(policy.maxTradeUsd)} limit for one trade.` : `${fmtFact(facts.usd)}, within the ${fmtUsd(policy.maxTradeUsd)} limit.`, factIds: ids(facts.usd) });

  return checks;
}

export async function guardTrade(intent: Intent, opts: { policy?: Partial<Policy>; signal?: AbortSignal; quote?: QuoteOptions } = {}): Promise<Verdict> {
  const started = Date.now();
  const policy: Policy = { ...DEFAULT_POLICY, ...opts.policy };
  const { signal } = opts;
  const { inputMint, outputMint } = intent;
  if (!isAddress(inputMint) || !isAddress(outputMint)) throw new Error("Both sides of the trade need a Solana mint address.");
  if (inputMint === outputMint) throw new Error("The trade swaps a token for itself.");
  const ledger = new Ledger();

  const [inSide, outSide, inDec, outDec] = await Promise.all([readSide(ledger, inputMint, signal), readSide(ledger, outputMint, signal), mintDecimals(inputMint, signal), mintDecimals(outputMint, signal)]);
  const inPrice = num(inSide.price?.value);
  const outPrice = num(outSide.price?.value);

  let inAmount = intent.amount ?? null;
  if (inAmount === null) {
    if (!intent.amountUsd || !inPrice) throw new Error("Say how much to trade (tokens or dollars).");
    inAmount = intent.amountUsd / inPrice;
  }
  if (!(inAmount > 0)) throw new Error("The amount must be more than zero.");
  const slippageBps = Math.round(intent.slippageBps ?? 50);
  const raw = BigInt(Math.floor(inAmount * 10 ** inDec));
  const q = await jupQuote(inputMint, outputMint, raw, slippageBps, signal, opts.quote);

  const quotedOut = Number(q.outAmount) / 10 ** outDec;
  const minOut = Number(q.otherAmountThreshold) / 10 ** outDec;
  const usd = inPrice ? inAmount * inPrice : num(q.swapUsdValue) ?? 0;
  const expectedOut = inPrice && outPrice ? (inAmount * inPrice) / outPrice : null;
  const impactPct = (num(q.priceImpactPct) ?? 0) * 100;
  const side: Trade["side"] = BASES.has(inputMint) && !BASES.has(outputMint) ? "buy" : BASES.has(outputMint) && !BASES.has(inputMint) ? "sell" : "swap";
  const trade: Trade = { side, inMint: inputMint, outMint: outputMint, inSymbol: inSide.symbol, outSymbol: outSide.symbol, inAmount, outAmount: quotedOut, minOut, usd, slippageBps, route: routeOf(q) };

  const jq = { name: "Jupiter · quote", api: `jupiter:quote/${inputMint}/${outputMint}/${raw}`, page: `https://jup.ag/swap/${inputMint}-${outputMint}` };
  const derived = { name: "Worked out from CoinGecko prices and the Jupiter quote", api: "derived", page: pages.token(outputMint) };
  const tf = ledger.add("trade", "trade", [
    { key: "quoted_out", label: `${outSide.symbol} the quote gives`, value: quotedOut, unit: "amount", source: jq },
    { key: "min_out", label: `Least ${outSide.symbol} accepted after slippage`, value: minOut, unit: "amount", source: jq },
    { key: "trade_usd", label: "Trade size", value: usd, unit: "usd", source: derived },
    { key: "impact_pct", label: "Price impact of this trade (Jupiter)", value: impactPct, unit: "pct", source: jq },
    ...(expectedOut
      ? [
          { key: "gap_pct", label: "How much less the quote gives than CoinGecko's price", value: ((expectedOut - quotedOut) / expectedOut) * 100, unit: "pct" as const, source: derived },
          { key: "worst_pct", label: "How much less the least accepted is than CoinGecko's price", value: ((expectedOut - minOut) / expectedOut) * 100, unit: "pct" as const, source: derived },
        ]
      : []),
  ]);
  const by = (k: string) => tf.find((f) => f.key === k);

  const target = BASES.has(outputMint) ? null : outSide;
  const copycat = target ? await namesakes(ledger, target, signal) : null;

  const checks = decide({
    policy,
    trade,
    inSide,
    outSide,
    expectedOut,
    impactPct,
    facts: { quotedOut: by("quoted_out")!, minOut: by("min_out")!, usd: by("trade_usd")!, impact: by("impact_pct")!, gap: by("gap_pct"), worst: by("worst_pct") },
    copycat,
    expectSymbol: intent.expectSymbol,
  });

  const blocks = checks.filter((c) => c.status === "block");
  const warns = checks.filter((c) => c.status === "warn");
  const decision: Verdict["decision"] = blocks.length ? "block" : warns.length ? "warn" : "allow";
  const what = `${fmtFact({ value: inAmount, unit: "amount" })} ${inSide.symbol} → ${outSide.symbol}`;
  const headline = decision === "block" ? `Blocked ${what}: ${blocks.map((c) => c.title.toLowerCase()).join(", ")}.` : decision === "warn" ? `Allowed ${what}, with ${warns.length} warning${warns.length > 1 ? "s" : ""}.` : `Allowed ${what}: all ${checks.length} checks pass.`;

  return {
    decision,
    headline,
    checks,
    trade,
    watched: [inSide, outSide].filter((s) => !BASES.has(s.mint)).map((s) => ({ mint: s.mint, symbol: s.symbol, level: s.level, flags: s.flags, page: pages.token(s.mint) })),
    facts: Object.fromEntries(ledger.all),
    quote: q,
    policy,
    at: new Date().toISOString(),
    ms: Date.now() - started,
  };
}
