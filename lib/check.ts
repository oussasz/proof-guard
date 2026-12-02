// Proof's number check: pure code, no model. Every line of the memo must cite facts ([F3]) and every
// number in it must be one of the cited facts' values (allowing for rounding) or part of a cited fact's
// name ("top 10", "24h"). Anything else is a number the model made up.

import type { Fact } from "./types";

export type MemoLine = { text: string; factIds: string[] };
export type Memo = { summary: MemoLine | null; findings: MemoLine[]; watch: MemoLine | null };

const CITE = /\[(F\d+)\]/g;

export function citations(text: string): string[] {
  return [...new Set([...text.matchAll(CITE)].map((m) => m[1]))];
}

const line = (text: string): MemoLine => ({ text: text.trim(), factIds: citations(text) });

/** Reads the memo format the writer is asked for (SUMMARY / bullets / WATCH). Tolerates extra markdown. */
export function parseMemo(raw: string): Memo {
  const memo: Memo = { summary: null, findings: [], watch: null };
  for (const rawLine of raw.split(/\r?\n/)) {
    const l = rawLine.replace(/\*\*/g, "").trim();
    if (!l) continue;
    const m = l.match(/^(SUMMARY|WATCH)\s*:\s*(.+)$/i);
    if (m) {
      if (m[1].toUpperCase() === "SUMMARY") memo.summary = line(m[2]);
      else memo.watch = line(m[2]);
      continue;
    }
    const b = l.match(/^(?:[-*•]|\d+[.)])\s+(.+)$/);
    if (b) memo.findings.push(line(b[1]));
  }
  return memo;
}

export type Num = { raw: string; value: number; unit: "usd" | "pct" | "plain" };

/** Numbers written in a sentence: $1.42M, 40.6%, 1,021,322, 0.0000021, 12 days. Citation marks are skipped. */
export function numbersIn(text: string): Num[] {
  const clean = text.replace(CITE, " ");
  const out: Num[] = [];
  const re = /(-|−|\+)?(\$)?(\d[\d,]*(?:\.\d+)?|\.\d+)\s?(k|m|b|thousand|million|billion)?\b\s?(%)?/gi;
  for (const m of clean.matchAll(re)) {
    const before = clean[(m.index ?? 0) - 1];
    if (before && /[A-Za-z_]/.test(before)) continue; // part of a word like "F3" or "x2"
    let v = Number(m[3].replace(/,/g, ""));
    if (!Number.isFinite(v)) continue;
    const scale = (m[4] ?? "").toLowerCase();
    if (scale === "k" || scale === "thousand") v *= 1e3;
    if (scale === "m" || scale === "million") v *= 1e6;
    if (scale === "b" || scale === "billion") v *= 1e9;
    if (m[1] === "-" || m[1] === "−") v = -v;
    out.push({ raw: m[0].trim(), value: v, unit: m[5] ? "pct" : m[2] ? "usd" : "plain" });
  }
  return out;
}

/** Significant digits written, so "$1.4M" is checked to 2 digits and "$1.42M" to 3. */
function digitsShown(raw: string): number {
  const d = raw.replace(/[^\d.]/g, "").replace(/^0+\.?0*/, "").replace(".", "");
  return Math.max(1, d.replace(/0+$/, "").length);
}

function close(n: Num, f: Fact): boolean {
  if (typeof f.value !== "number") return false;
  const target = f.value;
  if (n.unit === "pct" && f.unit !== "pct") return false;
  if (n.unit === "usd" && f.unit !== "usd") return false;
  const candidates = f.unit === "pct" ? [target, Math.abs(target)] : [target];
  return candidates.some((t) => {
    if (t === 0) return Math.abs(n.value) < 1e-9;
    if (f.unit === "days" || f.unit === "score") return Math.abs(Math.abs(n.value) - Math.abs(t)) <= 1;
    if (f.unit === "pct" && Math.abs(Math.abs(n.value) - Math.abs(t)) <= 0.15) return true;
    // Either the fact rounded to the digits the writer showed (at least 2), or within 1%.
    const signed = f.unit === "pct" ? Math.sign(n.value || 1) * Math.abs(t) : t;
    const digits = Math.max(2, digitsShown(n.raw));
    const rounded = Number(signed.toPrecision(digits));
    if (Math.abs(n.value - rounded) <= Math.abs(t) * 1e-9) return true;
    return Math.abs(n.value - signed) / Math.abs(t) <= 0.01;
  });
}

export type LineCheck = { ok: boolean; numbers: number; matched: number; problems: string[] };

export function checkLine(l: MemoLine, facts: Map<string, Fact>): LineCheck {
  const problems: string[] = [];
  const cited = l.factIds.map((id) => facts.get(id));
  l.factIds.forEach((id, k) => {
    if (!cited[k]) problems.push(`cites ${id}, which doesn't exist`);
  });
  const known = cited.filter((f): f is Fact => !!f);
  const nums = numbersIn(l.text);
  let matched = 0;
  for (const n of nums) {
    const inLabel = known.some((f) => new RegExp(`(^|[^\\d.])${n.raw.replace(/[^\d.]/g, "").replace(".", "\\.")}([^\\d.]|$)`).test(`${f.label} ${f.symbol}`));
    if (known.some((f) => close(n, f)) || (n.unit === "plain" && inLabel)) matched++;
    else problems.push(`"${n.raw}" doesn't match ${known.length ? known.map((f) => f.id).join(", ") : "any cited fact"}`);
  }
  if (!l.factIds.length) problems.push("no source cited");
  return { ok: problems.length === 0, numbers: nums.length, matched, problems };
}

/** Second look: the same fact fetched again. Prices move, so money and volumes get more room. */
export function stillTrue(before: Fact, afterValue: number | string | undefined): boolean {
  if (afterValue === undefined) return false;
  if (typeof before.value === "string" || typeof afterValue === "string") return String(before.value) === String(afterValue);
  const a = before.value;
  const b = afterValue;
  if (a === b) return true;
  switch (before.unit) {
    case "pct": return Math.abs(a - b) <= Math.max(1, Math.abs(a) * 0.1);
    case "usd": return Math.abs(a - b) / Math.max(Math.abs(a), 1e-12) <= 0.1;
    case "count": return Math.abs(a - b) / Math.max(Math.abs(a), 1) <= 0.1;
    case "days": return Math.abs(a - b) <= 1;
    default: return Math.abs(a - b) <= Math.max(1, Math.abs(a) * 0.05);
  }
}
