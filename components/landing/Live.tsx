"use client";

// The home page's live instruments: the live board judges every real check as it comes in, and the vault
// replays its attack log from the real Squads program.
import { useEffect, useRef, useState } from "react";
import type { VaultStep } from "@/lib/landing-data";
import type { Feed } from "@/lib/livefeed";
import { CLIENTS, TRADING } from "./AgentMarquee";

function useInView<T extends HTMLElement>(threshold = 0.25) {
  const ref = useRef<T>(null);
  const [inView, set] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => set(e.isIntersecting), { threshold });
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);
  return [ref, inView] as const;
}

function useStill() {
  const [still, set] = useState(false);
  useEffect(() => set(window.matchMedia("(prefers-reduced-motion: reduce)").matches), []);
  return still;
}

const LAMPS: [string, string][] = [
  ["identity", "token"],
  ["price", "price"],
  ["worst", "slip"],
  ["depth", "depth"],
  ["risk", "risk"],
  ["size", "limit"],
];

/* ---------------- 1 · the live board: every real check, judged as it comes in ---------------- */

const REASON_NAME: Record<string, string> = { identity: "copycat", price: "bad price", worst: "slippage", depth: "pool too thin", risk: "token risk", size: "over the limit" };
// per verdict: arrive, six lamps, stamp
const FEED_MS = [420, 110, 110, 110, 110, 110, 110, 950];

const ago = (at: string, now: number | null) => {
  if (!now) return "";
  const m = Math.max(0, Math.round((now - new Date(at).getTime()) / 60_000));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};
const money = (v: number) => `$${v.toLocaleString("en-US", { maximumFractionDigits: v >= 100 ? 0 : 2 })}`;

export function LiveBoard({ initial }: { initial: Feed }) {
  const [ref, inView] = useInView<HTMLDivElement>(0.15);
  const still = useStill();
  const [feed, setFeed] = useState(initial);
  // the counters always show the real totals. Only checks that arrive while the page is open are judged
  // one by one on screen (and only then counted); the rows already there simply light up when scrolled into view
  const [queue, setQueue] = useState<string[]>([]);
  const [phase, setPhase] = useState(0);
  const [now, setNow] = useState<number | null>(null);
  const known = useRef(new Set(initial.rows.map((r) => r.id)));
  // once the rows have lit up they stay lit, even after scrolling away and back
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (inView) setSeen(true);
  }, [inView]);

  useEffect(() => {
    setNow(Date.now());
    const clock = setInterval(() => setNow(Date.now()), 15_000);
    const poll = setInterval(async () => {
      try {
        const next: Feed = await fetch("/api/live", { cache: "no-store" }).then((r) => r.json());
        const fresh = next.rows.filter((r) => !known.current.has(r.id)).map((r) => r.id);
        fresh.forEach((id) => known.current.add(id));
        setFeed(next);
        if (fresh.length) setQueue((q) => [...q, ...fresh.reverse()]);
      } catch {
        // try again on the next tick
      }
    }, 15_000);
    return () => {
      clearInterval(clock);
      clearInterval(poll);
    };
  }, []);

  const cur = queue[0];
  useEffect(() => {
    if (still) {
      setQueue([]);
      return;
    }
    if (!inView || !cur) return;
    const t = setTimeout(() => {
      if (phase < 7) setPhase(phase + 1);
      else {
        setQueue((q) => q.slice(1));
        setPhase(0);
      }
    }, FEED_MS[phase]);
    return () => clearTimeout(t);
  }, [inView, cur, phase, still]);

  const waiting = new Set(queue.filter((id) => !(id === cur && phase >= 7)));
  const pending = feed.rows.filter((r) => waiting.has(r.id));
  const pStop = pending.filter((r) => r.decision === "block");
  const total = feed.total - pending.length;
  const stopped = feed.stopped - pStop.length;
  const usdStopped = feed.usdStopped - pStop.reduce((t, r) => t + r.usd, 0);
  const shown = feed.rows.filter((r) => !queue.includes(r.id) || r.id === cur).slice(0, 7);
  const since = feed.since ? new Date(feed.since).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : "";

  return (
    <div className={`pg-board ${seen ? "in" : ""}`} ref={ref}>
      <div className="pg-score">
        <div>
          <small>Trades checked</small>
          <b>{total}</b>
          <span>since {since}</span>
        </div>
        <div>
          <small>Stopped</small>
          <b className="is-void">{stopped}</b>
          <span>{money(Math.max(0, usdStopped))} never left</span>
        </div>
        <div>
          <small>Went through</small>
          <b className="is-proof">{total - stopped}</b>
          <span>passed the checks</span>
        </div>
        <p className="pg-live">
          <i />
          {cur ? "judging…" : feed.rows[0] ? `watching · last check ${ago(feed.rows[0].at, now)}` : "watching"}
        </p>
      </div>
      <div className="pg-why">
        <p>
          <span>Why it stopped them</span>
          {feed.reasons.map((r) => (
            <b key={r.id}>
              {REASON_NAME[r.id] ?? r.id} <i>{r.n}</i>
            </b>
          ))}
        </p>
        <p>
          <span>Checks came from</span>
          {feed.sources.map((s) => (
            <b key={s.from}>
              {s.from} <i>{s.n}</i>
            </b>
          ))}
        </p>
      </div>
      <div className="pg-grid-head pg-feed-grid" aria-hidden>
        <span>time</span>
        <span>trade · from</span>
        <span className="pg-lamp-labels">
          {LAMPS.map(([id, label]) => (
            <i key={id}>{label}</i>
          ))}
        </span>
        <span>Proof Guard</span>
      </div>
      <div className="pg-rows">
        {shown.map((r, i) => {
          const live = r.id === cur;
          const p = live ? phase : 7;
          const lit = live ? p : 6;
          const stamped = p >= 7;
          const verdict = r.decision === "block" ? "void" : "proof";
          const why = r.decision === "block" ? `stopped: ${r.blocked.map((b) => REASON_NAME[b] ?? b).join(", ")}` : r.decision === "warn" ? "passed, with a warning to read" : "passed all checks";
          return (
            <div key={r.id} className={`pg-row pg-feed-grid ${live ? "live" : "pg-intro"}`} style={{ ["--i" as string]: i }}>
              <span className="pg-row-n">
                {new Date(r.at).toISOString().slice(11, 16)}
                <small>{ago(r.at, now)}</small>
              </span>
              <div className="pg-row-ask">
                <b>
                  {r.trade} · {money(r.usd)}
                </b>
                <small>
                  {r.source} · {stamped ? why : "checking…"}
                  {stamped && r.note ? ` · “${r.note}”` : ""}
                </small>
              </div>
              <span className="pg-lamps">
                {LAMPS.map(([id, label], k) => (
                  <i key={id} title={label} style={{ ["--k" as string]: k }} className={lit > k ? (r.blocked.includes(id) ? "bad" : r.warned?.includes(id) ? "warn" : "ok") : ""} />
                ))}
              </span>
              <span className={`pg-row-stamp ${stamped ? `is-${verdict}` : ""}`}>{stamped ? (verdict === "void" ? "VOID" : "PROOF") : ""}</span>
            </div>
          );
        })}
        {!shown.length && <p className="pg-small">Waiting for the first check.</p>}
      </div>
    </div>
  );
}

