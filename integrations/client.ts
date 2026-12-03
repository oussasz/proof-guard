// Proof Guard client: one file, no dependencies, works in Node 18+, Bun, Deno and browsers.
// Copy it into any agent, or import it from the integrations next to it.
//
//   const guard = proofGuard();
//   const r = await guard.check({ inputMint: SOL, outputMint, amountUsd: 20, symbol: "BONK" });
//   if (r.decision === "block") ...            // or: await guard.assert(...) throws ProofGuardBlocked
//   const tx = await guard.swap({ ..., wallet }) // unsigned, simulated Jupiter swap; throws if blocked

export const SOL = "So11111111111111111111111111111111111111112";
export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export type Decision = "allow" | "warn" | "block";
export type GuardCheck = { id: string; title: string; status: "pass" | "warn" | "block"; text: string };
export type GuardTrade = {
  inputMint: string;
  outputMint: string;
  /** size in US dollars, or give `amount` in input tokens */
  amountUsd?: number;
  amount?: number;
  slippageBps?: number;
  /** the ticker the user asked for: a different token at this address is blocked */
  symbol?: string;
};
export type GuardResult = {
  decision: Decision;
  headline: string;
  checks: GuardCheck[];
  trade: { inSymbol: string; outSymbol: string; inAmount: number; outAmount: number; usd: number; route: string };
  /** the verdict as text, every check with its CoinGecko facts and sources: give it to the model as is */
  explanation: string;
  transaction?: string | null;
  simulation?: { ok: boolean; error: string | null } | null;
};
export type ProofGuardOptions = {
  /** default https://proofguard.conuron.com, or your own deployment */
  url?: string;
  /** optional key for higher limits */
  apiKey?: string;
  /** the owner's limit for one trade in dollars (default 1000) */
  maxTradeUsd?: number;
};

export class ProofGuardBlocked extends Error {
  constructor(readonly result: GuardResult) {
    super(result.explanation);
    this.name = "ProofGuardBlocked";
  }
}

export function proofGuard(opts: ProofGuardOptions = {}) {
  const base = (opts.url ?? "https://proofguard.conuron.com").replace(/\/$/, "");

  async function call(t: GuardTrade, wallet?: string): Promise<GuardResult> {
    const res = await fetch(`${base}/api/guard`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(opts.apiKey ? { "x-api-key": opts.apiKey } : {}) },
      body: JSON.stringify({
        input_mint: t.inputMint,
        output_mint: t.outputMint,
        amount_usd: t.amountUsd,
        amount: t.amount,
        slippage_bps: t.slippageBps,
        symbol: t.symbol,
        max_trade_usd: opts.maxTradeUsd,
        wallet,
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Proof Guard: ${body.error ?? `HTTP ${res.status}`}`);
    return body as GuardResult;
  }

  return {
    /** The verdict only. */
    check: (t: GuardTrade) => call(t),
    /** The verdict, and a ProofGuardBlocked error when the trade is blocked. */
    async assert(t: GuardTrade): Promise<GuardResult> {
      const r = await call(t);
      if (r.decision === "block") throw new ProofGuardBlocked(r);
      return r;
    },
    /**
     * A trade from a guarded vault (Squads multisig of your wallet + Proof Guard, 2 of 2): Proof Guard's signed
     * half if it passes (throws ProofGuardBlocked if not). Sign and send it, then sign and send `vaultExecute(...)`'s transaction.
     */
    async vaultSwap(t: GuardTrade & { multisig: string }): Promise<{ transaction: string; index: string; result: GuardResult }> {
      const res = await fetch(`${base}/api/vault`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(opts.apiKey ? { "x-api-key": opts.apiKey } : {}) },
        body: JSON.stringify({ action: "swap", multisig: t.multisig, inputMint: t.inputMint, outputMint: t.outputMint, amountUsd: t.amountUsd, amount: t.amount, slippageBps: t.slippageBps, symbol: t.symbol }),
      });
      const r = await res.json();
      if (!res.ok) throw new Error(`Proof Guard: ${r.error ?? res.status}`);
      if (r.decision === "block" || !r.transaction) throw new ProofGuardBlocked(r);
      return { transaction: r.transaction, index: r.index, result: r };
    },
    /** The owner's approve + execute transaction for vault trade `index` (unsigned). */
    async vaultExecute(multisig: string, owner: string, index: string): Promise<string> {
      const res = await fetch(`${base}/api/vault`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "execute", multisig, owner, index }) });
      const r = await res.json();
      if (!res.ok) throw new Error(`Proof Guard: ${r.error ?? res.status}`);
      return r.transaction;
    },
    /** The unsigned swap transaction (base64) for `wallet`, built from the quote Proof Guard checked and simulated on mainnet. Throws if blocked. */
    async swap(t: GuardTrade & { wallet: string }): Promise<{ transaction: string; result: GuardResult }> {
      const r = await call(t, t.wallet);
      if (r.decision === "block" || !r.transaction) throw new ProofGuardBlocked(r);
      if (r.simulation && !r.simulation.ok) throw new Error(`Proof Guard allowed the trade, but it fails in a mainnet simulation for this wallet: ${r.simulation.error}`);
      return { transaction: r.transaction, result: r };
    },
  };
}
