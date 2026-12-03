// Where Proof Guard plugs in, in two honest groups. First, what trading agents on Solana are built with: the
// agent kits made for it (ready integrations in integrations/) and the general agent frameworks. Then the
// general AI clients: they trade only once someone gives them a wallet or swap tool, and from then on they
// need a guard like any trading agent. Brand icons: Simple Icons (CC0, simpleicons.org); ElizaOS, SendAI
// (Solana Agent Kit), Continue and Mastra: their GitHub organisation pictures. Every name is a trademark of its owner.

export type Agent = { name: string; svg?: string; png?: string; note?: string };

// what trading agents are built with; "ready" = a tested integration in the repo, the rest connect over MCP
export const TRADING: Agent[] = [
  { name: "Solana Agent Kit", png: "sendaifun", note: "ready" },
  { name: "ElizaOS", png: "elizaos", note: "ready" },
  { name: "Vercel AI SDK", svg: "vercel", note: "ready" },
  { name: "LangChain", svg: "langchain", note: "ready" },
  { name: "OpenAI Agents SDK", svg: "openai", note: "MCP" },
  { name: "Mastra", png: "mastra-ai", note: "MCP" },
  { name: "CrewAI", svg: "crewai", note: "MCP" },
  { name: "Hugging Face smolagents", svg: "huggingface", note: "MCP" },
];

// general AI clients: they can call Proof Guard over MCP; they trade only once they have a wallet or swap tool
export const CLIENTS: Agent[] = [
  { name: "Claude", svg: "claude" },
  { name: "Claude Code", svg: "claude" },
  { name: "ChatGPT", svg: "openai" },
  { name: "Cursor", svg: "cursor" },
  { name: "VS Code · Copilot", svg: "githubcopilot" },
  { name: "Windsurf", svg: "windsurf" },
  { name: "Zed", svg: "zedindustries" },
  { name: "JetBrains AI", svg: "jetbrains" },
  { name: "Gemini CLI", svg: "googlegemini" },
  { name: "Warp", svg: "warp" },
  { name: "Raycast", svg: "raycast" },
  { name: "Perplexity", svg: "perplexity" },
  { name: "Le Chat", svg: "mistralai" },
  { name: "Continue", png: "continuedev" },
  { name: "n8n", svg: "n8n" },
  { name: "Langflow", svg: "langflow" },
];

const Logo = ({ a }: { a: Agent }) =>
  a.svg ? <i className="pg-agent-logo" style={{ ["--logo" as string]: `url(/agents/${a.svg}.svg)` }} /> : <img className="pg-agent-img" src={`/agents/${a.png}.png`} alt="" />;

function Row({ agents, reverse }: { agents: Agent[]; reverse?: boolean }) {
  // the row is drawn twice so the loop is seamless
  const tiles = [...agents, ...agents];
  return (
    <div className={`pg-marquee-row ${reverse ? "rev" : ""}`}>
      <div className="pg-marquee-track">
        {tiles.map((a, i) => (
          <span key={i} className="pg-agent-tile" aria-hidden={i >= agents.length}>
            <Logo a={a} />
            {a.name}
          </span>
        ))}
      </div>
    </div>
  );
}

export default function AgentMarquee() {
  const half = Math.ceil(CLIENTS.length / 2);
  return (
    <div className="pg-agents-groups">
      <div className="pg-agents-group">
        <p className="pg-agents-label">
          <b>Built for agents that trade on Solana</b>
          <span>the kits and frameworks trading agents are made with · ready = a tested integration in the repo</span>
        </p>
        <div className="pg-agents-grid">
          {TRADING.map((a) => (
            <span key={a.name} className={`pg-agent-tile ${a.note === "ready" ? "is-ready" : ""}`}>
              <Logo a={a} />
              {a.name}
              <small>{a.note}</small>
            </span>
          ))}
        </div>
      </div>
      <div className="pg-agents-group">
        <p className="pg-agents-label">
          <b>And any MCP client, once it has a wallet tool</b>
          <span>on their own these don&apos;t trade; give one a swap tool and it will, so it needs a guard too</span>
        </p>
        <div className="pg-marquee" aria-label={`Any MCP client: ${CLIENTS.map((a) => a.name).join(", ")}`}>
          <Row agents={CLIENTS.slice(0, half)} />
          <Row agents={CLIENTS.slice(half)} reverse />
        </div>
      </div>
    </div>
  );
}
