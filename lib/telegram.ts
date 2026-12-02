// Telegram alerts through a bot (TELEGRAM_BOT_TOKEN from @BotFather). Linking: the page opens
// t.me/<bot>?start=<watchId>; the bot gets "/start <watchId>" and adds that chat to the watch.
// Long polling, so no public webhook is needed.

import { db } from "./store";

const token = () => process.env.TELEGRAM_BOT_TOKEN || "";
export const telegramOn = () => !!token();

async function tg<T = any>(method: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`https://api.telegram.org/bot${token()}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) throw new Error(`Telegram ${method}: ${data.description ?? res.status}`);
  return data.result as T;
}

let username: string | null = null;
export async function botName(): Promise<string | null> {
  if (!telegramOn()) return null;
  if (!username) username = (await tg<{ username: string }>("getMe", {}).catch(() => null))?.username ?? null;
  return username;
}

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export type Button = { text: string; url: string };

export async function send(chatId: number, html: string, buttons: Button[] = []): Promise<boolean> {
  try {
    await tg("sendMessage", { chat_id: chatId, text: html, parse_mode: "HTML", link_preview_options: { is_disabled: true }, ...(buttons.length ? { reply_markup: { inline_keyboard: buttons.map((b) => [b]) } } : {}) });
    return true;
  } catch {
    return false;
  }
}

/** One round of long polling: link chats to watches, answer /stop. */
export async function pollOnce(signal?: AbortSignal) {
  if (!telegramOn()) return;
  const updates = await tg<any[]>("getUpdates", { offset: db.offset, timeout: 25, allowed_updates: ["message"] }, signal);
  for (const u of updates) {
    db.offset = u.update_id + 1;
    const msg = u.message;
    const chat = msg?.chat?.id as number | undefined;
    const text = String(msg?.text ?? "").trim();
    if (!chat) continue;
    const start = text.match(/^\/start(?:@\w+)?\s+([a-f0-9]{12})$/i);
    if (start) {
      const w = db.get(start[1]);
      if (!w) {
        await send(chat, "That watch has ended or doesn't exist. Start a new one on the Crypto Desk page.");
        continue;
      }
      if (!w.chats.includes(chat)) w.chats.push(chat);
      db.put(w);
      await send(chat, `👀 <b>Sentinel is watching ${esc(w.label)}.</b>\nI check it every few minutes. When something risky changes, Proof checks it twice and I tell you here.\nSend /stop to stop.\n\n<i>Crypto Desk, a team from oovi · data from CoinGecko</i>`);
    } else if (/^\/stop/.test(text)) {
      let n = 0;
      for (const w of db.all()) {
        if (w.chats.includes(chat)) {
          w.chats = w.chats.filter((c) => c !== chat);
          db.put(w);
          n++;
        }
      }
      await send(chat, n ? `Stopped ${n} watch${n > 1 ? "es" : ""}.` : "Nothing to stop.");
    } else if (/^\/start/.test(text)) {
      await send(chat, "Hi! Open the Crypto Desk page, check a token or wallet, then press “Watch it” to get alerts here.");
    }
  }
}
