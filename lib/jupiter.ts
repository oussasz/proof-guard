// Jupiter, Solana's swap router: the quote for a trade and the transaction that makes it.
// The guard checks every quote against CoinGecko before a transaction is ever built.

const BASE = process.env.JUPITER_URL || "https://lite-api.jup.ag/swap/v1";

export type Quote = {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  otherAmountThreshold: string; // the least you accept after slippage
  slippageBps: number;
  priceImpactPct: string;
  swapUsdValue?: string;
  routePlan: { swapInfo: { label?: string } }[];
  [k: string]: unknown;
};

export type QuoteOptions = { maxAccounts?: number; dexes?: string[] };

export async function quote(inputMint: string, outputMint: string, amountRaw: bigint, slippageBps: number, signal?: AbortSignal, opts: QuoteOptions = {}): Promise<Quote> {
  // maxAccounts keeps a route small enough to run inside a multisig vault transaction.
  const extra = `${opts.maxAccounts ? `&maxAccounts=${opts.maxAccounts}` : ""}${opts.dexes?.length ? `&dexes=${encodeURIComponent(opts.dexes.join(","))}` : ""}`;
  const url = `${BASE}/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amountRaw}&slippageBps=${slippageBps}&restrictIntermediateTokens=true${extra}`;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { signal, cache: "no-store" });
    if (res.ok) return (await res.json()) as Quote;
    if (res.status === 429 && attempt < 3) {
      await new Promise((r) => setTimeout(r, 1_000 * (attempt + 1)));
      continue;
    }
    const body = await res.json().catch(() => ({}));
    throw new Error(`Jupiter has no route for this trade${body?.error ? `: ${body.error}` : ""}.`);
  }
}

/** The unsigned swap transaction for this quote and wallet (base64). The wallet signs it, not us. */
export async function swapTransaction(q: Quote, userPublicKey: string, signal?: AbortSignal): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${BASE}/swap`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ quoteResponse: q, userPublicKey, dynamicComputeUnitLimit: true, wrapAndUnwrapSol: true, dynamicSlippage: false }),
      signal,
      cache: "no-store",
    });
    if (res.status === 429 && attempt < 3) {
      await new Promise((r) => setTimeout(r, 1_000 * (attempt + 1)));
      continue;
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.swapTransaction) throw new Error(`Jupiter couldn't build the swap${body?.error ? `: ${body.error}` : ""}.`);
    return body.swapTransaction as string;
  }
}

export type JupInstruction = { programId: string; accounts: { pubkey: string; isSigner: boolean; isWritable: boolean }[]; data: string };
export type SwapInstructions = {
  computeBudgetInstructions: JupInstruction[];
  setupInstructions: JupInstruction[];
  swapInstruction: JupInstruction;
  cleanupInstruction: JupInstruction | null;
  otherInstructions: JupInstruction[];
  addressLookupTableAddresses: string[];
};

/** The swap as separate instructions, for a wallet that isn't a plain keypair (a multisig vault). */
export async function swapInstructions(q: Quote, userPublicKey: string, signal?: AbortSignal): Promise<SwapInstructions> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${BASE}/swap-instructions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ quoteResponse: q, userPublicKey, wrapAndUnwrapSol: true, dynamicComputeUnitLimit: false }),
      signal,
      cache: "no-store",
    });
    if (res.status === 429 && attempt < 3) {
      await new Promise((r) => setTimeout(r, 1_000 * (attempt + 1)));
      continue;
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.swapInstruction) throw new Error(`Jupiter couldn't build the swap instructions${body?.error ? `: ${body.error}` : ""}.`);
    return body as SwapInstructions;
  }
}

export const routeOf = (q: Quote) => [...new Set(q.routePlan.map((r) => r.swapInfo?.label).filter(Boolean))].join(" → ") || "Jupiter";
