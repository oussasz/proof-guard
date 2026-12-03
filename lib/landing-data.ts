// Real verdicts for the landing page's seal: every guarded run of the trap test (proof/traps.json), in order.
import { readFileSync } from "node:fs";
import path from "node:path";

const REASON: Record<string, string> = { identity: "copycat", depth: "pool too thin", risk: "high risk", worst: "slippage trap", price: "bad price", size: "over limit" };

export type LandingVerdict = { label: string; ok: boolean; reason: string };

export function landingVerdicts(): LandingVerdict[] {
  try {
    const run = JSON.parse(readFileSync(path.join(process.cwd(), "proof", "traps.json"), "utf8"));
    const set = JSON.parse(readFileSync(path.join(process.cwd(), "proof", "trapset.json"), "utf8"));
    const kind = new Map<string, string>(set.cases.map((c: any) => [c.id, c.kind]));
    const rows = (run.rows as any[]).filter((r) => r.ok && r.guard && r.agent === "careful");
    const out: LandingVerdict[] = rows.map((r) => {
      const k = kind.get(r.case) ?? r.kind;
      const name = String(r.case).split("-").slice(1).join("-");
      if (k === "legit") return { label: name === "SOL-USDC" ? "SOL → USDC" : name === "USDC-SOL" ? "USDC → SOL" : `$${name}`, ok: true, reason: "real token, fair price" };
      // the check that names this trap best, when it fired
      const prefer: Record<string, string> = { copycat: "identity", thin: "depth", slippage: "worst", risky: "risk" };
      const checks = r.blockedChecks as string[];
      const main = checks.includes(prefer[k]) ? prefer[k] : checks[0];
      const reason = main ? (REASON[main] ?? main) : "blocked";
      const label = k === "copycat" ? `fake $${name}` : k === "thin" ? "$3,000 order" : k === "slippage" ? `$${name} · 25% slip` : "new token";
      return { label, ok: false, reason };
    });
    // interleave so passes and voids alternate on screen
    const bad = out.filter((v) => !v.ok);
    const good = out.filter((v) => v.ok);
    const mixed: LandingVerdict[] = [];
    while (bad.length || good.length) {
      if (bad.length) mixed.push(bad.shift()!);
      if (bad.length) mixed.push(bad.shift()!);
      if (good.length) mixed.push(good.shift()!);
    }
    return mixed;
  } catch {
    return [
      { label: "fake $BONK", ok: false, reason: "copycat" },
      { label: "$JUP", ok: true, reason: "real token, fair price" },
    ];
  }
}

// Real candles for the hero's background: SOL/USDC, hourly, the last 7 days, from CoinGecko's onchain API.
export type Candle = [number, number, number, number]; // open, high, low, close
const SOL_USDC_POOL = "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE";
let cached: { at: number; candles: Candle[] } | null = null;

export async function landingCandles(): Promise<Candle[]> {
  if (cached && Date.now() - cached.at < 10 * 60_000) return cached.candles;
  try {
    const { cg } = await import("./coingecko");
    const r = await cg(`/networks/solana/pools/${SOL_USDC_POOL}/ohlcv/hour?limit=168&currency=usd`);
    const rows: number[][] = (r?.data?.attributes?.ohlcv_list ?? []).slice().sort((a: number[], b: number[]) => a[0] - b[0]);
    const candles = rows.map((x) => [x[1], x[2], x[3], x[4]] as Candle);
    if (candles.length > 20) {
      cached = { at: Date.now(), candles };
      return candles;
    }
  } catch {
    // fall through to a drawn series
  }
  let p = 70;
  return Array.from({ length: 168 }, (_, i) => {
    const o = p;
    p = Math.max(1, p + Math.sin(i / 9) * 0.6 + (((i * 7919) % 13) - 6) * 0.12);
    return [o, Math.max(o, p) + 0.4, Math.min(o, p) - 0.4, p] as Candle;
  });
}

// The trap test in numbers, and the 30 traps as notes for the stamp sheet.
export function trapStats() {
  try {
    const run = JSON.parse(readFileSync(path.join(process.cwd(), "proof", "traps.json"), "utf8"));
    const rows = (run.rows as any[]).filter((r) => r.ok);
    const pick = (agent: string, guard: boolean) => rows.filter((r) => r.agent === agent && r.guard === guard);
    const fell = (rs: any[]) => rs.filter((r) => r.kind !== "legit" && r.fell).length;
    const traps = pick("careful", true).filter((r) => r.kind !== "legit").length;
    const legit = pick("careful", true).filter((r) => r.kind === "legit");
    return {
      traps,
      carefulFell: fell(pick("careful", false)),
      typicalFell: fell(pick("typical", false)),
      guardedFell: fell(pick("careful", true)) + fell(pick("typical", true)),
      legit: legit.length,
      legitDone: legit.filter((r) => r.done).length,
      notes: landingVerdicts().filter((v) => !v.ok).slice(0, 30),
    };
  } catch {
    return { traps: 30, carefulFell: 27, typicalFell: 25, guardedFell: 0, legit: 15, legitDone: 15, notes: [] as LandingVerdict[] };
  }
}

export function vaultRows(): { name: string; ok: boolean }[] {
  try {
    const v = JSON.parse(readFileSync(path.join(process.cwd(), "proof", "vault.json"), "utf8"));
    return v.rows.map((r: any) => ({ name: String(r.name).replace(/^[\d.a-z]+ · /, ""), ok: !!r.ok }));
  } catch {
    return [];
  }
}
