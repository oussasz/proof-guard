// The guarded vault: Proof Guard as a required co-signer of an agent's wallet.
//
// The vault is a Squads v4 multisig (the audited multisig program most used on Solana) with two members:
//   - the agent (or its owner): Initiate + Vote + Execute
//   - Proof Guard:              Initiate + Vote, never Execute
// threshold 2, no config authority. So:
//   - nothing leaves the vault without Proof Guard's approval, whatever the agent does (prompt injection,
//     a bug, a stolen agent key): the Squads program itself refuses to execute;
//   - the agent can't remove Proof Guard or lower the threshold: config changes need both votes too;
//   - Proof Guard can never move funds: it can't execute, and one vote is never enough.
//
// A trade: Proof Guard checks it (lib/guard.ts); if it passes, Proof Guard builds the Jupiter swap for the
// vault, creates the vault transaction and the proposal, and approves it, all in one transaction it signs.
// The agent pays the fee and rent and signs too, but can't change a byte without breaking Proof Guard's
// signature. Then the agent approves and executes. Nothing else ever gets Proof Guard's vote.

import * as multisig from "@sqds/multisig";
import {
  AddressLookupTableAccount,
  ComputeBudgetProgram,
  SystemProgram,
  Keypair,
  PublicKey,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
  type Connection,
} from "@solana/web3.js";
import { guardTrade, type Intent, type Policy, type Verdict } from "./guard";
import { swapInstructions, type JupInstruction, type QuoteOptions } from "./jupiter";

const { Permission, Permissions } = multisig.types;

/** What vault code needs from a connection: a real Connection, or a stand-in over a local test validator. */
export type VaultConnection = Pick<Connection, "getAccountInfo" | "getAddressLookupTable" | "getLatestBlockhash">;

/** Proof Guard's own co-signing key: PROOF_GUARD_SIGNER as a JSON array of 64 bytes. It holds no funds. */
export function guardSigner(): Keypair {
  const raw = process.env.PROOF_GUARD_SIGNER;
  if (!raw) throw new Error("This Proof Guard has no co-signing key (PROOF_GUARD_SIGNER).");
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw)));
}

const b64 = (tx: VersionedTransaction) => Buffer.from(tx.serialize()).toString("base64");

async function v0(conn: VaultConnection, payer: PublicKey, ixs: TransactionInstruction[], alts: AddressLookupTableAccount[] = []): Promise<VersionedTransaction> {
  const { blockhash } = await conn.getLatestBlockhash();
  return new VersionedTransaction(new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message(alts));
}

export const vaultOf = (multisigPda: PublicKey) => multisig.getVaultPda({ multisigPda, index: 0 })[0];

// ---------- creating a guarded vault ----------

/**
 * The transaction that creates a guarded vault for `owner` (the agent's or the person's wallet). It is
 * signed here by a one-time create key; the owner signs it as fee payer and sends it.
 */
export async function createVaultTx(conn: VaultConnection, owner: PublicKey, guard: PublicKey): Promise<{ transaction: string; multisig: string; vault: string }> {
  const createKey = Keypair.generate();
  const [multisigPda] = multisig.getMultisigPda({ createKey: createKey.publicKey });
  const [programConfigPda] = multisig.getProgramConfigPda({});
  const info = await conn.getAccountInfo(programConfigPda);
  if (!info) throw new Error("The Squads program config isn't on this cluster.");
  const [config] = multisig.accounts.ProgramConfig.fromAccountInfo(info);
  const ix = multisig.instructions.multisigCreateV2({
    treasury: config.treasury,
    creator: owner,
    multisigPda,
    configAuthority: null, // no one can change the rules alone
    threshold: 2,
    members: [
      { key: owner, permissions: Permissions.all() },
      { key: guard, permissions: Permissions.fromPermissions([Permission.Initiate, Permission.Vote]) },
    ],
    timeLock: 0,
    createKey: createKey.publicKey,
    rentCollector: owner, // the owner gets back the rent of closed transactions
    memo: "Proof Guard vault",
  });
  const tx = await v0(conn, owner, [ix]);
  tx.sign([createKey]);
  return { transaction: b64(tx), multisig: multisigPda.toBase58(), vault: vaultOf(multisigPda).toBase58() };
}

// ---------- reading a vault ----------

export type VaultState = { multisig: string; vault: string; guarded: boolean; why: string | null; owner: string | null; nextIndex: bigint };

