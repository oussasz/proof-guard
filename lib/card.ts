// The quick risk card used by the Blink and the share image: facts and flags only, by code, no model.
// Fast enough for a wallet to unfurl, and always true to CoinGecko's numbers.

import { cg, paths } from "./coingecko";
import { Ledger, fmtFact, tokenFacts } from "./facts";
import { tokenFlags } from "./flags";
import { isAddress } from "./solana";
import type { Flag, Level } from "./types";

export type QuickCard = { address: string; symbol: string; name: string; image: string | null; level: Level; flags: Flag[]; price: string | null; liquidity: string | null };

export async function quickCard(address: string): Promise<QuickCard> {
  const { meta, facts } = await tokenFacts(address);
  const ledger = new Ledger();
  const fs = ledger.add(address, meta.symbol, facts);
  const { level, flags } = tokenFlags(fs);
  const price = fs.find((f) => f.key === "price_usd");
  const liq = fs.find((f) => f.key === "liquidity_usd") ?? fs.find((f) => f.key === "top_pool_liquidity_usd");
  return { address, symbol: meta.symbol, name: meta.name, image: meta.image, level, flags, price: price ? fmtFact(price) : null, liquidity: liq ? fmtFact(liq) : null };
}

/** A ticker or name -> the mint with the most real trading (copycats can fake liquidity, not volume). */
export async function resolveToken(input: string): Promise<string | null> {
  const q = input.trim().replace(/^\$/, "");
  if (isAddress(q)) return q;
  if (!q) return null;
  const r = await cg(paths.search(q));
  const vol = new Map<string, number>();
  for (const p of r?.data ?? []) {
    const base = p.relationships?.base_token?.data?.id?.replace(/^solana_/, "");
    if (base) vol.set(base, (vol.get(base) ?? 0) + Number(p.attributes?.volume_usd?.h24 ?? 0));
  }
  return [...vol].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export const LEVEL_TEXT: Record<Level, string> = { high: "High risk", medium: "Medium risk", low: "Low risk", unknown: "Not enough data" };
