// CoinGecko onchain data for Solana. One client, three ways in:
//  - pro:    COINGECKO_PRO_API_KEY  -> pro-api.coingecko.com/api/v3/onchain (Analyst / hackathon key)
//  - demo:   COINGECKO_DEMO_API_KEY -> api.coingecko.com/api/v3/onchain (free Demo key)
//  - public: no key                  -> api.geckoterminal.com/api/v2 (CoinGecko's public onchain API, rate limited)
// The paths after the base are the same on all three, so a fact's `source.api` can be re-run by Nova.

export type DataMode = "pro" | "demo" | "public";

export function dataMode(): DataMode {
  if (process.env.COINGECKO_PRO_API_KEY) return "pro";
  if (process.env.COINGECKO_DEMO_API_KEY) return "demo";
  return "public";
}

function base(): { url: string; headers: Record<string, string> } {
  const mode = dataMode();
  const headers: Record<string, string> = { accept: "application/json" };
  if (mode === "pro") {
    headers["x-cg-pro-api-key"] = process.env.COINGECKO_PRO_API_KEY!;
    return { url: "https://pro-api.coingecko.com/api/v3/onchain", headers };
  }
  if (mode === "demo") {
    headers["x-cg-demo-api-key"] = process.env.COINGECKO_DEMO_API_KEY!;
    return { url: "https://api.coingecko.com/api/v3/onchain", headers };
  }
  return { url: "https://api.geckoterminal.com/api/v2", headers };
}

export class CoinGeckoError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// The public API allows about 30 calls a minute: space them out instead of hitting the wall.
let nextSlot = 0;
async function publicSlot() {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + 2_100;
  if (at > now) await sleep(at - now);
}

/** GET a path on the onchain API. Retries rate limits and server errors a few times. */
export async function cg<T = any>(path: string, signal?: AbortSignal): Promise<T> {
  const { url, headers } = base();
  const isPublic = dataMode() === "public";
  let wait = isPublic ? 8_000 : 1_500;
  for (let attempt = 0; ; attempt++) {
    if (isPublic) await publicSlot();
    const res = await fetch(url + path, { headers, signal, cache: "no-store" });
    if (res.ok) return (await res.json()) as T;
    const retry = res.status === 429 || res.status >= 500;
    if (!retry || attempt >= 4) {
      if (res.status === 404) throw new CoinGeckoError("CoinGecko has no data for this address on Solana.", 404);
      if (res.status === 401 || res.status === 403) throw new CoinGeckoError("CoinGecko refused the API key. Check COINGECKO_*_API_KEY.", res.status);
      throw new CoinGeckoError(`CoinGecko answered ${res.status}.`, res.status);
    }
    const after = Number(res.headers.get("retry-after"));
    await sleep(after > 0 ? after * 1000 : wait);
    wait *= 2;
  }
}

const SOL = "/networks/solana";

export const paths = {
  token: (a: string) => `${SOL}/tokens/${a}`,
  info: (a: string) => `${SOL}/tokens/${a}/info`,
  pools: (a: string) => `${SOL}/tokens/${a}/pools?page=1`,
  multi: (as: string[]) => `${SOL}/tokens/multi/${as.join(",")}`,
  ohlcv: (pool: string, days: number) => `${SOL}/pools/${pool}/ohlcv/day?limit=${days}&currency=usd`,
  search: (q: string) => `/search/pools?query=${encodeURIComponent(q)}&network=solana&page=1`,
};

/** Public pages a person can open to see the same numbers. */
export const pages = {
  token: (a: string) => `https://www.geckoterminal.com/solana/tokens/${a}`,
  pool: (p: string) => `https://www.geckoterminal.com/solana/pools/${p}`,
  coin: (id: string) => `https://www.coingecko.com/en/coins/${id}`,
};

export const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};
