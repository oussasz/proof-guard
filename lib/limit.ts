// Limits for the public site, so nobody can run up the owner's Claude and CoinGecko bill:
// a few runs per visitor per hour, and a cap for the whole site per day. Kept in memory (one server).

const hits = new Map<string, number[]>();
const daily = { day: "", count: 0 };

export function visitor(req: Request): string {
  // Caddy writes X-Forwarded-For from the connection itself; the first entry is the visitor.
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
}

/**
 * Returns null when the request may go on, or a message saying why not.
 * `perHour` per visitor for this kind of request; `perDay` for every visitor together (Claude runs only).
 */
/** An API key the owner issued (PROOF_GUARD_KEYS, comma separated), from the x-api-key header or ?key=. */
export function apiKey(req: Request): string | null {
  const keys = (process.env.PROOF_GUARD_KEYS ?? "").split(",").map((k) => k.trim()).filter((k) => k.length >= 16);
  if (!keys.length) return null;
  const given = req.headers.get("x-api-key") ?? new URL(req.url).searchParams.get("key") ?? "";
  return keys.includes(given) ? given : null;
}

export function allow(req: Request, kind: string, perHour: number, perDay?: number): string | null {
  const now = Date.now();
  // A keyed caller gets its own bucket and 25 times the visitor limit.
  const keyed = apiKey(req);
  if (keyed) perHour *= 25;
  const key = `${kind}:${keyed ? `key:${keyed.slice(0, 8)}` : visitor(req)}`;
  const recent = (hits.get(key) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= perHour) return `That's the limit for now (${perHour} an hour). Try again a bit later.`;
  if (perDay) {
    const today = new Date().toISOString().slice(0, 10);
    if (daily.day !== today) Object.assign(daily, { day: today, count: 0 });
    if (daily.count >= perDay) return "The desk has reached today's limit for the public demo. Try again tomorrow, or run it yourself from the repo.";
    daily.count++;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5_000) for (const [k, v] of hits) if (!v.some((t) => now - t < 3_600_000)) hits.delete(k);
  return null;
}
