"use client";

// A bot's picture: its own image from public/bots/<id>.png when there is one, else its oovi face.
import { createContext, useContext, type CSSProperties } from "react";
import Face from "@/components/Face";
import { BOTS } from "@/components/team";
import type { BotId, Mood } from "@/lib/types";

export const Pictures = createContext<Partial<Record<BotId, string>>>({});

export default function Avatar({ bot, size = 36, mood }: { bot: BotId; size?: number; mood?: Mood }) {
  const src = useContext(Pictures)[bot];
  if (src) {
    return (
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        className={`avatar-img${mood && mood !== "idle" ? " busy" : ""}`}
        style={{ width: size, height: size }}
      />
    );
  }
  return <Face face={BOTS[bot].face} size={size} mood={mood} />;
}

/** Up to three bots huddled together, like the oovi logo. */
export function AvatarStack({ bots, size = 40, moods }: { bots: BotId[]; size?: number; moods?: Partial<Record<BotId, Mood>> }) {
  const shown = bots.slice(0, 3);
  const s2 = Math.round(size * 0.66);
  const spots: [number, number, number][] = [
    [(size - s2) / 2 + size * 0.07, 0, 1],
    [0, size - s2 - size * 0.03, 2],
    [size - s2, size - s2, 3],
  ];
  const box: CSSProperties = { position: "relative", display: "inline-block", flex: "none", width: size, height: size };
  return (
    <span style={box}>
      {shown.map((b, i) => (
        <span key={b} style={{ position: "absolute", left: spots[i][0], top: spots[i][1], zIndex: spots[i][2] }}>
          <Avatar bot={b} size={s2} mood={moods?.[b]} />
        </span>
      ))}
    </span>
  );
}

/** CoinGecko's attribution, as its guide asks: "Data powered by" + the official logo, linked, next to the data. */
export function PoweredBy({ small = false }: { small?: boolean }) {
  const h = small ? 14 : 18;
  return (
    <a className="powered" href="https://www.coingecko.com/en/api?utm_source=oovi-token-desk&utm_medium=referral" target="_blank" rel="noreferrer">
      <span>Data powered by</span>
      <img className="logo-light" src="/brand/coingecko-api-light.svg" alt="CoinGecko API" height={h} style={{ height: h, width: "auto" }} />
      <img className="logo-dark" src="/brand/coingecko-api-dark.svg" alt="CoinGecko API" height={h} style={{ height: h, width: "auto" }} />
    </a>
  );
}
