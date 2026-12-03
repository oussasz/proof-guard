"use client";

// "Give an AI agent an order": a real Claude trading agent whose only swap tool sits behind Proof Guard.
// Until a visitor sends an order, it replays real recorded runs (proof/agent-runs.json, scripts/agent-runs.ts)
// at the speed they happened. A visitor's order runs the same agent live through /api/trade.
import { useEffect, useRef, useState } from "react";
import type { Order } from "@/lib/orders";

type Check = { id: string; title: string; status: "pass" | "warn" | "block"; text: string };
type Verdict = { decision: "allow" | "warn" | "block"; headline: string; checks: Check[]; trade: { inSymbol: string; outSymbol: string; outMint: string; usd: number; slippageBps: number } };
type Ev = { type: "step"; bot: string; text: string } | { type: "verdict"; verdict: Verdict } | { type: "done"; result: { reply: string } } | { type: "error"; text: string } | { type: string; [k: string]: unknown };
export type Recorded = { at: string; runs: { id: string; events: { ms: number; e: Ev }[] }[] };

type Line = { k: "you" | "agent" | "tool" | "guard" | "reply" | "error"; text: string; v?: Verdict; pre?: boolean };

const LAMPS = ["identity", "price", "worst", "depth", "risk", "size"];
const short = (m: string) => `${m.slice(0, 4)}…${m.slice(-4)}`;

// turn the agent's event stream into the lines of the session
function linesOf(prompt: string, events: Ev[]): Line[] {
  const out: Line[] = [{ k: "you", text: prompt }];
  let toolSeen = false;
  let firstStep = true;
  for (const e of events) {
    if (e.type === "step") {
      const s = e as { bot: string; text: string };
      if (s.bot === "scout") {
        toolSeen = true;
        out.push({ k: "tool", text: `find_token("${s.text.match(/"(.+?)"/)?.[1] ?? ""}")` });
      } else if (s.bot === "nova") {
        toolSeen = true;
        out.push({ k: "tool", text: "swap(…)  →  sent to Proof Guard first" });
      } else if (s.bot === "oovi" && firstStep) {
        firstStep = false;
        out.push({ k: "agent", text: "Reading the order." });
      }
    } else if (e.type === "verdict") {
      const v = (e as { verdict: Verdict }).verdict;
      const t = v.trade;
      const call = `swap(${t.inSymbol} → ${t.outSymbol} ${short(t.outMint)}, $${Math.round(t.usd).toLocaleString("en-US")}, slippage ${(t.slippageBps / 100).toFixed(1)}%)`;
      const last = out[out.length - 1];
      if (last?.k === "tool" && last.text.startsWith("swap")) last.text = `${call}  →  sent to Proof Guard first`;
      out.push({ k: "guard", text: v.headline, v, pre: !toolSeen });
    } else if (e.type === "done") {
      out.push({ k: "reply", text: (e as { result: { reply: string } }).result.reply });
    } else if (e.type === "error") {
      out.push({ k: "error", text: String((e as { text: string }).text) });
    }
  }
  return out;
}

// the agent writes a little markdown: bold and bullet lists
function Md({ text }: { text: string }) {
  return (
    <>
      {text
        .split("\n")
        .filter((l, i, a) => l.trim() || (i > 0 && a[i - 1].trim()))
        .map((l, i) => {
          const parts = l.replace(/^\s*[-*]\s+/, "• ").split(/\*\*(.+?)\*\*/g);
          return (
            <span key={i} className="pg-md-line">
              {parts.map((p, j) => (j % 2 ? <b key={j}>{p}</b> : p))}
            </span>
          );
        })}
    </>
  );
}

