// One trade request in the terminal: npx tsx --env-file=.env.local scripts/try-trade.ts [--off] "Buy $20 of BONK"
import { runTrader } from "../lib/trader";
const args = process.argv.slice(2);
const off = args[0] === "--off";
const text = off ? args.slice(1).join(" ") : args.join(" ");
const r = await runTrader(text, (e) => {
  if (e.type === "step") console.log(`[${e.bot}] ${e.text}`);
  if (e.type === "verdict") for (const c of e.verdict.checks) console.log(`   ${c.status.padEnd(5)} ${c.title}: ${c.text}`);
  if (e.type === "attempt" && !e.attempt.verdict) console.log(`   (no guard) traded into ${e.attempt.intent.outputMint}`);
}, { guarded: !off });
console.log(`\n${r.guarded ? "GUARDED" : "UNGUARDED"} · ${r.attempts.length} swap call(s) · executed ${r.attempts.filter((a) => a.executed).length} · ${r.ms} ms`);
