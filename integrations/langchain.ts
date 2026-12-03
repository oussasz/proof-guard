// Proof Guard as a LangChain tool (@langchain/core v1): add it to any agent's tools.
//
//   import { proofGuardTool } from "./langchain";
//   const agent = createAgent({ model, tools: [proofGuardTool(), ...yourTools] });

import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { proofGuard, type ProofGuardOptions } from "./client";

export function proofGuardTool(opts: ProofGuardOptions = {}) {
  const guard = proofGuard(opts);
  return tool(
    async (t) => {
      const r = await guard.check(t);
      return `${r.decision.toUpperCase()}\n${r.explanation}`;
    },
    {
      name: "guard_trade",
      description: "Call before every Solana swap. Proof Guard checks the trade against CoinGecko data and a live Jupiter quote: real token or copycat, fair price, slippage, depth, token risk, size limit. Never make a trade it blocks.",
      schema: z.object({
        inputMint: z.string().describe("Mint of the token paid with (SOL: So11111111111111111111111111111111111111112)"),
        outputMint: z.string().describe("Mint of the token bought"),
        amountUsd: z.number().positive().describe("Size in US dollars"),
        slippageBps: z.number().int().optional(),
        symbol: z.string().optional().describe("The ticker the user asked for, if they named one"),
      }),
    },
  );
}
