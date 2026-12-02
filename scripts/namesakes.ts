// Tokens that share a famous ticker, by 24h volume: npx tsx --env-file=.env.local scripts/namesakes.ts BONK WIF
import { cg, paths } from "../lib/coingecko";
for (const t of process.argv.slice(2)) {
  const r = await cg(paths.search(t));
  const m = new Map<string, { vol: number; liq: number; n: number; name: string }>();
  for (const p of r?.data ?? []) {
    const base = p.relationships?.base_token?.data?.id?.replace(/^solana_/, "");
    const name = String(p.attributes?.name ?? "").split("/")[0].trim();
    if (!base) continue;
    const x = m.get(base) ?? { vol: 0, liq: 0, n: 0, name };
    x.vol += Number(p.attributes?.volume_usd?.h24 ?? 0); x.liq += Number(p.attributes?.reserve_in_usd ?? 0); x.n++;
    m.set(base, x);
  }
  console.log(`== ${t}`);
  for (const [k, v] of [...m].sort((a, b) => b[1].vol - a[1].vol)) console.log(`${v.name.padEnd(12)} ${k} vol=${Math.round(v.vol)} liq=${Math.round(v.liq)} pools=${v.n}`);
}
