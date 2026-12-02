import { readdirSync } from "node:fs";
import path from "node:path";
import type { BotId } from "./types";

// A picture can be named after the bot's id or its name.
const ALIAS: Record<string, BotId> = { atlas: "oovi", sherlock: "scout", proof: "nova" };

/** Bots with their own picture in public/bots/<id>.png (or .webp/.jpg); the others keep their oovi face. */
export function pictures(): Partial<Record<BotId, string>> {
  const out: Partial<Record<BotId, string>> = {};
  try {
    for (const f of readdirSync(path.join(process.cwd(), "public", "bots"))) {
      const m = f.match(/^(oovi|scout|nova|sentinel|atlas|sherlock|proof)\.(png|webp|jpe?g)$/i);
      if (m) out[ALIAS[m[1].toLowerCase()] ?? (m[1].toLowerCase() as BotId)] = `/bots/${f}`;
    }
  } catch {
    // no pictures yet
  }
  return out;
}
