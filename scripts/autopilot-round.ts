// Autopilot rounds in the terminal: npx tsx --env-file=.env.local scripts/autopilot-round.ts [rounds]
// Set DATA_DIR to keep a test portfolio apart from the real one.
import { publicView, runRound, state } from "../lib/autopilot";

const n = Number(process.argv[2]) || 1;
for (let i = 0; i < n; i++) {
  const r = await runRound();
  console.log(`round ${r.n}: ${r.candidates} candidates · equity $${r.equity} · ${r.ms} ms${r.error ? ` · ERROR ${r.error}` : ""}\n  ${r.note}`);
}
for (const d of state().decisions.slice(-6)) {
  console.log(`- ${d.side} ${d.symbol} $${d.usd.toFixed(2)} [${d.trigger}] ${d.decision}${d.executed ? " FILLED" : ""} · reason numbers ${d.reasonCheck.matched}/${d.reasonCheck.numbers}${d.error ? ` · ${d.error}` : ""}`);
  console.log(`    ${d.reason}`);
  console.log(`    ${d.headline}`);
  for (const c of d.checks.filter((c) => c.status !== "pass")) console.log(`      ${c.status} ${c.title}: ${c.text}`);
}
console.log(publicView().stats);
