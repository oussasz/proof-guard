// The only way to a swap transaction here: Proof Guard checks the trade with a fresh quote, the
// transaction is built from exactly that quote, then simulated on mainnet. A quote's route can go
// stale in seconds, so a failed simulation gets one more fresh check and build.
import { guardTrade, type Intent, type Policy, type Verdict } from "./guard";
import { swapTransaction } from "./jupiter";
import { simulate } from "./solana";

export type Built = { verdict: Verdict; transaction: string | null; simulation: { ok: boolean; error: string | null; units: number | null } | null };

export async function guardedBuild(intent: Intent, wallet: string, opts: { policy?: Partial<Policy>; signal?: AbortSignal; onVerdict?: (v: Verdict) => void } = {}): Promise<Built> {
  let last: Built | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const verdict = await guardTrade(intent, { policy: opts.policy, signal: opts.signal });
    opts.onVerdict?.(verdict);
    if (verdict.decision === "block") return { verdict, transaction: null, simulation: null };
    const transaction = await swapTransaction(verdict.quote, wallet, opts.signal);
    const simulation = await simulate(transaction, opts.signal).catch(() => null);
    last = { verdict, transaction, simulation };
    if (!simulation || simulation.ok) return last;
  }
  return last!;
}
