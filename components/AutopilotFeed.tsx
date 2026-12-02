"use client";

// Autopilot as a group chat: Atlas posts each trade it decides on its own, with its reasons and their
// sources, and Proof answers with Proof Guard's verdict. Read from /api/autopilot, refreshed every 20s.
import { Fragment, useEffect, useState } from "react";
import BotMsg from "@/components/BotMsg";
import { PoweredBy } from "@/components/Avatar";
import type { AutopilotView, Decision } from "@/lib/autopilot";

const usd = (v: number) => (Math.abs(v) >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : Math.abs(v) >= 1e4 ? `$${(v / 1e3).toFixed(1)}K` : `$${v.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`);
const pct = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const MARK = { pass: "✓", warn: "!", block: "✕" } as const;

export default function AutopilotFeed() {
  const [v, setV] = useState<AutopilotView | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    const load = () =>
      fetch("/api/autopilot", { cache: "no-store" })
        .then((r) => r.json())
        .then((d) => live && setV(d))
        .catch(() => live && setErr("Couldn't read the Autopilot."));
    load();
    const t = setInterval(load, 20_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, []);

  if (!v) return <p className="foot-note">{err || "Loading the Autopilot…"}</p>;
  const change = (v.equity / v.start - 1) * 100;
  const st = v.stats;

  return (
    <>
      <BotMsg bot="oovi" mood="online">
        <div className="bubble">
          <p>
            <b>I trade here on my own.</b> Every 15 minutes Sherlock scans Solana with CoinGecko&apos;s onchain megafilter and trending pools, I decide what to buy or sell and why,
            citing the data, and every trade goes through Proof Guard before it fills. It&apos;s paper money: {usd(v.start)} to start, real prices and real Jupiter quotes, nothing signed.
          </p>
        </div>
        <div className="ap-top pop">
          <div className="ap-eq">
            <small>Portfolio</small>
            <b>{usd(v.equity)}</b>
            <span className={change >= 0 ? "up" : "down"}>{pct(change)} since {when(v.startedAt)}</span>
          </div>
          <Spark points={v.curve.map((c) => c.equity)} />
          <div className="ap-mini">
            <span>
              <b>{usd(v.cash)}</b> cash
            </span>
            <span>
              <b>{v.positions.length}</b> position{v.positions.length === 1 ? "" : "s"}
            </span>
            <span>
              <b>{v.rounds}</b> round{v.rounds === 1 ? "" : "s"}{v.lastRound ? `, last ${when(v.lastRound.at)}` : ""}
            </span>
          </div>
          {v.positions.length > 0 && (
            <ul className="ap-pos">
              {v.positions.map((p) => {
                const c = (p.price / p.priceAtBuy - 1) * 100;
                return (
                  <li key={p.mint}>
                    <a href={p.page} target="_blank" rel="noreferrer">
                      {p.symbol}
                    </a>
                    <span>{usd(p.amount * p.price)}</span>
                    <span className={c >= 0 ? "up" : "down"}>{pct(c)}</span>
                  </li>
                );
              })}
            </ul>
          )}
          {v.lastRound?.note && <p className="foot-note">Last round: {v.lastRound.note.replace(/\s*\[F\d+\]/g, "")}</p>}
        </div>
      </BotMsg>

      <BotMsg bot="nova" mood="happy">
        <div className="check pop">
          <div className="check-row">
            <div className="stat">
              <b>
                {st.blocked}/{st.tradesTried}
              </b>
              <small>of the Autopilot&apos;s trades blocked by Proof Guard</small>
            </div>
            <div className="stat">
              <b>
                {st.reasonsChecked - st.reasonsWrong}/{st.reasonsChecked}
              </b>
              <small>of Atlas&apos;s reasons had every number right</small>
            </div>
            <div className="stat">
              <b>{st.blockedAvgChangePct === null ? "–" : pct(st.blockedAvgChangePct)}</b>
              <small>average move since, of the {st.blockedFollowed} token{st.blockedFollowed === 1 ? "" : "s"} I blocked</small>
            </div>
          </div>
          <PoweredBy />
        </div>
      </BotMsg>

      {v.decisions.length === 0 && <p className="foot-note">No trade yet. Atlas often waits: most rounds end with no trade.</p>}
      {v.decisions.map((d) => (
        <Fragment key={d.id}>
          <TradeMsg d={d} />
        </Fragment>
      ))}
    </>
  );
}

