import { test } from "node:test";
import assert from "node:assert/strict";
import { compare, type Snapshot } from "../lib/rules.ts";

const snap = (values: Record<string, number | string>): Snapshot => ({ T: { symbol: "TKN", values, at: "" } });

test("no alert for small moves", () => {
  assert.deepEqual(compare(snap({ liquidity_usd: 1_000_000, price_usd: 1, top10_pct: 40 }), snap({ liquidity_usd: 900_000, price_usd: 0.9, top10_pct: 42 })), []);
});

test("liquidity pulled", () => {
  const [c] = compare(snap({ liquidity_usd: 1_000_000 }), snap({ liquidity_usd: 300_000 }));
  assert.equal(c.key, "liquidity_usd");
  assert.equal(c.severity, "red");
  assert.equal(Math.round(c.delta!), -70);
});

test("mint authority turned back on", () => {
  const [c] = compare(snap({ mint_authority: "no" }), snap({ mint_authority: "yes" }));
  assert.equal(c.severity, "red");
});

test("whales selling and buying", () => {
  assert.equal(compare(snap({ top10_pct: 40 }), snap({ top10_pct: 52 }))[0].severity, "red");
  assert.equal(compare(snap({ top10_pct: 40 }), snap({ top10_pct: 33 }))[0].severity, "amber");
});

test("pool liquidity is not repeated when total liquidity already alerted", () => {
  const cs = compare(snap({ liquidity_usd: 1e6, top_pool_liquidity_usd: 5e5 }), snap({ liquidity_usd: 2e5, top_pool_liquidity_usd: 1e5 }));
  assert.deepEqual(cs.map((c) => c.key), ["liquidity_usd"]);
});
