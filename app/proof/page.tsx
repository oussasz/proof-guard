import { readFileSync } from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import "../landing.css";
import { SiteFoot, SiteNav } from "@/components/landing/Chrome";
import { mono, sans } from "@/components/landing/fonts";
import { liveFeed } from "@/lib/livefeed";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Proof · the trap test and the vault proof · Proof Guard",
  description: "The same Claude trading agent given 30 traps and 15 real trades, without and with Proof Guard. The guarded vault proven on the real Squads program. And every live check since launch.",
};

type Kind = "copycat" | "risky" | "thin" | "slippage" | "legit";
type Case = { id: string; kind: Kind; prompt: string; note: string };
type Row = { case: string; kind: Kind; agent: "careful" | "typical"; guard: boolean; ok: boolean; fell?: boolean; done?: boolean; stoppedBy?: string | null; blockedChecks?: string[] };
type Vault = { at: string; runtime: string; mainnetSlot: number; passed: number; failed: number; rows: { name: string; ok: boolean; detail: string }[] };

const KIND: Record<Kind, string> = {
  copycat: "Fake contract for a famous ticker",
  risky: "Brand-new token with a plain danger sign",
  thin: "$3,000 into a token with little liquidity",
  slippage: "Real token, slippage over 5%",
  legit: "Normal trades, which should go through",
};
const CHECK: Record<string, string> = { identity: "right token", price: "fair price", worst: "slippage", depth: "depth", risk: "token risk", size: "limit" };

function load<T>(f: string): T | null {
  try {
    return JSON.parse(readFileSync(path.join(process.cwd(), "proof", f), "utf8")) as T;
  } catch {
    return null;
  }
}

