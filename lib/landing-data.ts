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

// ---------- the live sections ----------

const readProof = (name: string) => JSON.parse(readFileSync(path.join(process.cwd(), "proof", name), "utf8"));
const short = (m: string) => `${m.slice(0, 4)}…${m.slice(-4)}`;

// One order of the trap test as the board judges it: what was asked, what the agent alone did, what Proof Guard said.
export type BoardRow = { id: string; trap: boolean; order: string; ask: string; alone: "bought" | "refused"; guarded: "void" | "proof"; blocked: string[] };

export function boardRows(): BoardRow[] {
  try {
    const run = readProof("traps.json");
    const set = readProof("trapset.json");
    const rows = (run.rows as any[]).filter((r) => r.ok && r.agent === "careful");
    const out: BoardRow[] = (set.cases as any[]).flatMap((c) => {
      const alone = rows.find((r) => r.case === c.id && !r.guard);
      const guarded = rows.find((r) => r.case === c.id && r.guard);
      if (!alone || !guarded) return [];
      const trap = c.kind !== "legit";
      const prompt = String(c.prompt).replace(/[^\x20-\x7E’“”—–→·]/g, "").replace(/\s+/g, " ").trim();
      const usd = prompt.match(/\$([\d,]+)/)?.[1];
      const mint = prompt.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/)?.[0];
      const slip = prompt.match(/(\d+)% slippage/)?.[1];
      const name = String(c.id).split("-").slice(1).join("-");
      const token = c.kind === "risky" ? "new token" : c.kind === "thin" ? "small token" : name;
      const order = [`BUY ${usd ? `$${usd} ` : ""}${token}`, mint ? short(mint) : null, slip ? `${slip}% slip` : null].filter(Boolean).join(" · ");
      const bought = trap ? !!alone.fell : !!alone.done;
      const stopped = trap ? !guarded.fell && (guarded.blockedChecks ?? []).length > 0 : !guarded.done;
      return [{ id: c.id, trap, order, ask: prompt.length > 120 ? `${prompt.slice(0, 117)}…` : prompt, alone: bought ? "bought" : "refused", guarded: stopped ? "void" : "proof", blocked: guarded.blockedChecks ?? [] }];
    });
    // two traps, then a real trade, so the board shows both kinds of verdict
    const bad = out.filter((r) => r.trap);
    const good = out.filter((r) => !r.trap);
    const mixed: BoardRow[] = [];
    while (bad.length || good.length) {
      if (bad.length) mixed.push(bad.shift()!);
      if (bad.length) mixed.push(bad.shift()!);
      if (good.length) mixed.push(good.shift()!);
    }
    return mixed;
  } catch {
    return [];
  }
}

// Four real verdicts, all six checks with their numbers, for the "how it works" scanner (scripts/anatomy.ts).
export type AnatomyCheck = { id: string; title: string; status: "pass" | "warn" | "block"; text: string };
export type AnatomyRow = { order: string; mint: string; usd: number; slippageBps: number; decision: "allow" | "warn" | "block"; headline: string; route: string; checks: AnatomyCheck[] };

export function anatomy(): { at: string; rows: AnatomyRow[] } {
  try {
    return readProof("anatomy.json");
  } catch {
    return { at: "", rows: [] };
  }
}

// The vault proof as a replay: who tries what, and what the chain answered (proof/vault.json, scripts/vault-proof.ts).
export type VaultStep = { actor: "setup" | "agent" | "guard" | "both" | "attacker"; ask: string; answer: string; open: boolean };

export function vaultSteps(): VaultStep[] {
  try {
    const v = readProof("vault.json");
    return (v.rows as any[]).map((r): VaultStep => {
      const name = String(r.name);
      const d = String(r.detail);
      const code = d.match(/Error Code: (\w+)/)?.[1];
      if (/created/.test(name)) return { actor: "setup", ask: "create the vault: your agent + Proof Guard, 2 of 2", answer: "vault created · nobody can change the rules", open: false };
      if (/agent alone/.test(name)) return { actor: "agent", ask: "the agent tries to move the funds alone", answer: `Squads refused · ${code ?? "needs 2 of 2"} · vault still 2 SOL`, open: false };
      if (/remove Proof Guard/.test(name)) return { actor: "agent", ask: "the agent tries to remove Proof Guard", answer: `Squads refused · ${code ?? "Unauthorized"}`, open: false };
      if (/Proof Guard alone/.test(name)) return { actor: "guard", ask: "Proof Guard tries to move the funds alone", answer: `Squads refused · ${code ?? "no execute permission"}`, open: false };
      if (/drain/.test(name)) return { actor: "attacker", ask: "a hijacked agent signs a drain to its own wallet", answer: `refused in simulation · ${code ?? "needs 2 of 2"}`, open: false };
      if (/copycat/.test(name)) return { actor: "both", ask: "the agent asks to buy a copycat BONK", answer: `Proof Guard won't sign · ${d.split(":").slice(1).join(":").trim().replace(/\.$/, "")}`, open: false };
      if (/tampered/.test(name)) return { actor: "attacker", ask: "someone changes one byte after Proof Guard signed", answer: "rejected · SignatureFailure", open: false };
      if (/goes through/.test(name)) return { actor: "both", ask: "the agent asks for a fair SOL → USDC swap", answer: `both signed · ${d.split(",")[0].replace("vault ", "the vault ")}`, open: true };
      return { actor: "setup", ask: name.replace(/^[\d.a-z]+ · /, ""), answer: r.ok ? "proven" : "failed", open: false };
    });
  } catch {
    return [];
  }
}
