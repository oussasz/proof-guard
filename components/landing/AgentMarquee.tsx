// Agents and frameworks Proof Guard plugs into (any MCP client, plus the ready integrations), as two
// moving rows of logos. Brand icons: Simple Icons (CC0, simpleicons.org); ElizaOS, SendAI (Solana Agent Kit),
// Continue and Mastra: their GitHub organisation pictures. Every name is a trademark of its owner.

export type Agent = { name: string; svg?: string; png?: string };

export const ROW_A: Agent[] = [
  { name: "Claude", svg: "claude" },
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
];

export const ROW_B: Agent[] = [
  { name: "Solana Agent Kit", png: "sendaifun" },
  { name: "ElizaOS", png: "elizaos" },
  { name: "LangChain", svg: "langchain" },
  { name: "Vercel AI SDK", svg: "vercel" },
  { name: "OpenAI Agents SDK", svg: "openai" },
  { name: "Mastra", png: "mastra-ai" },
  { name: "CrewAI", svg: "crewai" },
  { name: "Hugging Face", svg: "huggingface" },
  { name: "n8n", svg: "n8n" },
  { name: "Langflow", svg: "langflow" },
  { name: "Continue", png: "continuedev" },
  { name: "Claude Code", svg: "claude" },
];

function Row({ agents, reverse }: { agents: Agent[]; reverse?: boolean }) {
  // the row is drawn twice so the loop is seamless
  const tiles = [...agents, ...agents];
  return (
    <div className={`pg-marquee-row ${reverse ? "rev" : ""}`}>
      <div className="pg-marquee-track">
        {tiles.map((a, i) => (
          <span key={i} className="pg-agent-tile" aria-hidden={i >= agents.length}>
            {a.svg ? <i className="pg-agent-logo" style={{ ["--logo" as string]: `url(/agents/${a.svg}.svg)` }} /> : <img className="pg-agent-img" src={`/agents/${a.png}.png`} alt="" />}
            {a.name}
          </span>
        ))}
      </div>
    </div>
  );
}

export default function AgentMarquee() {
  return (
    <div className="pg-marquee" aria-label="Works with Claude, ChatGPT, Cursor, VS Code, Windsurf, Zed, JetBrains, Gemini CLI, Solana Agent Kit, ElizaOS, LangChain, Vercel AI SDK, OpenAI Agents SDK and any other MCP agent">
      <Row agents={ROW_A} />
      <Row agents={ROW_B} reverse />
      <p className="pg-small">and any other agent that speaks MCP or HTTP</p>
    </div>
  );
}
