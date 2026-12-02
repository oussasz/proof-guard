// The desk: an oovi team of three.
//  Sherlock  - a Claude agent with CoinGecko + Solana tools. Decides what to look up and reads it.
//  Atlas   - the team leader. Hands the job to Sherlock, then writes the memo from Sherlock's facts only.
//  Proof   - the checker. Code checks every number against the fact it cites, Claude checks the meaning,
//           anything wrong goes back to Atlas once, then it's dropped. Finally Proof fetches the cited
//           facts again from CoinGecko to show they still hold.

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { checkLine, citations, stillTrue, type MemoLine } from "./check";
import { cg, dataMode, num, pages, paths, CoinGeckoError } from "./coingecko";
import { Ledger, factLine, fmtFact, historyFacts, tokenFacts, walletFacts, type TokenMeta } from "./facts";
import { tokenFlags } from "./flags";
import { addressKind, isAddress, WSOL } from "./solana";
import { standin } from "./standin";
import type { CheckSummary, DeskEvent, Fact, Finding, Removed, Report, TokenCard, WalletCard } from "./types";

const STANDIN = process.env.DESK_STANDIN === "1";
const MODEL = STANDIN ? "stand-in (no Claude)" : process.env.DESK_MODEL || "claude-haiku-5-5";
const MAX_TOKENS_CHECKED = 5;
const MAX_ROUNDS = 10;

type Emit = (e: DeskEvent) => void;

export class Run {
  ledger = new Ledger();
  tokens = new Map<string, { meta: TokenMeta; card: TokenCard }>();
  wallet: WalletCard | null = null;
  constructor(readonly emit: Emit, readonly signal?: AbortSignal) {}

  factsOf(token: string): Fact[] {
    return [...this.ledger.all.values()].filter((f) => f.token === token);
  }

  async checkToken(address: string): Promise<string> {
    if (!isAddress(address)) return "That isn't a Solana address.";
    if (this.tokens.has(address)) return this.describe(address);
    if (this.tokens.size >= MAX_TOKENS_CHECKED) return `Limit reached: ${MAX_TOKENS_CHECKED} tokens per question.`;
    this.emit({ type: "step", bot: "scout", mood: "reading", text: `Reading ${short(address)} on CoinGecko: price, pools, holders, authorities…` });
    const { meta, facts: raw } = await tokenFacts(address, this.signal);
    const facts = this.ledger.add(address, meta.symbol, raw);
    const { level, flags } = tokenFlags(facts);
    const card: TokenCard = { address, symbol: meta.symbol, name: meta.name, image: meta.image, priceUsd: num(facts.find((f) => f.key === "price_usd")?.value), level, flags, page: pages.token(address) };
    this.tokens.set(address, { meta, card });
    this.emit({ type: "facts", facts });
    this.emit({ type: "token", card });
    return this.describe(address);
  }

  async history(address: string): Promise<string> {
    const t = this.tokens.get(address);
    if (!t) return "Check the token first (check_token).";
    if (!t.meta.topPool) return "No pool to read prices from.";
    this.emit({ type: "step", bot: "scout", mood: "computer", text: `Reading 30 days of ${t.meta.symbol} prices…` });
    const facts = this.ledger.add(address, t.meta.symbol, await historyFacts(address, t.meta.topPool, this.signal));
    const { level, flags } = tokenFlags(this.factsOf(address));
    t.card = { ...t.card, level, flags };
    this.emit({ type: "facts", facts });
    this.emit({ type: "token", card: t.card });
    return facts.length ? facts.map(factLine).join("\n") : "Not enough price history.";
  }

  async readWallet(address: string): Promise<string> {
    if (!isAddress(address)) return "That isn't a Solana address.";
    this.emit({ type: "step", bot: "scout", mood: "reading", text: `Reading wallet ${short(address)} on Solana and pricing it with CoinGecko…` });
    const w = await walletFacts(address, this.signal);
    const facts = this.ledger.add(address, "wallet", w.facts);
    this.wallet = { address, totalUsd: w.totalUsd, tokens: w.held.length, checked: [], factIds: facts.map((f) => f.id) };
    this.emit({ type: "facts", facts });
    this.emit({ type: "wallet", card: this.wallet });
    const rows = w.held.slice(0, 12).map((h) => `${h.symbol} (${h.mint}): ${h.valueUsd === null ? "not valued, little or no liquidity" : fmtFact({ value: h.valueUsd, unit: "usd" })}`);
    return [...facts.map(factLine), "Holdings, biggest first:", ...rows, `Check the biggest holdings with check_token (max ${MAX_TOKENS_CHECKED}). Skip SOL (${WSOL}) and USDC/USDT unless asked.`].join("\n");
  }

