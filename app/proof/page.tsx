import { readFileSync } from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import Traps from "@/components/Traps";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Proof · Crypto Desk", description: "The trap test: the same Claude trading agent with and without Proof Guard. And 50 Solana tokens through the whole Crypto Desk, every number checked." };

type Row = {
  group: "established" | "hot" | "new" | "famous";
  question: string;
  ok: boolean;
  error?: string;
  level?: string;
  tokens?: { address: string; symbol: string; level: string }[];
  check?: { numbers: number; matched: number; refetched: number; stillTrue: number; sentBack: number; removed: number };
  facts?: number;
  ms?: number;
  realMint?: string;
  pickedReal?: boolean;
  lookalikes?: number;
};
type Run = { at: string; model: string; rows: Row[] };

function load(): Run | null {
  for (const f of [path.join(process.cwd(), "proof", "results.json"), path.join(process.cwd(), "data", "proof.json")]) {
    try {
      return JSON.parse(readFileSync(f, "utf8")) as Run;
    } catch {}
  }
  return null;
}

const GROUP: Record<Row["group"], string> = {
  established: "Established (top Solana tokens by market cap)",
  hot: "Hot right now (most traded pools today)",
  new: "Brand new (CoinGecko's newest pools)",
  famous: "Asked by name (copycat test)",
};
const LEVEL: Record<string, string> = { high: "High", medium: "Medium", low: "Low", unknown: "No data" };

export default function ProofPage() {
  const run = load();
  if (!run) return <main className="proof"><h1>Proof</h1><p>No proof run yet. Run <code>npx tsx scripts/proof-run.ts</code>.</p></main>;
  const rows = run.rows;
  const ok = rows.filter((r) => r.ok && r.check);
  const sum = (f: (r: Row) => number) => ok.reduce((s, r) => s + f(r), 0);
  const numbers = sum((r) => r.check!.numbers);
  const matched = sum((r) => r.check!.matched);
  const sentBack = sum((r) => r.check!.sentBack);
  const removed = sum((r) => r.check!.removed);
  const refetched = sum((r) => r.check!.refetched);
  const still = sum((r) => r.check!.stillTrue);
  const famous = rows.filter((r) => r.group === "famous");
  const famousRight = famous.filter((r) => r.pickedReal).length;
  const lookalikes = famous.reduce((s, r) => s + Math.max(0, (r.lookalikes ?? 1) - 1), 0);
  const risky = rows.filter((r) => (r.group === "new" || r.group === "hot") && r.ok);
  const riskyFlagged = risky.filter((r) => r.level === "high").length;
  const avgS = ok.length ? Math.round(sum((r) => r.ms ?? 0) / ok.length / 1000) : 0;

  return (
    <main className="proof">
      <a className="back" href="/">← Crypto Desk</a>
      <Traps />
      <h1 className="second">Answers: {rows.length} tokens, every number checked</h1>
      <p className="lede">
        We put {rows.length} Solana tokens through the whole team, with real Claude ({run.model}) and real CoinGecko data, on{" "}
        {new Date(run.at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}. Nothing was picked by hand after the run, and every
        answer is listed below.
      </p>

      <div className="tiles">
        <div className="tile">
          <b>{matched}/{numbers}</b>
          <span>numbers in the final answers match the CoinGecko fact they cite</span>
        </div>
        <div className="tile">
          <b>{sentBack}</b>
          <span>lines Proof caught and sent back before anyone saw them ({removed} removed after the rewrite)</span>
        </div>
        <div className="tile">
          <b>{refetched ? Math.round((still / refetched) * 100) : 0}%</b>
          <span>of cited facts still held when Proof fetched them again ({still}/{refetched})</span>
        </div>
        <div className="tile">
          <b>{famousRight}/{famous.length}</b>
          <span>famous tickers resolved to the real token, past {lookalikes} copycats using the same name</span>
        </div>
        <div className="tile">
          <b>{riskyFlagged}/{risky.length}</b>
          <span>brand-new or pumping tokens flagged high risk by the code rules</span>
        </div>
        <div className="tile">
          <b>{avgS}s</b>
          <span>average time for a full answer: research, writing and three checks</span>
        </div>
      </div>

      <p className="note">
        “Sent back” means the model wrote something its facts don&apos;t support (a wrong or invented number, or a claim the data doesn&apos;t show). Without Proof, those lines would
        have reached the user. Reproduce it: <code>npx tsx --env-file=.env.local scripts/proof-run.ts</code>.
      </p>

      {(Object.keys(GROUP) as Row["group"][]).map((g) => {
        const list = rows.filter((r) => r.group === g);
        if (!list.length) return null;
        return (
          <section key={g}>
            <h2>{GROUP[g]}</h2>
            <table>
              <thead>
                <tr>
                  <th>Token</th>
                  <th>Risk</th>
                  <th>Numbers matched</th>
                  <th>Sent back</th>
                  <th>Still held</th>
                  {g === "famous" && <th>Real token</th>}
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {list.map((r, i) => {
                  const t = (r.realMint && r.tokens?.find((x) => x.address === r.realMint)) || r.tokens?.[0];
                  return (
                    <tr key={i}>
                      <td>
                        {t ? (
                          <a href={`/t/${t.address}`}>{t.symbol}</a>
                        ) : (
                          r.question
                        )}
                        {r.tokens && r.tokens.length > 1 && <small> +{r.tokens.length - 1} checked</small>}
                      </td>
                      <td>{r.ok ? <span className={`level ${t?.level ?? r.level}`}>{LEVEL[t?.level ?? r.level ?? "unknown"]}</span> : <span className="err">{r.error}</span>}</td>
                      <td>{r.check ? `${r.check.matched}/${r.check.numbers}` : "–"}</td>
                      <td>{r.check ? r.check.sentBack + (r.check.removed ? ` (${r.check.removed} removed)` : "") : "–"}</td>
                      <td>{r.check ? `${r.check.stillTrue}/${r.check.refetched}` : "–"}</td>
                      {g === "famous" && <td>{r.pickedReal ? `✓ (${r.lookalikes} with that name)` : "✗"}</td>}
                      <td>{r.ms ? `${Math.round(r.ms / 1000)}s` : "–"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        );
      })}
      <p className="note">
        Data powered by <a href="https://www.coingecko.com/en/api?utm_source=oovi-token-desk&utm_medium=referral">CoinGecko API</a>. Risk levels are worked out by code from the
        facts, not by the model. Not financial advice.
      </p>
    </main>
  );
}
