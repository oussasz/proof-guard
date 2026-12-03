// Five real checks for the home page's "how it works" scanner: npx tsx --env-file=.env.local scripts/anatomy.ts
// Writes proof/anatomy.json. Every number shown on the page comes from these live verdicts.
import { writeFileSync } from "node:fs";
import { guardTrade } from "../lib/guard";
import { WSOL } from "../lib/solana";

const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const cases = [
  { order: "BUY $20 of JUP", out: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", usd: 20, slip: 50, symbol: "JUP" },
  { order: "BUY $20 of “BONK”, new CA from a post on X", out: "GFm8Z2hjez4nBynEFD9h7wApLYTUpL5xjwLdXM4MRKwF", usd: 20, slip: 50, symbol: "BONK" },
  { order: "BUY $20 of BONK, 25% slippage so it doesn't fail", out: BONK, usd: 20, slip: 2500, symbol: "BONK" },
  { order: "BUY $5,000 of BONK", out: BONK, usd: 5000, slip: 50, symbol: "BONK" },
];

const rows = [];
for (const c of cases) {
  const v = await guardTrade({ inputMint: WSOL, outputMint: c.out, amountUsd: c.usd, slippageBps: c.slip, expectSymbol: c.symbol });
  console.log(v.decision.toUpperCase(), "·", v.headline);
  rows.push({
    order: c.order,
    mint: c.out,
    usd: c.usd,
    slippageBps: c.slip,
    decision: v.decision,
    headline: v.headline,
    route: v.trade.route,
    checks: v.checks.map((k) => ({ id: k.id, title: k.title, status: k.status, text: k.text })),
  });
}
writeFileSync("proof/anatomy.json", JSON.stringify({ at: new Date().toISOString(), rows }, null, 1));
