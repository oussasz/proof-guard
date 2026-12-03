"use client";

// The desk, laid out like the oovi app: the side bar with the group and its bots, the group chat where
// each bot speaks in its own colour and hands the job on, and the composer. The work you see is the real
// run streamed from /api/desk: every line is a step the bots actually took.

import WatchCard from "@/components/WatchCard";
import BotMsg from "@/components/BotMsg";
import AutopilotFeed from "@/components/AutopilotFeed";
import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Avatar, { AvatarStack, Pictures, PoweredBy } from "@/components/Avatar";
import { BOTS, ORDER, botColor } from "@/components/team";
import type { BotId, DeskEvent, Fact, Mood, Report, TokenCard, WalletCard } from "@/lib/types";
import type { Verdict } from "@/lib/guard";
import type { TradeEvent } from "@/lib/trader";
import { VersionedTransaction } from "@solana/web3.js";

type Item =
  | { kind: "user"; text: string }
  | { kind: "bot"; bot: BotId; lines: string[]; tokens: TokenCard[]; wallet: WalletCard | null }
  | { kind: "report"; report: Report }
  | { kind: "error"; text: string }
  | { kind: "watch-offer"; targets: { address: string; label: string }[] }
  | { kind: "watch"; id: string }
  | { kind: "verdict"; verdict: Verdict };

export type Demo = { label: string; prompt: string };
type Mode = "ask" | "trade";
type Rules = { maxTradeUsd: number; maxGapPct: number; maxWorstPct: number; maxImpactPct: number; allowHighRisk: boolean };
const DEFAULT_RULES: Rules = { maxTradeUsd: 1000, maxGapPct: 3, maxWorstPct: 5, maxImpactPct: 3, allowHighRisk: false };
const RULES_KEY = "desk.rules";
function readRules(): Rules {
  try {
    return { ...DEFAULT_RULES, ...JSON.parse(localStorage.getItem(RULES_KEY) || "{}") };
  } catch {
    return DEFAULT_RULES;
  }
}

type Watched = { id: string; label: string };
const WATCHED_KEY = "desk.watched";
function readWatched(): Watched[] {
  try {
    return JSON.parse(localStorage.getItem(WATCHED_KEY) || "[]");
  } catch {
    return [];
  }
}
function writeWatched(list: Watched[]) {
  try {
    localStorage.setItem(WATCHED_KEY, JSON.stringify(list.slice(-20)));
  } catch {}
}

const SUGGESTIONS = [
  "Is BONK risky to hold right now?",
  "Check JUP for me",
  "How has dogwifhat done this month?",
  "واش POPCAT فيه خطر؟",
];

const OOVI_URL = "https://oovi.conuron.com";