/** Is this multisig really guarded: Proof Guard a voter, every voter needed, and no one able to change the rules alone? */
export async function readVault(conn: VaultConnection, multisigPda: PublicKey, guard: PublicKey): Promise<VaultState> {
  const info = await conn.getAccountInfo(multisigPda);
  if (!info) throw new Error("No multisig at this address.");
  const [ms] = multisig.accounts.Multisig.fromAccountInfo(info);
  const voters = ms.members.filter((m) => (m.permissions.mask & Permission.Vote) !== 0);
  const guardMember = ms.members.find((m) => m.key.equals(guard));
  const owner = ms.members.find((m) => !m.key.equals(guard) && (m.permissions.mask & Permission.Execute) !== 0);
  const why = !guardMember || (guardMember.permissions.mask & Permission.Vote) === 0
    ? "Proof Guard isn't a voting member of this multisig."
    : ms.threshold < voters.length
      ? `Its threshold (${ms.threshold}) is lower than its ${voters.length} voters, so Proof Guard's vote isn't required.`
      : !ms.configAuthority.equals(PublicKey.default)
        ? "It has a config authority that could remove Proof Guard alone."
        : (guardMember.permissions.mask & Permission.Execute) !== 0
          ? "Proof Guard must not have Execute permission."
          : null;
  return { multisig: multisigPda.toBase58(), vault: vaultOf(multisigPda).toBase58(), guarded: !why, why, owner: owner?.key.toBase58() ?? null, nextIndex: BigInt(multisig.utils.toBigInt(ms.transactionIndex)) + 1n };
}

// ---------- a guarded trade from the vault ----------

const toIx = (i: JupInstruction) => new TransactionInstruction({ programId: new PublicKey(i.programId), keys: i.accounts.map((a) => ({ pubkey: new PublicKey(a.pubkey), isSigner: a.isSigner, isWritable: a.isWritable })), data: Buffer.from(i.data, "base64") });

async function lookupTables(conn: VaultConnection, keys: string[]): Promise<AddressLookupTableAccount[]> {
  const out: AddressLookupTableAccount[] = [];
  for (const k of keys) {
    const { value } = await conn.getAddressLookupTable(new PublicKey(k));
    if (value) out.push(value);
  }
  return out;
}

/** The vault transaction message for a swap Proof Guard checked: Jupiter's setup, swap and cleanup, run by the vault. */
export async function vaultSwapMessage(conn: VaultConnection, vault: PublicKey, verdict: Verdict): Promise<{ message: TransactionMessage; alts: AddressLookupTableAccount[] }> {
  const si = await swapInstructions(verdict.quote, vault.toBase58());
  // Compute budget instructions can't run inside the vault: the outer transaction sets the budget.
  const ixs = [...si.setupInstructions, si.swapInstruction, ...(si.cleanupInstruction ? [si.cleanupInstruction] : [])].map(toIx);
  const alts = await lookupTables(conn, si.addressLookupTableAddresses);
  const { blockhash } = await conn.getLatestBlockhash();
  return { message: new TransactionMessage({ payerKey: vault, recentBlockhash: blockhash, instructions: ixs }), alts };
}

/**
 * Proof Guard's half of a vault trade, from a message it built itself: create the vault transaction and
 * the proposal, and approve it, in one transaction signed by Proof Guard. The owner pays and signs too.
 */
export async function guardProposeTx(conn: VaultConnection, multisigPda: PublicKey, owner: PublicKey, guard: Keypair, index: bigint, message: TransactionMessage, alts: AddressLookupTableAccount[]): Promise<VersionedTransaction> {
  const ixs = [
    multisig.instructions.vaultTransactionCreate({ multisigPda, transactionIndex: index, creator: guard.publicKey, rentPayer: owner, vaultIndex: 0, ephemeralSigners: 0, transactionMessage: message, addressLookupTableAccounts: alts, memo: "Proof Guard" }),
    multisig.instructions.proposalCreate({ multisigPda, creator: guard.publicKey, rentPayer: owner, transactionIndex: index }),
    multisig.instructions.proposalApprove({ multisigPda, transactionIndex: index, member: guard.publicKey }),
  ];
  const tx = await v0(conn, owner, ixs);
  tx.sign([guard]);
  return tx;
}

export type VaultTrade = { verdict: Verdict; transaction: string | null; index: string | null; vault: string };

/** Check a trade from the vault; if it passes, Proof Guard's half of it (see guardProposeTx). */
export async function guardedVaultSwap(conn: VaultConnection, multisigPda: PublicKey, intent: Omit<Intent, "inputMint"> & { inputMint: string }, opts: { policy?: Partial<Policy>; guard?: Keypair; quote?: QuoteOptions } = {}): Promise<VaultTrade> {
  const guard = opts.guard ?? guardSigner();
  const state = await readVault(conn, multisigPda, guard.publicKey);
  if (!state.guarded) throw new Error(`Proof Guard won't co-sign for this multisig: ${state.why}`);
  if (!state.owner) throw new Error("This multisig has no member who can execute.");
  // A vault transaction runs inside one Solana transaction with the multisig's own accounts: keep the route small.
  const verdict = await guardTrade(intent, { policy: opts.policy, quote: { maxAccounts: 24, ...opts.quote } });
  const vault = vaultOf(multisigPda);
  if (verdict.decision === "block") return { verdict, transaction: null, index: null, vault: vault.toBase58() };
  const { message, alts } = await vaultSwapMessage(conn, vault, verdict);
  const tx = await guardProposeTx(conn, multisigPda, new PublicKey(state.owner), guard, state.nextIndex, message, alts);
  return { verdict, transaction: b64(tx), index: state.nextIndex.toString(), vault: vault.toBase58() };
}

