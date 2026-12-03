// Turning CoinGecko answers into facts. A fact is one number or yes/no with the call it came from.
// The bots may only use facts; Nova re-runs the same builders to check them again.

import { cg, num, pages, paths } from "./coingecko";
import { WSOL, walletHoldings } from "./solana";
import type { Fact, Source, Unit } from "./types";

export type RawFact = { key: string; label: string; value: number | string; unit: Unit; source: Source };
export type TokenMeta = { address: string; symbol: string; name: string; image: string | null; coinId: string | null; topPool: string | null };

const src = (name: string, api: string, page: string): Source => ({ name, api, page });
const yesno = (v: unknown): string => (v === "yes" || v === true ? "yes" : v === "no" || v === false ? "no" : "unknown");

/** Everything the desk reads about one token: price, liquidity, holders, authorities, pools. */
export async function tokenFacts(address: string, signal?: AbortSignal): Promise<{ meta: TokenMeta; facts: RawFact[] }> {
  const [tok, info, pools] = await Promise.all([
    cg(paths.token(address), signal),
    cg(paths.info(address), signal).catch(() => null),
    cg(paths.pools(address), signal).catch(() => null),
  ]);
  const t = tok?.data?.attributes ?? {};
  const i = info?.data?.attributes ?? {};
  const poolList: any[] = (pools?.data ?? []).map((p: any) => ({ id: p.attributes?.address ?? p.id, ...p.attributes }));
  const page = pages.token(address);
  const sToken = src("CoinGecko · token", paths.token(address), page);
  const sInfo = src("CoinGecko · token info", paths.info(address), page);
  const sPools = src("CoinGecko · pools", paths.pools(address), page);

  const facts: RawFact[] = [];
  const add = (key: string, label: string, value: number | string | null, unit: Unit, source: Source) => {
    if (value === null || value === undefined || (typeof value === "number" && !Number.isFinite(value))) return;
    facts.push({ key, label, value, unit, source });
  };

  add("price_usd", "Price", num(t.price_usd), "usd", sToken);
  add("market_cap_usd", "Market cap", num(t.market_cap_usd), "usd", sToken);
  add("fdv_usd", "Fully diluted value", num(t.fdv_usd), "usd", sToken);
  add("volume_24h_usd", "Trading volume, 24h", num(t.volume_usd?.h24), "usd", sToken);
  add("liquidity_usd", "Liquidity in all pools", num(t.total_reserve_in_usd), "usd", sToken);

  if (info) {
    add("holders_count", "Holders", num(i.holders?.count), "count", sInfo);
    add("top10_pct", "Share held by the top 10 wallets", num(i.holders?.distribution_percentage?.top_10), "pct", sInfo);
    add("mint_authority", "Creator can still mint new tokens", yesno(i.mint_authority), "yesno", sInfo);
    add("freeze_authority", "Creator can freeze holders' tokens", yesno(i.freeze_authority), "yesno", sInfo);
    add("honeypot", "Flagged as a honeypot (can't sell)", yesno(i.is_honeypot), "yesno", sInfo);
    add("dev_holding_pct", "Share held by the creator", num(i.developer_holding_percentage), "pct", sInfo);
    add("gt_score", "GeckoTerminal trust score (0-100)", num(i.gt_score), "score", sInfo);
  }

  let topPool: string | null = null;
  if (poolList.length) {
    const byLiq = [...poolList].sort((a, b) => (num(b.reserve_in_usd) ?? 0) - (num(a.reserve_in_usd) ?? 0));
    const top = byLiq[0];
    topPool = top.id;
    const sTop = src(`CoinGecko · pool ${top.name ?? ""}`.trim(), paths.pools(address), pages.pool(top.id));
    add("top_pool_liquidity_usd", `Liquidity in the biggest pool (${top.name ?? "pool"})`, num(top.reserve_in_usd), "usd", sTop);
    add("price_change_24h_pct", "Price change, 24h (biggest pool)", num(top.price_change_percentage?.h24), "pct", sTop);
    add("buys_24h", "Buys, 24h (biggest pool)", num(top.transactions?.h24?.buys), "count", sTop);
    add("sells_24h", "Sells, 24h (biggest pool)", num(top.transactions?.h24?.sells), "count", sTop);
    const created = poolList.map((p) => Date.parse(p.pool_created_at)).filter((d) => Number.isFinite(d));
    if (created.length) {
      const days = (Date.now() - Math.min(...created)) / 86_400_000;
      add("oldest_pool_age_days", "Age of the oldest of its main pools", Math.floor(days), "days", sPools);
    }
  }

  const meta: TokenMeta = {
    address,
    symbol: String(t.symbol ?? i.symbol ?? "?"),
    name: String(t.name ?? i.name ?? "Unknown token"),
    image: (t.image_url && t.image_url !== "missing.png" ? t.image_url : i.image_url) || null,
    coinId: t.coingecko_coin_id ?? i.coingecko_coin_id ?? null,
    topPool,
  };
  return { meta, facts };
}