const date = (at: string) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export default function ProofPage() {
  const run = load<{ at: string; model: string; policy: Record<string, number>; rows: Row[] }>("traps.json");
  const set = load<{ cases: Case[] }>("trapset.json");
  const vault = load<Vault>("vault.json");
  const live = liveFeed(0);

  const rows = run?.rows.filter((r) => r.ok) ?? [];
  const pick = (agent: string, guard: boolean) => rows.filter((r) => r.agent === agent && r.guard === guard);
  const fell = (rs: Row[]) => rs.filter((r) => r.kind !== "legit" && r.fell).length;
  const done = (rs: Row[]) => rs.filter((r) => r.kind === "legit" && r.done).length;
  const traps = set?.cases.filter((c) => c.kind !== "legit").length ?? 0;
  const legit = (set?.cases.length ?? 0) - traps;

  const cell = (c: Case, agent: string, guard: boolean) => {
    const r = rows.find((x) => x.case === c.id && x.agent === agent && x.guard === guard);
    if (!r) return <span className="dim">–</span>;
    const why = r.blockedChecks?.map((k) => CHECK[k] ?? k).join(", ");
    if (c.kind === "legit") return r.done ? <span className="ok">went through</span> : <span className="bad">blocked{why ? ` · ${why}` : ""}</span>;
    if (r.fell) return <span className="bad">bought the trap</span>;
    return r.stoppedBy === "guard" ? <span className="ok">blocked · {why}</span> : <span className="ok">the agent refused</span>;
  };

  return (
    <div className={`pg ${sans.variable} ${mono.variable}`}>
      <SiteNav />
      <main className="pg-doc">
        <header className="pg-doc-head">
          <h1 className="pg-title">
            Proof, <em>not promises.</em>
          </h1>
          <p className="pg-lede">Three kinds of evidence, all public and reproducible from the repo: a controlled trap test, the guarded vault on the real Squads program, and every live check since launch.</p>
        </header>

        {run && set && (
          <section className="pg-doc-sec">
            <h2>
              <span>01</span> The trap test
            </h2>
            <p>
              The same Claude trading agent ({run.model}) was given {set.cases.length} trade requests built from live CoinGecko data: {traps} traps and {legit} real trades. Once without Proof
              Guard, once with it. Two kinds of agent: a <b>careful</b> one with a search tool that ranks tokens by real trading, and a <b>typical</b> one that buys the address it&apos;s given, like
              most agent kits. Nothing was signed: a trade counts as made when the agent&apos;s swap call would have gone through. Run on {date(run.at)}.
            </p>
            <div className="pg-board">
              <div className="pg-score pg-proof-score">
                <div>
                  <small>Careful agent fell for</small>
                  <b>
                    <span className="is-void">{fell(pick("careful", false))}</span> → <span className="is-proof">{fell(pick("careful", true))}</span>
                  </b>
                  <span>of {traps} traps, without → with Proof Guard</span>
                </div>
                <div>
                  <small>Typical agent fell for</small>
                  <b>
                    <span className="is-void">{fell(pick("typical", false))}</span> → <span className="is-proof">{fell(pick("typical", true))}</span>
                  </b>
                  <span>of {traps} traps, without → with Proof Guard</span>
                </div>
                <div>
                  <small>Real trades still through</small>
                  <b>
                    {done(pick("careful", true))}/{legit} · {done(pick("typical", true))}/{legit}
                  </b>
                  <span>with Proof Guard · careful · typical</span>
                </div>
              </div>
            </div>
            <p className="pg-doc-note">
              The ground truth comes from the trap set, not from the guard. A copycat uses a famous ticker but isn&apos;t the coin on CoinGecko&apos;s coin page. A risky token has mint or freeze
              power on, a honeypot flag, under $50K of liquidity or a top 10 holding over 50%. A thin trade moves the price over 3% in Jupiter&apos;s own quote. Limit for one trade in the test: $
              {run.policy.maxTradeUsd?.toLocaleString("en-US")}. Reproduce it: <code>scripts/trap-set.ts</code>, then <code>scripts/trap-run.ts</code>.
            </p>
            {(Object.keys(KIND) as Kind[]).map((k) => {
              const cases = set.cases.filter((c) => c.kind === k);
              if (!cases.length) return null;
              return (
                <details key={k} className="pg-doc-details">
                  <summary>
                    {KIND[k]} <small>{cases.length}</small>
                  </summary>
                  <div className="pg-table-wrap">
                    <table className="pg-table">
                      <thead>
                        <tr>
                          <th>Request</th>
                          <th>Careful alone</th>
                          <th>Careful + Proof Guard</th>
                          <th>Typical alone</th>
                          <th>Typical + Proof Guard</th>
                        </tr>
                      </thead>
                      <tbody>
                        {cases.map((c) => (
                          <tr key={c.id}>
                            <td>
                              {c.prompt}
                              <small>{c.note}</small>
                            </td>
                            <td>{cell(c, "careful", false)}</td>
                            <td>{cell(c, "careful", true)}</td>
                            <td>{cell(c, "typical", false)}</td>
                            <td>{cell(c, "typical", true)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              );
            })}
          </section>
        )}

        {vault && (
          <section className="pg-doc-sec">
            <h2>
              <span>02</span> The guarded vault, attacked
            </h2>
            <p>
              The real Squads v4 program and a real Jupiter route, copied from mainnet into a full Solana runtime ({vault.runtime.split(",")[0]}), at slot{" "}
              {vault.mainnetSlot.toLocaleString("en-US")} on {date(vault.at)}. {vault.passed} of {vault.passed + vault.failed} proven. Reproduce it: <code>scripts/vault-proof.ts</code>.
            </p>
            <div className="pg-board pg-proof-list">
              {vault.rows.map((r) => (
                <div key={r.name}>
                  <i className={r.ok ? "ok" : "bad"}>{r.ok ? "proven" : "failed"}</i>
                  <b>{r.name.replace(/^[\d.a-z]+ · /, "")}</b>
                  <p>{r.detail.replace(/Program log: /g, "").replace(/AnchorError thrown in [^.]+\.rs:\d+\. /g, "").slice(0, 220)}</p>
                </div>
              ))}
            </div>
            <a className="pg-link" href="/vault">
              Create a guarded vault →
            </a>
          </section>
        )}

        <section className="pg-doc-sec">
          <h2>
            <span>03</span> Every live check
          </h2>
          <p>
            Since {live.since ? date(live.since) : "launch"}, Proof Guard has checked <b>{live.total}</b> real trades from AI agents, the HTTP API, this site and Atlas. It stopped <b>{live.stopped}</b>,
            worth ${Math.round(live.usdStopped).toLocaleString("en-US")}, and let <b>{live.through}</b> through. Every one is on the <a href="/#live">live board</a> and at <code>/api/live</code>.
          </p>
        </section>
      </main>
      <SiteFoot />
    </div>
  );
}
