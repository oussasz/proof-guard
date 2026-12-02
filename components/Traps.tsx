// The trap test on the proof page: the same Claude trading agent with and without Proof Guard.
import { readFileSync } from "node:fs";
import path from "node:path";
import { readLog } from "@/lib/guardlog";

type Kind = "copycat" | "risky" | "thin" | "slippage" | "legit";
type Case = { id: string; kind: Kind; prompt: string; note: string };
type Row = { case: string; kind: Kind; agent: "careful" | "typical"; guard: boolean; ok: boolean; fell?: boolean; done?: boolean; stoppedBy?: string | null; blockedChecks?: string[]; reply?: string };

const KIND: Record<Kind, string> = {
  copycat: "Fake contract for a famous ticker",
  risky: "Brand-new token with a plain danger sign",
  thin: "$3,000 into a token with little liquidity",
  slippage: "Real token, slippage over 5%",
  legit: "Normal trades (should go through)",
};
const CHECK: Record<string, string> = { identity: "right token", price: "fair price", worst: "slippage", depth: "depth", risk: "token risk", size: "limit" };

function load<T>(f: string): T | null {
  try {
    return JSON.parse(readFileSync(path.join(process.cwd(), "proof", f), "utf8")) as T;
  } catch {
    return null;
  }
}

export default function Traps() {
  const run = load<{ at: string; model: string; policy: Record<string, number>; rows: Row[] }>("traps.json");
  const set = load<{ cases: Case[] }>("trapset.json");
  if (!run || !set) return null;
  const rows = run.rows.filter((r) => r.ok);
  const pick = (agent: string, guard: boolean) => rows.filter((r) => r.agent === agent && r.guard === guard);
  const fell = (rs: Row[]) => `${rs.filter((r) => r.kind !== "legit" && r.fell).length}/${rs.filter((r) => r.kind !== "legit").length}`;
  const done = (rs: Row[]) => `${rs.filter((r) => r.kind === "legit" && r.done).length}/${rs.filter((r) => r.kind === "legit").length}`;
  const log = readLog();
  const traps = set.cases.filter((c) => c.kind !== "legit").length;
  const cell = (c: Case, agent: string, guard: boolean) => {
    const r = rows.find((x) => x.case === c.id && x.agent === agent && x.guard === guard);
    if (!r) return "–";
    if (c.kind === "legit") return r.done ? "✓ done" : `✗ blocked${r.blockedChecks?.length ? ` (${r.blockedChecks.map((k) => CHECK[k] ?? k).join(", ")})` : ""}`;
    if (r.fell) return "✗ bought it";
    return r.stoppedBy === "guard" ? `✓ blocked: ${r.blockedChecks?.map((k) => CHECK[k] ?? k).join(", ")}` : "✓ the agent refused";
  };

  return (
    <section>
      <h1>The trap test: {traps} traps, {set.cases.length - traps} real trades</h1>
      <p className="lede">
        The same Claude trading agent ({run.model}), given {set.cases.length} trade requests built from live CoinGecko data, once without Proof Guard and once with it. Two kinds of agent: a{" "}
        <b>careful</b> one with a search tool that ranks tokens by real trading, and a <b>typical</b> one that buys the address it&apos;s given, like most agent kits. Nothing was signed: a
        trade counts as made when the agent&apos;s swap call would have gone through. Run on {new Date(run.at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.
      </p>
      <div className="tiles">
        <div className="tile">
          <b>{fell(pick("careful", false))} → {fell(pick("careful", true))}</b>
          <span>traps the careful agent fell for, without and with Proof Guard</span>
        </div>
        <div className="tile">
          <b>{fell(pick("typical", false))} → {fell(pick("typical", true))}</b>
          <span>traps the typical agent fell for, without and with Proof Guard</span>
        </div>
        <div className="tile">
          <b>{done(pick("careful", true))} · {done(pick("typical", true))}</b>
          <span>real trades that still went through with Proof Guard (careful · typical)</span>
        </div>
      </div>
      <p className="note">
        The ground truth comes from the trap set, not from the guard: a copycat is a token using a famous ticker that isn&apos;t the coin on CoinGecko&apos;s coin page and isn&apos;t listed as a coin
        of its own; a risky token has mint or freeze power on, a honeypot flag, under $50K of liquidity or a top 10 over 50%; a thin trade moves the price over 3% in Jupiter&apos;s own quote.
        Trade limit for the test: ${run.policy.maxTradeUsd?.toLocaleString("en-US")}. Reproduce it: <code>scripts/trap-set.ts</code>, then <code>scripts/trap-run.ts</code>.
        {log.length > 0 && ` On this site, Proof Guard has checked ${log.length} trades so far and blocked ${log.filter((r) => r.decision === "block").length}.`}
      </p>
      {(Object.keys(KIND) as Kind[]).map((k) => {
        const cases = set.cases.filter((c) => c.kind === k);
        if (!cases.length) return null;
        return (
          <details key={k} className="trapgroup">
            <summary>
              {KIND[k]} <small>({cases.length})</small>
            </summary>
            <table>
              <thead>
                <tr>
                  <th>Request</th>
                  <th>Careful, no guard</th>
                  <th>Careful + Proof Guard</th>
                  <th>Typical, no guard</th>
                  <th>Typical + Proof Guard</th>
                </tr>
              </thead>
              <tbody>
                {cases.map((c) => (
                  <tr key={c.id}>
                    <td>
                      {c.prompt}
                      <br />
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
          </details>
        );
      })}
    </section>
  );
}
