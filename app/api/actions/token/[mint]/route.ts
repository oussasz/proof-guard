// The Blink: a read-only risk check you can share on X. Nothing is signed or paid.
//   GET  /api/actions/token/<mint>  -> the token's risk card as a Solana Action
//   GET  /api/actions/token/any     -> "check any token" with an input
//   POST ...?do=report | do=watch   -> open the full report / start a Telegram watch
//   POST /api/actions/token/any?token=<ticker or address> -> the card for that token, inline

import { actionError, actionJson, preflight } from "@/lib/actions";
import { LEVEL_TEXT, quickCard, resolveToken } from "@/lib/card";
import { botName } from "@/lib/telegram";
import { createWatch } from "@/lib/watch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

const base = (req: Request) => process.env.PUBLIC_URL || new URL(req.url).origin;

function anyAction(origin: string) {
  return {
    type: "action",
    icon: `${origin}/bots/proof.png`,
    title: "Proof Guard: is this Solana token risky?",
    description: "Paste a token address or ticker. Proof Guard reads it on CoinGecko: liquidity, holders, mint and freeze authority, honeypot flag, pool age. Read only, nothing to sign.",
    label: "Check",
    links: { actions: [checkAnother(origin, "Check")] },
  };
}

const checkAnother = (origin: string, label = "Check another") => ({
  type: "post",
  href: `${origin}/api/actions/token/any?token={token}`,
  label,
  parameters: [{ name: "token", label: "Token address or ticker (BONK, JUP…)", required: true }],
});

async function tokenAction(origin: string, mint: string) {
  const c = await quickCard(mint);
  const flags = c.flags.filter((f) => f.level !== "green").slice(0, 3).map((f) => f.text);
  const good = c.flags.filter((f) => f.level === "green").length;
  return {
    type: "action",
    icon: `${origin}/api/card/${mint}`,
    title: `${c.symbol}: ${LEVEL_TEXT[c.level]}`,
    description: [
      flags.length ? flags.join(" ") : "No warning flags.",
      good ? `${good} check${good > 1 ? "s" : ""} passed.` : "",
      "Flags worked out by code from CoinGecko data. Data powered by CoinGecko API.",
    ]
      .filter(Boolean)
      .join(" "),
    label: "Full report",
    links: {
      actions: [
        { type: "external-link", href: `${origin}/api/actions/token/${mint}?do=report`, label: "Full report" },
        { type: "external-link", href: `${origin}/api/actions/token/${mint}?do=watch`, label: "Watch on Telegram" },
        ...(c.level === "high" ? [] : [{ type: "transaction", href: `${origin}/api/actions/swap/${mint}?amount=0.05`, label: "Buy 0.05 SOL, guarded" }]),
        checkAnother(origin),
      ],
    },
  };
}

export async function GET(req: Request, ctx: { params: Promise<{ mint: string }> }) {
  const { mint } = await ctx.params;
  const origin = base(req);
  if (mint === "any") return actionJson(anyAction(origin));
  try {
    return actionJson(await tokenAction(origin, mint));
  } catch {
    return actionError("CoinGecko has no data for this token on Solana.", 404);
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ mint: string }> }) {
  const { mint } = await ctx.params;
  const origin = base(req);
  const url = new URL(req.url);
  const action = url.searchParams.get("do");
  try {
    if (mint === "any") {
      const input = url.searchParams.get("token") ?? "";
      const found = await resolveToken(input);
      if (!found) return actionError(`Nothing on Solana matches "${input}".`, 404);
      const next = await tokenAction(origin, found);
      return actionJson({ type: "post", message: `${next.title}`, links: { next: { type: "inline", action: next } } });
    }
    if (action === "report") return actionJson({ type: "external-link", externalLink: `${origin}/t/${mint}` });
    if (action === "watch") {
      const w = await createWatch(mint);
      const bot = await botName();
      return actionJson({ type: "external-link", externalLink: bot ? `https://t.me/${bot}?start=${w.id}` : `${origin}/t/${mint}` });
    }
    return actionJson({ type: "external-link", externalLink: `${origin}/t/${mint}` });
  } catch (err) {
    return actionError(err instanceof Error ? err.message : "That didn't work.", 400);
  }
}
