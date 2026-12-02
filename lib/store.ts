// Watches, kept in one JSON file (DATA_DIR/watches.json) so they survive a restart. Writes go through a
// temp file and a rename, so a crash never leaves half a file.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Change, Snapshot } from "./rules";

export type Alert = {
  id: string;
  at: string;
  changes: Change[];
  headline: string;
  why: string | null; // Atlas's one-line explanation, kept only if Proof's check passed
  verified: { first: string; second: string }; // the two reads Proof compared
  sentTo: number; // Telegram chats it reached
  test?: boolean;
};

export type Check = { at: string; facts: number; changes: number; confirmed: number; note: string };

export type Watch = {
  id: string;
  address: string;
  kind: "token" | "wallet";
  label: string;
  tokens: string[]; // the token mints watched (a wallet's biggest holdings)
  baseline: Snapshot;
  createdAt: string;
  expiresAt: string;
  chats: number[];
  checks: Check[];
  alerts: Alert[];
};

const DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
const FILE = path.join(DIR, "watches.json");

type Db = { watches: Record<string, Watch>; telegramOffset: number };
const g = globalThis as unknown as { __deskDb?: Db };

function load(): Db {
  if (g.__deskDb) return g.__deskDb;
  try {
    g.__deskDb = JSON.parse(readFileSync(FILE, "utf8")) as Db;
  } catch {
    g.__deskDb = { watches: {}, telegramOffset: 0 };
  }
  return g.__deskDb;
}

function save() {
  mkdirSync(DIR, { recursive: true });
  const tmp = `${FILE}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(load(), null, 1));
  renameSync(tmp, FILE);
}

export const db = {
  all: (): Watch[] => Object.values(load().watches),
  get: (id: string): Watch | undefined => load().watches[id],
  put(w: Watch) {
    load().watches[w.id] = w;
    save();
  },
  remove(id: string) {
    delete load().watches[id];
    save();
  },
  get offset() {
    return load().telegramOffset;
  },
  set offset(n: number) {
    load().telegramOffset = n;
    save();
  },
};

export const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 12);
