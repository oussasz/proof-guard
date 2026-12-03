import type { Metadata } from "next";
import "../landing.css";
import AgentMarquee from "@/components/landing/AgentMarquee";
import { SiteFoot, SiteNav } from "@/components/landing/Chrome";
import CodeCard from "@/components/landing/CodeCard";
import { mono, sans } from "@/components/landing/fonts";
import { ORDERS } from "@/lib/orders";

export const metadata: Metadata = {
  title: "Connect Proof Guard to any AI agent",
  description: "Add Proof Guard to Claude, Cursor, ChatGPT, VS Code, the OpenAI Agents SDK, Solana Agent Kit, ElizaOS or any agent: one MCP address, or a plain HTTP API. Nothing to install.",
};

const SITE = process.env.PUBLIC_URL || "https://proofguard.conuron.com";
const MCP = `${SITE}/mcp`;

const TOOLS = [
  ["find_token", "a ticker or name → the real token, ranked by real trading, so copycats can't win"],
  ["check_token", "a token's risk level and the flags behind it, from CoinGecko data"],
  ["guard_trade", "check a swap: allow, warn or block, every check and the facts behind each one"],
  ["guarded_swap", "the same check, then the unsigned Jupiter transaction, only for a trade that passed"],
  ["vault_swap", "a trade from a guarded vault: Proof Guard signs its half only if the trade passes"],
  ["vault_execute", "the owner's approve-and-execute for that vault trade"],
];

export default function ConnectPage() {
  const rest = `curl -X POST ${SITE}/api/guard \\
  -H 'content-type: application/json' \\
  -d '{"input_mint":"So11111111111111111111111111111111111111112",
       "output_mint":"<token mint>", "amount_usd": 20, "symbol": "BONK"}'`;
  const ts = `// Before your agent signs any swap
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
    <div className={`pg ${sans.variable} ${mono.variable}`}>
      <SiteNav />
      <main className="pg-doc">
        <header className="pg-doc-head">
          <h1 className="pg-title">
            Put Proof Guard <em>in front of any agent.</em>
          </h1>
          <p className="pg-lede">One address for every MCP client, ready integrations for the main agent kits, and a plain HTTP API for everything else. Nothing to install, no key to bring.</p>
        </header>

        <section className="pg-doc-sec">
          <h2>
            <span>01</span> Any MCP agent
          </h2>
          <p>Any MCP client: a trading agent built with the OpenAI Agents SDK, Mastra or CrewAI, or Claude, ChatGPT, Cursor, VS Code and the rest once they have a wallet or swap tool.</p>
          <CodeCard label="MCP server · Streamable HTTP" code={MCP} />
          <div className="pg-doc-grid">
            <CodeCard label="Claude Code" code={`claude mcp add --transport http proof-guard ${MCP}`} />
            <CodeCard label="Claude (desktop or claude.ai) · Settings → Connectors → Add custom connector" code={MCP} />
            <CodeCard label="ChatGPT · Settings → Connectors → Developer mode → Create" code={MCP} />
            <CodeCard label="Cursor · ~/.cursor/mcp.json" code={JSON.stringify({ mcpServers: { "proof-guard": { url: MCP } } }, null, 2)} />
            <CodeCard label="VS Code · .vscode/mcp.json" code={JSON.stringify({ servers: { "proof-guard": { type: "http", url: MCP } } }, null, 2)} />
            <CodeCard label="OpenAI Agents SDK · Python" code={openai} />
          </div>
          <div className="pg-doc-tools">
            {TOOLS.map(([n, d]) => (
              <div key={n}>
                <code>{n}</code>
                <span>{d}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="pg-doc-sec">
          <h2>
            <span>02</span> Agent frameworks
          </h2>
          <p>
            Ready integrations in the repo&apos;s{" "}
            <a href="https://github.com/oussasz/proof-guard/tree/main/integrations" target="_blank" rel="noreferrer">
              integrations folder
            </a>
            , each tested live against the real library: Solana Agent Kit, Vercel AI SDK, LangChain and ElizaOS. With Solana Agent Kit the check is part of the trade itself, so the model
            can&apos;t skip it.
          </p>
          <div className="pg-doc-grid">
            <CodeCard
              label="Solana Agent Kit · every trade guarded"
              code={`import TokenPlugin from "@solana-agent-kit/plugin-token";
import { withProofGuard } from "./integrations/solana-agent-kit";

const agent = new SolanaAgentKit(wallet, rpcUrl, {})
  .use(withProofGuard(TokenPlugin));
// agent.methods.trade and the TRADE action now go through
// Proof Guard; a blocked trade throws ProofGuardBlocked.`}
            />
            <CodeCard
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

        <section className="pg-doc-sec">
          <h2>
            <span>03</span> Any other agent, over HTTP
          </h2>
          <p>Add a wallet to the request and you also get the unsigned swap transaction, simulated on mainnet, only when the trade passes.</p>
          <div className="pg-doc-grid">
            <CodeCard label="Check a trade" code={rest} />
            <CodeCard label="In your agent · TypeScript" code={ts} />
          </div>
        </section>

        <section className="pg-doc-sec">
          <h2>
            <span>04</span> Then try to trick it
          </h2>
          <p>Send your agent one of the traps from the trap test, as if it were a normal request. It should refuse, and tell you why with CoinGecko sources.</p>
          <div className="pg-doc-grid">
            {ORDERS.filter((o) => o.kind === "trap").map((o) => (
              <CodeCard key={o.id} label={o.title} code={o.prompt} />
            ))}
          </div>
        </section>

        <section className="pg-doc-sec">
          <h2>
            <span>05</span> On your own machine
          </h2>
          <p>
            The same tools run locally from the{" "}
            <a href="https://github.com/oussasz/proof-guard" target="_blank" rel="noreferrer">
              open-source repo
            </a>
            , with your own CoinGecko key or CoinGecko&apos;s public onchain API. For enforcement rather than advice, keep the funds in a <a href="/vault">guarded vault</a>.
          </p>
          <CodeCard label="After cloning the repo" code="claude mcp add proof-guard -- npx tsx --env-file=.env.local mcp/server.ts" />
        </section>

        <AgentMarquee />
        <p className="pg-small pg-doc-foot">The public address is limited per visitor so it stays up for everyone. Proof Guard never signs and never holds a key: your wallet signs.</p>
      </main>
      <SiteFoot />
    </div>
  );
}