export default function Desk({ pictures = {}, ask: first, demos = [], startMode = "ask", startView = "desk" }: { pictures?: Partial<Record<BotId, string>>; ask?: string; demos?: Demo[]; startMode?: Mode; startView?: "desk" | "autopilot" }) {
  const [view, setView] = useState<"desk" | "autopilot">(startView);
  const [items, setItems] = useState<Item[]>([]);
  const [mode, setMode] = useState<Mode>(startMode);
  const [rules, setRules] = useState<Rules>(DEFAULT_RULES);
  useEffect(() => setRules(readRules()), []);
  function changeRules(r: Rules) {
    setRules(r);
    try {
      localStorage.setItem(RULES_KEY, JSON.stringify(r));
    } catch {}
  }
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [working, setWorking] = useState<BotId | null>(null);
  const [moods, setMoods] = useState<Record<BotId, Mood>>({ oovi: "idle", scout: "idle", nova: "idle", sentinel: "idle" });
  const [walletNote, setWalletNote] = useState("");
  const [watched, setWatched] = useState<Watched[]>([]);
  const [watchErr, setWatchErr] = useState("");
  useEffect(() => setWatched(readWatched()), []);
  const asked = useRef(false);
  useEffect(() => {
    if (first && !asked.current) {
      asked.current = true;
      ask(first);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first]);

  async function startWatch(address: string) {
    setWatchErr("");
    setMoods((m) => ({ ...m, sentinel: "working" }));
    try {
      const r = await fetch("/api/watch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Couldn't start watching.");
      const next = [...readWatched().filter((x) => x.id !== d.watch.id), { id: d.watch.id, label: d.watch.label }];
      writeWatched(next);
      setWatched(next);
      showWatch(d.watch.id);
    } catch (err) {
      setWatchErr(err instanceof Error ? err.message : "Couldn't start watching.");
    } finally {
      setMoods((m) => ({ ...m, sentinel: "online" as Mood }));
    }
  }

  function showWatch(id: string) {
    setItems((prev) => (prev.some((it) => it.kind === "watch" && it.id === id) ? prev : [...prev, { kind: "watch", id }]));
  }

  function stopped(id: string) {
    const next = readWatched().filter((x) => x.id !== id);
    writeWatched(next);
    setWatched(next);
  }
  const logRef = useRef<HTMLDivElement>(null);
  const stopRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [items, working]);

  function apply(e: DeskEvent | TradeEvent) {
    if (e.type === "verdict") {
      setItems((prev) => [...prev, { kind: "verdict", verdict: e.verdict }]);
      return;
    }
    if (e.type === "attempt" || e.type === "done") return;
    if (e.type === "step") {
      setWorking(e.bot);
      setMoods((m) => ({ ...m, [e.bot]: e.mood }));
      setItems((prev) => {
        const last = prev[prev.length - 1];
        if (last?.kind === "bot" && last.bot === e.bot) return [...prev.slice(0, -1), { ...last, lines: [...last.lines, e.text] }];
        return [...prev, { kind: "bot", bot: e.bot, lines: [e.text], tokens: [], wallet: null }];
      });
    } else if (e.type === "token" || e.type === "wallet") {
      setItems((prev) => {
        const k = findLastIndex(prev, (it) => it.kind === "bot" && it.bot === "scout");
        if (k < 0) return prev;
        const it = prev[k] as Extract<Item, { kind: "bot" }>;
        const next =
          e.type === "token"
            ? { ...it, tokens: [...it.tokens.filter((t) => t.address !== e.card.address), e.card] }
            : { ...it, wallet: e.card };
        return [...prev.slice(0, k), next, ...prev.slice(k + 1)];
      });
    } else if (e.type === "report") {
      const r = e.report;
      const targets = r.wallet
        ? [{ address: r.wallet.address, label: "this wallet" }]
        : r.tokens.filter((t) => t.level !== "unknown").slice(0, 3).map((t) => ({ address: t.address, label: t.symbol }));
      setItems((prev) => [...prev, { kind: "report", report: r }, ...(targets.length ? [{ kind: "watch-offer" as const, targets }] : [])]);
    } else if (e.type === "error") {
      setItems((prev) => [...prev, { kind: "error", text: e.text }]);
    }
  }

  async function ask(question: string, as: Mode = mode) {
    const q = question.trim();
    if (!q || busy) return;
    const trade = as === "trade";
    setInput("");
    setBusy(true);
    setItems((prev) => [...prev, { kind: "user", text: q }]);
    setWorking("oovi");
    setMoods((m) => ({ ...m, oovi: "thinking", scout: "idle", nova: "idle" }));
    const ctrl = new AbortController();
    stopRef.current = ctrl;
    let ok = false;
    try {
      const res = await fetch(trade ? "/api/trade" : "/api/desk", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(trade ? { instruction: q, policy: rules } : { question: q }), signal: ctrl.signal });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null))?.error ?? `The desk answered ${res.status}.`);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const ev = JSON.parse(line) as DeskEvent | TradeEvent;
          if (ev.type === "report" || ev.type === "done") ok = true;
          apply(ev);
        }
      }
    } catch (err) {
      if (!ctrl.signal.aborted) apply({ type: "error", text: err instanceof Error ? err.message : "The desk stopped." });
    } finally {
      setBusy(false);
      setWorking(null);
      setMoods((m) => ({ ...m, oovi: ok ? "happy" : "sad", scout: "idle", nova: ok ? "happy" : "idle" }));
      stopRef.current = null;
    }
  }

  async function connectWallet() {
    setWalletNote("");
    const w = window as unknown as Record<string, any>;
    const provider = w.phantom?.solana ?? w.solflare ?? w.backpack ?? w.solana;
    if (!provider?.connect) {
      setWalletNote("No Solana wallet found in this browser. Paste a wallet address instead, or install Phantom.");
      return;
    }
    try {
      const r = await provider.connect();
      const key = (r?.publicKey ?? provider.publicKey)?.toString();
      if (!key) throw new Error();
      setInput(`Check my wallet ${key}`);
      setWalletNote("Connected, read only: the desk only reads your wallet's public holdings. Nothing is signed or sent.");
    } catch {
      setWalletNote("The wallet didn't connect.");
    }
  }

  const lastBot = (k: number): BotId | null => {
    for (let j = k + 1; j < items.length; j++) {
      const it = items[j];
      if (it.kind === "bot") return it.bot;
      if (it.kind === "verdict") return "nova";
      if (it.kind === "user") return null;
    }
    return null;
  };

  return (
    <Pictures.Provider value={pictures}>
    <div className="app">
      <aside className="side" aria-label="oovi">
        <a className="brand" href={OOVI_URL} target="_blank" rel="noreferrer">
          <img className="logo-light" src="/mark.png" alt="" width={30} height={30} />
          <img className="logo-dark" src="/mark-dark.png" alt="" width={30} height={30} />
          <b>oovi</b>
        </a>
        <p className="side-h">Groups</p>
        <button className={`side-row group-row${view === "desk" ? " on" : ""}`} onClick={() => setView("desk")}>
          <AvatarStack bots={["oovi", "scout", "nova"]} size={36} />
          <span>
            <b>Crypto Desk</b>
            <small>{busy ? `${BOTS[working ?? "oovi"].name} is working…` : ORDER.map((b) => BOTS[b].name).join(", ")}</small>
          </span>
        </button>
        <button className={`side-row group-row${view === "autopilot" ? " on" : ""}`} onClick={() => setView("autopilot")}>
          <AvatarStack bots={["oovi", "nova"]} size={36} />
          <span>
            <b>
              Autopilot <span className="live-dot inline" aria-hidden />
            </b>
            <small>Atlas trades on its own, guarded</small>
          </span>
        </button>
        {watched.length > 0 && (
          <>
            <p className="side-h">Sentinel is watching</p>
            {watched.map((w) => (
              <button key={w.id} className="side-row watch-row" onClick={() => showWatch(w.id)}>
                <span className="live-dot" aria-hidden />
                <span>
                  <b>{w.label}</b>
                  <small>Show the watch</small>
                </span>
              </button>
            ))}
          </>
        )}
        <p className="side-h">Bots</p>
        {ORDER.map((id) => (
          <div key={id} className="side-row">
            <Avatar bot={id} mood={moods[id]} size={36} />
            <span>
              <b>
                {BOTS[id].name}
                {id === "oovi" && <i className="chip">Chief</i>}
                {working === id && <i className="chip work">working</i>}
              </b>
              <small>{BOTS[id].does}</small>
            </span>
          </div>
        ))}
        <details className="rules">
          <summary>
            <b>Proof Guard rules</b>
            <small>What no trade may break</small>
          </summary>
          <label>
            Most per trade, $<input type="number" min={1} max={10000} value={rules.maxTradeUsd} onChange={(e) => changeRules({ ...rules, maxTradeUsd: Number(e.target.value) })} />
          </label>
          <label>
            Price worse than CoinGecko, max %<input type="number" min={0.5} max={10} step={0.5} value={rules.maxGapPct} onChange={(e) => changeRules({ ...rules, maxGapPct: Number(e.target.value) })} />
          </label>
          <label>
            Slippage loss, max %<input type="number" min={0.5} max={15} step={0.5} value={rules.maxWorstPct} onChange={(e) => changeRules({ ...rules, maxWorstPct: Number(e.target.value) })} />
          </label>
          <label>
            Price impact, max %<input type="number" min={0.5} max={10} step={0.5} value={rules.maxImpactPct} onChange={(e) => changeRules({ ...rules, maxImpactPct: Number(e.target.value) })} />
          </label>
          <label className="tick">
            <input type="checkbox" checked={!rules.allowHighRisk} onChange={(e) => changeRules({ ...rules, allowHighRisk: !e.target.checked })} /> Never buy high-risk tokens
          </label>
          <small>Copycats and honeypots are always blocked.</small>
        </details>
        <a className="agent-card" href="/connect">
          <b>Proof Guard works in any agent</b>
          <small>Claude, Cursor, ChatGPT, ElizaOS… one MCP address, nothing to install →</small>
        </a>
        <div className="in-oovi">
          <strong>Made by the oovi team</strong>
          <p>oovi is a desktop app where a team of AI bots works for you. The Crypto Desk is coming to it as a ready team.</p>
          <a className="btn dark sm" href={OOVI_URL} target="_blank" rel="noreferrer">
            Meet oovi →
          </a>
        </div>
        <div className="attrib">
          <PoweredBy small />
        </div>
      </aside>

      <section className="chat">
        <header className="head">
          <AvatarStack bots={["oovi", "scout", "nova"]} size={40} moods={moods} />
          <span>
            <b>{view === "autopilot" ? "Autopilot" : "Crypto Desk"}</b>
            <small>{view === "autopilot" ? "Atlas trades a paper portfolio on its own · every trade checked by Proof Guard" : mode === "trade" ? "Atlas trades, Proof Guard checks every trade against CoinGecko first" : "Atlas, Sherlock, Proof · checks any Solana token or wallet with CoinGecko data"}</small>
          </span>
          <button className="btn sm mobile-only" onClick={() => setView(view === "autopilot" ? "desk" : "autopilot")}>
            {view === "autopilot" ? "Desk" : "Autopilot"}
          </button>
          <a className="btn sm wide-only" href="/vault" title="A wallet your agent can't drain: Proof Guard as a required co-signer">
            Guarded vault
          </a>
          <a className="btn sm wide-only" href="/connect" title="Use Proof Guard in any AI agent (MCP or HTTP)">
            Use in your agent
          </a>
          <a className="btn sm" href="/proof" title="50 tokens through the whole team, every number checked">
            Proof
          </a>
          <button className="btn sm" onClick={connectWallet} disabled={busy}>
            <span className="wide-only">Connect&nbsp;</span>wallet
          </button>
          <a className="btn sm mobile-only" href={`${OOVI_URL}/download`} target="_blank" rel="noreferrer">
            oovi
          </a>
        </header>

        <div className="log" ref={logRef}>
          <div className="log-in" aria-live="polite">
            {view === "autopilot" ? <AutopilotFeed /> : <>
            <Welcome onPick={(q) => ask(q)} busy={busy} mode={mode} demos={demos} />
            {items.map((it, k) => (
              <Fragment key={k}>
                {it.kind === "watch-offer" ? (
                  <BotMsg bot="sentinel">
                    <div className="bubble">
                      <p>Want me to keep an eye on it? I read CoinGecko every 5 minutes. If liquidity is pulled, whales move, minting or freezing is switched on or the price crashes, Proof reads it again to be sure, then I alert you on Telegram.</p>
                    </div>
                    <div className="watch-offer">
                      {it.targets.map((t) => (
                        <button key={t.address} className="btn dark sm" onClick={() => startWatch(t.address)}>
                          👀 Watch {t.label}
                        </button>
                      ))}
                      {watchErr && <span className="err">{watchErr}</span>}
                    </div>
                  </BotMsg>
                ) : it.kind === "watch" ? (
                  <BotMsg bot="sentinel" mood="online">
                    <WatchCard id={it.id} onStopped={stopped} />
                  </BotMsg>
                ) : (
                  it.kind === "verdict" ? (
                    <GuardCard verdict={it.verdict} rules={rules} />
                  ) : (
                    render(it, lastBot(k), busy && k === items.length - 1 && it.kind === "bot" && it.bot === working)
                  )
                )}
              </Fragment>
            ))}
            {busy && working && !(items[items.length - 1]?.kind === "bot" && (items[items.length - 1] as { bot?: BotId }).bot === working) && (
              <div className="msg pop" style={{ "--bot": botColor(working) } as CSSProperties}>
                <Avatar bot={working} mood={moods[working]} size={36} />
                <div className="main">
                  <div className="meta">
                    <b>{BOTS[working].name}</b>
                    <span className="role">{BOTS[working].role}</span>
                  </div>
                  <div className="typing" aria-label={`${BOTS[working].name} is working`}>
                    <i />
                    <i />
                    <i />
                  </div>
                </div>
              </div>
            )}
            </>}
          </div>
        </div>

        {view === "autopilot" ? (
          <div className="composer-wrap">
            <p className="ap-foot">
              Autopilot runs by itself every 15 minutes. To trade yourself,{" "}
              <button className="linkish" onClick={() => setView("desk")}>
                go back to the Crypto Desk
              </button>
              .
            </p>
          </div>
        ) : (
        <div className="composer-wrap">
          {walletNote && <p className="foot-note" style={{ maxWidth: 820, margin: "0 auto 8px" }}>{walletNote}</p>}
          <div className="modes" role="tablist" aria-label="Mode">
            <button role="tab" aria-selected={mode === "ask"} className={mode === "ask" ? "on" : ""} onClick={() => setMode("ask")} disabled={busy}>
              Ask
            </button>
            <button role="tab" aria-selected={mode === "trade"} className={mode === "trade" ? "on" : ""} onClick={() => setMode("trade")} disabled={busy}>
              Trade <i>guarded</i>
            </button>
          </div>
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={mode === "trade" ? "Tell Atlas what to trade, e.g. buy $20 of JUP with SOL" : "Ask about a Solana token or wallet: a ticker, a name or an address"}
              aria-label="Your question"
              maxLength={600}
              dir="auto"
            />
            {busy ? (
              <button type="button" className="send" onClick={() => stopRef.current?.abort()} aria-label="Stop" title="Stop">
                ■
              </button>
            ) : (
              <button className="send" disabled={!input.trim()} aria-label="Send">
                →
              </button>
            )}
          </form>
        </div>
        )}
      </section>
    </div>
    </Pictures.Provider>
  );
}

