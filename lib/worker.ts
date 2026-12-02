// The background part of the server: Sentinel's rounds and the Telegram link. Started once per server
// process from instrumentation.ts.

import { db } from "./store";
import { pollOnce, telegramOn } from "./telegram";
import { runCheck } from "./watch";
import { runRound } from "./autopilot";

const EVERY = Math.max(60, Number(process.env.WATCH_EVERY_SEC) || 300) * 1000;
const g = globalThis as unknown as { __deskWorker?: boolean };

export function startWorker() {
  if (g.__deskWorker) return;
  g.__deskWorker = true;

  let running = false;
  const round = async () => {
    if (running) return;
    running = true;
    try {
      for (const w of db.all()) {
        if (Date.parse(w.expiresAt) < Date.now()) {
          db.remove(w.id);
          continue;
        }
        await runCheck(w.id).catch((err) => console.error(`[sentinel] ${w.id}:`, err instanceof Error ? err.message : err));
      }
    } finally {
      running = false;
    }
  };
  setInterval(round, EVERY).unref?.();
  setTimeout(round, 15_000).unref?.();

  // Autopilot: Atlas trades a paper portfolio on its own, every trade checked by Proof Guard.
  if (process.env.AUTOPILOT === "1") {
    const every = Math.max(300, Number(process.env.AUTOPILOT_EVERY_SEC) || 900) * 1000;
    const go = () => runRound().catch((err) => console.error("[autopilot]", err instanceof Error ? err.message : err));
    setInterval(go, every).unref?.();
    setTimeout(go, 30_000).unref?.();
    console.log(`[autopilot] a round every ${every / 1000}s`);
  }

  if (telegramOn()) {
    (async () => {
      for (;;) {
        try {
          await pollOnce();
        } catch (err) {
          console.error("[telegram]", err instanceof Error ? err.message : err);
          await new Promise((r) => setTimeout(r, 5_000));
        }
      }
    })();
  }
  console.log(`[sentinel] watching every ${EVERY / 1000}s${telegramOn() ? ", Telegram on" : ", Telegram off (no TELEGRAM_BOT_TOKEN)"}`);
}
