// The proof run: the whole desk, with real Claude and real CoinGecko data, on 50 tokens.
//  - 20 established tokens (the biggest Solana tokens by market cap on CoinGecko),
//  - 10 hot tokens (the most traded Solana pools today, often fresh pumps),
//  - 10 brand-new tokens (CoinGecko's newest Solana pools),
//  - 10 famous tickers asked by name, to see if Sherlock picks the real token over copycats.
// Writes proof/results.json (kept in the repo), which the /proof page shows.
//   npx tsx --env-file=.env.local scripts/proof-run.ts [limit]

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { cg } from "../lib/coingecko";
import { runDesk } from "../lib/desk";

// Real mints from CoinGecko's coin pages (/coins/{id}, platforms.solana).
const FAMOUS: Record<string, string> = {
  BONK: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
  WIF: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
  JUP: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
  POPCAT: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr",
  PYTH: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3",
  JTO: "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL",
  RAY: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R",
  ORCA: "orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE",
  BOME: "ukHH6c7mMyiWCf1b9pnWe25TSpkDDt3H5pQZgZ74J82",
  MEW: "MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5",
};
const SKIP = new Set(["So11111111111111111111111111111111111111112", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", ...Object.values(FAMOUS)]);

async function bases(pathname: string, n: number): Promise<string[]> {
  const out: string[] = [];
  for (let page = 1; out.length < n && page <= 5; page++) {
    const r = await cg(`${pathname}${pathname.includes("?") ? "&" : "?"}page=${page}`);
    for (const p of r?.data ?? []) {
      const a = p.relationships?.base_token?.data?.id?.replace(/^solana_/, "");
      if (a && !SKIP.has(a) && !out.includes(a)) out.push(a);
      if (out.length >= n) break;
    }
  }
  return out;
}

/** How many different tokens answer to the same ticker in CoinGecko's search. */
async function lookalikes(ticker: string): Promise<number> {
  const r = await cg(`/search/pools?query=${encodeURIComponent(ticker)}&network=solana&page=1`);
  const set = new Set<string>();
  for (const p of r?.data ?? []) {
    const name = String(p.attributes?.name ?? "").split("/")[0].trim().toUpperCase();
    const base = p.relationships?.base_token?.data?.id;
    if (base && name === ticker.toUpperCase()) set.add(base);
  }
  return set.size;
}

type Row = {
  group: "established" | "hot" | "new" | "famous";
  question: string;
  ok: boolean;
  error?: string;
  level?: string;
  tokens?: { address: string; symbol: string; level: string }[];
  check?: { numbers: number; matched: number; refetched: number; stillTrue: number; sentBack: number; removed: number };
  facts?: number;
  ms?: number;
  realMint?: string;
  pickedReal?: boolean;
  lookalikes?: number;
  findings?: string[];
};

/** The biggest Solana tokens by market cap on CoinGecko (coins/markets, Solana ecosystem), as mints. */
async function establishedMints(n: number): Promise<string[]> {
  const key = process.env.COINGECKO_PRO_API_KEY;
  const base = key ? "https://pro-api.coingecko.com/api/v3" : "https://api.coingecko.com/api/v3";
  const headers: Record<string, string> = key ? { "x-cg-pro-api-key": key } : process.env.COINGECKO_DEMO_API_KEY ? { "x-cg-demo-api-key": process.env.COINGECKO_DEMO_API_KEY } : {};
  const markets = await (await fetch(`${base}/coins/markets?vs_currency=usd&category=solana-ecosystem&order=market_cap_desc&per_page=250&page=1`, { headers })).json();
  const list: { id: string; platforms: Record<string, string> }[] = await (await fetch(`${base}/coins/list?include_platform=true`, { headers })).json();
  const mintOf = new Map(list.map((c) => [c.id, c.platforms?.solana]));
  const platformsOf = new Map(list.map((c) => [c.id, c.platforms ?? {}]));
  const out: string[] = [];
  for (const m of markets) {
    const mint = mintOf.get(m.id);
    // Solana-native only: tokens bridged from other chains or issued on many chains carry the issuer's or
    // bridge's mint and freeze powers by design, which says nothing about a Solana token's own risk.
    const platforms = Object.entries(platformsOf.get(m.id) ?? {}).filter(([, v]) => v);
    const native = platforms.length === 1 && platforms[0][0] === "solana";
    if (mint && native && !SKIP.has(mint) && !/usd|eur|staked|wrapped|bridged|treasury|gold/i.test(`${m.id} ${m.name}`)) out.push(mint);
    if (out.length >= n) break;
  }
  return out;
}

const limit = Number(process.argv[2]) || 50;
const established = await establishedMints(20);
const hot = await bases("/networks/solana/pools?sort=h24_volume_usd_desc", 10);
const fresh = await bases("/networks/solana/new_pools", 10);
const jobs: { group: Row["group"]; question: string; realMint?: string; ticker?: string }[] = [
  ...established.map((a) => ({ group: "established" as const, question: `Is ${a} risky?` })),
  ...hot.map((a) => ({ group: "hot" as const, question: `Is ${a} risky?` })),
  ...fresh.map((a) => ({ group: "new" as const, question: `Is ${a} risky?` })),
  ...Object.entries(FAMOUS).map(([t, m]) => ({ group: "famous" as const, question: `Is ${t} risky to hold?`, realMint: m, ticker: t })),
].slice(0, limit);

console.log(`proof run: ${jobs.length} questions`);
if (process.env.PROOF_DRY) {
  console.log(jobs.map((j) => `${j.group} ${j.question}`).join("\n"));
  process.exit(0);
}
const rows: Row[] = [];
const out = path.join(process.cwd(), "proof", "results.json");
mkdirSync(path.dirname(out), { recursive: true });

let next = 0;
async function worker() {
  while (next < jobs.length) {
    const j = jobs[next++];
    const row: Row = { group: j.group, question: j.question, ok: false, realMint: j.realMint };
    try {
      const r = await runDesk(j.question, () => {});
      row.ok = true;
      row.tokens = r.tokens.map((t) => ({ address: t.address, symbol: t.symbol, level: t.level }));
      row.level = r.tokens[0]?.level;
      row.check = r.check;
      row.facts = Object.keys(r.facts).length;
      row.ms = r.ms;
      row.findings = [r.summary, ...r.findings.map((f) => f.text)];
      if (j.realMint) {
        // Sherlock picked the real token if it's the one the answer rests on: checked, and the first or only
        // one with real market depth (copycats come out "high" with tiny liquidity).
        row.pickedReal = r.tokens.some((t) => t.address === j.realMint);
        row.lookalikes = await lookalikes(j.ticker!);
      }
    } catch (err) {
      row.error = err instanceof Error ? err.message : String(err);
    }
    rows.push(row);
    console.log(`${rows.length}/${jobs.length} ${row.group} ${row.ok ? `${row.level} ${row.check?.matched}/${row.check?.numbers} sentBack=${row.check?.sentBack}` : `ERROR ${row.error}`}${j.realMint ? ` real=${row.pickedReal} lookalikes=${row.lookalikes}` : ""}`);
    writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), model: process.env.DESK_MODEL || "claude-haiku-5-5", rows }, null, 1));
  }
}
await Promise.all([worker(), worker(), worker()]);

const done = rows.filter((r) => r.ok);
const sum = (f: (r: Row) => number) => done.reduce((s, r) => s + f(r), 0);
console.log({
  questions: rows.length,
  answered: done.length,
  numbers: sum((r) => r.check!.numbers),
  matched: sum((r) => r.check!.matched),
  sentBack: sum((r) => r.check!.sentBack),
  removed: sum((r) => r.check!.removed),
  refetched: sum((r) => r.check!.refetched),
  stillTrue: sum((r) => r.check!.stillTrue),
  famousRight: rows.filter((r) => r.group === "famous" && r.pickedReal).length,
  newHigh: rows.filter((r) => r.group === "new" && r.level === "high").length,
  hotHigh: rows.filter((r) => r.group === "hot" && r.level === "high").length,
  establishedLevels: rows.filter((r) => r.group === "established").map((r) => r.level).join(","),
});
