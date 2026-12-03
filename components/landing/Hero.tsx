"use client";

import { useCallback, useState } from "react";
import Seal, { type Verdict } from "./Seal";
import type { Candle } from "@/lib/landing-data";

const MCP = "https://proofguard.conuron.com/mcp";

export default function Hero({ verdicts, candles }: { verdicts: Verdict[]; candles: Candle[] }) {
  const [last, setLast] = useState<Verdict | null>(null);
  const [copied, setCopied] = useState(false);
  const onVerdict = useCallback((v: Verdict) => setLast(v), []);

  return (
    <section className="pg-hero">
      <Seal verdicts={verdicts} candles={candles} onVerdict={onVerdict} />
      <div className="pg-hero-text">
        <h1>
          Nothing leaves
          <br />
          <em>without proof.</em>
        </h1>
        <p>Proof Guard checks every trade your AI agent makes on Solana before a transaction exists. Fakes, traps and bad prices are stamped void.</p>
        <div className="pg-cta">
          <button
            className="pg-btn ink"
            onClick={() =>
              navigator.clipboard?.writeText(MCP).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1600);
              })
            }
          >
            {copied ? "Copied: paste it in your agent" : "Add it to your agent"}
          </button>
          <a className="pg-btn" href="/demo">
            Watch it catch a fake
          </a>
        </div>
      </div>
      <p className="pg-chartnote">
        SOL / USDC · hourly · last 7 days · data powered by CoinGecko
      </p>
      <p className={`pg-ticker ${last ? (last.ok ? "ok" : "void") : ""}`} aria-live="polite">
        {last ? (
          <>
            <b>{last.ok ? "PROOF" : "VOID"}</b> {last.label} <span>{last.reason}</span>
          </>
        ) : (
          <span>real verdicts from the trap test</span>
        )}
      </p>
    </section>
  );
}
