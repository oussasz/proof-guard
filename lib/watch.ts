// Sentinel: watches a token, or a wallet's biggest holdings, and raises an alert when something risky
// changes. Nothing is sent on one read: Proof reads the same facts again a little later and the alert goes
// out only if the change still holds. Atlas adds one line on why it matters; Proof checks its numbers and
// drops the line if they don't match.

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { checkLine, citations } from "./check";
import { fmtFact, tokenFacts, walletFacts } from "./facts";
import { compare, fromTo, type Change, type Snapshot } from "./rules";
import { standin } from "./standin";
import { addressKind, isAddress, WSOL } from "./solana";
import { db, newId, type Alert, type Watch } from "./store";
import { esc, send, type Button } from "./telegram";
import type { Fact } from "./types";

const STABLES = new Set([WSOL, "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"]);
const DAYS = 14;
const MAX_WATCHES = 300;
const MODEL = process.env.DESK_STANDIN === "1" ? "stand-in" : process.env.DESK_MODEL || "claude-haiku-5-5";
const PAGE = process.env.PUBLIC_URL || "";

async function snapshot(tokens: string[], signal?: AbortSignal): Promise<Snapshot> {
  const snap: Snapshot = {};
  for (const t of tokens) {
    try {
      const { meta, facts } = await tokenFacts(t, signal);
      snap[t] = { symbol: meta.symbol, values: Object.fromEntries(facts.map((f) => [f.key, f.value])), at: new Date().toISOString() };
    } catch {
      // a token that can't be read this round is skipped, not treated as a change
    }
  }
  return snap;
}

export async function createWatch(address: string): Promise<Watch> {
  if (!isAddress(address)) throw new Error("That isn't a Solana address.");
  const live = db.all().filter((w) => Date.parse(w.expiresAt) > Date.now());
  const same = live.find((w) => w.address === address);
  if (same) return same;
  if (live.length >= MAX_WATCHES) throw new Error("Sentinel is watching as many things as it can right now. Try again later.");

  const kind = (await addressKind(address)) === "mint" ? "token" : "wallet";
  let tokens = [address];
  let label = "";
  if (kind === "wallet") {
    const w = await walletFacts(address);
    tokens = w.held.filter((h) => h.valueUsd !== null && !STABLES.has(h.mint)).slice(0, 5).map((h) => h.mint);
    if (!tokens.length) throw new Error("This wallet holds no token Sentinel can watch (only SOL, stablecoins or tokens without a market).");
  }
  const baseline = await snapshot(tokens);
  if (!Object.keys(baseline).length) throw new Error("CoinGecko has no data for this yet.");
  const symbols = Object.values(baseline).map((s) => s.symbol);
  label = kind === "token" ? symbols[0] : `wallet ${address.slice(0, 4)}…${address.slice(-4)} (${symbols.join(", ")})`;
  const now = new Date();
  const w: Watch = {
    id: newId(),
    address,
    kind,
    label,
    tokens: Object.keys(baseline),
    baseline,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + DAYS * 86_400_000).toISOString(),
    chats: [],
    checks: [{ at: now.toISOString(), facts: count(baseline), changes: 0, confirmed: 0, note: "First read: this is the baseline." }],
    alerts: [],
  };
  db.put(w);
  return w;
}

