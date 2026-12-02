// Risk flags are worked out by code from the facts, not by the model, so the verdict can't be talked
// into or out of. The bots explain the flags; they don't decide them.

import { fmtFact } from "./facts";
import type { Fact, Flag, Level } from "./types";

export function tokenFlags(facts: Fact[]): { level: Level; flags: Flag[] } {
  const get = (key: string) => facts.find((f) => f.key === key);
  const flags: Flag[] = [];
  const flag = (level: Flag["level"], text: string, ...fs: (Fact | undefined)[]) =>
    flags.push({ level, text, factIds: fs.filter((f): f is Fact => !!f).map((f) => f.id) });

  // Old tokens with deep markets: concentration and issuer powers are questions to ask, not alarms.
  // On young or thin tokens they are the classic rug setup.
  const ageF = get("oldest_pool_age_days");
  const liqF = get("liquidity_usd") ?? get("top_pool_liquidity_usd");
  const mature = typeof ageF?.value === "number" && ageF.value >= 180 && typeof liqF?.value === "number" && liqF.value >= 1_000_000;

  const mint = get("mint_authority");
  if (mint?.value === "yes" && mature) flag("amber", "The issuer can still mint new tokens. Normal for stablecoins, LP and bridged tokens, but it means trusting the issuer.", mint, ageF, liqF);
  else if (mint?.value === "yes") flag("red", "The creator can still mint new tokens and dilute holders.", mint);
  else if (mint?.value === "no") flag("green", "No one can mint new tokens.", mint);

  const freeze = get("freeze_authority");
  if (freeze?.value === "yes" && mature) flag("amber", "The issuer can freeze holders' tokens. Common for regulated stablecoins and real-world assets.", freeze, ageF, liqF);
  else if (freeze?.value === "yes") flag("red", "The creator can freeze holders' tokens.", freeze);
  else if (freeze?.value === "no") flag("green", "No one can freeze holders' tokens.", freeze);

  const honey = get("honeypot");
  if (honey?.value === "yes") flag("red", "Flagged as a honeypot: buyers may not be able to sell.", honey);

  const top10 = get("top10_pct");
  if (typeof top10?.value === "number") {
    if (top10.value > 50 && mature) flag("amber", `The top 10 wallets hold ${fmtFact(top10)}. On an established token these are often team, treasury, staking or exchange wallets: worth checking who they are.`, top10, ageF, liqF);
    else if (top10.value > 50) flag("red", `The top 10 wallets hold ${fmtFact(top10)}. A few sellers could crash the price.`, top10);
    else if (top10.value > 30) flag("amber", `The top 10 wallets hold ${fmtFact(top10)}.`, top10);
    else flag("green", `Holdings are spread out: the top 10 wallets hold ${fmtFact(top10)}.`, top10);
  }

  // New tokens often have no total yet: fall back to the biggest pool.
  const liq = get("liquidity_usd") ?? get("top_pool_liquidity_usd");
  if (typeof liq?.value === "number") {
    if (liq.value < 50_000) flag("red", `Only ${fmtFact(liq)} of liquidity. A big sale moves the price a lot.`, liq);
    else if (liq.value < 250_000) flag("amber", `Thin liquidity: ${fmtFact(liq)}.`, liq);
    else flag("green", `Deep liquidity: ${fmtFact(liq)}.`, liq);
  }

  const age = get("oldest_pool_age_days");
  if (typeof age?.value === "number") {
    if (age.value < 2) flag("red", `Brand new: the oldest pool is ${fmtFact(age)} old.`, age);
    else if (age.value < 14) flag("amber", `Young: the oldest pool is ${fmtFact(age)} old.`, age);
  }

  if (!top10) flag("grey", "No holder data yet, so who owns it can't be checked.");

  const dev = get("dev_holding_pct");
  if (typeof dev?.value === "number" && dev.value > 10) flag("amber", `The creator still holds ${fmtFact(dev)}.`, dev);

  const score = get("gt_score");
  if (typeof score?.value === "number" && score.value < 40) flag("amber", `Low GeckoTerminal trust score: ${fmtFact(score)} of 100.`, score);

  const dd = get("max_drawdown_pct");
  if (typeof dd?.value === "number" && dd.value < -60) flag("amber", `Fell ${fmtFact({ ...dd, value: Math.abs(dd.value) })} from a high in the last 30 days.`, dd);

  const reds = flags.filter((f) => f.level === "red").length;
  const ambers = flags.filter((f) => f.level === "amber").length;
  const known = !!(liq || top10 || mint);
  const level: Level = !known ? "unknown" : reds ? "high" : ambers ? "medium" : "low";
  const order = { red: 0, amber: 1, green: 2, grey: 3 } as const;
  flags.sort((a, b) => order[a.level] - order[b.level]);
  return { level, flags };
}