/** The owner's half: approve and execute vault transaction `index`. Unsigned; the owner signs and sends. */
export async function approveAndExecuteTx(conn: VaultConnection, multisigPda: PublicKey, owner: PublicKey, index: bigint): Promise<string> {
  const exec = await multisig.instructions.vaultTransactionExecute({ connection: conn as Connection, multisigPda, transactionIndex: index, member: owner });
  const ixs = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 1_200_000 }),
    multisig.instructions.proposalApprove({ multisigPda, transactionIndex: index, member: owner }),
    exec.instruction,
  ];
  return b64(await v0(conn, owner, ixs, exec.lookupTableAccounts));
}

// ---------- the bypass, for the demo and the tests ----------

/**
 * What a hijacked agent would try: create, approve and execute a vault transaction on its own (here, sending
 * everything to `to`). The Squads program refuses to execute it: it has one approval of the two required.
 */
export async function bypassTx(conn: VaultConnection, multisigPda: PublicKey, owner: PublicKey, index: bigint, innerIxs: TransactionInstruction[]): Promise<VersionedTransaction> {
  const vault = vaultOf(multisigPda);
  const { blockhash } = await conn.getLatestBlockhash();
  const message = new TransactionMessage({ payerKey: vault, recentBlockhash: blockhash, instructions: innerIxs });
  const create = [
    multisig.instructions.vaultTransactionCreate({ multisigPda, transactionIndex: index, creator: owner, vaultIndex: 0, ephemeralSigners: 0, transactionMessage: message }),
    multisig.instructions.proposalCreate({ multisigPda, creator: owner, transactionIndex: index }),
    multisig.instructions.proposalApprove({ multisigPda, transactionIndex: index, member: owner }),
  ];
  return v0(conn, owner, create);
}

/** Execute vault transaction `index` with no new approval: what a hijacked agent tries after approving alone. */
export async function executeOnlyTx(conn: VaultConnection, multisigPda: PublicKey, owner: PublicKey, index: bigint): Promise<VersionedTransaction> {
  const exec = await multisig.instructions.vaultTransactionExecute({ connection: conn as Connection, multisigPda, transactionIndex: index, member: owner });
  return v0(conn, owner, [ComputeBudgetProgram.setComputeUnitLimit({ units: 1_200_000 }), exec.instruction], exec.lookupTableAccounts);
}

/**
 * The bypass, simulated on mainnet against a real vault at no cost: one transaction in which the owner alone
 * creates a vault transaction sending everything out, proposes it, approves it and executes it. The Squads
 * program refuses the execute; the simulation returns its error. Nothing is signed or sent.
 */
export async function simulateBypass(conn: Connection, multisigPda: PublicKey, owner: PublicKey, to: PublicKey, guard: PublicKey): Promise<{ refused: boolean; error: string; logs: string[] }> {
  const state = await readVault(conn, multisigPda, guard);
  const index = state.nextIndex;
  const vault = vaultOf(multisigPda);
  const balance = await conn.getBalance(vault);
  const { blockhash } = await conn.getLatestBlockhash();
  const inner = new TransactionMessage({ payerKey: vault, recentBlockhash: blockhash, instructions: [SystemProgram.transfer({ fromPubkey: vault, toPubkey: to, lamports: Math.max(1, balance) })] });
  const [transactionPda] = multisig.getTransactionPda({ multisigPda, index });
  const [proposalPda] = multisig.getProposalPda({ multisigPda, transactionIndex: index });
  const bytes = multisig.utils.transactionMessageToMultisigTransactionMessageBytes({ message: inner, vaultPda: vault });
  const [message] = multisig.types.transactionMessageBeet.deserialize(Buffer.from(bytes));
  const { accountMetas } = await multisig.utils.accountsForTransactionExecute({ connection: conn, message: message as never, ephemeralSignerBumps: [], vaultPda: vault, transactionPda });
  const execute = multisig.generated.createVaultTransactionExecuteInstruction({ multisig: multisigPda, member: owner, proposal: proposalPda, transaction: transactionPda, anchorRemainingAccounts: accountMetas });
  const ixs = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
    multisig.instructions.vaultTransactionCreate({ multisigPda, transactionIndex: index, creator: owner, vaultIndex: 0, ephemeralSigners: 0, transactionMessage: inner }),
    multisig.instructions.proposalCreate({ multisigPda, creator: owner, transactionIndex: index }),
    multisig.instructions.proposalApprove({ multisigPda, transactionIndex: index, member: owner }),
    execute,
  ];
  const tx = new VersionedTransaction(new TransactionMessage({ payerKey: owner, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message());
  const sim = await conn.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true });
  const logs = sim.value.logs ?? [];
  const line = logs.find((l) => /Error Message|Error Code/.test(l)) ?? (sim.value.err ? JSON.stringify(sim.value.err) : "");
  return { refused: !!sim.value.err, error: line.replace(/^Program log: /, ""), logs: logs.slice(-12) };
}
