// Reads real data without Claude: token facts, flags, price history and a wallet.
import { tokenFacts, historyFacts, walletFacts, Ledger, factLine } from "../lib/facts";
import { tokenFlags } from "../lib/flags";
import { addressKind } from "../lib/solana";
const tokens = process.argv.slice(2);
const L = new Ledger();
for (const a of tokens) {
  const kind = await addressKind(a);
  if (kind === "wallet") {
    const w = await walletFacts(a);
    console.log("WALLET", a, w.held.slice(0, 6));
    L.add(a, "wallet", w.facts).forEach((f) => console.log(factLine(f)));
    continue;
  }
  const { meta, facts } = await tokenFacts(a);
  const fs = L.add(a, meta.symbol, facts);
  if (meta.topPool) L.add(a, meta.symbol, await historyFacts(a, meta.topPool)).forEach((f) => fs.push(f));
  fs.forEach((f) => console.log(factLine(f)));
  const { level, flags } = tokenFlags(fs);
  console.log(meta.name, "→", level); flags.forEach((f) => console.log("  ", f.level, f.text, f.factIds.join(",")));
}