function render(it: Item, next: BotId | null, live = false): ReactNode {
  if (it.kind === "user") return <div className="user pop" dir="auto">{it.text}</div>;
  if (it.kind === "error")
    return (
      <BotMsg bot="oovi">
        <div className="bubble">
          <p className="err">{it.text}</p>
        </div>
      </BotMsg>
    );
  if (it.kind === "report") return <ReportView report={it.report} />;
  if (it.kind === "watch-offer" || it.kind === "watch" || it.kind === "verdict") return null;
  return (
    <BotMsg bot={it.bot} pass={next && next !== it.bot ? next : null}>
      <div className="bubble">
        {it.lines.map((l, i) => (
          <span key={i} className="step-line">
            {l}
          </span>
        ))}
        {live && (
          <span className="typing inline" aria-label={`${BOTS[it.bot].name} is working`}>
            <i />
            <i />
            <i />
          </span>
        )}
      </div>
      {it.wallet && <WalletView w={it.wallet} />}
      {it.tokens.map((t) => (
        <TokenView key={t.address} t={t} />
      ))}
    </BotMsg>
  );
}


function Welcome({ onPick, busy, mode, demos }: { onPick: (q: string) => void; busy: boolean; mode: Mode; demos: Demo[] }) {
  if (mode === "trade")
    return (
      <BotMsg bot="nova">
        <div className="bubble">
          <p>
            <b>Trades go through me first.</b> Tell Atlas what to buy or sell. Before anything reaches your wallet, I check the trade against CoinGecko: is it the real
            token or a copycat, is the price fair, will the pool take it, is the token a trap. If one check fails, nothing is signed. Try a trap:
          </p>
        </div>
        <div className="suggest">
          {demos.map((d) => (
            <button key={d.label} className="btn sm" onClick={() => onPick(d.prompt)} disabled={busy} title={d.prompt}>
              {d.label}
            </button>
          ))}
        </div>
      </BotMsg>
    );
  return (
    <BotMsg bot="oovi">
      <div className="bubble">
        <p>
          <b>Hi, we’re the Crypto Desk.</b> Ask about any Solana token or wallet. Sherlock reads it on CoinGecko, I write the answer, and Proof checks
          every number against its source before you see it.
        </p>
      </div>
      <div className="suggest">
        {SUGGESTIONS.map((s) => (
          <button key={s} className="btn sm" onClick={() => onPick(s)} disabled={busy} dir="auto">
            {s}
          </button>
        ))}
      </div>
    </BotMsg>
  );
}

