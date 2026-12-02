// One guard check in the terminal: npx tsx --env-file=.env.local scripts/try-guard.ts <outMint> [usd] [slippageBps] [inMint]
import { guardTrade } from "../lib/guard";
import { WSOL } from "../lib/solana";
const [out, usd = "20", slip = "50", input = WSOL] = process.argv.slice(2);
const v = await guardTrade({ inputMint: input, outputMint: out, amountUsd: Number(usd), slippageBps: Number(slip) });
console.log(v.decision.toUpperCase(), "·", v.headline, `(${v.ms} ms, route ${v.trade.route})`);
for (const c of v.checks) console.log(` ${c.status.padEnd(5)} ${c.title}: ${c.text} ${c.factIds.map((i) => `[${i}]`).join("")}`);