  async find(query: string): Promise<string> {
    this.emit({ type: "step", bot: "scout", mood: "thinking", text: `Looking up "${query}" on CoinGecko…` });
    const r = await cg(paths.search(query), this.signal);
    // Copycats reuse famous names and can fake a pool's liquidity, but not months of real trading:
    // candidates are ranked by 24h volume, with pool count and liquidity shown beside it.
    const seen = new Map<string, { symbol: string; vol: number; liq: number; pools: number }>();
    for (const p of r?.data ?? []) {
      const base = p.relationships?.base_token?.data?.id?.replace(/^solana_/, "");
      if (!base) continue;
      const prev = seen.get(base) ?? { symbol: String(p.attributes?.name ?? "").split("/")[0]?.trim() || "?", vol: 0, liq: 0, pools: 0 };
      prev.vol += num(p.attributes?.volume_usd?.h24) ?? 0;
      prev.liq += num(p.attributes?.reserve_in_usd) ?? 0;
      prev.pools += 1;
      seen.set(base, prev);
    }
    const list = [...seen].sort((a, b) => b[1].vol - a[1].vol).slice(0, 6);
    if (!list.length) return `Nothing on Solana matches "${query}".`;
    const usd = (v: number) => fmtFact({ value: v, unit: "usd" });
    return (
      list.map(([addr, v]) => `${v.symbol} · ${addr} · 24h volume ${usd(v.vol)} · ${v.pools} pool${v.pools > 1 ? "s" : ""} in these results · liquidity ${usd(v.liq)}`).join("\n") +
      "\nRanked by real trading. Copycats reuse famous names and can fake liquidity: prefer the one with by far the most volume and pools; if it's unclear, check both."
    );
  }

  describe(address: string): string {
    const t = this.tokens.get(address)!;
    const lines = this.factsOf(address).map(factLine);
    const flags = t.card.flags.map((f) => `${f.level.toUpperCase()}: ${f.text} ${f.factIds.map((i) => `[${i}]`).join("")}`);
    return [`${t.meta.name} (${t.meta.symbol}) · ${address} · risk ${t.card.level.toUpperCase()}`, ...lines, "Flags (worked out by code):", ...flags].join("\n");
  }
}

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

const TOOLS: Anthropic.Tool[] = [
  {
    name: "find_token",
    description: "Find Solana tokens by ticker or name (e.g. BONK, jup, dogwifhat). Returns candidate mint addresses with their pool liquidity.",
    strict: true,
    input_schema: { type: "object", properties: { query: { type: "string", description: "Ticker or name" } }, required: ["query"], additionalProperties: false },
  },
  {
    name: "check_token",
    description: "Read one Solana token from CoinGecko: price, market cap, volume, liquidity, holders, top-10 share, mint/freeze authority, honeypot flag, creator share, pools and their age. Returns facts with ids like [F3] and risk flags.",
    strict: true,
    input_schema: { type: "object", properties: { address: { type: "string", description: "Token mint address" } }, required: ["address"], additionalProperties: false },
  },
  {
    name: "price_history",
    description: "Daily prices of a token already checked: change over 7 and 30 days and the deepest fall from a high. Use it when the trend matters to the question.",
    strict: true,
    input_schema: { type: "object", properties: { address: { type: "string" } }, required: ["address"], additionalProperties: false },
  },
  {
    name: "read_wallet",
    description: "Read what a Solana wallet holds (read only) and price it with CoinGecko. Then check its biggest holdings with check_token.",
    strict: true,
    input_schema: { type: "object", properties: { address: { type: "string", description: "Wallet address" } }, required: ["address"], additionalProperties: false },
  },
];