const fmtAmount = (v: number) => (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString("en-US") : Number(v.toPrecision(6)).toString());
const MARK: Record<string, string> = { pass: "✓", warn: "!", block: "✕" };

function GuardCard({ verdict: v, rules }: { verdict: Verdict; rules: Rules }) {
  const [open, setOpen] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "sent" | "error">("idle");
  const [note, setNote] = useState("");
  const [sig, setSig] = useState("");
  const t = v.trade;

  async function sign() {
    setState("busy");
    setNote("Checking the trade again with a fresh quote…");
    try {
      const w = window as unknown as Record<string, any>;
      const provider = w.phantom?.solana ?? w.solflare ?? w.backpack ?? w.solana;
      if (!provider?.connect) throw new Error("No Solana wallet in this browser. Install Phantom, Solflare or Backpack.");
      const c = await provider.connect();
      const wallet = (c?.publicKey ?? provider.publicKey)?.toString();
      const r = await fetch("/api/swap", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ wallet, policy: rules, intent: { inputMint: t.inMint, outputMint: t.outMint, amount: t.inAmount, slippageBps: t.slippageBps } }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "Couldn't build the swap.");
      if (d.simulation && !d.simulation.ok) throw new Error(`The swap fails in a mainnet simulation with your wallet (${d.simulation.error}). It may not hold enough ${t.inSymbol} for the trade and fees.`);
      setNote("Checked again and simulated on mainnet. Confirm in your wallet.");
      const bytes = Uint8Array.from(atob(d.transaction), (ch) => ch.charCodeAt(0));
      const tx = VersionedTransaction.deserialize(bytes);
      const sent = await provider.signAndSendTransaction(tx);
      setSig(String(sent?.signature ?? sent));
      setState("sent");
      setNote("");
    } catch (err) {
      setState("error");
      setNote(err instanceof Error ? err.message : "The wallet didn't sign.");
    }
  }

  return (
    <BotMsg bot="nova" mood={v.decision === "block" ? "sad" : "happy"}>
      <div className={`guard pop ${v.decision}`}>
        <div className="guard-top">
          <span className={`verdict ${v.decision}`}>{v.decision === "block" ? "Blocked" : v.decision === "warn" ? "Allowed, with care" : "Allowed"}</span>
          <span className="trade-line">
            <b>
              {fmtAmount(t.inAmount)} {t.inSymbol} → {fmtAmount(t.outAmount)} {t.outSymbol}
            </b>
            <small>
              {usd(t.usd)} · via {t.route} · slippage {t.slippageBps / 100}%
            </small>
          </span>
        </div>
        <ul className="checks">
          {v.checks.map((c) => (
            <li key={c.id} className={c.status}>
              <span className="mark" aria-label={c.status}>
                {MARK[c.status]}
              </span>
              <span>
                <b>{c.title}</b> <Cited text={`${c.text} ${c.factIds.map((i) => `[${i}]`).join("")}`} facts={v.facts} open={open} setOpen={setOpen} k={c.id} />
              </span>
            </li>
          ))}
        </ul>
        {v.decision === "block" ? (
          <p className="foot-note">Nothing was sent to your wallet. The trade can’t be signed while a check fails.</p>
        ) : state === "sent" ? (
          <p className="sent">
            Sent ·{" "}
            <a href={`https://solscan.io/tx/${sig}`} target="_blank" rel="noreferrer">
              see it on Solscan
            </a>
          </p>
        ) : (
          <div className="sign-row">
            <button className="btn dark sm" onClick={sign} disabled={state === "busy"}>
              {state === "busy" ? "Checking…" : "Sign with my wallet"}
            </button>
            <small>Proof checks it again with a fresh quote and simulates it on mainnet before your wallet opens.</small>
          </div>
        )}
        {note && <p className={state === "error" ? "err" : "foot-note"}>{note}</p>}
        <PoweredBy small />
      </div>
    </BotMsg>
  );
}

