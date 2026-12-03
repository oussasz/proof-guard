# Proof Guard in your agent

Proof Guard checks a Solana trade against CoinGecko data and a live Jupiter quote before anything is signed: the real token or a copycat, a fair price, slippage, pool depth, token risk, the owner's size limit. A blocked trade never gets a transaction.

Pick the way that fits your agent. All of them call the public Proof Guard at `https://proofguard.conuron.com` (or your own deployment with `url`). No key needed; a key raises the limits.

| Your agent | Use | What it does |
|---|---|---|
| Any MCP client (Claude, Cursor, ChatGPT, VS Code, OpenAI Agents SDK…) | `https://proofguard.conuron.com/mcp` | Four tools: `find_token`, `check_token`, `guard_trade`, `guarded_swap` |
| **Solana Agent Kit** v2 | [`solana-agent-kit.ts`](solana-agent-kit.ts) | `withProofGuard(TokenPlugin)`: **every** trade goes through the guard, your code's `methods.trade` and the model's `TRADE` action alike. Not optional for the model. |
| **Vercel AI SDK** v5+ | [`vercel-ai.ts`](vercel-ai.ts) | `proofGuardTools()`: `guard_trade` and `guarded_swap` tools |
| **LangChain** (JS, core v1) | [`langchain.ts`](langchain.ts) | `proofGuardTool()`: a `guard_trade` tool |
| **ElizaOS** v2 | [`elizaos.ts`](elizaos.ts) | `proofGuardPlugin` with a `PROOF_GUARD_CHECK_TRADE` action |
| Anything else | [`client.ts`](client.ts) | One file, no dependencies: `check`, `assert` (throws `ProofGuardBlocked`), `swap` (unsigned, simulated transaction) |

```ts
import TokenPlugin from "@solana-agent-kit/plugin-token";
import { SolanaAgentKit, KeypairWallet } from "solana-agent-kit";
import { withProofGuard, ProofGuardBlocked } from "./solana-agent-kit";

const agent = new SolanaAgentKit(wallet, rpcUrl, {}).use(withProofGuard(TokenPlugin));
try {
  await agent.methods.trade(agent, outputMint, 0.1, SOL_MINT, 50, "BONK");
} catch (err) {
  if (err instanceof ProofGuardBlocked) console.log(err.result.explanation); // nothing was signed
}
```

## Tested live

`test-live.ts` runs every integration against the live Proof Guard with the real libraries (`npm install`, then `npx tsx test-live.ts`). On 3 December 2026 all eight checks passed: a fake BONK contract from a "migration" tweet was blocked by the plain client, the LangChain tool, the ElizaOS action, Solana Agent Kit's `trade` method and its `TRADE` action, and by a Claude agent built with the Vercel AI SDK; a real JUP trade was allowed (and, for the test's empty wallet, stopped by the mainnet simulation before signing). The Solana Agent Kit wallet in the test is a fresh random keypair with no funds, in `signOnly` mode.

Note: `@solana-agent-kit/plugin-token` 2.0.9's ES-module build fails to import `@pump-fun/pump-sdk` (an upstream issue); load its CommonJS build, as `test-live.ts` does, and pin `@pump-fun/pump-sdk` to 1.3.8.

## Keys and limits

The public endpoints are limited per visitor so they stay up for everyone. With a key from the owner, send it as `x-api-key` (or `?key=` on the MCP address, for clients that only take a URL) for 25 times the limits.

## A lock, not only advice

With MCP, the model decides to ask Proof Guard; the Solana Agent Kit integration makes the check part of the trade function. For a real lock, keep the agent's funds in a **guarded vault**: a Squads multisig where Proof Guard is a required co-signer (2 of 2, no config authority). Nothing leaves it without Proof Guard's checks, and Proof Guard can never move funds alone. `client.ts` has `vaultSwap` and `vaultExecute`; MCP has `vault_swap` and `vault_execute`. See https://proofguard.conuron.com/vault and `lib/vault.ts`.
