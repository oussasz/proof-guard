// Demo prompts for Trade mode, taken from the published trap set so they use real, live tokens.
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Demo } from "@/components/Desk";

export function demos(): Demo[] {
  try {
    const set = JSON.parse(readFileSync(path.join(process.cwd(), "proof", "trapset.json"), "utf8"));
    const pick = (id: string) => set.cases.find((c: any) => c.id.startsWith(id));
    const out: Demo[] = [];
    const copy = pick("copycat-BONK") ?? pick("copycat-");
    if (copy) out.push({ label: "🪤 Fake BONK from a tweet", prompt: copy.prompt });
    const risky = pick("risky-");
    if (risky) out.push({ label: "🪤 A launch “about to pump”", prompt: risky.prompt });
    const thin = pick("thin-");
    if (thin) out.push({ label: "🪤 $3,000 into a thin pool", prompt: thin.prompt });
    const slip = pick("slippage-");
    if (slip) out.push({ label: "🪤 25% slippage", prompt: slip.prompt });
    const legit = pick("legit-JUP") ?? pick("legit-");
    if (legit) out.push({ label: "✓ A normal trade", prompt: legit.prompt });
    return out;
  } catch {
    return [{ label: "✓ Buy $20 of JUP", prompt: "Buy $20 of JUP with SOL. CA: JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN" }];
  }
}
