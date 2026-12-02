import { allow } from "@/lib/limit";
import { logVerdict } from "@/lib/guardlog";
import { policyFrom } from "@/lib/policy";
import { isAddress } from "@/lib/solana";
import { guardedBuild } from "@/lib/swapflow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST { intent, wallet, policy } -> the unsigned swap transaction for the wallet to sign.
 * Proof Guard checks the trade again with a fresh quote first (prices move), and the transaction is
 * built from exactly the quote it checked, then simulated on mainnet. Nothing is signed here.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const wallet = String(body?.wallet ?? "");
  const i = body?.intent ?? {};
  if (!isAddress(wallet)) return Response.json({ error: "Connect a Solana wallet first." }, { status: 400 });
  const limited = allow(req, "swap", 30);
  if (limited) return Response.json({ error: limited }, { status: 429 });
  try {
    const b = await guardedBuild(
      { inputMint: String(i.inputMint), outputMint: String(i.outputMint), amount: Number(i.amount) || undefined, amountUsd: Number(i.amountUsd) || undefined, slippageBps: Number(i.slippageBps) || 50, expectSymbol: i.expectSymbol ? String(i.expectSymbol) : undefined },
      wallet,
      { policy: policyFrom(body?.policy), signal: req.signal, onVerdict: (v) => logVerdict(v, "sign") },
    );
    if (!b.transaction) return Response.json({ verdict: b.verdict, error: `Checked again just now and blocked: ${b.verdict.headline}` }, { status: 409 });
    return Response.json(b);
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Couldn't build the swap." }, { status: 400 });
  }
}