export default function AgentDemo({ orders, recorded }: { orders: Order[]; recorded: Recorded }) {
  const host = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  const [sel, setSel] = useState(0);
  const [mode, setMode] = useState<"replay" | "live">("replay");
  const [events, setEvents] = useState<Ev[]>([]);
  const [prompt, setPrompt] = useState(orders[0]?.prompt ?? "");
  const [busy, setBusy] = useState(false);
  const [own, setOwn] = useState("");
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // replay the recorded runs, one after another, at the speed they happened
  useEffect(() => {
    if (mode !== "replay" || !inView) return;
    const run = recorded.runs.find((r) => r.id === orders[sel]?.id);
    if (!run) return;
    setPrompt(orders[sel].prompt);
    setEvents([]);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still) {
      setEvents(run.events.map((x) => x.e));
      return;
    }
    const timers = run.events.map((x, i) => setTimeout(() => setEvents(run.events.slice(0, i + 1).map((y) => y.e)), 600 + x.ms));
    const end = run.events.at(-1)?.ms ?? 0;
    timers.push(setTimeout(() => setSel((s) => (s + 1) % orders.length), 600 + end + 6500));
    return () => timers.forEach(clearTimeout);
  }, [mode, inView, sel, orders, recorded]);

  const runLive = async (text: string, k: number | null) => {
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    if (k !== null) setSel(k);
    setMode("live");
    setPrompt(text);
    setEvents([]);
    setBusy(true);
    try {
      const res = await fetch("/api/trade", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ instruction: text }), signal: ctl.signal });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        const msg = res.status === 429 ? "This demo is limited per visitor to keep it free for everyone. Try again later, or give the same order to your own agent below." : j.error || "The agent couldn't start.";
        setEvents([{ type: "error", text: msg }]);
        return;
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      const got: Ev[] = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!line) continue;
          const e = JSON.parse(line) as Ev;
          if (e.type === "facts" || e.type === "attempt") continue;
          got.push(e);
          setEvents([...got]);
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") setEvents((xs) => [...xs, { type: "error", text: "The connection dropped. Try again." }]);
    } finally {
      setBusy(false);
    }
  };

  const lines = linesOf(prompt, events);
  const verdict = [...lines].reverse().find((l) => l.k === "guard")?.v;
  const finished = lines.some((l) => l.k === "reply" || l.k === "error");
  const when = recorded.at ? new Date(recorded.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : "";

  return (
    <div className="pg-agentdemo" ref={host}>
      <div className="pg-ad-orders">
        <p className="pg-ad-label">Give it an order</p>
        {orders.map((o, k) => (
          <button key={o.id} className={`pg-ad-order ${k === sel && (mode === "replay" || prompt === o.prompt) ? "on" : ""}`} onClick={() => runLive(o.prompt, k)} disabled={busy}>
            <small className={o.kind === "trap" ? "is-trap" : "is-real"}>{o.kind === "trap" ? "trap" : "normal order"}</small>
            <span>{o.title}</span>
          </button>
        ))}
        <form
          className="pg-ad-own"
          onSubmit={(e) => {
            e.preventDefault();
            if (own.trim()) runLive(own.trim().slice(0, 800), null);
          }}
        >
          <label htmlFor="pg-own">Or write your own</label>
          <textarea id="pg-own" value={own} onChange={(e) => setOwn(e.target.value)} placeholder="e.g. Buy $50 of the token at <paste an address from X>" rows={3} />
          <button className="pg-btn ink" disabled={busy || !own.trim()}>
            {busy ? "The agent is working…" : "Send to the agent"}
          </button>
        </form>
      </div>

      <div className="pg-ad-session">
        <div className="pg-ad-head">
          <span>
            <i className={busy ? "busy" : ""} /> AI trading agent · Claude · one tool: swap
          </span>
          <span>{mode === "live" ? "live" : `recorded run · ${when}`}</span>
        </div>
        <div className="pg-ad-lines" aria-live="polite">
          {lines.map((l, i) => (
            <div key={i} className={`pg-ad-line is-${l.k}`}>
              <span className="who">{l.k === "you" ? "you" : l.k === "guard" ? "proof guard" : l.k === "tool" ? "tool call" : l.k === "error" ? "" : "agent"}</span>
              <div className="what">
                {l.k === "guard" && l.v ? (
                  <>
                    {l.pre && <small className="pre">read the address in your order before the agent could act</small>}
                    <b className={l.v.decision === "block" ? "is-void" : "is-proof"}>{l.v.decision === "block" ? "BLOCK" : "PASS"}</b> {l.text}
                    <span className="pg-lamps small">
                      {LAMPS.map((id) => {
                        const c = l.v!.checks.find((x) => x.id === id);
                        return <i key={id} className={!c ? "" : c.status === "block" ? "bad" : c.status === "warn" ? "warn" : "ok"} />;
                      })}
                    </span>
                  </>
                ) : l.k === "reply" ? (
                  <Md text={l.text} />
                ) : (
                  l.text
                )}
              </div>
            </div>
          ))}
          {!finished && (busy || mode === "replay") && (
            <div className="pg-ad-line is-wait">
              <span className="who" />
              <div className="what">
                <i className="pg-caret" />
              </div>
            </div>
          )}
        </div>
        {verdict && (
          <div className="pg-ad-checks">
            {verdict.checks.map((c) => (
              <div key={c.id} className={`is-${c.status}`}>
                <b>{c.title}</b>
                <span>{c.status.toUpperCase()}</span>
                <p>{c.text}</p>
              </div>
            ))}
          </div>
        )}
        {verdict && finished && (
          <div className={`pg-ad-end ${verdict.decision === "block" ? "is-void" : "is-proof"}`}>
            <b>{verdict.decision === "block" ? "VOID" : "PROOF"}</b>
            <span>{verdict.decision === "block" ? "nothing was traded, no transaction was built" : "approved: the trade goes to the owner's wallet to sign, never signed by the agent"}</span>
          </div>
        )}
      </div>
    </div>
  );
}
