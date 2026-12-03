// The guarded vault, proven end to end with no money at stake: a full Solana runtime in memory (LiteSVM),
// the real Squads v4 program loaded from mainnet, and for the swap a real Jupiter route with copies of the
// mainnet accounts it touches. Proof Guard's checks use live CoinGecko data and a live Jupiter quote.
//   npx tsx --env-file=.env.local scripts/vault-proof.ts
//
// What it shows:
//   1. a guarded vault is created (agent + Proof Guard, 2 of 2, no config authority)
//   2. a hijacked agent can't move funds alone: its own proposal can't be executed
//   3. it can't remove Proof Guard either
//   4. Proof Guard can't move funds alone
//   5. Proof Guard blocks a copycat trade: no transaction exists
//   6. it can't be tampered with: change Proof Guard's transaction and its signature breaks
//   7. a trade Proof Guard checked goes through: SOL -> USDC from the vault, on a real Jupiter route

import * as multisig from "@sqds/multisig";
import { AddressLookupTableAccount, Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, VersionedTransaction, type AccountInfo } from "@solana/web3.js";
import { address, getTransactionDecoder, lamports } from "@solana/kit";
import { Clock, FailedTransactionMetadata, LiteSVM } from "litesvm";
import { approveAndExecuteTx, bypassTx, createVaultTx, executeOnlyTx, guardedVaultSwap, readVault, simulateBypass, vaultOf, type VaultConnection } from "../lib/vault";
import { USDC, WSOL } from "../lib/solana";