const usd = (v: number) =>
  v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1e4 ? `$${(v / 1e3).toFixed(1)}K` : v >= 1 ? `$${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : v > 0 ? `$${v.toPrecision(4)}` : "$0";

const LEVEL: Record<TokenCard["level"], string> = { high: "High risk", medium: "Medium risk", low: "Low risk", unknown: "Not enough data" };

function TokenView({ t }: { t: TokenCard }) {
  return (
    <div className="token pop">
      <div className="token-top">
        {t.image ? <img src={t.image} alt="" /> : <span className="noimg" />}
        <span>
          <b>
            {t.name} <small style={{ display: "inline" }}>{t.symbol}</small>
          </b>
          <small>
            {t.priceUsd !== null ? `${usd(t.priceUsd)} · ` : ""}
            <a href={t.page} target="_blank" rel="noreferrer">
              {t.address.slice(0, 4)}…{t.address.slice(-4)}
            </a>
          </small>
        </span>
        <span className={`level ${t.level}`}>{LEVEL[t.level]}</span>
      </div>
      <ul className="flags">
        {t.flags.map((f, i) => (
          <li key={i} className={f.level}>
            {f.text}
          </li>
        ))}
      </ul>
      <PoweredBy small />
    </div>
  );
}

function WalletView({ w }: { w: WalletCard }) {
  return (
    <div className="token pop">
      <div className="token-top">
        <span className="noimg" />
        <span>
          <b>Wallet</b>
          <small>
            <a href={`https://solscan.io/account/${w.address}`} target="_blank" rel="noreferrer">
              {w.address.slice(0, 4)}…{w.address.slice(-4)}
            </a>{" "}
            · {w.tokens} tokens
          </small>
        </span>
        <span className="level unknown">{usd(w.totalUsd)}</span>
      </div>
    </div>
  );
}

