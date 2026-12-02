// Shared shapes for the desk: facts (every number the team may use), risk flags, the events the
// page streams while the bots work, and the final report.

export type BotId = "oovi" | "scout" | "nova" | "sentinel";
export type Mood = "idle" | "online" | "thinking" | "reading" | "working" | "computer" | "happy" | "asking" | "sad";

export type Unit = "usd" | "pct" | "count" | "days" | "yesno" | "score" | "amount" | "text";

/** Where a fact came from: the API call (for Nova to re-run) and a page a person can open. */
export type Source = {
  name: string; // "CoinGecko · token info"
  api: string; // path on the onchain API, e.g. /networks/solana/tokens/<addr>/info
  page: string; // public page that shows the same data
};

export type Fact = {
  id: string; // F1, F2…
  key: string; // stable key: liquidity_usd, top10_pct…
  token: string; // mint address the fact belongs to ("wallet" facts use the wallet address)
  symbol: string;
  label: string; // "Top 10 holders' share"
  value: number | string;
  unit: Unit;
  source: Source;
  fetchedAt: string;
};

export type Level = "high" | "medium" | "low" | "unknown";
export type Flag = { level: "red" | "amber" | "green" | "grey"; text: string; factIds: string[] };

export type TokenCard = {
  address: string;
  symbol: string;
  name: string;
  image: string | null;
  priceUsd: number | null;
  level: Level;
  flags: Flag[];
  page: string;
};

export type Finding = { text: string; factIds: string[]; status: "ok" | "fixed" };
export type Removed = { text: string; reason: string };

export type CheckSummary = {
  numbers: number; // numbers found in the memo
  matched: number; // matched the facts they cite
  refetched: number; // facts fetched again from CoinGecko
  stillTrue: number; // still within tolerance on the second fetch
  sentBack: number; // lines Nova sent back to Atlas
  removed: number; // lines dropped after the rewrite
};

export type WalletCard = { address: string; totalUsd: number; tokens: number; checked: string[]; factIds: string[] };

export type Report = {
  question: string;
  wallet: WalletCard | null;
  tokens: TokenCard[];
  summary: string;
  findings: Finding[];
  watch: string;
  removed: Removed[];
  check: CheckSummary;
  facts: Record<string, Fact>;
  dataMode: "pro" | "demo" | "public";
  model: string;
  ms: number;
};

export type DeskEvent =
  | { type: "step"; bot: BotId; mood: Mood; text: string }
  | { type: "facts"; facts: Fact[] }
  | { type: "token"; card: TokenCard }
  | { type: "wallet"; card: WalletCard }
  | { type: "report"; report: Report }
  | { type: "error"; text: string };
