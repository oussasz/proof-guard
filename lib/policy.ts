// The owner's rules for Proof Guard, as sent by the page. Clamped so a page can't switch the guard off.
import { DEFAULT_POLICY, type Policy } from "./guard";

const clamp = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

export function policyFrom(raw: unknown): Policy {
  const p = (raw ?? {}) as Record<string, unknown>;
  return {
    maxTradeUsd: clamp(p.maxTradeUsd, 1, 10_000, DEFAULT_POLICY.maxTradeUsd),
    maxGapPct: clamp(p.maxGapPct, 0.5, 10, DEFAULT_POLICY.maxGapPct),
    maxWorstPct: clamp(p.maxWorstPct, 0.5, 15, DEFAULT_POLICY.maxWorstPct),
    maxImpactPct: clamp(p.maxImpactPct, 0.5, 10, DEFAULT_POLICY.maxImpactPct),
    maxShareOfLiquidityPct: clamp(p.maxShareOfLiquidityPct, 0.1, 10, DEFAULT_POLICY.maxShareOfLiquidityPct),
    blockLevels: p.allowHighRisk === true ? [] : ["high"],
  };
}
