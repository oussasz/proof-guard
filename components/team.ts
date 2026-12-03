// The desk's bots. Each has an oovi face (same drawing as the oovi app) until its own picture is added:
// drop a square image at public/bots/<id>.png (oovi.png, scout.png, nova.png, sentinel.png) and the page
// uses it everywhere instead of the face. Names and roles are changed here.
import { FACE_COLORS } from "@/lib/faces";
import type { BotId } from "@/lib/types";

export const BOTS: Record<BotId, { name: string; role: string; does: string; face: Record<string, number> }> = {
  oovi: { name: "Atlas", role: "Team leader", does: "Leads, writes answers, makes trades", face: { color: 8, shape: 0, hair: 0, eyes: 0, nose: 0, mouth: 1, cheeks: 1, top: 0, wear: 0 } },
  scout: { name: "Sherlock", role: "Researcher", does: "Scans CoinGecko and Solana", face: { color: 0, shape: 0, hair: 1, eyes: 0, nose: 1, mouth: 0, cheeks: 1, top: 3, wear: 1 } },
  nova: { name: "Proof Guard", role: "Guard", does: "Checks every trade and number", face: { color: 2, shape: 1, hair: 2, eyes: 2, nose: 2, mouth: 3, cheeks: 2, top: 0, wear: 3 } },
  sentinel: { name: "Sentinel", role: "Watcher", does: "Watches 24/7, alerts you", face: { color: 7, shape: 4, hair: 0, eyes: 1, nose: 0, mouth: 2, cheeks: 1, top: 1, wear: 0 } },
};

export const ORDER: BotId[] = ["oovi", "scout", "nova", "sentinel"];

export const botColor = (id: BotId): string => FACE_COLORS[BOTS[id].face.color as number];
