// Proof Guard for Solana Agent Kit (v2): wrap the token plugin and every trade goes through the guard,
// whether your code calls `agent.methods.trade(...)` or the model picks the TRADE action.
//
//   import TokenPlugin from "@solana-agent-kit/plugin-token";
//   import { withProofGuard } from "./solana-agent-kit";
//   const agent = new SolanaAgentKit(wallet, rpcUrl, {}).use(withProofGuard(TokenPlugin));
//   await agent.methods.trade(agent, outputMint, 0.1, SOL_MINT);   // blocked trades throw ProofGuardBlocked
//
// The kit's own TRADE action calls its trade function directly, so wrapping the method alone would leave
// the action unguarded: the action is replaced too.

import { PublicKey, VersionedTransaction } from "@solana/web3.js";
import { signOrSendTX, type Plugin, type SolanaAgentKit } from "solana-agent-kit";
import { z } from "zod";
import { USDC, proofGuard, ProofGuardBlocked, type ProofGuardOptions } from "./client";

export { ProofGuardBlocked };

const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export function withProofGuard<P extends Plugin>(tokenPlugin: P, opts: ProofGuardOptions = {}): P {
  const guard = proofGuard(opts);

  // Same signature as the plugin's trade: (agent, outputMint, inputAmount, inputMint = USDC, slippageBps)
  async function trade(agent: SolanaAgentKit, outputMint: PublicKey, inputAmount: number, inputMint: PublicKey = new PublicKey(USDC), slippageBps = 50, symbol?: string) {
    const { transaction } = await guard.swap({
      inputMint: inputMint.toBase58(),
      outputMint: outputMint.toBase58(),
      amount: inputAmount,
      slippageBps,
      symbol,
      wallet: agent.wallet.publicKey.toBase58(),
    });
    // The kit signs and sends (or only signs, with signOnly) exactly the transaction Proof Guard checked.
    return signOrSendTX(agent, VersionedTransaction.deserialize(b64(transaction)));
  }

  const guardedTradeAction = {
    name: "TRADE",
    similes: ["swap tokens", "exchange tokens", "trade tokens", "convert tokens", "swap sol"],
    description: "Swap one Solana token for another through Jupiter. Every trade is checked by Proof Guard first (copycat, fair price, slippage, depth, token risk, size limit); a blocked trade is not made and the reasons are returned.",
    examples: [],
    schema: z.object({
      outputMint: z.string().describe("Mint of the token to buy"),
      inputAmount: z.number().positive().describe("Amount of the input token to spend"),
      inputMint: z.string().optional().describe("Mint of the token to pay with (default USDC)"),
      slippageBps: z.number().min(0).max(10_000).optional(),
      symbol: z.string().optional().describe("The ticker the user asked for, if any"),
    }),
    handler: async (agent: SolanaAgentKit, input: Record<string, any>) => {
      try {
        const tx = await trade(agent, new PublicKey(input.outputMint), input.inputAmount, input.inputMint ? new PublicKey(input.inputMint) : undefined, input.slippageBps, input.symbol);
        return { status: "success", message: "Trade checked by Proof Guard and made", transaction: tx };
      } catch (err) {
        if (err instanceof ProofGuardBlocked) return { status: "blocked", message: err.result.explanation };
        return { status: "error", message: err instanceof Error ? err.message : String(err) };
      }
    },
  };

  return {
    ...tokenPlugin,
    methods: {
      ...tokenPlugin.methods,
      trade,
      proofGuardCheck: (_agent: SolanaAgentKit, t: Parameters<typeof guard.check>[0]) => guard.check(t),
    },
    actions: [...tokenPlugin.actions.filter((a) => a.name !== "TRADE"), guardedTradeAction],
  } as P;
}
