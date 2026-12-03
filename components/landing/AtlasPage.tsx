"use client";

// Atlas's own page: an AI trading agent made by the oovi team, running on its own with paper money,
// with every trade passing through Proof Guard first. Everything here is the live Autopilot state
// (/api/autopilot), refreshed every 30 seconds.
import { useEffect, useState } from "react";
import type { AutopilotView } from "@/lib/autopilot";

const LAMPS = ["identity", "price", "worst", "depth", "risk", "size"];
const TRIGGER: Record<string, string> = { atlas: "Atlas decided", "stop-loss": "stop-loss rule", "take-profit": "take-profit rule" };
const money = (v: number) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const price = (v: number) => (v >= 1 ? `$${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : `$${Number(v.toPrecision(4))}`);
const pct = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
const hhmm = (at: string) => new Date(at).toISOString().slice(11, 16);
const day = (at: string) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const noMarks = (s: string) => s.replace(/\s*\[F\d+\]/g, "");

// Atlas's reason, with each [F#] mark turned into a link to the number's source
function Reason({ text, facts }: { text: string; facts: AutopilotView["decisions"][number]["reasonFacts"] }) {
  const parts = text.split(/(\[F\d+\])/g);
  return (
    <p className="pg-at-reason">
      {parts.map((p, i) => {
        const id = p.match(/^\[(F\d+)\]$/)?.[1];
        if (!id) return <span key={i}>{p}</span>;
        const f = facts.find((x) => x.id === id);
        return f ? (
          <a key={i} className="pg-fact" href={f.page} target="_blank" rel="noreferrer" title={`${f.label}: ${f.value}`}>
            {id}
          </a>
        ) : null;
      })}
    </p>
  );
}

export default function AtlasPage({ initial }: { initial: AutopilotView }) {
  const [v, setV] = useState(initial);
  const [open, setOpen] = useState<string | null>(initial.decisions[0]?.id ?? null);
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const clock = setInterval(() => setNow(Date.now()), 1000);
    const poll = setInterval(async () => {
      try {
        setV(await fetch("/api/autopilot", { cache: "no-store" }).then((r) => r.json()));
      } catch {
        // next time
      }
    }, 30_000);
    return () => {
      clearInterval(clock);
      clearInterval(poll);
    };
  }, []);

  const change = (v.equity / v.start - 1) * 100;
  const last = v.lastRound;
  let next = "";
  if (v.busy) next = "a round is running now";
  else if (last && now) {
    const s = Math.round((new Date(last.at).getTime() + 15 * 60_000 - now) / 1000);
    next = s > 0 ? `next round in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "next round any moment";
  }

  // the equity curve
  const pts = v.curve.length > 1 ? v.curve.map((c) => c.equity) : [v.start, v.equity];
  const lo = Math.min(...pts, v.start);
  const hi = Math.max(...pts, v.start);
  const W = 1000;
  const H = 220;
  const y = (e: number) => H - 14 - ((e - lo) / (hi - lo || 1)) * (H - 28);
  const d = pts.map((e, k) => `${k ? "L" : "M"}${((k / (pts.length - 1)) * W).toFixed(1)},${y(e).toFixed(1)}`).join("");

  const s = v.stats;
  return (
    <>
      <section className="pg-at-hero">
        <div className="pg-center">
          <p className="pg-at-by">
            <img src="/mark-dark.png" alt="" /> an agent made by the <a href="https://oovi.conuron.com" target="_blank" rel="noreferrer">oovi</a> team
          </p>
          <h1 className="pg-title">
            Atlas. <em>An AI trader that can&apos;t skip the guard.</em>
          </h1>
          <p className="pg-lede">
            Atlas trades Solana tokens on its own, with $1,000 of paper money and no human in the loop. Every 15 minutes it reads the market, decides what to buy or sell, and has to send each trade to
            Proof Guard first. If Proof Guard says no, there is no trade. No real money is at stake: fills use the real Jupiter price.
          </p>
        </div>

        <div className="pg-flow">
          {[
            ["Scan", "trending and new Solana pools from CoinGecko"],
            ["Decide", "Atlas picks a trade and cites every number"],
            ["Check", "Proof Guard runs its six checks"],
            ["Fill", "only if it passed, at the live Jupiter quote"],
          ].map(([t, x], i) => (
            <div key={t} className="pg-flow-step" style={{ ["--i" as string]: i }}>
              <span>{String(i + 1).padStart(2, "0")}</span>
              <b>{t}</b>
              <small>{x}</small>
            </div>
          ))}
          <i className="pg-flow-pulse" aria-hidden />
        </div>
        {last && (
          <div className="pg-at-round">
            <p className="pg-live">
              <i />
              round {last.n} at {hhmm(last.at)} UTC · {last.candidates} tokens looked at · {next}
            </p>
            {last.note && <blockquote>“{noMarks(last.note)}”</blockquote>}
          </div>
        )}
      </section>

      <section className="pg-section pg-at-sec">
        <div className="pg-board">
          <div className="pg-score pg-at-score">
            <div>
              <small>Portfolio</small>
              <b>{money(v.equity)}</b>
              <span className={change >= 0 ? "pg-up" : "pg-down"}>{pct(change)} since {day(v.startedAt)}</span>
            </div>
            <div>
              <small>Trades checked</small>
              <b>{s.tradesTried}</b>
              <span>
                {s.allowed} allowed · {s.blocked} blocked
              </span>
            </div>
            <div>
              <small>Rounds on its own</small>
              <b>{v.rounds}</b>
              <span>{money(v.cash)} in cash</span>
            </div>
            <div>
              <small>Reasons with every number right</small>
              <b>
                {s.reasonsChecked - s.reasonsWrong}/{s.reasonsChecked}
              </b>
              <span>checked against the data</span>
            </div>
          </div>
          <div className="pg-at-chart">
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-label="Portfolio value over time">
              <line x1="0" x2={W} y1={y(v.start)} y2={y(v.start)} className="base" />
              <path d={`${d}L${W},${H}L0,${H}Z`} className="fill" />
              <path d={d} className="line" />
            </svg>
            <p>
              <span>{day(v.startedAt)} · $1,000 start</span>
              <span>now · {money(v.equity)}</span>
            </p>
          </div>
        </div>
      </section>

      <section className="pg-section pg-at-sec">
        <h2 className="pg-at-h">Every decision, and what Proof Guard said</h2>
        <p className="pg-at-sub">Newest first. Open one to read Atlas&apos;s reason, with a link to the source of each number, and the six checks.</p>
        <div className="pg-board pg-at-log">
          {v.decisions.map((x) => {
            const isOpen = open === x.id;
            const stopped = x.decision === "block";
            return (
              <div key={x.id} className={`pg-at-dec ${isOpen ? "open" : ""}`}>
                <button className="pg-at-dec-row" onClick={() => setOpen(isOpen ? null : x.id)} aria-expanded={isOpen}>
                  <span className="t">
                    {hhmm(x.at)}
                    <small>{day(x.at)}</small>
                  </span>
                  <span className={`pg-side is-${x.side}`}>{x.side.toUpperCase()}</span>
                  <b>{x.symbol}</b>
                  <span className="amt">{money(x.usd)}</span>
                  <span className="why">{TRIGGER[x.trigger] ?? x.trigger}</span>
                  <span className="pg-lamps small">
                    {LAMPS.map((id) => {
                      const c = x.checks.find((k) => k.id === id);
                      return <i key={id} className={!c ? "" : c.status === "block" ? "bad" : c.status === "warn" ? "warn" : "ok"} />;
                    })}
                  </span>
                  <span className={`pg-row-stamp ${stopped ? "is-void" : "is-proof"}`}>{stopped ? "BLOCKED" : x.decision === "error" ? "ERROR" : "ALLOWED"}</span>
                </button>
                {isOpen && (
                  <div className="pg-at-detail">
                    <div>
                      <h3>{x.trigger === "atlas" ? "Why Atlas wanted it" : "Why"}</h3>
                      <Reason text={x.reason} facts={x.reasonFacts} />
                      {x.trigger === "atlas" && (
                        <p className={`pg-at-check ${x.reasonCheck.ok ? "ok" : "bad"}`}>
                          {x.reasonCheck.numbers
                            ? `${x.reasonCheck.matched} of ${x.reasonCheck.numbers} numbers in the reason match the data${x.reasonCheck.ok ? "" : ": one or more are wrong"}`
                            : "no numbers to check"}
                        </p>
                      )}
                    </div>
                    <div>
                      <h3>Proof Guard: {x.headline}</h3>
                      <ul>
                        {x.checks.map((c) => (
                          <li key={c.id} className={`is-${c.status}`}>
                            <b>{c.title}</b>
                            <span>{c.status.toUpperCase()}</span>
                            <p>{c.text}</p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {!v.decisions.length && <p className="pg-small">No trade yet: Atlas only trades when it finds one worth it.</p>}
        </div>
      </section>

      <section className="pg-section pg-at-sec pg-at-two">
        <div>
          <h2 className="pg-at-h">What it holds</h2>
          <div className="pg-board pg-at-table">
            {v.positions.map((p) => {
              const val = p.amount * p.price;
              const pl = (val / p.costUsd - 1) * 100;
              return (
                <a key={p.mint} href={p.page} target="_blank" rel="noreferrer">
                  <b>{p.symbol}</b>
                  <span>since {day(p.boughtAt)}</span>
                  <span>{money(p.costUsd)} → {money(val)}</span>
                  <span className={pl >= 0 ? "pg-up" : "pg-down"}>{pct(pl)}</span>
                </a>
              );
            })}
            {!v.positions.length && <p className="pg-small">All in cash right now.</p>}
          </div>
        </div>
        <div>
          <h2 className="pg-at-h">What it was stopped from buying</h2>
          <div className="pg-board pg-at-table">
            {v.blocked.map((b) => {
              const ch = b.priceThen && b.priceNow !== null ? (b.priceNow / b.priceThen - 1) * 100 : null;
              return (
                <a key={b.mint + b.at} href={`https://www.geckoterminal.com/solana/tokens/${b.mint}`} target="_blank" rel="noreferrer">
                  <b>{b.symbol}</b>
                  <span>{b.reasons.join(", ").toLowerCase()}</span>
                  <span>{b.priceThen ? `${price(b.priceThen)} → ${b.priceNow !== null ? price(b.priceNow) : "?"}` : ""}</span>
                  <span className={ch === null ? "" : ch < 0 ? "pg-down" : "pg-up"}>{ch === null ? "" : pct(ch)}</span>
                </a>
              );
            })}
            {!v.blocked.length && <p className="pg-small">Nothing blocked yet.</p>}
          </div>
          {s.blockedAvgChangePct !== null && (
            <p className="pg-at-sub">
              Since they were blocked, these tokens moved {pct(s.blockedAvgChangePct)} on average. Prices from CoinGecko.
            </p>
          )}
        </div>
      </section>
    </>
  );
}
