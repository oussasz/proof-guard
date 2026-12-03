// Every verdict Proof Guard gives, kept on disk (last 500) for the proof page's live counts.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Verdict } from "./guard";

export type LogRow = { at: string; from: string; decision: Verdict["decision"]; trade: string; blocked: string[]; warned?: string[]; usd: number };

const file = () => path.join(process.env.DATA_DIR || path.join(process.cwd(), "data"), "guard.json");

export function readLog(): LogRow[] {
  try {
    return JSON.parse(readFileSync(file(), "utf8"));
  } catch {
    return [];
  }
}

export function logVerdict(v: Verdict, from: string) {
  try {
    const rows = [...readLog(), { at: v.at, from, decision: v.decision, trade: `${v.trade.inSymbol} → ${v.trade.outSymbol}`, blocked: v.checks.filter((c) => c.status === "block").map((c) => c.id), warned: v.checks.filter((c) => c.status === "warn").map((c) => c.id), usd: Math.round(v.trade.usd * 100) / 100 }].slice(-500);
    mkdirSync(path.dirname(file()), { recursive: true });
    const tmp = file() + ".tmp";
    writeFileSync(tmp, JSON.stringify(rows));
    renameSync(tmp, file());
  } catch {
    // the log is a nice-to-have; a failed write never blocks a trade check
  }
}