const SCOUT_SYSTEM = `You are Sherlock, the researcher on an oovi team that checks Solana tokens and wallets for risk.
Your job is to gather the data, not to write the answer: Atlas writes it and Proof checks it.
- A Solana address in the question is either a token or a wallet; you'll be told which.
- A ticker or name: use find_token, then check the one with by far the most liquidity. If two are close, check both.
- A wallet: read_wallet, then check_token on its biggest holdings (skip SOL, USDC and USDT unless asked), at most ${MAX_TOKENS_CHECKED}.
- Use price_history when the question is about the trend, a fall, or whether to buy.
- Never guess an address. Stop when you have what the question needs.
End with 2-4 short notes for Atlas: what you checked and anything odd you noticed, citing fact ids like [F3].`;

const MemoSchema = z.object({
  summary: z.string().describe("One or two sentences answering the question, with fact ids like [F3]."),
  findings: z.array(z.string()).describe("3 to 6 findings, most important first. Each cites the facts it uses, like [F3][F7]."),
  watch: z.string().describe("One thing to keep an eye on, with fact ids."),
});

const OOVI_SYSTEM = `You are Atlas, the team leader on an oovi team. Sherlock has gathered facts from CoinGecko; you write the answer.
Rules:
- Use only the facts listed. Every sentence that states a number or a yes/no fact cites it, like [F3]. Two facts: [F3][F7].
- Write numbers the way the fact shows them, or rounded (40.6% may become 41%; $1.42M may become $1.4M). Never compute new numbers (no sums, ratios or differences): if you need one, it isn't in the facts, so leave it out.
- The risk level and flags were worked out by code. Explain them; don't change them.
- Plain words, short sentences, no hype, no advice to buy or sell. Say what the data shows and what it can't show.
- Answer in the language of the question (English, French, Arabic or Algerian Darija), keeping the [F#] marks.`;

const ProofSchema = z.object({
  lines: z.array(z.object({ n: z.number().int(), supported: z.boolean(), why: z.string() })),
});

const NOVA_SYSTEM = `You are Proof, the checker on an oovi team. For each numbered line, decide if the facts it cites support what it says.
Not supported: it says the opposite of a fact (e.g. "can mint" when the fact says no), it claims something no cited fact shows, or it gives advice to buy or sell.
Supported: it restates or fairly explains the cited facts, including rounding. Numbers were already checked by code; judge meaning only.
"why" is one short sentence, only needed when not supported.`;

