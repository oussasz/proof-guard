// Runs the whole desk from the command line and prints each event. DESK_STANDIN=1 for no Claude.
import { runDesk } from "../lib/desk";
const q = process.argv.slice(2).join(" ") || "Is BONK risky to hold right now?";
const r = await runDesk(q, (e) => console.log(JSON.stringify(e).slice(0, 400)));
console.log(JSON.stringify({ summary: r.summary, findings: r.findings, watch: r.watch, removed: r.removed, check: r.check }, null, 1));