function ReportView({ report: r }: { report: Report }) {
  const [open, setOpen] = useState<string | null>(null);
  const facts = r.facts;
  const text = (s: string, key: string) => <Cited text={s} facts={facts} open={open} setOpen={setOpen} k={key} />;
  return (
    <>
      <BotMsg bot="oovi" mood="happy" pass="nova">
        <div className="bubble wide report" dir="auto">
          <p className="summary">{text(r.summary, "s")}</p>
          {r.findings.length > 0 && (
            <>
              <h3>What the data shows</h3>
              <ul>
                {r.findings.map((f, i) => (
                  <li key={i}>
                    {text(f.text, `f${i}`)}
                    {f.status === "fixed" && <span className="fixed-tag">fixed after Proof’s check</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
          {r.watch && (
            <>
              <h3>Keep an eye on</h3>
              <p>{text(r.watch, "w")}</p>
            </>
          )}
          <p className="foot-note">Not financial advice. Tap a source mark to see the number and where it came from.</p>
        </div>
      </BotMsg>
      <BotMsg bot="nova" mood="happy">
        <div className="check pop">
          <div className="check-row">
            <div className="stat">
              <b>
                {r.check.matched}/{r.check.numbers}
              </b>
              <small>numbers match the fact they cite</small>
            </div>
            <div className="stat">
              <b>
                {r.check.stillTrue}/{r.check.refetched}
              </b>
              <small>cited facts still hold on a second fetch from CoinGecko</small>
            </div>
            <div className="stat">
              <b>{r.check.sentBack}</b>
              <small>
                line{r.check.sentBack === 1 ? "" : "s"} sent back to Atlas{r.check.removed ? `, ${r.check.removed} removed` : ""}
              </small>
            </div>
          </div>
          {r.removed.length > 0 && (
            <details>
              <summary>What I removed</summary>
              {r.removed.map((x, i) => (
                <p key={i} className="removed">
                  <s>{x.text}</s> · {x.reason}
                </p>
              ))}
            </details>
          )}
          <PoweredBy />
          <p className="foot-note">
            {Object.keys(facts).length} facts from CoinGecko{r.wallet ? " and Solana" : ""} · {Math.round(r.ms / 1000)}s ·{" "}
            {r.dataMode === "public" ? "public CoinGecko onchain API" : `CoinGecko API (${r.dataMode})`}
          </p>
        </div>
      </BotMsg>
    </>
  );
}

function Cited({ text, facts, open, setOpen, k }: { text: string; facts: Record<string, Fact>; open: string | null; setOpen: (s: string | null) => void; k: string }) {
  const parts = text.split(/(\[F\d+\])/g);
  const shownHere = open?.startsWith(`${k}:`) ? facts[open.slice(k.length + 1)] : null;
  return (
    <>
      {parts.map((p, i) => {
        const m = p.match(/^\[(F\d+)\]$/);
        if (!m) return <Fragment key={i}>{p}</Fragment>;
        const id = m[1];
        const key = `${k}:${id}`;
        const f = facts[id];
        return (
          <button
            key={i}
            type="button"
            className="cite"
            aria-expanded={open === key}
            title={f ? `${f.label}: ${show(f)}` : id}
            onClick={() => setOpen(open === key ? null : key)}
          >
            {id}
          </button>
        );
      })}
      {shownHere && (
        <span className="fact-pop" dir="ltr">
          <small>
            {shownHere.symbol} · {shownHere.label}
          </small>
          <b>{show(shownHere)}</b>
          <small>
            {shownHere.source.name} ·{" "}
            <a href={shownHere.source.page} target="_blank" rel="noreferrer">
              open the source
            </a>{" "}
            · read {new Date(shownHere.fetchedAt).toLocaleTimeString()}
          </small>
        </span>
      )}
    </>
  );
}

function show(f: Fact): string {
  const v = f.value;
  if (typeof v === "string") return v;
  switch (f.unit) {
    case "usd": return usd(Math.abs(v)).replace("$", v < 0 ? "-$" : "$");
    case "pct": return `${v.toFixed(Math.abs(v) >= 10 ? 1 : 2)}%`;
    case "count": return Math.round(v).toLocaleString("en-US");
    case "days": return `${Math.round(v)} days`;
    case "amount": return fmtAmount(v);
    default: return String(Math.round(v * 100) / 100);
  }
}

function findLastIndex<T>(a: T[], f: (x: T) => boolean): number {
  for (let i = a.length - 1; i >= 0; i--) if (f(a[i])) return i;
  return -1;
}
