"use client";

import { useCallback, useState } from "react";
import Seal, { type Verdict } from "./Seal";
import type { Candle } from "@/lib/landing-data";

export default function Hero({ verdicts, candles }: { verdicts: Verdict[]; candles: Candle[] }) {
  const [last, setLast] = useState<Verdict | null>(null);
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
        <p>A guard for AI agents that trade on Solana. Every trade is checked against CoinGecko and a live Jupiter quote before a transaction exists. Fakes, traps and bad prices are stamped void.</p>
        <div className="pg-cta">
          <a className="pg-btn ink" href="#how">
            Watch an agent get stopped
          </a>
          <a className="pg-btn" href="#use">
            Add it to your agent
          </a>
        </div>
      </div>
      <p className="pg-chartnote">SOL / USDC · hourly · last 7 days · data powered by CoinGecko</p>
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
