import type { Metadata } from "next";
import { readFileSync } from "node:fs";
import path from "node:path";
import "./landing.css";
import AgentDemo, { type Recorded } from "@/components/landing/AgentDemo";
import AgentMarquee from "@/components/landing/AgentMarquee";
import { Reveal } from "@/components/landing/Bits";
import { SiteFoot, SiteNav } from "@/components/landing/Chrome";
import Hero from "@/components/landing/Hero";
import { LiveBoard, VaultReplay } from "@/components/landing/Live";
import UseIt from "@/components/landing/UseIt";
import { mono, sans } from "@/components/landing/fonts";
import { landingCandles, landingVerdicts, trapStats, vaultSteps } from "@/lib/landing-data";
import { liveFeed } from "@/lib/livefeed";
import { ORDERS } from "@/lib/orders";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Proof Guard · nothing leaves without proof",
  description: "A guard for AI agents that trade on Solana. Every trade is checked against CoinGecko and a live Jupiter quote before a transaction exists; copycats, bad prices, thin pools and traps are blocked, with sources. Works with any agent.",
};

// the six checks, as a spec sheet: what each one reads and where the number comes from
const CHECKS = [
  ["Right token", "the most traded token with that name, not a copycat", "CoinGecko"],
  ["Fair price", "the quote against CoinGecko's price, 3% at most", "CoinGecko · Jupiter"],
  ["Slippage", "the worst fill it would accept, 5% at most", "Jupiter"],
  ["Depth", "the price impact of this order on the pool", "Jupiter · CoinGecko"],
  ["Token risk", "liquidity, pool age, holders, mint and freeze powers", "CoinGecko"],
  ["Owner's limit", "the most one trade may spend", "your policy"],
];

function recorded(): Recorded {
  try {
    return JSON.parse(readFileSync(path.join(process.cwd(), "proof", "agent-runs.json"), "utf8"));
  } catch {
    return { at: "", runs: [] };
  }
}

export default async function Landing() {
  const candles = await landingCandles();
  const live = liveFeed();
  const vault = vaultSteps();
  const t = trapStats();

  return (
    <div className={`pg ${sans.variable} ${mono.variable}`}>
      <SiteNav />

      <Hero verdicts={landingVerdicts()} candles={candles} />

      {/* 1 · a real agent, stopped */}
      <section className="pg-section" id="how">
        <Reveal className="pg-center">
          <h2 className="pg-title">
            Give an AI agent an order. <em>Watch Proof Guard step in.</em>
          </h2>
          <p className="pg-lede">A real Claude trading agent. Its only way to trade is a swap tool, and Proof Guard sits in front of it. Pick a trap or write your own order: it runs live.</p>
        </Reveal>
        <AgentDemo orders={ORDERS} recorded={recorded()} />
        <div className="pg-spec">
          {CHECKS.map(([name, what, src], i) => (
            <div key={name}>
              <span>{String(i + 1).padStart(2, "0")}</span>
              <b>{name}</b>
              <p>{what}</p>
              <small>{src}</small>
            </div>
          ))}
        </div>
        <p className="pg-evidence">
          <span>The trap test</span> {t.traps} traps built from live market data. The same agent alone fell for <b className="is-void">{t.carefulFell}</b>. With Proof Guard, for <b className="is-proof">{t.guardedFell}</b>.
          Real trades that still went through: <b>{t.legitDone} of {t.legit}</b>.{" "}
          <a href="/proof">Every trap, every answer →</a>
        </p>
      </section>

      {/* 2 · live: every real check */}
      <section className="pg-section" id="live">
        <Reveal className="pg-center">
          <h2 className="pg-title">
            Live: <em>every trade it has checked.</em>
          </h2>
          <p className="pg-lede">Real checks on real Solana trades, from AI agents over MCP, the HTTP API, this site and Atlas. Each one lands here as it happens.</p>
        </Reveal>
        <LiveBoard initial={live} />
        <p className="pg-atlas-note">
          <b>Who is Atlas?</b> An AI trading agent made by the oovi team to test Proof Guard for real. Every 15 minutes it scans Solana tokens on its own, decides what to buy or sell with paper money, and
          sends each trade to Proof Guard first. <a href="/autopilot">Watch Atlas live →</a>
        </p>
      </section>

      {/* 3 · in your own agent */}
      <section className="pg-section" id="use">
        <Reveal className="pg-center">
          <h2 className="pg-title">
            One line. <em>Every agent.</em>
          </h2>
          <p className="pg-lede">Put Proof Guard in front of your own agent in a minute, then try to trick it.</p>
        </Reveal>
        <UseIt orders={ORDERS} />
        <AgentMarquee />
        <a className="pg-link" href="/connect">
          Every setup, in detail →
        </a>
      </section>

      {/* 4 · the lock */}
      <section className="pg-section" id="lock">
        <Reveal className="pg-center">
          <h2 className="pg-title">
            A lock, <em>not advice.</em>
          </h2>
          <p className="pg-lede">
            Advice can be ignored by a hijacked agent. So the funds can sit in a Squads vault that needs two keys, the agent&apos;s and Proof Guard&apos;s. This is the attack log from the real Squads
            program, replayed.
          </p>
        </Reveal>
        <VaultReplay steps={vault} />
        <p className="pg-small">Real Squads v4 program and a real Jupiter route, in a full Solana runtime. No money at stake.</p>
        <a className="pg-link" href="/vault">
          Create a guarded vault →
        </a>
      </section>

      <SiteFoot />
    </div>
  );
}
