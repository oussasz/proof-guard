// Read-only Solana: is an address a token (mint) or a wallet, and what does a wallet hold.
// Nothing here signs or sends anything.

const TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
export const WSOL = "So11111111111111111111111111111111111111112";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const isAddress = (s: string) => BASE58.test(s);

function rpcUrl() {
  return process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
}

async function rpc<T = any>(method: string, params: unknown[], signal?: AbortSignal): Promise<T> {
  let wait = 800;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(rpcUrl(), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal,
      cache: "no-store",
    });
    if (res.ok) {
      const body = await res.json();
      if (body.error) throw new Error(`Solana RPC: ${body.error.message ?? "error"}`);
      return body.result as T;
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      await new Promise((r) => setTimeout(r, wait));
      wait *= 2;
      continue;
    }
    throw new Error(`Solana RPC answered ${res.status}.`);
  }
}

/** "mint" for a token, "wallet" for anything else that exists or not (an empty wallet has no account). */
export async function addressKind(address: string, signal?: AbortSignal): Promise<"mint" | "wallet"> {
  const r = await rpc<{ value: any }>("getAccountInfo", [address, { encoding: "jsonParsed" }], signal);
  const v = r.value;
  if (v && (v.owner === TOKEN || v.owner === TOKEN_2022) && v.data?.parsed?.type === "mint") return "mint";
  return "wallet";
}

export type Holding = { mint: string; amount: number };

/** Every token the wallet holds (amount > 0), plus its SOL as wrapped-SOL so it can be priced. */
export async function walletHoldings(owner: string, signal?: AbortSignal): Promise<Holding[]> {
  const [classic, t22, lamports] = await Promise.all([
    rpc<{ value: any[] }>("getTokenAccountsByOwner", [owner, { programId: TOKEN }, { encoding: "jsonParsed" }], signal),
    rpc<{ value: any[] }>("getTokenAccountsByOwner", [owner, { programId: TOKEN_2022 }, { encoding: "jsonParsed" }], signal),
    rpc<{ value: number }>("getBalance", [owner], signal),
  ]);
  const byMint = new Map<string, number>();
  for (const acc of [...classic.value, ...t22.value]) {
    const info = acc.account?.data?.parsed?.info;
    const amount = Number(info?.tokenAmount?.uiAmountString ?? 0);
    if (!info?.mint || !(amount > 0)) continue;
    byMint.set(info.mint, (byMint.get(info.mint) ?? 0) + amount);
  }
  const sol = lamports.value / 1e9;
  if (sol > 0) byMint.set(WSOL, (byMint.get(WSOL) ?? 0) + sol);
  return [...byMint].map(([mint, amount]) => ({ mint, amount }));
}

export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const USDT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
/** Coins a trade is usually paid with. The guard checks the price of these, not their risk. */
export const BASES = new Set([WSOL, USDC, USDT]);

const decimalsCache = new Map<string, number>([[WSOL, 9], [USDC, 6], [USDT, 6]]);

/** How many decimals a token mint uses (needed to turn "1.5 tokens" into the raw amount a swap uses). */
export async function mintDecimals(mint: string, signal?: AbortSignal): Promise<number> {
  const known = decimalsCache.get(mint);
  if (known !== undefined) return known;
  const r = await rpc<{ value: any }>("getAccountInfo", [mint, { encoding: "jsonParsed" }], signal);
  const d = r.value?.data?.parsed?.info?.decimals;
  if (typeof d !== "number") throw new Error("That address isn't a token mint on Solana.");
  decimalsCache.set(mint, d);
  return d;
}

/** Raw balance of one token in a wallet (0 if it holds none). */
export async function tokenBalance(owner: string, mint: string, signal?: AbortSignal): Promise<{ raw: bigint; ui: number }> {
  if (mint === WSOL) {
    const r = await rpc<{ value: number }>("getBalance", [owner], signal);
    const keep = 10_000_000; // leave 0.01 SOL for fees
    const raw = BigInt(Math.max(0, r.value - keep));
    return { raw, ui: Number(raw) / 1e9 };
  }
  const r = await rpc<{ value: any[] }>("getTokenAccountsByOwner", [owner, { mint }, { encoding: "jsonParsed" }], signal);
  let raw = 0n;
  let ui = 0;
  for (const acc of r.value) {
    const t = acc.account?.data?.parsed?.info?.tokenAmount;
    raw += BigInt(t?.amount ?? "0");
    ui += Number(t?.uiAmountString ?? 0);
  }
  return { raw, ui };
}

/**
 * Runs a transaction on mainnet without sending it: no signature is checked, nothing moves.
 * Shows whether the swap would go through, as the wallet holds things right now.
 */
export async function simulate(txBase64: string, signal?: AbortSignal): Promise<{ ok: boolean; error: string | null; units: number | null }> {
  const r = await rpc<{ value: any }>("simulateTransaction", [txBase64, { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true }], signal);
  const v = r.value ?? {};
  const err = v.err ? (typeof v.err === "string" ? v.err : JSON.stringify(v.err)) : null;
  return { ok: !err, error: err, units: v.unitsConsumed ?? null };
}