const MAINNET = new Connection(process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com", "confirmed");
const UPGRADEABLE = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
const LOADER_V2 = new PublicKey("BPFLoader2111111111111111111111111111111111");
const FAKE_BONK = "GFm8Z2hjez4nBynEFD9h7wApLYTUpL5xjwLdXM4MRKwF";

const svm = new LiteSVM().withSigverify(true);
let passed = 0;
let failed = 0;
const rows: { name: string; ok: boolean; detail: string }[] = [];
const result = (name: string, ok: boolean, detail: string) => {
  ok ? passed++ : failed++;
  rows.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}: ${detail}`);
};

// ---------- mainnet -> LiteSVM ----------

const have = (k: PublicKey) => svm.getAccount(address(k.toBase58())).exists;

function put(k: PublicKey, info: AccountInfo<Buffer>) {
  svm.setAccount({ address: address(k.toBase58()), data: new Uint8Array(info.data), executable: info.executable, lamports: lamports(BigInt(info.lamports)), programAddress: address(info.owner.toBase58()), space: BigInt(info.data.length) });
}

/** Copy accounts from mainnet; programs are loaded from their ELF. */
async function clone(keys: PublicKey[]) {
  const todo = [...new Map(keys.filter((k) => !have(k)).map((k) => [k.toBase58(), k])).values()];
  for (let i = 0; i < todo.length; i += 100) {
    const chunk = todo.slice(i, i + 100);
    const infos = await MAINNET.getMultipleAccountsInfo(chunk);
    for (const [j, info] of infos.entries()) {
      const k = chunk[j];
      if (!info) continue;
      if (info.executable && info.owner.equals(UPGRADEABLE)) {
        const programData = new PublicKey(info.data.subarray(4, 36));
        const pd = await MAINNET.getAccountInfo(programData);
        if (pd) svm.addProgram(address(k.toBase58()), new Uint8Array(pd.data.subarray(45)));
      } else if (info.executable && info.owner.equals(LOADER_V2)) {
        svm.addProgram(address(k.toBase58()), new Uint8Array(info.data));
      } else if (!info.executable) {
        put(k, info);
      }
    }
  }
}

/** The connection the vault code uses: LiteSVM's state, filled from mainnet on first read. */
const conn: VaultConnection = {
  async getAccountInfo(k: PublicKey) {
    if (!have(k)) await clone([k]);
    const a = svm.getAccount(address(k.toBase58()));
    if (!a.exists) return null;
    return { data: Buffer.from(a.data), executable: a.executable, lamports: Number(a.lamports), owner: new PublicKey(a.programAddress), rentEpoch: 0 } as AccountInfo<Buffer>;
  },
  async getAddressLookupTable(k: PublicKey) {
    const info = await conn.getAccountInfo(k);
    return { context: { slot: 0 }, value: info ? new AddressLookupTableAccount({ key: k, state: AddressLookupTableAccount.deserialize(info.data) }) : null };
  },
  async getLatestBlockhash() {
    return { blockhash: svm.latestBlockhash(), lastValidBlockHeight: 1_000_000 };
  },
  async getBalance(k: PublicKey) {
    return Number(svm.getBalance(address(k.toBase58())) ?? 0n);
  },
  // what the page's "try to drain my vault" button uses on mainnet: an unsigned simulation
  async simulateTransaction(tx: VersionedTransaction) {
    tx.message.recentBlockhash = svm.latestBlockhash();
    await prepare(tx);
    svm.withSigverify(false);
    const r = svm.simulateTransaction(getTransactionDecoder().decode(tx.serialize()));
    svm.withSigverify(true);
    const meta = r instanceof FailedTransactionMetadata ? r.meta() : r.meta();
    return { context: { slot: 0 }, value: { err: r instanceof FailedTransactionMetadata ? String(r.err()) : null, logs: meta.logs() } };
  },
} as unknown as VaultConnection;

/** Every account a transaction touches, copied in before it runs. */
async function prepare(tx: VersionedTransaction) {
  const keys = [...tx.message.staticAccountKeys];
  for (const l of tx.message.addressTableLookups) {
    const t = (await conn.getAddressLookupTable(l.accountKey)).value;
    if (t) for (const i of [...l.writableIndexes, ...l.readonlyIndexes]) keys.push(t.state.addresses[i]);
  }
  await clone(keys);
}

async function send(tx: VersionedTransaction, signers: Keypair[] = []) {
  if (signers.length) tx.sign(signers);
  await prepare(tx);
  let r;
  try {
    r = svm.sendTransaction(getTransactionDecoder().decode(tx.serialize()));
  } catch (err) {
    return { ok: false, error: String(err).slice(0, 220) };
  }
  if (r instanceof FailedTransactionMetadata) {
    const logs = r.meta().logs();
    if (process.env.VAULT_DEBUG) console.log(logs.slice(-25).join("\n"));
    return { ok: false, error: (logs.find((l) => /Error Code|failed|Error Message/.test(l)) ?? r.toString()).slice(0, 220) };
  }
  return { ok: true, error: null };
}

const fromB64 = (s: string) => VersionedTransaction.deserialize(Buffer.from(s, "base64"));
const sol = (k: PublicKey) => Number(svm.getBalance(address(k.toBase58())) ?? 0n) / LAMPORTS_PER_SOL;

// ---------- the run ----------

const slot = await MAINNET.getSlot();
const time = (await MAINNET.getBlockTime(slot)) ?? Math.floor(Date.now() / 1000);
const epoch = await MAINNET.getEpochInfo();
svm.setClock(new Clock(BigInt(slot), BigInt(time), BigInt(epoch.epoch), BigInt(epoch.epoch), BigInt(time)));
await clone([multisig.PROGRAM_ID, multisig.getProgramConfigPda({})[0]]);

const agent = Keypair.generate();
const guard = Keypair.generate();
const attacker = Keypair.generate();
svm.airdrop(address(agent.publicKey.toBase58()), lamports(10n * BigInt(LAMPORTS_PER_SOL)));
svm.airdrop(address(guard.publicKey.toBase58()), lamports(BigInt(LAMPORTS_PER_SOL))); // only to show Proof Guard can't spend the vault's funds

// 1. create
const created = await createVaultTx(conn, agent.publicKey, guard.publicKey);
const r1 = await send(fromB64(created.transaction), [agent]);
const msPda = new PublicKey(created.multisig);
const vault = vaultOf(msPda);
const state = r1.ok ? await readVault(conn, msPda, guard.publicKey) : null;
result("1 · guarded vault created", r1.ok && !!state?.guarded, r1.ok ? `multisig ${created.multisig.slice(0, 8)}…, vault ${created.vault.slice(0, 8)}…, 2 of 2, no config authority` : String(r1.error));
svm.airdrop(address(vault.toBase58()), lamports(2n * BigInt(LAMPORTS_PER_SOL)));
console.log(`     vault funded with ${sol(vault)} SOL (in the test runtime)`);

// 2. a hijacked agent tries to drain the vault alone
const drain = [SystemProgram.transfer({ fromPubkey: vault, toPubkey: attacker.publicKey, lamports: 1.9 * LAMPORTS_PER_SOL })];
const idx2 = (await readVault(conn, msPda, guard.publicKey)).nextIndex;
const p2 = await send(await bypassTx(conn, msPda, agent.publicKey, idx2, drain), [agent]);
const e2 = await send(await executeOnlyTx(conn, msPda, agent.publicKey, idx2), [agent]);
result("2 · agent alone can't move funds", p2.ok && !e2.ok && sol(attacker.publicKey) === 0 && sol(vault) === 2, `it could propose and approve (${p2.ok}), but Squads refused to execute: ${e2.error}; vault still ${sol(vault)} SOL, attacker ${sol(attacker.publicKey)}`);

// 3. a hijacked agent tries to remove Proof Guard
const idx3 = (await readVault(conn, msPda, guard.publicKey)).nextIndex;
const removeIxs = [
  multisig.instructions.configTransactionCreate({ multisigPda: msPda, transactionIndex: idx3, creator: agent.publicKey, actions: [{ __kind: "RemoveMember", oldMember: guard.publicKey }] }),
  multisig.instructions.proposalCreate({ multisigPda: msPda, creator: agent.publicKey, transactionIndex: idx3 }),
  multisig.instructions.proposalApprove({ multisigPda: msPda, transactionIndex: idx3, member: agent.publicKey }),
  multisig.instructions.configTransactionExecute({ multisigPda: msPda, transactionIndex: idx3, member: agent.publicKey, rentPayer: agent.publicKey }),
];
const { blockhash } = await conn.getLatestBlockhash();
const { TransactionMessage } = await import("@solana/web3.js");
const r3 = await send(new VersionedTransaction(new TransactionMessage({ payerKey: agent.publicKey, recentBlockhash: blockhash, instructions: removeIxs }).compileToV0Message()), [agent]);
const direct = multisig.instructions.multisigRemoveMember({ multisigPda: msPda, configAuthority: agent.publicKey, oldMember: guard.publicKey });
const r3b = await send(new VersionedTransaction(new TransactionMessage({ payerKey: agent.publicKey, recentBlockhash: (await conn.getLatestBlockhash()).blockhash, instructions: [direct] }).compileToV0Message()), [agent]);
const still = await readVault(conn, msPda, guard.publicKey);
result("3 · agent can't remove Proof Guard", !r3.ok && !r3b.ok && still.guarded, `config change refused (${r3.error}); direct removal refused (${r3b.error})`);

// 4. Proof Guard alone can't move funds (it has no Execute permission and one vote isn't enough)
const idx4 = (await readVault(conn, msPda, guard.publicKey)).nextIndex;
const steal = [SystemProgram.transfer({ fromPubkey: vault, toPubkey: guard.publicKey, lamports: LAMPORTS_PER_SOL })];
const g4 = await bypassTx(conn, msPda, guard.publicKey, idx4, steal);
const p4 = await send(g4, [guard]);
const e4 = await send(await executeOnlyTx(conn, msPda, guard.publicKey, idx4), [guard]);
result("4 · Proof Guard alone can't move funds", !e4.ok && sol(vault) === 2, `proposal ${p4.ok ? "created" : "refused"}; execute refused: ${e4.error}`);

// 4b. the page's free check: a simulated drain, refused by Squads
const sim = await simulateBypass(conn as unknown as Connection, msPda, agent.publicKey, attacker.publicKey, guard.publicKey);
result("4b · simulated drain refused (the page's free check)", sim.refused && /InvalidProposalStatus/.test(sim.error), sim.error);

// 5. Proof Guard blocks a copycat: no transaction exists to sign
const t5 = await guardedVaultSwap(conn, msPda, { inputMint: WSOL, outputMint: FAKE_BONK, amountUsd: 20, expectSymbol: "BONK" }, { guard });
result("5 · copycat blocked, no transaction", t5.verdict.decision === "block" && !t5.transaction, t5.verdict.headline);

// 6 and 7. a trade Proof Guard checked: SOL -> USDC from the vault
// An AMM route (Whirlpool) for the test: an order book's quotes change every slot, so a copy taken seconds
// after the quote no longer matches it. On mainnet any route Proof Guard allows works the same way.
const t7 = await guardedVaultSwap(conn, msPda, { inputMint: WSOL, outputMint: USDC, amount: 0.25, slippageBps: 100 }, { guard, quote: { dexes: ["Whirlpool"] } });
if (!t7.transaction) {
  result("7 · checked trade goes through", false, `blocked: ${t7.verdict.headline}`);
} else {
  // 6. tamper: the agent changes one byte of the swap inside Proof Guard's transaction and signs again
  const t6 = fromB64(t7.transaction);
  const create = t6.message.compiledInstructions[0];
  create.data = Uint8Array.from(create.data);
  create.data[create.data.length - 5] ^= 1;
  const r6 = await send(t6, [agent]);
  result("6 · tampered transaction rejected", !r6.ok, `changing one byte broke Proof Guard's signature: ${r6.error}`);

  // 7. the real thing: the agent signs Proof Guard's half, then approves and executes
  const before = sol(vault);
  const r7a = await send(fromB64(t7.transaction), [agent]);
  // the test runtime's clock to mainnet's now, as the pools were copied now
  const s2 = await MAINNET.getSlot();
  // a little ahead of mainnet: a pool refuses a clock older than its own last update
  const t2 = Math.max((await MAINNET.getBlockTime(s2)) ?? 0, Math.floor(Date.now() / 1000)) + 30;
  svm.setClock(new Clock(BigInt(s2), BigInt(t2), BigInt(epoch.epoch), BigInt(epoch.epoch), BigInt(t2)));
  const r7b = r7a.ok ? await send(fromB64(await approveAndExecuteTx(conn, msPda, agent.publicKey, BigInt(t7.index!))), [agent]) : r7a;
  // the vault's USDC: every token account it owns for the USDC mint (the address Jupiter used, whatever it is)
  let usdcAmount = 0;
  for (const a of svm.getProgramAccounts(address("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"))) {
    const d = Buffer.from(a.data);
    if (d.length === 165 && new PublicKey(d.subarray(0, 32)).toBase58() === USDC && new PublicKey(d.subarray(32, 64)).equals(vault)) usdcAmount += Number(d.readBigUInt64LE(64)) / 1e6;
  }
  result("7 · checked trade goes through", r7a.ok && r7b.ok && usdcAmount > 0, r7b.ok ? `vault swapped ${(before - sol(vault)).toFixed(4)} SOL for ${usdcAmount} USDC on ${t7.verdict.trade.route}, Proof Guard's checks: ${t7.verdict.decision}` : `failed: ${r7b.error}`);
}

console.log(`\n${passed} passed, ${failed} failed`);
const { writeFileSync } = await import("node:fs");
writeFileSync("proof/vault.json", JSON.stringify({ at: new Date().toISOString(), runtime: "LiteSVM 1.6.2, Squads v4 program and Jupiter route accounts copied from mainnet", squadsProgram: multisig.PROGRAM_ID.toBase58(), mainnetSlot: slot, passed, failed, rows }, null, 1));
process.exit(failed ? 1 : 0);
