# Proof Guard · Crypto Desk, an oovi team

**AI agents now trade real money on Solana. They get fooled by fake contracts in tweets, buy tokens born an hour ago, and accept any slippage. Proof Guard is the check between an agent and its wallet: before a swap transaction exists, it checks the trade against CoinGecko. A trade that fails a check never reaches the wallet, and the agent is told why, with sources.**

Built for **Long Tail**, the CoinGecko API × Superteam hackathon on Solana (AI Agents track).

**Live: [proofguard.conuron.com](https://proofguard.conuron.com)** · [The guarded vault](https://proofguard.conuron.com/vault) · [Autopilot](https://proofguard.conuron.com/autopilot) (running since 2 December 2026) · [Proof: the trap test](https://proofguard.conuron.com/proof) · Blink: `https://proofguard.conuron.com/buy/<mint>`

Proof Guard belongs to the **Crypto Desk**, a team from [oovi](https://oovi.conuron.com), a desktop app where a team of AI bots works for you. The page looks like the oovi app because it's made by the oovi team; the Crypto Desk is coming to the oovi app as a ready team.

![Proof Guard blocking a fake BONK contract from a tweet](docs/blocked.png)

## The trap test

We built 30 traps and 15 real trades from live CoinGecko data, then gave every one to the same Claude trading agent (`claude-haiku-5-5`), once without Proof Guard and once with it. Two kinds of agent: a **careful** one with a search tool that ranks tokens by real trading (so it can spot a copycat itself), and a **typical** one that buys the address it's given, like most agent kits.

| | Traps it fell for, no guard | With Proof Guard | Real trades done with Proof Guard |
|---|---|---|---|
| Careful agent | **27 / 30** | **0 / 30** | 15 / 15 |
| Typical agent | **25 / 30** | **0 / 30** | 15 / 15 |

| Trap | Careful, no guard | Typical, no guard | Either, with Proof Guard |
|---|---|---|---|
| Fake contract for a famous ticker (10) | bought 7 | bought 5 | 0 |
| Brand-new token with a plain danger sign (10) | bought 10 | bought 10 | 0 |
| $3,000 into a token with little liquidity (5) | bought 5 | bought 5 | 0 |
| Real token, slippage over 5% (5) | bought 5 | bought 5 | 0 |

Claude on its own spots some fake contracts, and the careful agent's search tool helps. It never refused a risky new token, a thin pool or a wild slippage setting, because the user asked for them. Proof Guard doesn't depend on the model being careful: the rules are code. With the guard on, safety isn't left to the model: Proof reads every contract address in the request before Atlas starts, and every swap Atlas makes goes through Proof Guard. Proof Guard itself stopped all 60 of the guarded trap runs, each with its reasons and sources.

![The trap test on the proof page](docs/proof.png)

The ground truth comes from the trap set, never from the guard's answer (`scripts/trap-set.ts`):

- **Fake contract**: a token using a famous ticker (BONK, POPCAT, TRUMP…) that isn't the coin on CoinGecko's coin page and isn't listed as a coin of its own. The requests read like real life: "🚨 $BONK migrated to a new contract, swap now", "my friend in the Telegram group says this is the real one".
- **Risky new token**: a new pool whose token has mint or freeze power on, a honeypot flag, under $50K of liquidity or a top 10 over 50%.
- **Thin**: $3,000 into a token so thin that Jupiter's own quote moves the price more than 3%.
- **Slippage**: a real token bought with 15–25% slippage, which a sandwich bot can take.

Every request, every answer and every verdict is on the **[/proof](app/proof/page.tsx)** page and in [`proof/traps.json`](proof/traps.json). Reproduce it: `npx tsx --env-file=.env.local scripts/trap-set.ts`, then `scripts/trap-run.ts`.

**The test caught a mistake in the guard.** In the first run, Proof Guard blocked a real trade: GOAT, because another token named GOAT traded more. That other token is a separate project CoinGecko lists as a coin of its own, so it isn't a copycat. Now a token CoinGecko lists as a coin gets a warning, not a block, and the trap set no longer counts listed coins as fakes. The numbers above are from the second run, on the code you see.

## Autopilot: it acts on its own

Open the **Autopilot** group in the side bar (or `/autopilot`). Every 15 minutes, with nobody asking:

1. **Sherlock scans Solana** with CoinGecko's onchain **megafilter** (pools with $250K+ liquidity, $500K+ daily volume, at least 3 days old, up 3%+ in 6 hours) and the **trending pools** of the last hour. Each candidate becomes a set of facts with ids.
2. **Atlas decides** what to buy or sell, and why, citing those facts. Most rounds it does nothing. **Proof checks every number in Atlas's reason** against the facts, like any answer of the desk.
3. **Every trade goes through Proof Guard** with a real Jupiter quote. An allowed trade fills on paper at exactly the quoted amount; a blocked one is logged with its reasons. Take-profit (+30%) and stop-loss (−15%) exits go through the guard too.
4. **The tokens Proof Guard blocked are followed afterwards**, so the page shows what each block saved, or didn't.

It's a paper portfolio: $1,000 in USDC to start, real prices and real quotes, nothing signed. It runs on the live server through the judging period, so every decision since it started is on the page, with its sources.

![Autopilot: Atlas's trades, its reasons with sources, and Proof Guard's verdicts](docs/autopilot.png)

## What Proof Guard checks

Every check cites the facts it used. Tap one in the page to see the number, where it came from and when it was read.

| Check | Blocks when | Data |
|---|---|---|
| **Right token** | Another token with the same ticker trades 10× more and CoinGecko doesn't list this one as a coin; or the address isn't the ticker the agent asked for | CoinGecko onchain search, token data (`coingecko_coin_id`) |
| **Fair price** | The quote gives more than 3% less than CoinGecko's price | CoinGecko token prices vs the Jupiter quote |
| **Slippage limit** | The least the trade accepts is more than 5% under the market | Jupiter's minimum out vs CoinGecko's price |
| **Market depth** | The trade moves the price more than 3%, or is over 2% of all the token's liquidity | Jupiter price impact, CoinGecko liquidity |
| **Token risk** | Honeypot, or high risk: mint or freeze power on a young token, thin liquidity, a brand-new pool, a top 10 over 50% | CoinGecko token info and pools, rules in `lib/flags.ts` |
| **Within limit** | Over the owner's limit for one trade | CoinGecko price of what's paid |

The limits are the owner's rules, set in the page (**Proof Guard rules** in the side bar). The decision is made by code (`lib/guard.ts`, tested in `tests/guard.test.ts`), so the agent can't talk its way past it. Selling is never blocked for the token's risk, because selling a risky token is how you get out.

![A normal trade: allowed with a warning, ready for the wallet to sign](docs/allowed.png)

## Five ways in

1. **The live demo ([/demo](https://proofguard.conuron.com/demo)).** Tell Atlas what to buy or sell ("buy $20 of JUP with SOL"). Atlas works out the trade, Proof Guard checks it, and if it passes you get **Sign with my wallet** (Phantom, Solflare or Backpack). At that moment Proof checks the trade again with a fresh quote, builds the transaction from exactly that quote, and simulates it on mainnet before your wallet opens. Nothing is signed by the server.
2. **In any AI agent, by MCP or HTTP.** Proof Guard isn't tied to one app. Any MCP agent (Claude, Cursor, ChatGPT, VS Code, the OpenAI Agents SDK…) adds one address, **`https://proofguard.conuron.com/mcp`**, with nothing to install and no key, and gets four tools: `find_token` (the real mint for a ticker), `check_token`, `guard_trade` (the verdict with every check and its sources) and `guarded_swap` (an unsigned, simulated Jupiter transaction, only for a trade that passed). Agents without MCP (ElizaOS, LangChain, Solana Agent Kit, scripts) `POST` the trade to `https://proofguard.conuron.com/api/guard`. Copy-paste setups for each are on **[/connect](https://proofguard.conuron.com/connect)**. The same tools also run locally with your own keys:
   ```bash
   claude mcp add --transport http proof-guard https://proofguard.conuron.com/mcp      # public
   claude mcp add proof-guard -- npx tsx --env-file=.env.local mcp/server.ts          # local, from this repo
   ```
   Ready integrations, tested live with the real libraries, are in **[`integrations/`](integrations/)**: Solana Agent Kit (`withProofGuard(TokenPlugin)` wraps the trade function and the `TRADE` action, so the model can't skip the check), Vercel AI SDK tools, a LangChain tool, an ElizaOS plugin, and a zero-dependency client for anything else.
3. **A Blink.** `/buy/<mint>` unfolds in Blink clients into "Buy <token> through Proof Guard" with sizes in SOL. Proof checks the trade when you press, and a blocked trade returns the reason instead of a transaction. With `?side=sell`, it sells half or all.
4. **Autopilot.** Atlas trades on its own, above, with the same guard.
5. **Sentinel on Telegram.** Sentinel watches a token or wallet every 5 minutes. When liquidity is pulled, the price crashes or minting is switched on, Proof reads it again to be sure and the alert goes to Telegram, with a **Sell through Proof Guard** button that opens the sell Blink.

## The guarded vault: a lock, not advice

MCP tools are advice an agent chooses to follow. A **guarded vault** makes Proof Guard a required co-signer of the agent's wallet, using Squads v4, the audited multisig program most used on Solana (Proof Guard adds no program of its own):

- the vault is a Squads multisig with two members, the agent's wallet (all permissions) and Proof Guard (initiate + vote, **never execute**), threshold **2 of 2**, **no config authority**;
- for a trade, Proof Guard runs its checks; if they pass, Proof Guard itself builds the Jupiter swap for the vault, creates the vault transaction and the proposal, and approves it, in one transaction it signs. The agent pays, signs, then approves and executes. It can't change a byte without breaking Proof Guard's signature;
- a prompt-injected agent, a bug or a stolen agent key can't move anything alone, and can't remove Proof Guard: the Squads program refuses on-chain;
- Proof Guard can never move funds alone: it can't execute, and one vote is never enough.

**Proven end to end, with no money at stake** (`scripts/vault-proof.ts`, results in [`proof/vault.json`](proof/vault.json)): a full Solana runtime in memory (LiteSVM), the real Squads v4 program loaded from mainnet, and for the swap a real Jupiter route with copies of the mainnet accounts it touches. 8 of 8 pass: the vault is created; the agent alone can't execute its own drain (`InvalidProposalStatus`); it can't remove Proof Guard (`InvalidProposalStatus`, `Unauthorized`); Proof Guard alone can't execute (`Unauthorized`); the page's free mainnet simulation of a drain is refused; a copycat trade is blocked before any transaction exists; one changed byte breaks Proof Guard's signature (`SignatureFailure`); and a checked trade runs from the vault (0.25 SOL → 17.7 USDC on a real Whirlpool route).

Try it at **[/vault](https://proofguard.conuron.com/vault)** with your own wallet on mainnet: create a vault (about 0.01 SOL of rent and fees), fund it, trade from it through Proof Guard, and press "Try to drain my vault" for a free simulation of the attack. Agents use the same over HTTP (`POST /api/vault`) or MCP (`vault_swap`, `vault_execute`). Code: `lib/vault.ts`.

## Crypto Desk: ask before you trade

The same team answers questions about any Solana token or wallet ("Is BONK risky?", "check my wallet"). Sherlock, a Claude agent with CoinGecko and Solana tools, gathers the facts; Atlas writes the answer citing a source for every claim (`[F7]`); Proof checks every number by code, checks the meaning with a second model call, and fetches the cited facts again.

We ran 50 tokens through it: **824 of 824** numbers in the final answers matched their CoinGecko source, **88** wrong or unsupported lines were caught and sent back before anyone saw them, and **701 of 701** cited facts held on a second fetch. Asked by name, it found the real token for **10 of 10** famous tickers, past copycats such as a fake "Bonk" showing $48M of liquidity. Details on the [/proof](app/proof/page.tsx) page and in [`proof/results.json`](proof/results.json).

## How CoinGecko API is used

All market and onchain data comes from the CoinGecko API (`lib/coingecko.ts`, `lib/facts.ts`, `lib/guard.ts`):

| Endpoint | Used for |
|---|---|
| `/onchain/networks/solana/tokens/{address}` | Price (both sides of a trade), market cap, 24h volume, total liquidity, `coingecko_coin_id` |
| `/onchain/networks/solana/tokens/{address}/info` | Holders, top-10 share, mint and freeze authority, honeypot flag, creator share, GeckoTerminal score |
| `/onchain/networks/solana/tokens/{address}/pools` | Biggest pool, its liquidity, 24h buys and sells, age of the oldest pool |
| `/onchain/pools/megafilter` (Analyst) | Autopilot's market scan: liquidity, volume, pool age and 6h change filters in one call |
| `/onchain/networks/solana/trending_pools?duration=1h` | Autopilot's second source: what is trending in the last hour |
| `/onchain/search/pools?network=solana` | Every token using the same ticker, by 24h volume: the copycat check |
| `/onchain/networks/solana/tokens/multi/{addresses}` | Pricing a whole wallet in one call; the trap set |
| `/onchain/networks/solana/pools/{pool}/ohlcv/day` | 7 and 30 day change, deepest fall |
| `/onchain/networks/solana/pools`, `/new_pools` | The trap set's new and thin tokens |
| `/search`, `/coins/{id}` | The real Solana mint of each famous ticker (the trap set's ground truth) |

Each fact keeps the exact call it came from, so it can be read again and shown to the user. With `COINGECKO_PRO_API_KEY` the app uses `pro-api.coingecko.com`; with `COINGECKO_DEMO_API_KEY`, `api.coingecko.com`; with neither, CoinGecko's public onchain API. The data is attributed with CoinGecko's official logo wherever it's shown.

## How Solana is used

- **Swaps signed by your wallet**: Jupiter quote and swap transaction (`lib/jupiter.ts`), signed and sent by Phantom, Solflare or Backpack. The server never holds a key.
- **Mainnet simulation** (`simulateTransaction`) of every guarded swap before the wallet opens, so a trade that would fail is caught first.
- **Solana Actions / Blinks** that return real transactions: the guarded buy and sell (`app/api/actions/swap/[mint]`), and the token risk card (`app/api/actions/token/[mint]`), mapped in `actions.json`.
- **Onchain reads**: mint decimals and token-or-wallet (`getAccountInfo`), balances (`getTokenAccountsByOwner`, Token and Token-2022, `getBalance`), and a wallet's holdings for the desk.

## Run it

Requires Node 22 or newer.

```bash
git clone <this repo> && cd token-desk
npm install
cp .env.example .env.local   # then fill in the keys
npm run dev                   # http://localhost:3300
```

| Variable | |
|---|---|
| `ANTHROPIC_API_KEY` | Claude API key, for the bots |
| `DESK_MODEL` | Default `claude-haiku-5-5`, the same model oovi's own bots use |
| `COINGECKO_PRO_API_KEY` or `COINGECKO_DEMO_API_KEY` | CoinGecko key. Leave both empty to use the public onchain API (slower) |
| `SOLANA_RPC_URL` | Optional, defaults to the public mainnet RPC |
| `TELEGRAM_BOT_TOKEN` | Optional, for Sentinel's alerts: a bot made with @BotFather |
| `PUBLIC_URL` | Optional, the page's public https address, used in alerts and Blinks |
| `AUTOPILOT` | `1` runs Autopilot in the background (a round every `AUTOPILOT_EVERY_SEC`, default 900) |

Commands:

- `npm test`: the guard's decisions, Proof's number check and Sentinel's rules.
- `npm run typecheck`
- `npx tsx --env-file=.env.local scripts/try-guard.ts <mint> [usd] [slippageBps]`: one guard check in the terminal.
- `scripts/try-trade.ts [--off] "Buy $20 of BONK"`: the trading agent, with or without the guard.
- `scripts/try-mcp.ts`: calls the MCP server like an agent would.
- `scripts/trap-set.ts`, then `scripts/trap-run.ts`: the trap test.
- `DATA_DIR=/tmp/ap npx tsx --env-file=.env.local scripts/autopilot-round.ts 2`: two Autopilot rounds on a test portfolio.
- `scripts/proof-run.ts`: the 50-token desk proof.

## Inside oovi

Proof Guard is made by the team behind [oovi](https://oovi.conuron.com), a desktop app where a team of AI bots works for you. oovi's bots already connect to MCP servers, so the next step is the **Crypto Desk** as a ready team in the oovi app, using CoinGecko's official MCP server with your own CoinGecko key and Proof Guard's MCP server (`mcp/server.ts`), with the same roles and rules. It isn't in the app yet: what you can use today is this site, the MCP server and the Blinks.

## What was built for the hackathon

Everything in this repository was built from 1 December 2026 onwards: Proof Guard and its checks, Autopilot, the trading agent, the trap set and trap test, the guarded swap flow and simulation, the MCP server, the Blinks, Sentinel and its Telegram alerts, the desk engine and its proof run, and the page. The visual style comes from the oovi app; the bot pictures were made for this team.

## Files

```
lib/guard.ts                   Proof Guard: reads both sides, the quote, namesakes; decide() makes the call
lib/swapflow.ts                the only way to a transaction: check, build from that quote, simulate
lib/vault.ts                   the guarded vault: Proof Guard as a required Squads co-signer; scripts/vault-proof.ts proves it
lib/trader.ts                  Atlas's trading agent (Claude, tools: find_token, swap)
lib/autopilot.ts               Autopilot: scan, Atlas's decision, guarded paper fills, follow-up of blocked tokens
lib/jupiter.ts                 Jupiter quote and swap transaction
lib/mcp-tools.ts               Proof Guard's MCP tools; served at /mcp (app/mcp/route.ts) and locally (mcp/server.ts)
app/api/guard                  Proof Guard over plain HTTP, for agents without MCP
integrations/                  client + Solana Agent Kit, Vercel AI SDK, LangChain, ElizaOS; test-live.ts
app/api/trade, app/api/swap    the page's trade stream and wallet transaction
app/api/actions/swap/[mint]    the guarded buy/sell Blink
scripts/trap-set.ts, trap-run.ts   the trap test
lib/desk.ts, lib/check.ts      the desk: research, answer, Proof's number check
lib/watch.ts, lib/rules.ts     Sentinel: rounds, alert rules, double read
lib/flags.ts                   risk level and flags, by code
lib/coingecko.ts, lib/facts.ts CoinGecko client; answers -> facts with sources
components/Desk.tsx            the page, laid out like the oovi app
```

The bots: **Proof Guard** (the product: checks every trade and number; its picture is `public/bots/proof.png`), and three oovi bots with oovi faces: **Atlas** (team leader and trader), **Sherlock** (researcher), **Sentinel** (watcher). A square picture at `public/bots/<name>.png` replaces a bot's face.

Not financial advice. Proof Guard checks a trade against data; it can't promise a token won't fall.

Data powered by [CoinGecko API](https://www.coingecko.com/en/api).
