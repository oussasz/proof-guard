import type { Metadata } from "next";
import "./landing.css";
import { CopyLine, Reveal } from "@/components/landing/Bits";
import AgentMarquee from "@/components/landing/AgentMarquee";
import Hero from "@/components/landing/Hero";
import { AgentConsole, LiveBoard, Scanner, VaultReplay } from "@/components/landing/Live";
import { mono, sans } from "@/components/landing/fonts";
import { anatomy, landingCandles, landingVerdicts, vaultSteps } from "@/lib/landing-data";
import { liveFeed } from "@/lib/livefeed";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Proof Guard · nothing leaves without proof",
  description: "Proof Guard checks every trade an AI agent makes on Solana before a transaction exists: copycats, bad prices, thin pools and traps are blocked, with sources. Works with any agent.",
};

const MCP = "https://proofguard.conuron.com/mcp";
const AGENTS = ["Claude", "Cursor", "Solana Agent Kit", "ChatGPT", "ElizaOS", "Vercel AI SDK", "LangChain", "OpenAI Agents", "VS Code"];

// the scanner opens on the copycat, the trap people know
const firstShown = (order: string) => (/post on X/.test(order) ? 0 : /slippage/.test(order) ? 1 : /JUP/.test(order) ? 2 : 3);

export default async function Landing() {
  const candles = await landingCandles();
  const live = liveFeed();
  const vault = vaultSteps();
  const a = anatomy();
  const scan = { at: a.at, rows: [...a.rows].sort((x, y) => firstShown(x.order) - firstShown(y.order)) };

  return (
    <div className={`pg ${sans.variable} ${mono.variable}`}>
      <header className="pg-nav">
        <a className="pg-mark" href="/">
          <img className="pg-face" src="/bots/proof.png" alt="" />
          Proof Guard
        </a>
        <nav>
          <a href="#how">How it works</a>
          <a href="#lock">Vault</a>
          <a href="/proof">Proof</a>
          <a href="/connect">Connect</a>
          <a href="https://github.com/oussasz/proof-guard" target="_blank" rel="noreferrer">
            GitHub
          </a>
        </nav>
      </header>

      <Hero verdicts={landingVerdicts()} candles={candles} />

      {/* 1 · live: every real check */}
      <section className="pg-section">
        <Reveal className="pg-center">
          <h2 className="pg-title">
            Live: <em>every trade it has checked.</em>
          </h2>
          <p className="pg-lede">Real checks on real Solana trades, from AI agents over MCP, the HTTP API, this site and Atlas. Each one lands here as it happens.</p>
        </Reveal>
        <LiveBoard initial={live} />
        <p className="pg-atlas-note">
          <b>Who is Atlas?</b> An AI trading agent made by the oovi team to test Proof Guard for real. Every 15 minutes it scans Solana tokens on its own, decides what to buy or sell with paper money, and sends each trade to Proof
          Guard first. Its checks show up on this board like anyone else&apos;s.
        </p>
        <p className="pg-embed-links">
          <a className="pg-link" href="/autopilot">
            Watch Atlas live →
          </a>
          <a className="pg-link" href="https://oovi.conuron.com" target="_blank" rel="noreferrer">
            <img src="/mark-dark.png" alt="" /> Meet oovi →
          </a>
        </p>
      </section>

      {/* 2 · the six checks, run on one trade */}
      <section className="pg-section" id="how">
        <Reveal className="pg-center">
          <h2 className="pg-title">
            Try it. <em>Six checks, before a transaction exists.</em>
          </h2>
          <p className="pg-lede">Paste any Solana token, or watch the examples. Proof Guard checks the trade live against CoinGecko and a Jupiter quote, exactly as it does for an agent. One failed check and the transaction is never built.</p>
        </Reveal>
        <Scanner rows={scan.rows} at={scan.at} />
      </section>

      {/* 3 · the lock */}
      <section className="pg-section" id="lock">
        <Reveal className="pg-center">
          <h2 className="pg-title">
            A lock, <em>not advice.</em>
          </h2>
          <p className="pg-lede">The agent&apos;s funds sit in a Squads vault that needs two keys: the agent&apos;s and Proof Guard&apos;s. This is the attack log from the real Squads program, replayed.</p>
        </Reveal>
        <VaultReplay steps={vault} />
        <p className="pg-small">Real Squads v4 program and a real Jupiter route, in a full Solana runtime. No money at stake.</p>
        <a className="pg-link" href="/vault">
          Create a guarded vault →
        </a>
      </section>

      {/* 4 · any agent */}
      <section className="pg-section">
        <Reveal className="pg-center">
          <h2 className="pg-title">
            One line. <em>Every agent.</em>
          </h2>
          <p className="pg-lede">Add the address to any MCP agent. Nothing to install. This is what your agent sees.</p>
        </Reveal>
        <AgentConsole agents={AGENTS} cases={scan.rows} url={MCP} />
        <AgentMarquee />
        <CopyLine text={MCP} />
        <br />
        <a className="pg-link" href="/connect">
          Setups for each →
        </a>
      </section>

      <footer className="pg-foot">
        <div className="pg-foot-row">
          <span className="pg-mark small">
            <img className="pg-face" src="/bots/proof.png" alt="" />
            Proof Guard
          </span>
          <nav>
            <a href="/vault">Vault</a>
            <a href="/proof">Proof</a>
            <a href="/autopilot">Autopilot</a>
            <a href="/connect">Connect</a>
            <a href="https://github.com/oussasz/proof-guard" target="_blank" rel="noreferrer">
              GitHub
            </a>
          </nav>
        </div>
        <p className="pg-small">
          Made by the team behind <a href="https://oovi.conuron.com" target="_blank" rel="noreferrer">oovi</a> · Data powered by{" "}
          <a href="https://www.coingecko.com/en/api?utm_source=proof-guard&utm_medium=referral" target="_blank" rel="noreferrer">
            CoinGecko API
          </a>{" "}
          · Not financial advice
        </p>
      </footer>
    </div>
  );
}
