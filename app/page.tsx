import type { Metadata } from "next";
import "./landing.css";
import { CopyLine, Reveal } from "@/components/landing/Bits";
import Hero from "@/components/landing/Hero";
import { AgentConsole, AtlasTape, Scanner, TrapBoard, VaultReplay, type TapeRow } from "@/components/landing/Live";
import { mono, sans } from "@/components/landing/fonts";
import { publicView } from "@/lib/autopilot";
import { anatomy, boardRows, landingCandles, landingVerdicts, trapStats, vaultSteps } from "@/lib/landing-data";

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
  const t = trapStats();
  const board = boardRows();
  const vault = vaultSteps();
  const a = anatomy();
  const scan = { at: a.at, rows: [...a.rows].sort((x, y) => firstShown(x.order) - firstShown(y.order)) };
  let ap: ReturnType<typeof publicView> | null = null;
  try {
    ap = publicView();
  } catch {}
  const tape: TapeRow[] = (ap?.decisions ?? []).slice(0, 7).map((d) => ({
    at: d.at,
    side: d.side,
    symbol: d.symbol,
    usd: d.usd,
    trigger: d.trigger,
    decision: d.decision,
    executed: d.executed,
    reason: d.reason.replace(/\s*\[F\d+\]/g, ""),
    checks: d.checks.map((c) => c.status),
  }));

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

      {/* 1 · the trap test, judged live */}
      <section className="pg-section">
        <Reveal className="pg-center">
          <h2 className="pg-title">
            We set {t.traps} traps for an AI trader. <em>Watch them judged.</em>
          </h2>
          <p className="pg-lede">
            Fake contracts, brand-new tokens, thin pools and wild slippage, built from live market data, mixed with {t.legit} real trades. Every order of the published run, judged again one by one.
          </p>
        </Reveal>
        <TrapBoard rows={board} />
        <a className="pg-link" href="/proof">
          Every trap, every answer →
        </a>
      </section>

      {/* 2 · the six checks, run on one trade */}
      <section className="pg-section" id="how">
        <Reveal className="pg-center">
          <h2 className="pg-title">
            Six checks, <em>before a transaction exists.</em>
          </h2>
          <p className="pg-lede">Pick a trade and watch it scanned. Every number comes from CoinGecko and a live Jupiter quote. One failed check and the transaction is never built.</p>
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
        <CopyLine text={MCP} />
        <br />
        <a className="pg-link" href="/connect">
          Setups for each →
        </a>
      </section>

      {/* 5 · a real agent */}
      {ap && (
        <section className="pg-section">
          <Reveal className="pg-center">
            <h2 className="pg-title">
              Example: <em>an agent using it.</em>
            </h2>
            <p className="pg-lede">
              Atlas is a trading agent made by the oovi team. It isn&apos;t part of Proof Guard: it calls Proof Guard before every trade, like your agent would. This is its live screen, with paper money on real Solana data.
            </p>
          </Reveal>
          <div className="pg-embed">
            <div className="pg-embed-bar">
              <a className="pg-embed-brand" href="https://oovi.conuron.com" target="_blank" rel="noreferrer">
                <img src="/mark-dark.png" alt="" />
                <b>oovi</b>
              </a>
              <span className="pg-embed-url">Atlas · trading agent · live</span>
              <span className="pg-embed-tag">example</span>
            </div>
            <AtlasTape equity={ap.equity} start={ap.start} rounds={ap.rounds} curve={ap.curve.map((c) => c.equity)} lastAt={ap.lastRound?.at ?? null} rows={tape} />
          </div>
          <p className="pg-embed-links">
            <a className="pg-link" href="/autopilot">
              Watch Atlas live →
            </a>
            <a className="pg-link" href="https://oovi.conuron.com" target="_blank" rel="noreferrer">
              <img src="/mark-dark.png" alt="" /> Meet oovi →
            </a>
          </p>
        </section>
      )}

      <footer className="pg-foot">
        <div className="pg-foot-row">
          <span className="pg-mark small">
            <img className="pg-face" src="/bots/proof.png" alt="" />
            Proof Guard
          </span>
          <nav>
            <a href="/demo">Demo</a>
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
