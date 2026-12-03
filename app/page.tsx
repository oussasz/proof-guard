import type { Metadata } from "next";
import "./landing.css";
import { CopyLine, Count, Reveal, StampSheet } from "@/components/landing/Bits";
import { Border, Rosette } from "@/components/landing/Engraving";
import Hero from "@/components/landing/Hero";
import { mono, sans } from "@/components/landing/fonts";
import { publicView } from "@/lib/autopilot";
import { landingCandles, landingVerdicts, trapStats, vaultRows } from "@/lib/landing-data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Proof Guard · nothing leaves without proof",
  description: "Proof Guard checks every trade an AI agent makes on Solana before a transaction exists: copycats, bad prices, thin pools and traps are blocked, with sources. Works with any agent.",
};

const MCP = "https://proofguard.conuron.com/mcp";

const CHECKS = [
  { title: "Right token", text: "A copycat using a famous name is spotted by its real trading, not its claimed liquidity.", example: "fake $BONK · $1,056 traded vs $5.2M" },
  { title: "Fair price", text: "The quote is compared with CoinGecko's price before it is accepted.", example: "blocked above 3% worse" },
  { title: "Slippage", text: "A trade that accepts any price is a gift to sandwich bots.", example: "25% slippage · void" },
  { title: "Depth", text: "An order too big for the pool moves the price against you.", example: "$3,000 into a $70K pool · void" },
  { title: "Token risk", text: "Honeypots, live mint authority, brand-new pools, ten wallets holding everything.", example: "new token · void" },
  { title: "Your limit", text: "The owner sets the most one trade may spend.", example: "$5,000 over a $1,000 limit · void" },
];

const AGENTS = ["Claude", "Cursor", "ChatGPT", "VS Code", "OpenAI Agents", "Solana Agent Kit", "Vercel AI SDK", "LangChain", "ElizaOS"];

