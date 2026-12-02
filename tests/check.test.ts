import { test } from "node:test";
import assert from "node:assert/strict";
import { checkLine, numbersIn, parseMemo, stillTrue } from "../lib/check.ts";
import type { Fact } from "../lib/types.ts";

const src = { name: "t", api: "/x", page: "https://x" };
const fact = (id: string, key: string, label: string, value: number | string, unit: Fact["unit"]): Fact => ({
  id, key, label, value, unit, token: "T", symbol: "BONK", source: src, fetchedAt: "",
});
const facts = new Map<string, Fact>(
  [
    fact("F1", "liquidity_usd", "Liquidity in all pools", 1418828.32, "usd"),
    fact("F2", "top10_pct", "Share held by the top 10 wallets", 40.5678, "pct"),
    fact("F3", "price_usd", "Price", 0.00000215285677, "usd"),
    fact("F4", "holders_count", "Holders", 1021322, "count"),
    fact("F5", "change_7d_pct", "Price change, 7 days", -12.34, "pct"),
    fact("F6", "mint_authority", "Creator can still mint new tokens", "no", "yesno"),
    fact("F7", "oldest_pool_age_days", "Age of the oldest pool", 214, "days"),
  ].map((f) => [f.id, f]),
);

test("reads money, percents and plain numbers", () => {
  assert.deepEqual(numbersIn("$1.42M and 40.6% of 1,021,322 [F1]").map((n) => [n.value, n.unit]), [
    [1420000, "usd"],
    [40.6, "pct"],
    [1021322, "plain"],
  ]);
});

test("accepts rounded values that match the cited fact", () => {
  for (const t of [
    "Liquidity is $1.42M [F1]",
    "Liquidity is about $1.4M [F1]",
    "The top 10 wallets hold 40.6% [F2]",
    "The top 10 wallets hold 41% [F2]",
    "Price is $0.000002153 [F3]",
    "1,021,322 holders [F4]",
    "It fell 12.3% in 7 days [F5]",
    "Nobody can mint new tokens [F6]",
    "The oldest pool is 214 days old [F7]",
  ]) {
    const r = checkLine({ text: t, factIds: [...t.matchAll(/\[(F\d+)\]/g)].map((m) => m[1]) }, facts);
    assert.ok(r.ok, `${t}: ${r.problems.join("; ")}`);
  }
});

test("rejects made-up numbers, wrong units, missing and unknown sources", () => {
  const bad: [string, string[]][] = [
    ["Liquidity is $2.1M [F1]", ["F1"]],
    ["Liquidity is $1M [F1]", ["F1"]],
    ["The top 10 wallets hold 55% [F2]", ["F2"]],
    ["Holders: 40.6% [F4]", ["F4"]],
    ["Liquidity is $1.42M", []],
    ["Liquidity is $1.42M [F99]", ["F99"]],
  ];
  for (const [t, ids] of bad) assert.equal(checkLine({ text: t, factIds: ids }, facts).ok, false, t);
});

test("parses the memo format", () => {
  const m = parseMemo("SUMMARY: Looks solid [F1]\n\n- **Deep** liquidity of $1.42M [F1]\n2. Spread out [F2]\nWATCH: whales [F2]");
  assert.equal(m.summary?.factIds[0], "F1");
  assert.equal(m.findings.length, 2);
  assert.deepEqual(m.watch?.factIds, ["F2"]);
});

test("second fetch tolerance", () => {
  assert.ok(stillTrue(facts.get("F1")!, 1450000));
  assert.ok(!stillTrue(facts.get("F1")!, 2000000));
  assert.ok(stillTrue(facts.get("F6")!, "no"));
  assert.ok(!stillTrue(facts.get("F6")!, "yes"));
});
