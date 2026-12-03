// Proof Guard tools for the Vercel AI SDK (v5+): give them to generateText / streamText / an Agent.
//
//   import { proofGuardTools } from "./vercel-ai";
//   await generateText({ model, tools: { ...proofGuardTools(), ...yourTools }, prompt, stopWhen: stepCountIs(5) });

import { tool } from "ai";
import { z } from "zod";
import { proofGuard, ProofGuardBlocked, type ProofGuardOptions } from "./client";

const trade = {
  inputMint: z.string().describe("Mint of the token paid with (SOL: So11111111111111111111111111111111111111112)"),
  outputMint: z.string().describe("Mint of the token bought"),
  amountUsd: z.number().positive().describe("Size in US dollars"),
  slippageBps: z.number().int().optional().describe("Slippage in basis points, default 50"),
  symbol: z.string().optional().describe("The ticker the user asked for, if they named one"),
};

export function proofGuardTools(opts: ProofGuardOptions & { wallet?: string } = {}) {
  const guard = proofGuard(opts);
  return {
    guard_trade: tool({
      description: "Call before every Solana swap. Proof Guard checks the trade against CoinGecko data and a live Jupiter quote and answers allow, warn or block with its reasons. Never make a blocked trade.",
      inputSchema: z.object(trade),
      execute: async (t) => {
        const r = await guard.check(t);
        return { decision: r.decision, explanation: r.explanation };
      },
    }),
    guarded_swap: tool({
      description: "Make a Solana swap through Proof Guard: returns the unsigned transaction for the wallet to sign, only if the trade passes the checks.",
      inputSchema: z.object(trade),
      execute: async (t) => {
        if (!opts.wallet) return { decision: "error", explanation: "No wallet configured." };
        try {
          const { transaction, result } = await guard.swap({ ...t, wallet: opts.wallet });
          return { decision: result.decision, explanation: result.explanation, transaction };
        } catch (err) {
          if (err instanceof ProofGuardBlocked) return { decision: "block", explanation: err.result.explanation };
          throw err;
        }
      },
    }),
  };
}