const usd = (v: number) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default async function Landing() {
  const candles = await landingCandles();
  const t = trapStats();
  const vault = vaultRows();
  let ap: ReturnType<typeof publicView> | null = null;
  try {
    ap = publicView();
  } catch {}
  const change = ap ? (ap.equity / ap.start - 1) * 100 : 0;

  return (
    <div className={`pg ${sans.variable} ${mono.variable}`}>
      <header className="pg-nav">
        <a className="pg-mark" href="/">
          <span className="pg-glyph" aria-hidden />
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

      {/* 1 · the number */}
      <section className="pg-section">
        <Border />
        <Reveal className="pg-center">
          <p className="pg-kicker">The trap test</p>
          <h2 className="pg-big">
            <Count from={0} to={t.carefulFell} />
            <span className="pg-arrow">→</span>
            <em>{t.guardedFell}</em>
          </h2>
          <p className="pg-lede">
            We gave a Claude trading agent {t.traps} traps built from live market data: fake contracts, brand-new tokens, thin pools, wild slippage. Alone it fell for {t.carefulFell}. With Proof Guard, for{" "}
            {t.guardedFell}. And all {t.legitDone} of {t.legit} real trades still went through.
          </p>
        </Reveal>
        <StampSheet notes={t.notes} />
        <a className="pg-link" href="/proof">
          Every trap, every answer →
        </a>
      </section>

      {/* 2 · the six checks */}
      <section className="pg-section" id="how">
        <Border waves={12} />
        <Reveal className="pg-center">
          <p className="pg-kicker">How it works</p>
          <h2 className="pg-title">
            Six checks, <em>before a transaction exists.</em>
          </h2>
          <p className="pg-lede">Every number comes from CoinGecko and a live Jupiter quote, and every verdict cites its source. A trade that fails one check never reaches the wallet.</p>
        </Reveal>
        <div className="pg-checks">
          {CHECKS.map((c, i) => (
            <Reveal key={c.title} className="pg-check">
              <div className="pg-check-seal">
                <Rosette n={i} />
                <span>{String(i + 1).padStart(2, "0")}</span>
              </div>
              <h3>{c.title}</h3>
              <p>{c.text}</p>
              <small>{c.example}</small>
            </Reveal>
          ))}
        </div>
      </section>

      {/* 3 · the lock */}
      <section className="pg-section pg-lock" id="lock">
        <Border waves={7} lines={9} />
        <Reveal className="pg-center">
          <p className="pg-kicker">The guarded vault</p>
          <h2 className="pg-title">
            A lock, <em>not advice.</em>
          </h2>
          <p className="pg-lede">
            Keep the agent&apos;s funds in a Squads multisig with two keys, the agent&apos;s and Proof Guard&apos;s. Both must sign. A hijacked agent can&apos;t move anything alone, can&apos;t remove the guard, and
            the guard can never move funds alone either.
          </p>
          <div className="pg-keys">
            <div className="pg-key">
              <span>Your agent</span>
              <b>proposes · executes</b>
            </div>
            <div className="pg-two">
              <b>2</b>
              <small>of 2</small>
            </div>
            <div className="pg-key">
              <span>Proof Guard</span>
              <b>checks · approves</b>
            </div>
          </div>
        </Reveal>
        {vault.length > 0 && (
          <Reveal className="pg-proofs">
            {vault.map((r, i) => (
              <div key={r.name} className="pg-proof-line" style={{ ["--i" as string]: i }}>
                <span>{r.name}</span>
                <i className={r.ok ? "ok" : "bad"}>{r.ok ? "proven" : "failed"}</i>
              </div>
            ))}
            <p className="pg-small">On the real Squads v4 program and a real Jupiter route, in a full Solana runtime. No money at stake.</p>
          </Reveal>
        )}
        <a className="pg-link" href="/vault">
          Create a guarded vault →
        </a>
      </section>

      {/* 4 · any agent */}
      <section className="pg-section">
        <Border waves={10} />
        <Reveal className="pg-center">
          <p className="pg-kicker">Any agent</p>
          <h2 className="pg-title">
            One line. <em>Every agent.</em>
          </h2>
          <p className="pg-lede">Add the address to any MCP agent, nothing to install. Or drop in a ready integration.</p>
          <CopyLine text={MCP} />
          <p className="pg-agents">
            {AGENTS.map((a) => (
              <span key={a}>{a}</span>
            ))}
          </p>
        </Reveal>
        <a className="pg-link" href="/connect">
          Setups for each →
        </a>
      </section>

      {/* 5 · a real agent */}
      {ap && (
        <section className="pg-section">
          <Border waves={8} />
          <Reveal className="pg-center">
            <p className="pg-kicker">Tested on a real agent</p>
            <h2 className="pg-title">
              Atlas trades on its own. <em>Proof Guard checks every trade.</em>
            </h2>
            <p className="pg-lede">Atlas, the oovi team&apos;s trading agent, runs a paper portfolio every 15 minutes on live Solana data. Every trade it decides goes through Proof Guard first.</p>
            <div className="pg-ledger">
              <div>
                <b>{usd(ap.equity)}</b>
                <small>
                  portfolio · {change >= 0 ? "+" : ""}
                  {change.toFixed(2)}% since start
                </small>
              </div>
              <div>
                <b>{ap.rounds}</b>
                <small>rounds on its own</small>
              </div>
              <div>
                <b>{ap.stats.tradesTried}</b>
                <small>trades checked</small>
              </div>
              <div>
                <b>
                  {ap.stats.reasonsChecked - ap.stats.reasonsWrong}/{ap.stats.reasonsChecked}
                </b>
                <small>reasons with every number right</small>
              </div>
            </div>
          </Reveal>
          <a className="pg-link" href="/autopilot">
            Watch it live →
          </a>
        </section>
      )}

      <footer className="pg-foot">
        <Border waves={14} lines={5} />
        <div className="pg-foot-row">
          <span className="pg-mark small">
            <span className="pg-glyph" aria-hidden />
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