/** Daily candles of the biggest pool: change over 7 and 30 days and the deepest fall. */
export async function historyFacts(address: string, pool: string, signal?: AbortSignal): Promise<RawFact[]> {
  const r = await cg(paths.ohlcv(pool, 31), signal);
  // [timestamp, open, high, low, close, volume], newest first
  const rows: number[][] = (r?.data?.attributes?.ohlcv_list ?? []).slice().sort((a: number[], b: number[]) => a[0] - b[0]);
  if (rows.length < 2) return [];
  const source = src("CoinGecko · daily prices (biggest pool)", paths.ohlcv(pool, 31), pages.pool(pool));
  const last = rows[rows.length - 1][4];
  const out: RawFact[] = [];
  const change = (n: number) => {
    const from = rows[Math.max(0, rows.length - 1 - n)][4];
    return from > 0 ? ((last - from) / from) * 100 : null;
  };
  const c7 = change(7);
  const c30 = change(30);
  if (c7 !== null) out.push({ key: "change_7d_pct", label: "Price change, 7 days", value: c7, unit: "pct", source });
  if (c30 !== null) out.push({ key: "change_30d_pct", label: `Price change, ${Math.min(30, rows.length - 1)} days`, value: c30, unit: "pct", source });
  let peak = 0;
  let worst = 0;
  for (const [, , high, low] of rows) {
    peak = Math.max(peak, high);
    if (peak > 0) worst = Math.min(worst, ((low - peak) / peak) * 100);
  }
  out.push({ key: "max_drawdown_pct", label: "Deepest fall from a high, last 30 days", value: worst, unit: "pct", source });
  return out;
}

export type WalletRead = {
  totalUsd: number;
  held: { mint: string; symbol: string; amount: number; valueUsd: number | null; liquidityUsd: number | null }[];
  facts: RawFact[];
};

