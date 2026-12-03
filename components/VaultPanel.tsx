"use client";

// The guarded vault, live on mainnet with your own wallet: create it, fund it, trade from it through Proof
// Guard, and try to drain it alone (simulated, free) to see Squads refuse.
import { VersionedTransaction } from "@solana/web3.js";
import { useEffect, useState } from "react";

const SOL = "So11111111111111111111111111111111111111112";
const KEY = "vault.multisig";
type Verdict = { decision: string; headline: string; checks: { id: string; title: string; status: string; text: string }[]; transaction: string | null; index: string | null; vault: string };
type Vault = { multisig: string; vault: string; guarded: boolean; why: string | null; owner: string | null; sol: number };

function provider(): any {
  const w = window as unknown as Record<string, any>;
  return w.phantom?.solana ?? w.solflare ?? w.backpack ?? w.solana;
}

async function signAndSend(b64: string): Promise<string> {
  const p = provider();
  const tx = VersionedTransaction.deserialize(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
  const r = await p.signAndSendTransaction(tx);
  return String(r?.signature ?? r);
}

async function post(body: unknown) {
  const r = await fetch("/api/vault", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error ?? "That didn't work.");
  return d;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const MARK: Record<string, string> = { pass: "✓", warn: "!", block: "✕" };

export default function VaultPanel({ guard }: { guard: string }) {
  const [owner, setOwner] = useState("");
  const [ms, setMs] = useState("");
  const [vault, setVault] = useState<Vault | null>(null);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [mint, setMint] = useState("JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN");
  const [usd, setUsd] = useState(5);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [sigs, setSigs] = useState<string[]>([]);
  const [bypass, setBypass] = useState<{ refused: boolean; error: string } | null>(null);

  useEffect(() => {
    try {
      setMs(localStorage.getItem(KEY) ?? "");
    } catch {}
  }, []);
  useEffect(() => {
    if (ms) refresh(ms);
  }, [ms]);

  async function refresh(m = ms) {
    const r = await fetch(`/api/vault?multisig=${m}`).then((x) => x.json());
    if (!r.error) setVault(r);
  }

  async function run(label: string, f: () => Promise<void>) {
    setErr("");
    setNote("");
    setBusy(label);
    try {
      await f();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy("");
    }
  }

  const connect = () =>
    run("connect", async () => {
      const p = provider();
      if (!p?.connect) throw new Error("No Solana wallet in this browser. Install Phantom, Solflare or Backpack.");
      const r = await p.connect();
      setOwner((r?.publicKey ?? p.publicKey).toString());
    });

  const create = () =>
    run("create", async () => {
      const d = await post({ action: "create", owner });
      const sig = await signAndSend(d.transaction);
      setSigs((s) => [...s, sig]);
      setNote("Creating your vault on Solana…");
      for (let i = 0; i < 20; i++) {
        await sleep(2000);
        const r = await fetch(`/api/vault?multisig=${d.multisig}`).then((x) => x.json());
        if (!r.error) {
          try {
            localStorage.setItem(KEY, d.multisig);
          } catch {}
          setMs(d.multisig);
          setVault(r);
          setNote("Your guarded vault exists. Send it some SOL from your wallet to trade from it.");
          return;
        }
      }
      throw new Error("The vault isn't visible yet. Check the transaction on Solscan, then reload.");
    });

  const trade = () =>
    run("trade", async () => {
      setVerdict(null);
      const d: Verdict = await post({ action: "swap", multisig: ms, inputMint: SOL, outputMint: mint, amountUsd: usd });
      setVerdict(d);
      if (!d.transaction) return;
      setNote("Proof Guard checked it and signed its half. Sign to put the trade in your vault.");
      const s1 = await signAndSend(d.transaction);
      setSigs((s) => [...s, s1]);
      setNote("Waiting for Solana, then you approve and execute…");
      for (let i = 0; i < 20; i++) {
        await sleep(2000);
        try {
          const e = await post({ action: "execute", multisig: ms, owner, index: d.index });
          const s2 = await signAndSend(e.transaction);
          setSigs((s) => [...s, s2]);
          setNote("Done: the trade ran from your vault, with Proof Guard's vote and yours.");
          await sleep(3000);
          await refresh();
          return;
        } catch (e) {
          if (i === 19) throw e;
        }
      }
    });

  const tryBypass = () =>
    run("bypass", async () => {
      setBypass(await post({ action: "bypass", multisig: ms, owner: owner || vault?.owner }));
    });

  return (
    <div className="vault-panel">
      <ol className="vault-steps">
        <li className={owner ? "done" : ""}>
          <b>1 · Connect the wallet that owns the vault</b>
          {owner ? <code>{owner}</code> : <button className="btn dark sm" onClick={connect} disabled={!!busy}>Connect wallet</button>}
        </li>
        <li className={vault ? "done" : ""}>
          <b>2 · Create a guarded vault</b>
          <small>A Squads multisig: you and Proof Guard (<code>{guard.slice(0, 6)}…{guard.slice(-4)}</code>), 2 of 2, no config authority. About 0.01 SOL of rent and fees.</small>
          {vault ? (
            <span className={`vault-state ${vault.guarded ? "ok" : "bad"}`}>
              {vault.guarded ? "Guarded" : `Not guarded: ${vault.why}`} · vault <code>{vault.vault}</code> · {vault.sol.toFixed(4)} SOL
            </span>
          ) : (
            <button className="btn dark sm" onClick={create} disabled={!owner || !!busy}>
              {busy === "create" ? "Creating…" : "Create my guarded vault"}
            </button>
          )}
        </li>
        <li className={vault && vault.sol > 0.02 ? "done" : ""}>
          <b>3 · Fund it</b>
          <small>Send SOL to the vault address from your wallet. Only you and Proof Guard together can ever move it.</small>
        </li>
        <li>
          <b>4 · Trade from the vault, through Proof Guard</b>
          <div className="vault-form">
            <input value={mint} onChange={(e) => setMint(e.target.value.trim())} placeholder="Token mint to buy" aria-label="Token mint" />
            <label>
              $<input type="number" min={1} max={100} value={usd} onChange={(e) => setUsd(Number(e.target.value))} aria-label="Dollars" />
            </label>
            <button className="btn dark sm" onClick={trade} disabled={!vault?.guarded || !owner || !!busy}>
              {busy === "trade" ? "Working…" : "Check and trade"}
            </button>
          </div>
          {verdict && (
            <div className={`guard ${verdict.decision}`}>
              <div className="guard-top">
                <span className={`verdict ${verdict.decision}`}>{verdict.decision === "block" ? "Blocked: no transaction exists" : "Allowed"}</span>
                <span className="trade-line">
                  <b>{verdict.headline}</b>
                </span>
              </div>
              <ul className="checks">
                {verdict.checks.map((c) => (
                  <li key={c.id} className={c.status}>
                    <span className="mark">{MARK[c.status]}</span>
                    <span>
                      <b>{c.title}</b> {c.text}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </li>
        <li>
          <b>5 · Try to drain it alone</b>
          <small>What a hijacked agent would do: create, approve and execute a transfer of everything, without Proof Guard. Simulated on mainnet against your vault, free.</small>
          <button className="btn sm" onClick={tryBypass} disabled={!vault || !!busy}>
            {busy === "bypass" ? "Simulating…" : "Try to drain my vault"}
          </button>
          {bypass && <span className={`vault-state ${bypass.refused ? "ok" : "bad"}`}>{bypass.refused ? `Refused by the Squads program: ${bypass.error}` : "Not refused: this vault isn't guarded."}</span>}
        </li>
      </ol>
      {note && <p className="foot-note">{note}</p>}
      {err && <p className="err">{err}</p>}
      {sigs.length > 0 && (
        <p className="foot-note">
          {sigs.map((s, i) => (
            <a key={s} href={`https://solscan.io/tx/${s}`} target="_blank" rel="noreferrer">
              transaction {i + 1}{" "}
            </a>
          ))}
        </p>
      )}
    </div>
  );
}
