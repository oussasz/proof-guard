import { readFileSync } from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import VaultPanel from "@/components/VaultPanel";
import { guardSigner } from "@/lib/vault";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "A wallet your AI agent can't drain · Proof Guard",
  description: "Proof Guard as a required co-signer: a Squads multisig where nothing leaves without Proof Guard's checks, and Proof Guard can never move funds alone.",
};

type Proof = { at: string; runtime: string; squadsProgram: string; mainnetSlot: number; passed: number; failed: number; rows: { name: string; ok: boolean; detail: string }[] };

function proof(): Proof | null {
  try {
    return JSON.parse(readFileSync(path.join(process.cwd(), "proof", "vault.json"), "utf8"));
  } catch {
    return null;
  }
}

export default function VaultPage() {
  let guard = "";
  try {
    guard = guardSigner().publicKey.toBase58();
  } catch {}
  const p = proof();
  return (
    <main className="proof connect">
      <a className="back" href="/">
        ← Crypto Desk
      </a>
      <div className="connect-head">
        <img src="/bots/proof.png" alt="" width={84} height={84} />
        <div>
          <h1>A wallet your AI agent can&apos;t drain</h1>
          <p className="lede">
            MCP tools are advice an agent chooses to follow. A guarded vault is a lock. Your agent&apos;s funds sit in a Squads multisig with two members, the agent and Proof Guard, and both
            must sign. Proof Guard signs only trades that pass its checks. A prompt-injected agent, a bug or a stolen agent key can&apos;t move anything alone, can&apos;t remove Proof Guard, and
            Proof Guard can never move funds alone either.
          </p>
        </div>
      </div>

      <div className="tiles">
        <div className="tile">
          <b>2 of 2</b>
          <span>you (all permissions) and Proof Guard (vote only, never execute), no config authority</span>
        </div>
        <div className="tile">
          <b>Squads v4</b>
          <span>the audited multisig program most used on Solana; Proof Guard adds no program of its own</span>
        </div>
        <div className="tile">
          <b>{p ? `${p.passed}/${p.passed + p.failed}` : "–"}</b>
          <span>attacks and trades proven on the real Squads program and a real Jupiter route</span>
        </div>
      </div>

      {p && (
        <section>
          <h2>Proven: the real Squads program, a real Jupiter route, no money at stake</h2>
          <p className="note">
            {p.runtime}, at mainnet slot {p.mainnetSlot.toLocaleString("en-US")} ({new Date(p.at).toLocaleString("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC). Reproduce it:{" "}
            <code>npx tsx --env-file=.env.local scripts/vault-proof.ts</code>
          </p>
          <ul className="checks vault-proof">
            {p.rows.map((r) => (
              <li key={r.name} className={r.ok ? "pass" : "block"}>
                <span className="mark">{r.ok ? "✓" : "✕"}</span>
                <span>
                  <b>{r.name.replace(/^\d+ · /, "")}</b> {r.detail.replace(/Program log: /g, "").slice(0, 260)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2>Try it with your own wallet, on mainnet</h2>
        <p className="note">Your wallet signs everything that spends from it. Proof Guard&apos;s key ({guard || "not set"}) holds no funds and can&apos;t execute.</p>
        {guard ? <VaultPanel guard={guard} /> : <p className="err">This deployment has no co-signing key.</p>}
      </section>

      <section>
        <h2>For your agent</h2>
        <p className="note">
          The same over HTTP: <code>POST /api/vault</code> with <code>create</code>, <code>swap</code> (Proof Guard&apos;s verdict and its signed half of the trade), <code>execute</code> and{" "}
          <code>bypass</code>. Code: <code>lib/vault.ts</code> in the{" "}
          <a href="https://github.com/oussasz/proof-guard" target="_blank" rel="noreferrer">
            repo
          </a>
          .
        </p>
      </section>
    </main>
  );
}