/** A wallet's holdings priced with CoinGecko. Tokens with almost no liquidity aren't given a value. */
export async function walletFacts(owner: string, signal?: AbortSignal): Promise<WalletRead> {
  const holdings = await walletHoldings(owner, signal);
  const mints = holdings.map((h) => h.mint).slice(0, 90);
  const priced = new Map<string, { symbol: string; price: number | null; liquidity: number | null }>();
  for (let k = 0; k < mints.length; k += 30) {
    const chunk = mints.slice(k, k + 30);
    const r = await cg(paths.multi(chunk), signal).catch(() => null);
    for (const d of r?.data ?? []) {
      const a = d.attributes ?? {};
      priced.set(a.address, { symbol: a.symbol ?? "?", price: num(a.price_usd), liquidity: num(a.total_reserve_in_usd) });
    }
  }
  const MIN_LIQ = 5_000;
  const held = holdings.map((h) => {
    const p = priced.get(h.mint);
    // A holding worth more than all the token's liquidity couldn't be sold at that price: not valued.
    const ok = p && p.price !== null && (p.liquidity ?? 0) >= MIN_LIQ && h.amount * p.price <= (p.liquidity ?? 0);
    return { mint: h.mint, symbol: h.mint === WSOL ? "SOL" : (p?.symbol ?? "?"), amount: h.amount, valueUsd: ok ? h.amount * p!.price! : null, liquidityUsd: p?.liquidity ?? null };
  });
  held.sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1));
  const totalUsd = held.reduce((s, h) => s + (h.valueUsd ?? 0), 0);
  const source = src("Solana wallet + CoinGecko prices", `wallet:${owner}`, `https://solscan.io/account/${owner}`);
  const facts: RawFact[] = [
    { key: "wallet_total_usd", label: "Wallet value (priced tokens)", value: totalUsd, unit: "usd", source },
    { key: "wallet_tokens", label: "Tokens in the wallet", value: held.length, unit: "count", source },
    { key: "wallet_unpriced", label: "Tokens not valued (too little liquidity to sell)", value: held.filter((h) => h.valueUsd === null).length, unit: "count", source },
  ];
  for (const h of held.slice(0, 8)) {
    if (h.valueUsd === null) continue;
    facts.push({ key: `value_usd:${h.mint}`, label: `Value of the ${h.symbol} held`, value: h.valueUsd, unit: "usd", source });
    if (totalUsd > 0) facts.push({ key: `share_pct:${h.mint}`, label: `${h.symbol} share of the wallet`, value: (h.valueUsd / totalUsd) * 100, unit: "pct", source });
  }
  return { totalUsd, held, facts };
}

// ---------- the ledger ----------

export class Ledger {
  private n = 0;
  readonly all = new Map<string, Fact>();

  add(token: string, symbol: string, raw: RawFact[]): Fact[] {
    const at = new Date().toISOString();
    return raw.map((r) => {
      // The same fact read again keeps its id, so citations stay valid.
      const existing = [...this.all.values()].find((f) => f.token === token && f.key === r.key);
      const fact: Fact = { ...r, id: existing?.id ?? `F${++this.n}`, token, symbol, fetchedAt: at };
      this.all.set(fact.id, fact);
      return fact;
    });
  }

  byKey(token: string, key: string): Fact | undefined {
    for (const f of this.all.values()) if (f.token === token && f.key === key) return f;
    return undefined;
  }
}

// ---------- how a fact is written ----------

export function fmtUsd(v: number): string {
  const a = Math.abs(v);
  const s = v < 0 ? "-" : "";
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(2)}M`;
  if (a >= 1e4) return `${s}$${(a / 1e3).toFixed(1)}K`;
  if (a >= 1) return `${s}$${a.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  if (a === 0) return "$0";
  // JavaScript writes numbers under 1e-6 as "8.831e-8": say it in words instead
  if (a < 1e-6) return `${s ? "-" : ""}under $0.000001`;
  return `${s}$${a.toPrecision(4).replace(/0+$/, "")}`;
}

export function fmtFact(f: Pick<Fact, "value" | "unit">): string {
  const v = f.value;
  if (typeof v === "string") return v;
  switch (f.unit) {
    case "usd": return fmtUsd(v);
    case "pct": return `${v.toFixed(Math.abs(v) >= 10 ? 1 : 2)}%`;
    case "count": return Math.round(v).toLocaleString("en-US");
    case "days": return `${Math.round(v)} day${Math.round(v) === 1 ? "" : "s"}`;
    case "score": return v.toFixed(0);
    case "amount": return Math.abs(v) >= 1000 ? Math.round(v).toLocaleString("en-US") : Number(v.toPrecision(6)).toString();
    default: return String(v);
  }
}

/** One line per fact, for the bots: "[F3] Share held by the top 10 wallets: 40.6%". */
export const factLine = (f: Fact) => `[${f.id}] ${f.symbol} · ${f.label}: ${fmtFact(f)}`;
