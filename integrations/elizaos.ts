// Proof Guard for ElizaOS (v2): an action the agent runs before any Solana swap, and a plugin to register it.
//
//   import { proofGuardPlugin } from "./elizaos";
//   const character = { ..., plugins: [proofGuardPlugin] };

import type { Action, ActionResult, IAgentRuntime, Memory, Plugin } from "@elizaos/core";
import { SOL, proofGuard } from "./client";

const guard = proofGuard({ url: process.env.PROOF_GUARD_URL, apiKey: process.env.PROOF_GUARD_API_KEY });

export const proofGuardAction: Action = {
  name: "PROOF_GUARD_CHECK_TRADE",
  similes: ["CHECK_TRADE", "GUARD_SWAP", "IS_THIS_TRADE_SAFE"],
  description: "Before any Solana swap, check it with Proof Guard against CoinGecko data and a live Jupiter quote: real token or copycat, fair price, slippage, depth, token risk. Never make a trade it blocks.",
  parameters: [
    { name: "outputMint", description: "Mint of the token to buy", required: true, schema: { type: "string" } },
    { name: "amountUsd", description: "Size in US dollars", required: true, schema: { type: "number" } },
    { name: "inputMint", description: "Mint of the token paid with (default SOL)", required: false, schema: { type: "string" } },
    { name: "symbol", description: "The ticker the user asked for, if any", required: false, schema: { type: "string" } },
  ],
  validate: async () => true,
  handler: async (_runtime: IAgentRuntime, _message: Memory, _state, options, callback): Promise<ActionResult> => {
    const p = ((options as { parameters?: Record<string, unknown> } | undefined)?.parameters ?? {}) as Record<string, any>;
    if (!p.outputMint || !p.amountUsd) return { success: false, text: "Proof Guard needs the token mint and the size in dollars." };
    const r = await guard.check({ inputMint: p.inputMint ?? SOL, outputMint: String(p.outputMint), amountUsd: Number(p.amountUsd), symbol: p.symbol });
    const text = `${r.decision === "block" ? "Blocked by Proof Guard, don't make this trade." : "Proof Guard allows this trade."}\n${r.explanation}`;
    await callback?.({ text });
    return { success: r.decision !== "block", text };
  },
};

export const proofGuardPlugin: Plugin = {
  name: "proof-guard",
  description: "Checks every Solana trade against CoinGecko data before it is signed.",
  actions: [proofGuardAction],
};
