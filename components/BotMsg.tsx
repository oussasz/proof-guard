"use client";

// One bot's message in the group chat: its picture, name, role, the content, and who it hands over to.
import type { CSSProperties, ReactNode } from "react";
import Avatar from "@/components/Avatar";
import { BOTS, botColor } from "@/components/team";
import type { BotId, Mood } from "@/lib/types";

export default function BotMsg({ bot, pass, children, mood }: { bot: BotId; pass?: BotId | null; children: ReactNode; mood?: Mood }) {
  return (
    <div className="msg pop" style={{ "--bot": botColor(bot) } as CSSProperties}>
      <Avatar bot={bot} size={36} mood={mood} />
      <div className="main">
        <div className="meta">
          <b>{BOTS[bot].name}</b>
          <span className="role">{BOTS[bot].role}</span>
        </div>
        {children}
        {pass && (
          <div className="handoff">
            → Passed to{" "}
            <span className="handoff-chip">
              <Avatar bot={pass} size={18} /> {BOTS[pass].name}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
