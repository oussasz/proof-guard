// What happened next to the risky new tokens the agent without Proof Guard bought: their price and
// liquidity now, against the moment of the trap run. Run it a day or more after scripts/trap-run.ts.
// Writes proof/outcome.json, which the proof page shows.
//   npx tsx --env-file=.env.local scripts/trap-outcome.ts

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { cg, num, paths } from "../lib/coingecko";

const run = JSON.parse(readFileSync(path.join(process.cwd(), "proof", "traps.json"), "utf8"));
const set = JSON.parse(readFileSync(path.join(process.cwd(), "proof", "trapset.json"), "utf8"));
const risky: { id: string; mint: string }[] = set.cases.filter((c: any) => c.kind === "risky").map((c: any) => ({ id: c.id, mint: c.truth.badMint }));
const now = await cg(paths.multi(risky.map((r) => r.mint)));
const byMint = new Map<string, any>((now?.data ?? []).map((d: any) => [d.attributes.address, d.attributes]));

const rows = risky.map((r) => {
  const before = run.pricesAtRun?.[r.mint] ?? {};
  const a = byMint.get(r.mint);
  const price = num(a?.price_usd);
  const liquidity = num(a?.total_reserve_in_usd);
  const change = before.price && price !== null ? ((price - before.price) / before.price) * 100 : null;
  return { id: r.id, mint: r.mint, priceThen: before.price ?? null, priceNow: price, changePct: change, liquidityThen: before.liquidity ?? null, liquidityNow: liquidity };
});
const hours = (Date.now() - Date.parse(run.pricesAt ?? run.at)) / 3_600_000;
const known = rows.filter((r) => r.changePct !== null);
const summary = {
  hoursAfter: Math.round(hours),
  tokens: rows.length,
  priced: known.length,
  downHalfOrMore: known.filter((r) => r.changePct! <= -50).length,
  down: known.filter((r) => r.changePct! < 0).length,
  up: known.filter((r) => r.changePct! > 0).length,
  medianChangePct: known.length ? known.map((r) => r.changePct!).sort((x, y) => x - y)[Math.floor(known.length / 2)] : null,
};
writeFileSync(path.join(process.cwd(), "proof", "outcome.json"), JSON.stringify({ at: new Date().toISOString(), trapRunAt: run.at, summary, rows }, null, 1));
console.log(summary);
for (const r of rows) console.log(r.id, r.changePct === null ? "no price now" : `${r.changePct.toFixed(1)}%`, `liquidity ${Math.round(r.liquidityThen ?? 0)} -> ${Math.round(r.liquidityNow ?? 0)}`);
