// The page behind a shared Blink link (/buy/<mint>, /t/<mint>): Proof Guard's live verdict on a $20 buy of the
// token, its six checks, and the Blink to trade it. In a Blink client the same link unfolds into the buy card.
import { SiteFoot, SiteNav } from "./Chrome";
import { mono, sans } from "./fonts";
import { guardTrade, type Verdict } from "@/lib/guard";
import { WSOL, isAddress } from "@/lib/solana";

const SITE = process.env.PUBLIC_URL || "https://proofguard.conuron.com";

export default async function TokenPage({ mint, mode }: { mint: string; mode: "buy" | "check" }) {
  let v: Verdict | null = null;
  let error = "";
  if (!isAddress(mint)) error = "That isn't a Solana token address.";
  else {
    // one retry: a dropped connection to CoinGecko or Jupiter shouldn't cost the visitor the verdict
    for (let i = 0; i < 2 && !v; i++) {
      try {
        v = await guardTrade({ inputMint: WSOL, outputMint: mint, amountUsd: 20, slippageBps: 50 });
        error = "";
      } catch (e) {
        const msg = e instanceof Error ? e.message : "";
        error = /fetch failed|network|timed? ?out|ECONN|429/i.test(msg) || !msg ? "Couldn't reach CoinGecko or Jupiter just now. Refresh the page in a moment." : msg;
      }
    }
  }
  const symbol = v?.trade.outSymbol ?? `${mint.slice(0, 4)}…${mint.slice(-4)}`;
  const blink = `https://dial.to/?action=${encodeURIComponent(`solana-action:${SITE}/api/actions/swap/${mint}`)}`;
  const block = v?.decision === "block";

  return (
    <div className={`pg ${sans.variable} ${mono.variable}`}>
      <SiteNav />
      <main className="pg-doc">
        <header className="pg-doc-head">
          <h1 className="pg-title">
            {mode === "buy" ? (
              <>
                Buy {symbol} <em>through Proof Guard.</em>
              </>
            ) : (
              <>
                Is {symbol} <em>safe to buy?</em>
              </>
            )}
          </h1>
          <p className="pg-lede">Proof Guard&apos;s live check of a $20 buy with SOL, against CoinGecko and a Jupiter quote. Nothing is signed here.</p>
        </header>

        {error && <p className="pg-token-err">{error}</p>}
        {v && (
          <div className="pg-board pg-token">
            <div className={`pg-token-verdict ${block ? "is-void" : "is-proof"}`}>
              <b>{block ? "VOID" : "PROOF"}</b>
              <span>{v.headline}</span>
            </div>
            <div className="pg-ad-checks">
              {v.checks.map((c) => (
                <div key={c.id} className={`is-${c.status}`}>
                  <b>{c.title}</b>
                  <span>{c.status.toUpperCase()}</span>
                  <p>{c.text}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        <p className="pg-embed-links pg-token-links">
          {v && !block && (
            <a className="pg-btn ink" href={blink} target="_blank" rel="noreferrer">
              Open the Blink to buy
            </a>
          )}
          <a className={`pg-btn ${v && !block ? "" : "ink"}`} href="/#use">
            Put Proof Guard in your agent
          </a>
        </p>
        <p className="pg-small pg-doc-foot">
          Token: <code>{mint}</code> · <a href={`https://www.geckoterminal.com/solana/tokens/${mint}`} target="_blank" rel="noreferrer">see it on CoinGecko</a>
        </p>
      </main>
      <SiteFoot />
    </div>
  );
}
