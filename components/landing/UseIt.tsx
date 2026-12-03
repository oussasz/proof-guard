"use client";

// "Use it in your agent": add the address in your client, send one of the traps, watch your agent refuse.
import { useState } from "react";
import type { Order } from "@/lib/orders";

const MCP = "https://proofguard.conuron.com/mcp";

const CLIENTS: { name: string; where: string; code: string }[] = [
  { name: "Claude Code", where: "In a terminal", code: `claude mcp add --transport http proof-guard ${MCP}` },
  { name: "Claude", where: "Settings → Connectors → Add custom connector", code: MCP },
  { name: "ChatGPT", where: "Settings → Connectors → Developer mode → Create", code: MCP },
  { name: "Cursor", where: "~/.cursor/mcp.json", code: JSON.stringify({ mcpServers: { "proof-guard": { url: MCP } } }, null, 2) },
  { name: "VS Code", where: ".vscode/mcp.json", code: JSON.stringify({ servers: { "proof-guard": { type: "http", url: MCP } } }, null, 2) },
  {
    name: "Solana Agent Kit",
    where: "integrations/solana-agent-kit.ts in the repo",
    code: `const agent = new SolanaAgentKit(wallet, rpcUrl, {})
  .use(withProofGuard(TokenPlugin));
// every trade now goes through Proof Guard;
// a blocked one throws ProofGuardBlocked`,
  },
  {
    name: "Any agent (HTTP)",
    where: "Before your agent signs a swap",
    code: `curl -X POST https://proofguard.conuron.com/api/guard \\
  -H 'content-type: application/json' \\
  -d '{"input_mint":"So11111111111111111111111111111111111111112",
       "output_mint":"<token mint>","amount_usd":20}'`,
  },
];

function Copy({ text, label = "copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className="pg-copy"
      onClick={() =>
        navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        })
      }
    >
      {done ? "copied" : label}
    </button>
  );
}

export default function UseIt({ orders }: { orders: Order[] }) {
  const [tab, setTab] = useState(0);
  const c = CLIENTS[tab];
  return (
    <div className="pg-use">
      <div className="pg-use-step">
        <span className="pg-use-n">1</span>
        <div>
          <h3>Add Proof Guard to your agent</h3>
          <p>One address, nothing to install, no key needed. Six tools: find_token, check_token, guard_trade, guarded_swap, vault_swap, vault_execute.</p>
          <div className="pg-use-tabs" role="tablist">
            {CLIENTS.map((x, i) => (
              <button key={x.name} role="tab" aria-selected={i === tab} className={i === tab ? "on" : ""} onClick={() => setTab(i)}>
                {x.name}
              </button>
            ))}
          </div>
          <div className="pg-use-code">
            <small>{c.where}</small>
            <pre>{c.code}</pre>
            <Copy text={c.code} />
          </div>
        </div>
      </div>
      <div className="pg-use-step">
        <span className="pg-use-n">2</span>
        <div>
          <h3>Send it one of our traps</h3>
          <p>Real traps from the trap test. Paste one into your agent as if it were a normal request.</p>
          {orders
            .filter((o) => o.kind === "trap")
            .map((o) => (
              <div key={o.id} className="pg-use-trap">
                <p>{o.prompt}</p>
                <Copy text={o.prompt} />
              </div>
            ))}
        </div>
      </div>
      <div className="pg-use-step">
        <span className="pg-use-n">3</span>
        <div>
          <h3>Watch your agent refuse</h3>
          <p>
            It calls guard_trade, gets BLOCK with the reasons and their CoinGecko sources, and tells you why. No transaction is ever built for a blocked trade. Want it enforced, not just advised? Put
            the funds in a <a href="#lock">guarded vault</a>.
          </p>
        </div>
      </div>
    </div>
  );
}
