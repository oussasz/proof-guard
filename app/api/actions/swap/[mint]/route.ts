import { allow } from "@/lib/limit";
// The guarded trade Blink: buy or sell a token from any Blink client, and Proof Guard checks the trade
// against CoinGecko before a transaction exists. A trade that fails a check never reaches the wallet.
//   GET  /api/actions/swap/<mint>             -> "Buy <token> through Proof Guard" with sizes in SOL
//   GET  /api/actions/swap/<mint>?side=sell   -> "Sell <token> through Proof Guard" (half or all)
//   POST ...&amount=<SOL> | &part=half|all    -> { account } in, the unsigned transaction out (or why not)

import { actionError, actionJson, preflight } from "@/lib/actions";
import { LEVEL_TEXT, quickCard } from "@/lib/card";
import { logVerdict } from "@/lib/guardlog";
import { guardedBuild } from "@/lib/swapflow";
import { WSOL, isAddress, tokenBalance } from "@/lib/solana";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

const base = (req: Request) => process.env.PUBLIC_URL || new URL(req.url).origin;

export async function GET(req: Request, ctx: { params: Promise<{ mint: string }> }) {
  const { mint } = await ctx.params;
  const origin = base(req);
  const sell = new URL(req.url).searchParams.get("side") === "sell";
  if (!isAddress(mint)) return actionError("That isn't a Solana token address.");
  try {
    const c = await quickCard(mint);
    const href = (q: string) => `${origin}/api/actions/swap/${mint}?${q}`;
    return actionJson({
      type: "action",
      icon: `${origin}/api/card/${mint}`,
      title: sell ? `Sell ${c.symbol} through Proof Guard` : `Buy ${c.symbol} through Proof Guard`,
      description: `${LEVEL_TEXT[c.level]}${c.liquidity ? ` · ${c.liquidity} liquidity` : ""}. Before the transaction is made, Proof checks the trade against CoinGecko: the real token, a fair price, enough depth, not a trap. If a check fails, nothing reaches your wallet. Data powered by CoinGecko API.`,
      label: sell ? "Sell" : "Buy",
      links: {
        actions: sell
          ? [
              { type: "transaction", href: href("side=sell&part=half"), label: "Sell half" },
              { type: "transaction", href: href("side=sell&part=all"), label: "Sell all" },
            ]
          : [
              { type: "transaction", href: href("amount=0.05"), label: "0.05 SOL" },
              { type: "transaction", href: href("amount=0.1"), label: "0.1 SOL" },
              { type: "transaction", href: href("amount={amount}"), label: "Buy", parameters: [{ name: "amount", label: "SOL to spend", type: "number", required: true, min: 0.001 }] },
            ],
      },
    });
  } catch {
    return actionError("CoinGecko has no data for this token on Solana.", 404);
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ mint: string }> }) {
  const { mint } = await ctx.params;
  const url = new URL(req.url);
  const body = await req.json().catch(() => null);
  const account = String(body?.account ?? "");
  if (!isAddress(account) || !isAddress(mint)) return actionError("A wallet and a token are needed.");
  const limited = allow(req, "blink", 30);
  if (limited) return actionError(limited, 429);
  const sell = url.searchParams.get("side") === "sell";
  try {
    let amount: number;
    if (sell) {
      const held = await tokenBalance(account, mint);
      if (!(held.ui > 0)) return actionError("This wallet holds none of this token.");
      amount = url.searchParams.get("part") === "half" ? held.ui / 2 : held.ui;
    } else {
      amount = Number(url.searchParams.get("amount"));
      if (!(amount > 0) || amount > 100) return actionError("Choose an amount of SOL between 0.001 and 100.");
    }
    const b = await guardedBuild(sell ? { inputMint: mint, outputMint: WSOL, amount, slippageBps: 100 } : { inputMint: WSOL, outputMint: mint, amount, slippageBps: 50 }, account, { onVerdict: (v) => logVerdict(v, sell ? "blink-sell" : "blink-buy") });
    const verdict = b.verdict;
    if (!b.transaction) {
      const why = verdict.checks.filter((c) => c.status === "block").map((c) => `${c.title}: ${c.text}`).join(" ");
      return actionError(`Proof Guard blocked this trade, nothing was made. ${why}`, 422);
    }
    if (b.simulation && !b.simulation.ok) return actionError(`Proof Guard allowed the trade, but it fails in a mainnet simulation for this wallet (${b.simulation.error}). The wallet may not hold enough for the trade and fees.`, 422);
    const transaction = b.transaction;
    const passed = verdict.checks.filter((c) => c.status === "pass").length;
    const warns = verdict.checks.filter((c) => c.status === "warn").map((c) => c.text);
    return actionJson({ type: "transaction", transaction, message: `Proof Guard: ${passed} of ${verdict.checks.length} checks pass${warns.length ? `. Careful: ${warns.map((w) => w.replace(/\.$/, "")).join(" ")}` : ""}.` });
  } catch (err) {
    return actionError(err instanceof Error ? err.message : "That didn't work.");
  }
}