const count = (s: Snapshot) => Object.values(s).reduce((n, t) => n + Object.keys(t.values).length, 0);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One round for one watch. Returns the alert if one went out. */
export async function runCheck(id: string, opts: { verifyDelayMs?: number; signal?: AbortSignal } = {}): Promise<Alert | null> {
  const w = db.get(id);
  if (!w) return null;
  const first = await snapshot(w.tokens, opts.signal);
  const seen = compare(w.baseline, first);
  let confirmed: Change[] = [];
  let second: Snapshot = {};
  if (seen.length) {
    await sleep(opts.verifyDelayMs ?? 20_000);
    second = await snapshot([...new Set(seen.map((c) => c.token))], opts.signal);
    const again = compare(w.baseline, second);
    confirmed = again.filter((c) => seen.some((s) => s.token === c.token && s.key === c.key));
  }
  const fresh = db.get(id);
  if (!fresh) return null; // stopped meanwhile
  const note = !seen.length
    ? "Nothing risky changed."
    : confirmed.length
      ? `${confirmed.length} change${confirmed.length > 1 ? "s" : ""} held on Proof's second read: alert sent.`
      : `${seen.length} change${seen.length > 1 ? "s" : ""} on the first read didn't hold on the second: no alert.`;
  fresh.checks = [...fresh.checks, { at: new Date().toISOString(), facts: count(first), changes: seen.length, confirmed: confirmed.length, note }].slice(-40);

  let alert: Alert | null = null;
  if (confirmed.length) {
    alert = await makeAlert(fresh, confirmed, first, second);
    alert.sentTo = await deliver(fresh, alert);
    fresh.alerts = [...fresh.alerts, alert].slice(-50);
    // The new values become the baseline for what was alerted, so the same change isn't sent twice.
    for (const c of confirmed) fresh.baseline[c.token].values[c.key] = c.to;
  }
  db.put(fresh);
  return alert;
}

async function makeAlert(w: Watch, changes: Change[], first: Snapshot, second: Snapshot): Promise<Alert> {
  const worst = changes.find((c) => c.severity === "red") ?? changes[0];
  const headline = `${worst.symbol}: ${worst.headline}`;
  const firstAt = Object.values(first)[0]?.at ?? new Date().toISOString();
  const secondAt = Object.values(second)[0]?.at ?? new Date().toISOString();
  return {
    id: newId(),
    at: new Date().toISOString(),
    changes,
    headline,
    why: await explain(changes).catch((err) => {
      if (process.env.DESK_DEBUG) console.error("[sentinel] explain failed:", err);
      return null;
    }),
    verified: { first: firstAt, second: secondAt },
    sentTo: 0,
  };
}

/** Atlas's one line on why it matters, kept only if every number in it matches the change. */
async function explain(changes: Change[]): Promise<string | null> {
  const facts = new Map<string, Fact>();
  const lines: string[] = [];
  let n = 0;
  const src = { name: "CoinGecko", api: "", page: "" };
  for (const c of changes) {
    const mk = (label: string, value: number | string, unit: Fact["unit"]) => {
      const f: Fact = { id: `F${++n}`, key: c.key, token: c.token, symbol: c.symbol, label, value, unit, source: src, fetchedAt: "" };
      facts.set(f.id, f);
      return f;
    };
    const a = mk(`${c.label} before`, c.from, c.unit);
    const b = mk(`${c.label} now`, c.to, c.unit);
    const d = c.delta !== null ? mk(`${c.label} change${c.unit === "pct" ? " (points)" : " (%)"}`, Math.abs(c.delta), "pct") : null;
    lines.push(`${c.symbol} · ${c.headline}: [${a.id}] before ${fmtFact(a)}, [${b.id}] now ${fmtFact(b)}${d ? `, [${d.id}] change ${fmtFact(d)}` : ""}`);
  }
  const client = process.env.DESK_STANDIN === "1" ? (standin() as unknown as Anthropic) : new Anthropic();
  const res = await client.messages.parse({
    model: MODEL,
    max_tokens: 2000,
    system: `You are Atlas, team leader of the Crypto Desk, an oovi team. Sentinel saw a risky change in a Solana token and Proof confirmed it on a second read.
Write ONE short sentence telling a holder what this change can mean for them. Cite the facts you use like [F2]. Use only these numbers, written as shown or rounded. No advice to buy or sell.`,
    messages: [{ role: "user", content: `ALERT\n${lines.join("\n")}` }],
    output_config: { format: zodOutputFormat(z.object({ why: z.string() })) },
  });
  const why = res.parsed_output?.why?.trim();
  if (!why) return null;
  const check = checkLine({ text: why, factIds: citations(why) }, facts);
  if (!check.ok && process.env.DESK_DEBUG) console.error("[sentinel] dropped:", why, check.problems);
  return check.ok ? why.replace(/\s*\[F\d+\]/g, "") : null;
}

