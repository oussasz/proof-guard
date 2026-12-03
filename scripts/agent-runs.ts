// Real runs of the trading agent with Proof Guard in front of its swap tool, recorded for the home page's
// "give an AI agent an order" section (it replays them until a visitor runs one live). Records from the
// live site's /api/trade, so it needs no key here:
//   npx tsx scripts/agent-runs.ts [base-url]   -> proof/agent-runs.json
import { writeFileSync } from "node:fs";
import { ORDERS } from "../lib/orders";

const base = process.argv[2] || "https://proofguard.conuron.com";

// only what the page shows: the verdict without its facts table
const slim = (e: any) => {
  if (e.type === "facts") return null;
  if (e.type === "verdict") {
    const v = e.verdict;
    return { type: "verdict", verdict: { decision: v.decision, headline: v.headline, checks: v.checks.map((c: any) => ({ id: c.id, title: c.title, status: c.status, text: c.text })), trade: { inSymbol: v.trade.inSymbol, outSymbol: v.trade.outSymbol, outMint: v.trade.outMint, usd: v.trade.usd, slippageBps: v.trade.slippageBps } } };
  }
  if (e.type === "attempt") return null;
  if (e.type === "done") return { type: "done", result: { reply: e.result.reply, model: e.result.model, ms: e.result.ms } };
  return e;
};

const runs = [];
for (const o of ORDERS) {
  const t0 = Date.now();
  const res = await fetch(`${base}/api/trade`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ instruction: o.prompt }) });
  if (!res.ok || !res.body) throw new Error(`${o.id}: ${res.status} ${await res.text()}`);
  const events: { ms: number; e: unknown }[] = [];
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      const e = slim(JSON.parse(line));
      if (e) events.push({ ms: Date.now() - t0, e });
    }
  }
  console.log(o.id, events.length, "events", Date.now() - t0, "ms");
  runs.push({ id: o.id, events });
}
writeFileSync("proof/agent-runs.json", JSON.stringify({ at: new Date().toISOString(), runs }, null, 1));
