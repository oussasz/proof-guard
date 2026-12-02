// Watch flow in the terminal: start a watch, then a check with a doctored baseline (liquidity shown as
// 3x higher than it was) so the alert path runs end to end on real data. Uses its own DATA_DIR.
import { db } from "../lib/store";
import { createWatch, runCheck, publicView } from "../lib/watch";
const addr = process.argv[2] || "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const w = await createWatch(addr);
console.log("watch", w.id, w.label, Object.keys(w.baseline[w.tokens[0]].values).length, "facts");
const t = w.tokens[0];
const v = w.baseline[t].values;
if (typeof v.liquidity_usd === "number") v.liquidity_usd *= 3;
if (typeof v.top10_pct === "number") v.top10_pct -= 9;
db.put(w);
const alert = await runCheck(w.id, { verifyDelayMs: 3000 });
console.log(JSON.stringify(alert, null, 1));
console.log(publicView(db.get(w.id)!).checks);