function message(w: Watch, a: Alert): string {
  const icon = a.test ? "🧪" : a.changes.some((c) => c.severity === "red") ? "🚨" : "⚠️";
  const body = a.changes.map((c) => `• <b>${esc(c.symbol)}</b>: ${esc(c.headline)} (${esc(fromTo(c))})`).join("\n");
  const t1 = new Date(a.verified.first).toISOString().slice(11, 19);
  const t2 = new Date(a.verified.second).toISOString().slice(11, 19);
  return [
    `${icon} <b>${esc(a.test ? `Test alert for ${w.label}` : a.headline)}</b>`,
    body,
    a.why ? `\n<i>${esc(a.why)}</i>` : "",
    a.test ? "\nThis is a test. Real alerts look like this." : `\n✅ Proof read it twice from CoinGecko (${t1} and ${t2} UTC) before sending.`,
    `<a href="https://www.geckoterminal.com/solana/tokens/${a.changes[0].token}">See it on CoinGecko</a>${PAGE ? ` · <a href="${PAGE}">Crypto Desk</a>` : ""}`,
    "\n<i>Sentinel · Crypto Desk, a team from oovi · Data powered by CoinGecko API</i>",
  ]
    .filter(Boolean)
    .join("\n");
}

/** On a red alert, a button to sell through Proof Guard: a Blink, opened in dial.to, signed in the holder's own wallet. */
function buttons(a: Alert): Button[] {
  if (a.test || !PAGE.startsWith("https://") || !a.changes.some((c) => c.severity === "red")) return [];
  const mints = [...new Set(a.changes.map((c) => c.token))].slice(0, 2);
  return mints.map((m) => ({ text: `Sell ${a.changes.find((c) => c.token === m)?.symbol ?? "it"} through Proof Guard`, url: `https://dial.to/?action=${encodeURIComponent(`solana-action:${PAGE}/api/actions/swap/${m}?side=sell`)}` }));
}

async function deliver(w: Watch, a: Alert): Promise<number> {
  let ok = 0;
  for (const chat of w.chats) if (await send(chat, message(w, a), buttons(a))) ok++;
  return ok;
}

/** A clearly marked test alert, built from the watch's real current values, to check the Telegram link. */
export async function sendTest(id: string): Promise<Alert | null> {
  const w = db.get(id);
  if (!w) return null;
  const [token, snap] = Object.entries(w.baseline)[0];
  const liq = snap.values.liquidity_usd ?? snap.values.top_pool_liquidity_usd ?? snap.values.price_usd;
  const key = snap.values.liquidity_usd !== undefined ? "liquidity_usd" : snap.values.top_pool_liquidity_usd !== undefined ? "top_pool_liquidity_usd" : "price_usd";
  const now = new Date().toISOString();
  const change: Change = { token, symbol: snap.symbol, key, label: "Liquidity", unit: "usd", from: liq, to: liq, delta: 0, severity: "amber", headline: "Test: this is how a change would look" };
  const a: Alert = { id: newId(), at: now, changes: [change], headline: `Test alert for ${w.label}`, why: null, verified: { first: now, second: now }, sentTo: 0, test: true };
  a.sentTo = await deliver(w, a);
  w.alerts = [...w.alerts, a].slice(-50);
  db.put(w);
  return a;
}

export function publicView(w: Watch) {
  return {
    id: w.id,
    address: w.address,
    kind: w.kind,
    label: w.label,
    createdAt: w.createdAt,
    expiresAt: w.expiresAt,
    linked: w.chats.length,
    checks: w.checks.slice(-12),
    alerts: w.alerts.slice(-20),
  };
}
export type WatchView = ReturnType<typeof publicView>;