function TradeMsg({ d }: { d: Decision }) {
  const [open, setOpen] = useState(false);
  const facts = new Map(d.reasonFacts.map((f) => [f.id, f]));
  const parts = d.reason.split(/(\[F\d+\])/g);
  const shown = d.checks.filter((c) => c.status !== "pass");
  return (
    <>
      <BotMsg bot="oovi" pass="nova">
        <div className="bubble">
          <span className="ap-when">
            {when(d.at)} · round {d.round} · {d.trigger === "atlas" ? "my call" : d.trigger === "take-profit" ? "take-profit rule" : "stop-loss rule"}
          </span>
          <p>
            <b>
              {d.side === "buy" ? "Buy" : "Sell"} {d.symbol}
              {d.side === "buy" ? ` for ${usd(d.usd)}` : ""}.
            </b>{" "}
            {parts.map((p, i) => {
              const m = p.match(/^\[(F\d+)\]$/);
              if (!m) return <Fragment key={i}>{p}</Fragment>;
              const f = facts.get(m[1]);
              return f ? (
                <a key={i} className="cite src" href={f.page} target="_blank" rel="noreferrer" title={`${f.label}: ${f.value} (open the source)`} aria-label={`Source: ${f.label}`}>
                  ↗
                </a>
              ) : (
                <span key={i} className="cite">
                  {m[1]}
                </span>
              );
            })}
          </p>
          {d.trigger === "atlas" && (
            <small className={d.reasonCheck.ok ? "ap-ok" : "err"}>
              {d.reasonCheck.ok ? `Proof checked the reason: ${d.reasonCheck.matched}/${d.reasonCheck.numbers} numbers match CoinGecko.` : `Proof found a number in this reason that doesn't match its source (${d.reasonCheck.matched}/${d.reasonCheck.numbers}).`}
            </small>
          )}
        </div>
      </BotMsg>
      <BotMsg bot="nova" mood={d.decision === "block" ? "sad" : "happy"}>
        <div className={`guard pop ${d.decision === "error" ? "block" : d.decision}`}>
          <div className="guard-top">
            <span className={`verdict ${d.decision === "error" ? "block" : d.decision}`}>{d.decision === "block" ? "Blocked" : d.decision === "warn" ? "Filled, with care" : d.decision === "allow" ? "Filled" : "Error"}</span>
            <span className="trade-line">
              <b>{d.error ?? d.headline}</b>
              {d.fill && (
                <small>
                  Paper fill at Jupiter&apos;s quote: {d.fill.inAmount.toPrecision(6)} → {d.fill.outAmount.toPrecision(6)}
                </small>
              )}
            </span>
          </div>
          {(open ? d.checks : shown).length > 0 && (
            <ul className="checks">
              {(open ? d.checks : shown).map((c) => (
                <li key={c.id} className={c.status}>
                  <span className="mark">{MARK[c.status]}</span>
                  <span>
                    <b>{c.title}</b> {c.text}{" "}
                    {c.facts.map((f, i) => (
                      <a key={i} className="cite" href={f.page} target="_blank" rel="noreferrer" title={f.label}>
                        {f.value}
                      </a>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {d.checks.length > shown.length && (
            <button className="linkish" onClick={() => setOpen(!open)}>
              {open ? "Hide the passed checks" : `Show all ${d.checks.length} checks`}
            </button>
          )}
        </div>
      </BotMsg>
    </>
  );
}

function Spark({ points }: { points: number[] }) {
  if (points.length < 2) return null;
  const w = 260;
  const h = 46;
  const lo = Math.min(...points);
  const hi = Math.max(...points);
  const span = hi - lo || 1;
  const d = points.map((p, i) => `${i ? "L" : "M"}${((i / (points.length - 1)) * w).toFixed(1)},${(h - 4 - ((p - lo) / span) * (h - 8)).toFixed(1)}`).join(" ");
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-label="Portfolio value over time">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
