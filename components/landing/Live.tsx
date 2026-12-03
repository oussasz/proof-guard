"use client";

// The home page's live instruments. Each one replays real, published results at the speed of a trading
// screen: the live board judges every real check as it comes in, the scanner runs the six checks on a trade,
// the vault replays its attack log, the console shows an agent calling Proof Guard.
import { useEffect, useRef, useState } from "react";
import type { AnatomyRow, VaultStep } from "@/lib/landing-data";
import type { Feed } from "@/lib/livefeed";
import { ROW_A, ROW_B } from "./AgentMarquee";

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
    <div className={`pg-board ${inView ? "in" : ""}`} ref={ref}>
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

/* ---------------- 2 · the scanner: six checks on one trade ---------------- */

const STATUS = { pass: "PASS", warn: "WARN", block: "BLOCK" } as const;

const SOL_MINT = "So11111111111111111111111111111111111111112";
const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function Scanner({ rows: stored, at }: { rows: AnatomyRow[]; at: string }) {
  const [ref, inView] = useInView<HTMLDivElement>(0.3);
  const still = useStill();
  const [sel, setSel] = useState(0);
  const [step, setStep] = useState(0); // checks shown; 7 = verdict
  const [mine, setMine] = useState<AnatomyRow[]>([]); // checks the visitor ran, newest first
  const [mint, setMint] = useState("");
  const [usd, setUsd] = useState("20");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const rows = [...mine, ...stored];

  // a visitor's own check: the same /api/guard any agent can call, live against CoinGecko and Jupiter
  const run = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const m = mint.trim();
    if (!MINT.test(m)) {
      setError("Paste a Solana token address (the mint, 32 to 44 letters and digits).");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const amount = Math.min(10_000, Math.max(1, Number(usd) || 20));
      const r = await fetch("/api/guard", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input_mint: SOL_MINT, output_mint: m, amount_usd: amount, via: "site" }) });
      const v = await r.json();
      if (!r.ok || !v.checks) throw new Error(v.error || "The check failed.");
      const row: AnatomyRow = { order: `Your check: BUY $${amount.toLocaleString("en-US")} of ${v.trade?.outSymbol ?? "this token"}`, mint: m, usd: amount, slippageBps: 50, decision: v.decision, headline: v.headline, route: v.trade?.route ?? "", checks: v.checks };
      setMine((xs) => [row, ...xs].slice(0, 3));
      setSel(0);
      setStep(still ? 7 : 0);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      setError(/fetch failed|network|timed? ?out|429/i.test(msg) || !msg ? "Couldn't reach CoinGecko or Jupiter just now. Try again in a moment." : msg);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (still) {
      setStep(7);
      return;
    }
    // a visitor's own result stays on screen; the stored examples keep cycling
    if (sel < mine.length && step >= 7) return;
    if (busy || !inView || !rows.length) return;
    const t = setTimeout(
      () => {
        if (step < 7) setStep(step + 1);
        else {
          setSel((sel + 1) % rows.length);
          setStep(0);
        }
      },
      step === 0 ? 500 : step < 7 ? 640 : 4200,
    );
    return () => clearTimeout(t);
  }, [inView, sel, step, rows.length, still, busy, mine.length]);

  const r = rows[sel];
  if (!r) return null;
  const when = at ? new Date(at).toUTCString().replace(/:\d\d GMT$/, " UTC").replace(/^\w+, /, "") : "";
  const verdict = r.decision === "block" ? ["is-void", "VOID", "no transaction was built"] : ["is-proof", "PROOF", r.decision === "warn" ? "transaction built, with a warning to read" : "transaction built, the wallet signs"];

  return (
    <div className="pg-scan" ref={ref}>
      <form className="pg-try" onSubmit={run}>
        <label htmlFor="pg-try-mint">Check any Solana token</label>
        <div className="pg-try-row">
          <input id="pg-try-mint" value={mint} onChange={(e) => setMint(e.target.value)} placeholder="Paste a token address (mint), for example one from a post on X" spellCheck={false} autoComplete="off" />
          <span className="pg-try-usd">
            $<input aria-label="Amount in US dollars" value={usd} onChange={(e) => setUsd(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" />
          </span>
          <button className="pg-btn ink" disabled={busy}>
            {busy ? "Checking…" : "Check it"}
          </button>
        </div>
        <p className={error ? "err" : ""}>{error || "A real check, live: the same one any agent gets. Nothing is bought, nothing is signed."}</p>
      </form>
      <div className="pg-orders" role="tablist" aria-label="Trades">
        {rows.map((o, k) => (
          <button
            key={o.order}
            role="tab"
            aria-selected={k === sel}
            className={`pg-order ${k === sel ? "on" : ""}`}
            onClick={() => {
              setSel(k);
              setStep(still ? 7 : 0);
            }}
          >
            <span>{o.order}</span>
            <small>
              {k < mine.length ? "live, just now" : "example"} · SOL → {o.headline.match(/→ (\S+?)[:,]/)?.[1] ?? "token"} · ${o.usd.toLocaleString("en-US")}
            </small>
            <i style={{ ["--p" as string]: k === sel ? step / 7 : 0 }} />
          </button>
        ))}
      </div>
      <div className={`pg-rail ${busy ? "is-busy" : ""}`}>
        {busy && <p className="pg-rail-busy">Reading CoinGecko and asking Jupiter for a live quote…</p>}
        {r.checks.map((c, k) => (
          <div key={sel + c.id} className={`pg-rail-row ${k < step ? `is-${c.status}` : k === step ? "is-scan" : ""}`}>
            <span className="pg-rail-n">{String(k + 1).padStart(2, "0")}</span>
            <b>{c.title}</b>
            <span className="pg-rail-st">{k < step ? STATUS[c.status] : k === step ? "checking" : ""}</span>
            <p>{c.text}</p>
          </div>
        ))}
        <div className={`pg-rail-verdict ${step >= 7 ? verdict[0] : ""}`}>
          <b>{step >= 7 ? verdict[1] : "· · ·"}</b>
          <span>{step >= 7 ? verdict[2] : "waiting for all six checks"}</span>
        </div>
      </div>
      <p className="pg-small pg-scan-note">Examples: real verdicts from Proof Guard, {when} · prices from CoinGecko, quotes from Jupiter</p>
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
const CYCLE = [...ROW_A, ...ROW_B].filter((x, i, all) => all.findIndex((y) => (y.svg ?? y.png) === (x.svg ?? x.png)) === i);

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

/* ---------------- 4 · any agent: the call, as the agent sees it ---------------- */

const short = (m: string) => `${m.slice(0, 4)}…${m.slice(-4)}`;

export function AgentConsole({ agents, cases, url }: { agents: string[]; cases: AnatomyRow[]; url: string }) {
  const [ref, inView] = useInView<HTMLDivElement>(0.3);
  const still = useStill();
  const [run, setRun] = useState(0);
  const [chars, setChars] = useState(0);

  const c = cases[run % Math.max(1, cases.length)];
  const agent = agents[run % agents.length];
  const why = c?.checks.find((x) => x.status === "block")?.text.split(/[.:]\s/)[0];
  const lines: [string, string, string][] = c
    ? [
        ["user", "you", `“${c.order}”`],
        ["call", agent, `guard_trade({ output_mint: "${short(c.mint)}", amount_usd: ${c.usd}${c.slippageBps !== 50 ? `, slippage_bps: ${c.slippageBps}` : ""} })`],
        [c.decision === "block" ? "no" : "ok", "proof guard", `${c.decision.toUpperCase()} · ${c.headline}`],
        ["reply", agent, c.decision === "block" ? `Not placing it. Proof Guard says: ${why}.` : "Placing it. Proof Guard built the swap; it's in your wallet to sign."],
      ]
    : [];
  const total = lines.reduce((a, l) => a + l[2].length, 0);

  useEffect(() => {
    if (still) {
      setChars(total);
      return;
    }
    if (!inView || !total) return;
    const t = setTimeout(
      () => {
        if (chars < total) setChars(Math.min(total, chars + 3));
        else {
          setRun(run + 1);
          setChars(0);
        }
      },
      chars < total ? 16 : 3400,
    );
    return () => clearTimeout(t);
  }, [inView, chars, total, run, still]);

  let left = chars;
  return (
    <div className="pg-agent" ref={ref}>
      <div className="pg-term">
        <div className="pg-term-head">
          <span>
            <i /> mcp connected
          </span>
          <span>{url.replace("https://", "")}</span>
        </div>
        <div className="pg-term-body">
          {lines.map(([kind, who, text], j) => {
            const n = Math.max(0, Math.min(text.length, left));
            left -= text.length;
            if (n === 0 && j > 0) return null;
            return (
              <p key={j} className={`pg-term-line is-${kind}`}>
                <span className="who">{who}</span>
                <span className="txt">
                  {text.slice(0, n)}
                  {n < text.length && <i className="pg-caret" />}
                </span>
              </p>
            );
          })}
        </div>
      </div>
    </div>
  );
}