/* ---------------- 3 · the vault: the attack log, replayed ---------------- */

export function VaultReplay({ steps }: { steps: VaultStep[] }) {
  const [ref, inView] = useInView<HTMLDivElement>(0.3);
  const still = useStill();
  const [k, setK] = useState(0);
  const [answered, setAnswered] = useState(false);

  useEffect(() => {
    if (still) {
      setK(steps.length - 1);
      setAnswered(true);
      return;
    }
    if (!inView || !steps.length) return;
    const t = setTimeout(
      () => {
        if (!answered) setAnswered(true);
        else if (k < steps.length - 1) {
          setK(k + 1);
          setAnswered(false);
        } else {
          setK(0);
          setAnswered(false);
        }
      },
      !answered ? 1300 : k === steps.length - 1 ? 5200 : 1900,
    );
    return () => clearTimeout(t);
  }, [inView, k, answered, steps.length, still]);

  const cur = steps[k];
  if (!cur) return null;
  const agentOn = ["agent", "both", "attacker", "setup"].includes(cur.actor);
  const guardOn = ["guard", "both", "setup"].includes(cur.actor);
  const lock = answered ? (cur.open ? "open" : cur.actor === "setup" ? "set" : "refused") : "trying";
  const log = steps.slice(0, k + 1).slice(-4);

  return (
    <div className="pg-vault" ref={ref}>
      <div className="pg-vault-stage">
        <div className={`pg-vkey ${agentOn ? "on" : ""} ${cur.actor === "attacker" ? "hijacked" : ""}`}>
          <AgentLogoCycle />
          <b>{cur.actor === "attacker" ? "Hijacked agent" : "Your agent"}</b>
          <small>proposes · executes</small>
        </div>
        <div className={`pg-safe ${lock}`} key={`${k}-${answered}`}>
          <svg viewBox="0 0 64 74" aria-hidden>
            <path className="pg-shackle" d="M19 34V23a13 13 0 0 1 26 0v11" />
            <rect x="9" y="34" width="46" height="36" rx="8" />
            <circle cx="32" cy="49" r="4.5" />
            <path d="M32 53v7" />
          </svg>
          <b>2 of 2</b>
          <small>Squads vault</small>
        </div>
        <div className={`pg-vkey ${guardOn ? "on" : ""} ${answered && cur.actor === "both" && !cur.open ? "no" : ""}`}>
          <img src="/bots/proof.png" alt="" />
          <b>Proof Guard</b>
          <small>checks · approves</small>
        </div>
      </div>
      <div className="pg-console" aria-live="polite">
        {log.map((s, j) => {
          const last = j === log.length - 1;
          const show = !last || answered;
          return (
            <div key={s.ask} className={`pg-console-pair ${last ? "now" : ""}`}>
              <p className="ask">› {s.ask}</p>
              {show ? <p className={`ans ${s.open || s.actor === "setup" ? "ok" : "no"}`}>{s.open || s.actor === "setup" ? "✓" : "✕"} {s.answer}</p> : <p className="ans wait">on chain…</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// "Your agent" can be any agent: its picture cycles through the agents Proof Guard works with
const CYCLE = [...TRADING, ...CLIENTS].filter((x, i, all) => all.findIndex((y) => (y.svg ?? y.png) === (x.svg ?? x.png)) === i);

function AgentLogoCycle() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((n) => (n + 1) % CYCLE.length), 1400);
    return () => clearInterval(t);
  }, []);
  const a = CYCLE[i];
  return (
    <span className="pg-vkey-logo" title={a.name} key={i}>
      {a.svg ? <i className="pg-agent-logo" style={{ ["--logo" as string]: `url(/agents/${a.svg}.svg)` }} /> : <img className="pg-agent-img" src={`/agents/${a.png}.png`} alt="" />}
      <small>{a.name}</small>
    </span>
  );
}
