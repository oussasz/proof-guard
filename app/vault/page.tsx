import { readFileSync } from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import "../landing.css";
import VaultPanel from "@/components/VaultPanel";
import { SiteFoot, SiteNav } from "@/components/landing/Chrome";
import { mono, sans } from "@/components/landing/fonts";
import { guardSigner } from "@/lib/vault";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "A wallet your AI agent can't drain · Proof Guard",
  description: "Proof Guard as a required co-signer: a Squads multisig where nothing leaves without Proof Guard's checks, and Proof Guard can never move funds alone.",
};

type Proof = { passed: number; failed: number };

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
    <div className={`pg ${sans.variable} ${mono.variable}`}>
      <SiteNav />
      <main className="pg-doc">
        <header className="pg-doc-head">
          <h1 className="pg-title">
            A wallet your AI agent <em>can&apos;t drain.</em>
          </h1>
          <p className="pg-lede">
            Advice can be ignored by a prompt-injected agent, a bug or a stolen key. A guarded vault can&apos;t. The funds sit in a Squads multisig with two members, the agent&apos;s owner and Proof
            Guard, and both must sign. Proof Guard signs only trades that pass its checks, and can never move funds on its own.
          </p>
        </header>

        <div className="pg-board">
          <div className="pg-score pg-proof-score">
            <div>
              <small>Keys</small>
              <b>2 of 2</b>
              <span>you: every permission · Proof Guard: vote only, never execute</span>
            </div>
            <div>
              <small>Program</small>
              <b>Squads v4</b>
              <span>the audited multisig most used on Solana; no new program</span>
            </div>
            <div>
              <small>Proven</small>
              <b>{p ? `${p.passed}/${p.passed + p.failed}` : "–"}</b>
              <span>
                attacks and trades on the real program · <a href="/proof">see each one</a>
              </span>
            </div>
          </div>
        </div>

        <section className="pg-doc-sec">
          <h2>
            <span>01</span> Try it with your own wallet, on mainnet
          </h2>
          <p>Your wallet signs everything that spends from it. Proof Guard&apos;s key{guard ? ` (${guard.slice(0, 6)}…${guard.slice(-4)})` : ""} holds no funds and can&apos;t execute.</p>
          <div className="pg-vault-panel">{guard ? <VaultPanel guard={guard} /> : <p className="err">This deployment has no co-signing key.</p>}</div>
        </section>

        <section className="pg-doc-sec">
          <h2>
            <span>02</span> From your agent
          </h2>
          <p>
            MCP tools <code>vault_swap</code> and <code>vault_execute</code>, or over HTTP: <code>POST /api/vault</code> with <code>create</code>, <code>swap</code> (Proof Guard&apos;s verdict and its
            signed half of the trade), <code>execute</code> and <code>bypass</code>. Code: <code>lib/vault.ts</code> in the{" "}
            <a href="https://github.com/oussasz/proof-guard" target="_blank" rel="noreferrer">
              repo
            </a>
            .
          </p>
        </section>
      </main>
      <SiteFoot />
    </div>
  );
}
