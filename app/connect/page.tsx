import type { Metadata } from "next";
import CopyBlock from "@/components/CopyBlock";

export const metadata: Metadata = {
  title: "Connect Proof Guard to any AI agent",
  description: "Add Proof Guard to Claude, Cursor, ChatGPT, VS Code, the OpenAI Agents SDK, ElizaOS or any agent: one MCP address, or a plain HTTP API. Nothing to install.",
};

const SITE = process.env.PUBLIC_URL || "https://proofguard.conuron.com";
const MCP = `${SITE}/mcp`;

export default function ConnectPage() {
  const rest = `curl -X POST ${SITE}/api/guard \\
  -H 'content-type: application/json' \\
  -d '{"input_mint":"So11111111111111111111111111111111111111112",
       "output_mint":"<token mint>", "amount_usd": 20, "symbol": "BONK"}'`;
  const ts = `// Before your agent signs any swap (ElizaOS action, LangChain tool, Solana Agent Kit plugin…)
const r = await fetch("${SITE}/api/guard", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ input_mint, output_mint, amount_usd, symbol, wallet }),
}).then((res) => res.json());

if (r.decision === "block") throw new Error(r.explanation); // never sign it
// r.transaction: the unsigned Jupiter swap, simulated on mainnet. Your wallet signs it.`;
  const openai = `from agents import Agent
from agents.mcp import MCPServerStreamableHttp

async with MCPServerStreamableHttp(params={"url": "${MCP}"}) as proof_guard:
    trader = Agent(name="Trader", instructions="Call guard_trade before every swap.",
                   mcp_servers=[proof_guard])`;

  return (
    <main className="proof connect">
      <a className="back" href="/">
        ← Crypto Desk
      </a>
      <div className="connect-head">
        <img src="/bots/proof.png" alt="" width={84} height={84} />
        <div>
          <h1>Put Proof Guard in front of any AI agent</h1>
          <p className="lede">
            Proof Guard isn&apos;t tied to one app. Any agent that trades on Solana can ask it before signing: is this the real token, is the price fair, will the pool take it, is it a
            trap. A blocked trade never gets a transaction. Nothing to install and no key to bring.
          </p>
        </div>
      </div>

      <section>
        <h2>1 · Any MCP agent: one address</h2>
        <p className="note">Claude, Cursor, ChatGPT, VS Code, Windsurf, the OpenAI Agents SDK and every other MCP client. Four tools: find_token, check_token, guard_trade, guarded_swap.</p>
        <CopyBlock code={MCP} label="MCP server (Streamable HTTP)" />
        <div className="connect-grid">
          <CopyBlock label="Claude Code" code={`claude mcp add --transport http proof-guard ${MCP}`} />
          <CopyBlock label="Claude (desktop or claude.ai): Settings → Connectors → Add custom connector" code={MCP} />
          <CopyBlock label="Cursor: ~/.cursor/mcp.json" code={JSON.stringify({ mcpServers: { "proof-guard": { url: MCP } } }, null, 2)} />
          <CopyBlock label="VS Code: .vscode/mcp.json" code={JSON.stringify({ servers: { "proof-guard": { type: "http", url: MCP } } }, null, 2)} />
          <CopyBlock label="ChatGPT: Settings → Connectors → Developer mode → Create" code={MCP} />
          <CopyBlock label="OpenAI Agents SDK (Python)" code={openai} />
        </div>
      </section>

      <section>
        <h2>2 · Agent frameworks: ready integrations</h2>
        <p className="note">
          In the repo&apos;s{" "}
          <a href="https://github.com/oussasz/proof-guard/tree/main/integrations" target="_blank" rel="noreferrer">
            integrations folder
          </a>
          , each tested live with the real library: Solana Agent Kit, Vercel AI SDK, LangChain, ElizaOS. With Solana Agent Kit the check is part of the trade itself, so the model
          can&apos;t skip it.
        </p>
        <div className="connect-grid">
          <CopyBlock
            label="Solana Agent Kit: every trade guarded"
            code={`import TokenPlugin from "@solana-agent-kit/plugin-token";
import { withProofGuard } from "./integrations/solana-agent-kit";

const agent = new SolanaAgentKit(wallet, rpcUrl, {})
  .use(withProofGuard(TokenPlugin));
// agent.methods.trade and the TRADE action now go through
// Proof Guard; a blocked trade throws ProofGuardBlocked.`}
          />
          <CopyBlock
            label="Vercel AI SDK"
            code={`import { proofGuardTools } from "./integrations/vercel-ai";

await generateText({
  model,
  tools: { ...proofGuardTools({ wallet }), ...yourTools },
  prompt,
  stopWhen: stepCountIs(5),
});`}
          />
        </div>
      </section>

      <section>
        <h2>3 · Any other agent: plain HTTP</h2>
        <p className="note">For ElizaOS actions, LangChain tools, Solana Agent Kit plugins or your own scripts. Add a wallet to the request and you also get the unsigned swap transaction, only when the trade passes.</p>
        <div className="connect-grid">
          <CopyBlock label="Try it" code={rest} />
          <CopyBlock label="In your agent (TypeScript)" code={ts} />
        </div>
      </section>

      <section>
        <h2>4 · On your own machine, with your own keys</h2>
        <p className="note">
          The same tools run locally from the{" "}
          <a href="https://github.com/oussasz/proof-guard" target="_blank" rel="noreferrer">
            open-source repo
          </a>
          , with your own CoinGecko key (or CoinGecko&apos;s public onchain API without one).
        </p>
        <CopyBlock code={`claude mcp add proof-guard -- npx tsx --env-file=.env.local mcp/server.ts`} label="After cloning the repo" />
      </section>

      <section>
        <h2>5 · A lock, not only advice: the guarded vault</h2>
        <p className="note">
          Keep the agent&apos;s funds in a Squads multisig where Proof Guard is a required co-signer: nothing leaves without its checks, and it can never move funds alone. MCP tools{" "}
          <code>vault_swap</code> and <code>vault_execute</code>, or <a href="/vault">try it with your wallet</a>.
        </p>
      </section>

      <p className="note">
        The public address is limited per visitor so it stays up for everyone. Proof Guard never signs and never holds a key: your wallet signs. Data powered by{" "}
        <a href="https://www.coingecko.com/en/api?utm_source=proof-guard&utm_medium=referral">CoinGecko API</a>. Not financial advice.
      </p>
    </main>
  );
}
