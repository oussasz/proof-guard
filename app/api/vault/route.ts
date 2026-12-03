// The guarded vault over HTTP (lib/vault.ts): Proof Guard as a required co-signer of an agent's wallet.
//   GET  /api/vault                         -> Proof Guard's co-signer address and how it works
//   GET  /api/vault?multisig=<address>      -> is it guarded, the vault address and its SOL
//   POST { action: "create", owner }        -> the transaction that creates a guarded vault (owner signs)
//   POST { action: "swap", multisig, inputMint, outputMint, amountUsd | amount, slippageBps?, symbol? }
//        -> Proof Guard's verdict and, if it passes, its half of the trade (owner signs as payer)
//   POST { action: "execute", multisig, owner, index } -> the owner's approve + execute transaction
//   POST { action: "bypass", multisig, owner } -> a mainnet simulation of the owner trying to drain the vault alone
// Nothing here signs for the owner or holds the owner's key. Proof Guard's own key holds no funds.

import { Connection, PublicKey } from "@solana/web3.js";
import { logVerdict } from "@/lib/guardlog";
import { allow } from "@/lib/limit";
import { describe } from "@/lib/mcp-tools";
import { isAddress } from "@/lib/solana";
import { approveAndExecuteTx, createVaultTx, guardSigner, guardedVaultSwap, readVault, simulateBypass } from "@/lib/vault";
import * as multisig from "@sqds/multisig";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "content-type, x-api-key" };
const conn = () => new Connection(process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com", "confirmed");
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });
const key = (v: unknown, what: string) => {
  const s = String(v ?? "");
  if (!isAddress(s)) throw new Error(`${what} must be a Solana address.`);
  return new PublicKey(s);
};

export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });

export async function GET(req: Request) {
  try {
    const guard = guardSigner().publicKey;
    const ms = new URL(req.url).searchParams.get("multisig");
    if (!ms) {
      return json({
        guard: guard.toBase58(),
        squadsProgram: multisig.PROGRAM_ID.toBase58(),
        how: "A Squads v4 multisig with two members: your wallet (all permissions) and Proof Guard (initiate + vote, never execute), threshold 2, no config authority. Nothing leaves the vault without Proof Guard's approval, and Proof Guard can never move funds alone.",
      });
    }
    const c = conn();
    const state = await readVault(c, key(ms, "multisig"), guard);
    const sol = (await c.getBalance(new PublicKey(state.vault))) / 1e9;
    return json({ ...state, nextIndex: state.nextIndex.toString(), sol });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "Couldn't read the vault." }, 400);
  }
}

export async function POST(req: Request) {
  const limited = allow(req, "vault", 30);
  if (limited) return json({ error: limited }, 429);
  const b = await req.json().catch(() => ({}));
  try {
    const c = conn();
    const guard = guardSigner();
    if (b.action === "create") return json(await createVaultTx(c, key(b.owner, "owner"), guard.publicKey));
    if (b.action === "swap") {
      const t = await guardedVaultSwap(c, key(b.multisig, "multisig"), { inputMint: String(b.inputMint), outputMint: String(b.outputMint), amountUsd: Number(b.amountUsd) || undefined, amount: Number(b.amount) || undefined, slippageBps: Number(b.slippageBps) || 50, expectSymbol: b.symbol ? String(b.symbol) : undefined }, { guard });
      logVerdict(t.verdict, "vault");
      const v = t.verdict;
      return json({ decision: v.decision, headline: v.headline, checks: v.checks, trade: v.trade, explanation: describe(v), transaction: t.transaction, index: t.index, vault: t.vault });
    }
    if (b.action === "execute") return json({ transaction: await approveAndExecuteTx(c, key(b.multisig, "multisig"), key(b.owner, "owner"), BigInt(String(b.index))) });
    if (b.action === "bypass") return json(await simulateBypass(c, key(b.multisig, "multisig"), key(b.owner, "owner"), key(b.to ?? b.owner, "to"), guard.publicKey));
    return json({ error: "action must be create, swap, execute or bypass." }, 400);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "That didn't work." }, 400);
  }
}
