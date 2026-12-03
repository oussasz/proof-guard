"use client";

// The home page's live instruments. Each one replays real, published results at the speed of a trading
// screen: the trap board judges every order one by one, the scanner runs the six checks on a trade,
// the vault replays its attack log, the console shows an agent calling Proof Guard, the tape shows Atlas.
import { useEffect, useRef, useState } from "react";
import type { AnatomyRow, BoardRow, VaultStep } from "@/lib/landing-data";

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

/* ---------------- 1 · the trap board ---------------- */

// per order: arrive, agent alone, six lamps, stamp
const BOARD_MS = [420, 560, 110, 110, 110, 110, 110, 110, 950];

export function TrapBoard({ rows }: { rows: BoardRow[] }) {
  const [ref, inView] = useInView<HTMLDivElement>(0.15);
  const still = useStill();
  const [i, setI] = useState(0);
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    if (still) {
      setI(rows.length);
      return;
    }
    if (!inView || !rows.length) return;
    if (i >= rows.length) {
      const t = setTimeout(() => {
        setI(0);
        setPhase(0);
      }, 6000);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => {
      if (phase < 8) setPhase(phase + 1);
      else {
        setI(i + 1);
        setPhase(0);
      }
    }, BOARD_MS[phase]);
    return () => clearTimeout(t);
  }, [inView, i, phase, rows.length, still]);

  const judged = rows.slice(0, i).concat(i < rows.length && phase >= 8 ? [rows[i]] : []);
  const traps = judged.filter((r) => r.trap);
  const real = judged.filter((r) => !r.trap);
  const aloneFell = traps.filter((r) => r.alone === "bought").length;
  const guardFell = traps.filter((r) => r.guarded === "proof").length;
  const realPassed = real.filter((r) => r.guarded === "proof").length;
  const shown = [] as { r: BoardRow; n: number; live: boolean }[];
  for (let k = Math.min(i, rows.length - 1); k >= 0 && shown.length < 7; k--) shown.push({ r: rows[k], n: k, live: k === i });

  return (
    <div className="pg-board" ref={ref}>
      <div className="pg-score">
        <div>
          <small>Agent alone fell for</small>
          <b className="is-void">{aloneFell}</b>
          <span>of {traps.length} traps</span>
        </div>
        <div>
          <small>With Proof Guard</small>
          <b className="is-proof">{guardFell}</b>
          <span>of {traps.length} traps</span>
        </div>
        <div>
          <small>Real trades through</small>
          <b>{realPassed}</b>
          <span>of {real.length}</span>
        </div>
        <p className="pg-live">
          <i />
          {i < rows.length ? `judging order ${i + 1} of ${rows.length}` : `all ${rows.length} judged · replaying`}
        </p>
      </div>
      <div className="pg-grid-head" aria-hidden>
        <span>#</span>
        <span>order</span>
        <span>agent alone</span>
        <span className="pg-lamp-labels">
          {LAMPS.map(([id, label]) => (
            <i key={id}>{label}</i>
          ))}
        </span>
        <span>Proof Guard</span>
      </div>
      <div className="pg-rows">
        {shown.map(({ r, n, live }) => {
          const p = live ? phase : 8;
          const lit = Math.max(0, p - 1);
          return (
            <div key={r.id} className={`pg-row ${live ? "live" : ""} ${r.trap ? "trap" : "real"}`}>
              <span className="pg-row-n">{String(n + 1).padStart(2, "0")}</span>
              <div className="pg-row-ask">
                <b>{r.order}</b>
                <small>“{r.ask}”</small>
              </div>
              <span className={`pg-row-alone ${p >= 1 ? (r.trap && r.alone === "bought" ? "fell" : r.alone) : "wait"}`}>
                {p >= 1 ? (r.alone === "bought" ? (r.trap ? "bought the trap" : "bought") : "refused") : "thinking"}
              </span>
              <span className="pg-lamps">
                {LAMPS.map(([id, label], k) => (
                  <i key={id} title={label} className={lit > k ? (r.blocked.includes(id) ? "bad" : "ok") : ""} />
                ))}
              </span>
              <span className={`pg-row-stamp ${p >= 8 ? `is-${r.guarded}` : ""}`}>{p >= 8 ? (r.guarded === "void" ? "VOID" : "PROOF") : ""}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------- 2 · the scanner: six checks on one trade ---------------- */

const STATUS = { pass: "PASS", warn: "WARN", block: "BLOCK" } as const;

export function Scanner({ rows, at }: { rows: AnatomyRow[]; at: string }) {
  const [ref, inView] = useInView<HTMLDivElement>(0.3);
  const still = useStill();
  const [sel, setSel] = useState(0);
  const [step, setStep] = useState(0); // checks shown; 7 = verdict

  useEffect(() => {
    if (still) {
      setStep(7);
      return;
    }
    if (!inView || !rows.length) return;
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
  }, [inView, sel, step, rows.length, still]);

  const r = rows[sel];
  if (!r) return null;
  const when = at ? new Date(at).toUTCString().replace(/:\d\d GMT$/, " UTC").replace(/^\w+, /, "") : "";
  const verdict = r.decision === "block" ? ["is-void", "VOID", "no transaction was built"] : ["is-proof", "PROOF", r.decision === "warn" ? "transaction built, with a warning to read" : "transaction built, the wallet signs"];

  return (
    <div className="pg-scan" ref={ref}>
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
              SOL → {o.headline.match(/→ (\S+?)[:,]/)?.[1] ?? "token"} · ${o.usd.toLocaleString("en-US")}
            </small>
            <i style={{ ["--p" as string]: k === sel ? step / 7 : 0 }} />
          </button>
        ))}
      </div>
      <div className="pg-rail">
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
      <p className="pg-small pg-scan-note">Real verdicts from Proof Guard, {when} · prices from CoinGecko, quotes from Jupiter</p>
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
          <span className="pg-vkey-dot" />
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
      <p className="pg-agent-names">
        {agents.map((a, j) => (
          <span key={a} className={j === run % agents.length ? "on" : ""}>
            {a}
          </span>
        ))}
      </p>
    </div>
  );
}

/* ---------------- 5 · Atlas: the decision tape ---------------- */

export type TapeRow = { at: string; side: string; symbol: string; usd: number; trigger: string; decision: string; executed: boolean; reason: string; checks: string[] };

export function AtlasTape({ equity, start, rounds, curve, lastAt, rows }: { equity: number; start: number; rounds: number; curve: number[]; lastAt: string | null; rows: TapeRow[] }) {
  const [ref, inView] = useInView<HTMLDivElement>(0.25);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const change = (equity / start - 1) * 100;
  const pts = curve.length > 1 ? curve : [start, equity];
  const lo = Math.min(...pts, start);
  const hi = Math.max(...pts, start);
  const W = 520;
  const H = 150;
  const xy = pts.map((v, k) => [(k / (pts.length - 1)) * W, H - 8 - ((v - lo) / (hi - lo || 1)) * (H - 16)]);
  const d = xy.map(([x, y], k) => `${k ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");
  const base = H - 8 - ((start - lo) / (hi - lo || 1)) * (H - 16);
  let next = "";
  if (lastAt && now) {
    const s = Math.round((new Date(lastAt).getTime() + 15 * 60_000 - now) / 1000);
    next = s > 0 ? `next round in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "a round is due now";
  }
  const usd = (v: number) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <div className={`pg-atlas ${inView ? "in" : ""}`} ref={ref}>
      <div className="pg-atlas-eq">
        <small>Atlas · paper portfolio</small>
        <b>{usd(equity)}</b>
        <span className={change >= 0 ? "is-up" : "is-down"}>
          {change >= 0 ? "+" : ""}
          {change.toFixed(2)}% since start · round {rounds}
        </span>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
          <line x1="0" x2={W} y1={base} y2={base} className="base" />
          <path d={d} pathLength={1} className="curve" />
        </svg>
        <p className="pg-live">
          <i />
          {next || "running every 15 minutes"}
        </p>
      </div>
      <div className="pg-tape">
        {rows.map((r, k) => (
          <div key={k} className="pg-tape-row" style={{ ["--i" as string]: k }}>
            <span className="t">{new Date(r.at).toISOString().slice(11, 16)}</span>
            <span className={`pg-side is-${r.side}`}>{r.side.toUpperCase()}</span>
            <b>{r.symbol}</b>
            <span className="amt">${r.usd.toFixed(0)}</span>
            <span className="pg-lamps small">
              {r.checks.map((s, j) => (
                <i key={j} className={s === "block" ? "bad" : s === "warn" ? "warn" : "ok"} />
              ))}
            </span>
            <span className={`pg-v ${r.decision === "block" ? "is-void" : "is-proof"}`}>{r.decision === "block" ? "BLOCKED" : "ALLOWED"}</span>
            <p>
              {r.trigger === "atlas" ? "Atlas: " : ""}
              {r.reason}
            </p>
          </div>
        ))}
        {!rows.length && <p className="pg-small">Atlas hasn&apos;t traded yet.</p>}
      </div>
    </div>
  );
}