export async function runDesk(question: string, emit: Emit, signal?: AbortSignal): Promise<Report> {
  const started = Date.now();
  const client = STANDIN ? (standin() as unknown as Anthropic) : new Anthropic();
  const run = new Run(emit, signal);

  // ---- Atlas hands the job to Sherlock ----
  emit({ type: "step", bot: "oovi", mood: "thinking", text: "Reading your question and handing the research to Sherlock." });
  const hints: string[] = [];
  for (const a of new Set(question.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/g) ?? [])) {
    const kind = await addressKind(a, signal).catch(() => "wallet" as const);
    hints.push(`${a} is a ${kind === "mint" ? "token (mint)" : "wallet"}.`);
  }

  // ---- Sherlock: agent loop with tools ----
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: `Question: ${question}${hints.length ? `\n\n${hints.join("\n")}` : ""}` }];
  let notes = "";
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const res = await client.messages.create({ model: MODEL, max_tokens: 16000, system: SCOUT_SYSTEM, tools: TOOLS, messages }, { signal });
    if (res.stop_reason === "refusal") throw new Error("Sherlock declined this question.");
    messages.push({ role: "assistant", content: res.content });
    const uses = res.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    notes = res.content.filter((b): b is Anthropic.TextBlock => b.type === "text").map((b) => b.text).join("\n").trim() || notes;
    if (!uses.length || res.stop_reason !== "tool_use") break;
    const results = await Promise.all(
      uses.map(async (u): Promise<Anthropic.ToolResultBlockParam> => {
        const input = u.input as Record<string, string>;
        try {
          const out =
            u.name === "find_token" ? await run.find(String(input.query ?? "")) :
            u.name === "check_token" ? await run.checkToken(String(input.address ?? "").trim()) :
            u.name === "price_history" ? await run.history(String(input.address ?? "").trim()) :
            u.name === "read_wallet" ? await run.readWallet(String(input.address ?? "").trim()) :
            "Unknown tool.";
          return { type: "tool_result", tool_use_id: u.id, content: out };
        } catch (err) {
          const msg = err instanceof CoinGeckoError || err instanceof Error ? err.message : "failed";
          return { type: "tool_result", tool_use_id: u.id, content: msg, is_error: true };
        }
      }),
    );
    messages.push({ role: "user", content: results });
  }
  if (run.wallet) run.wallet.checked = [...run.tokens.keys()];
  if (!run.tokens.size && !run.wallet) {
    throw new Error(notes || "Sherlock couldn't find a Solana token or wallet in the question. Try a ticker (BONK) or an address.");
  }
  emit({ type: "step", bot: "scout", mood: "happy", text: `Done: ${run.ledger.all.size} facts from CoinGecko${run.wallet ? " and Solana" : ""}.` });

  // ---- Atlas writes ----
  emit({ type: "step", bot: "oovi", mood: "working", text: "Writing the answer from Sherlock's facts only." });
  const factsText = [...run.ledger.all.values()].map(factLine).join("\n");
  const cardsText = [...run.tokens.values()].map(({ card }) => `${card.symbol}: risk ${card.level.toUpperCase()}\n${card.flags.map((f) => `  ${f.level}: ${f.text} ${f.factIds.map((i) => `[${i}]`).join("")}`).join("\n")}`).join("\n");
  const brief = `Question: ${question}\n\nFacts:\n${factsText}\n\nRisk (worked out by code):\n${cardsText || "n/a"}\n\nSherlock's notes:\n${notes || "none"}`;
  const written = await client.messages.parse({ model: MODEL, max_tokens: 16000, system: OOVI_SYSTEM, messages: [{ role: "user", content: brief }], output_config: { format: zodOutputFormat(MemoSchema) } }, { signal });
  const memo = written.parsed_output;
  if (!memo) throw new Error("Atlas's answer came back empty.");

  // ---- Proof checks ----
  emit({ type: "step", bot: "nova", mood: "reading", text: "Checking every number against the fact it cites…" });
  const lines: MemoLine[] = [memo.summary, ...memo.findings, memo.watch].map((text) => ({ text, factIds: citations(text) }));
  const check: CheckSummary = { numbers: 0, matched: 0, refetched: 0, stillTrue: 0, sentBack: 0, removed: 0 };
  const code = lines.map((l) => checkLine(l, run.ledger.all));
  check.numbers = code.reduce((s, c) => s + c.numbers, 0);
  check.matched = code.reduce((s, c) => s + c.matched, 0);

  emit({ type: "step", bot: "nova", mood: "thinking", text: `${check.matched} of ${check.numbers} numbers match their source. Now checking what each line claims…` });
  const numbered = lines.map((l, n) => `${n}. ${l.text}\n   cites: ${l.factIds.map((id) => { const f = run.ledger.all.get(id); return f ? factLine(f) : `[${id}] missing`; }).join(" | ") || "nothing"}`).join("\n");
  const meaning = await client.messages
    .parse({ model: MODEL, max_tokens: 8000, system: NOVA_SYSTEM, messages: [{ role: "user", content: numbered }], output_config: { format: zodOutputFormat(ProofSchema) } }, { signal })
    .then((r) => r.parsed_output?.lines ?? [])
    .catch(() => []);

  const problems = lines.map((_, n) => [...code[n].problems, ...meaning.filter((m) => m.n === n && !m.supported).map((m) => m.why || "not supported by its facts")]);
  const bad = problems.map((p, n) => (p.length ? n : -1)).filter((n) => n >= 0);
  const status: Finding["status"][] = lines.map(() => "ok");
  const removed: Removed[] = [];

  if (bad.length) {
    check.sentBack = bad.length;
    emit({ type: "step", bot: "nova", mood: "asking", text: `Sending ${bad.length} line${bad.length > 1 ? "s" : ""} back to Atlas: ${problems[bad[0]][0]}.` });
    emit({ type: "step", bot: "oovi", mood: "working", text: "Fixing what Proof sent back." });
    const ask = bad.map((n) => `${n}. ${lines[n].text}\n   problem: ${problems[n].join("; ")}`).join("\n");
    const Fix = z.object({ lines: z.array(z.object({ n: z.number().int(), text: z.string().describe("The fixed line with [F#] marks, or an empty string to drop it.") })) });
    const fixed = await client.messages
      .parse({ model: MODEL, max_tokens: 8000, system: OOVI_SYSTEM, messages: [{ role: "user", content: `${brief}\n\nProof found problems in these lines. Rewrite each so it is true to its facts, or return an empty text to drop it:\n${ask}` }], output_config: { format: zodOutputFormat(Fix) } }, { signal })
      .then((r) => r.parsed_output?.lines ?? [])
      .catch(() => []);
    for (const n of bad) {
      const f = fixed.find((x) => x.n === n);
      const candidate: MemoLine | null = f && f.text.trim() ? { text: f.text.trim(), factIds: citations(f.text) } : null;
      const recheck = candidate ? checkLine(candidate, run.ledger.all) : null;
      if (candidate && recheck?.ok) {
        lines[n] = candidate;
        status[n] = "fixed";
      } else {
        removed.push({ text: lines[n].text, reason: (recheck?.problems ?? problems[n]).join("; ") });
        lines[n] = { text: "", factIds: [] };
        check.removed++;
      }
    }
  }

  // The counts describe the answer you get, after the send-back.
  const final = lines.filter((l) => l.text).map((l) => checkLine(l, run.ledger.all));
  check.numbers = final.reduce((s, c) => s + c.numbers, 0);
  check.matched = final.reduce((s, c) => s + c.matched, 0);

  // ---- Proof fetches the cited facts again ----
  const cited = new Set(lines.flatMap((l) => l.factIds));
  const citedFacts = [...cited].map((id) => run.ledger.all.get(id)).filter((f): f is Fact => !!f);
  emit({ type: "step", bot: "nova", mood: "computer", text: `Fetching the ${citedFacts.length} cited facts again from CoinGecko to make sure they still hold…` });
  const fresh = new Map<string, Map<string, number | string>>();
  for (const token of new Set(citedFacts.map((f) => f.token))) {
    const values = new Map<string, number | string>();
    try {
      if (run.tokens.has(token)) {
        for (const r of (await tokenFacts(token, signal)).facts) values.set(r.key, r.value);
        const pool = run.tokens.get(token)!.meta.topPool;
        if (pool && citedFacts.some((f) => f.token === token && f.source.api.includes("/ohlcv/"))) for (const r of await historyFacts(token, pool, signal)) values.set(r.key, r.value);
      } else if (run.wallet?.address === token) {
        for (const r of (await walletFacts(token, signal)).facts) values.set(r.key, r.value);
      }
    } catch {
      // a failed second fetch counts as not confirmed
    }
    fresh.set(token, values);
  }
  for (const f of citedFacts) {
    check.refetched++;
    if (stillTrue(f, fresh.get(f.token)?.get(f.key))) check.stillTrue++;
  }
  emit({ type: "step", bot: "nova", mood: "happy", text: `Checked: ${check.matched} of ${check.numbers} numbers matched, ${check.stillTrue} of ${check.refetched} facts still hold on a second fetch${check.removed ? `, ${check.removed} line${check.removed > 1 ? "s" : ""} removed` : ""}.` });

  const out = lines.map((l, n) => ({ ...l, status: status[n] }));
  const [summary, ...rest] = out;
  const watch = rest.pop()!;
  return {
    question,
    wallet: run.wallet,
    tokens: [...run.tokens.values()].map((t) => t.card),
    summary: summary.text || fallbackSummary([...run.tokens.values()].map((t) => t.card)),
    findings: rest.filter((l) => l.text).map((l) => ({ text: l.text, factIds: l.factIds, status: l.status })),
    watch: watch.text,
    removed,
    check,
    facts: Object.fromEntries(run.ledger.all),
    dataMode: dataMode(),
    model: MODEL,
    ms: Date.now() - started,
  };
}

/** If Proof removed the summary, a plain one written by code from the flags (always true to the facts). */
function fallbackSummary(cards: TokenCard[]): string {
  const levels = { high: "high", medium: "medium", low: "low", unknown: "unknown" } as const;
  return cards
    .map((c) => {
      const top = c.flags.find((f) => f.level === "red") ?? c.flags.find((f) => f.level === "amber") ?? c.flags[0];
      return `${c.symbol} comes out at ${levels[c.level]} risk${top ? `: ${top.text.replace(/\.$/, "")} ${top.factIds.map((i) => `[${i}]`).join("")}`.trimEnd() + "." : "."}`;
    })
    .join(" ");
}
