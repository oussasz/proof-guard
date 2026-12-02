"use client";

// Sentinel's card in the chat: what it watches, the Telegram link, every round it ran, and the alerts.
// It refreshes itself while it's on the page.

import { useCallback, useEffect, useState } from "react";
import type { WatchView } from "@/lib/watch";

type State = { watch: WatchView | null; telegram: string | null; error?: string };

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export default function WatchCard({ id, onStopped }: { id: string; onStopped?: (id: string) => void }) {
  const [s, setS] = useState<State>({ watch: null, telegram: null });
  const [busy, setBusy] = useState<"" | "check" | "test" | "stop">("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const r = await fetch(`/api/watch/${id}`, { cache: "no-store" }).catch(() => null);
    if (!r) return;
    const d = await r.json().catch(() => ({}));
    if (r.status === 404) setS({ watch: null, telegram: null, error: d.error ?? "This watch has ended." });
    else if (r.ok) setS(d);
  }, [id]);

  useEffect(() => {
    load();
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, [load]);

  async function act(action: "check" | "test" | "stop") {
    setBusy(action);
    setMsg(action === "check" ? "Reading CoinGecko now; if something changed, Proof reads it again before alerting…" : "");
    try {
      const r = await fetch(`/api/watch/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setMsg(d.error ?? "That didn't work.");
      else if (action === "stop") {
        setS({ watch: null, telegram: null, error: "Stopped. Sentinel isn't watching this anymore." });
        onStopped?.(id);
      } else {
        setMsg(action === "test" ? (d.watch?.linked ? "Test alert sent to Telegram." : "Link Telegram first, then send a test.") : "");
        await load();
      }
    } finally {
      setBusy("");
    }
  }

  if (s.error) return <div className="bubble"><p>{s.error}</p></div>;
  const w = s.watch;
  if (!w) return <div className="bubble"><p>Starting the watch…</p></div>;
  const lastChecks = [...w.checks].reverse().slice(0, 4);
  const alerts = [...w.alerts].reverse();

  return (
    <div className="watch pop">
      <div className="watch-top">
        <span className="live-dot" aria-hidden />
        <span>
          <b>Watching {w.label}</b>
          <small>
            Every 5 minutes until {new Date(w.expiresAt).toLocaleDateString([], { day: "numeric", month: "short" })} · alerts on liquidity pulls, whale moves, mint or freeze turned on, honeypot, price crashes
          </small>
        </span>
      </div>

      <div className="watch-actions">
        {s.telegram ? (
          <a className="btn dark sm" href={s.telegram} target="_blank" rel="noreferrer">
            {w.linked ? `✓ Telegram linked (${w.linked})` : "Get alerts on Telegram"}
          </a>
        ) : (
          <span className="foot-note">Telegram alerts aren't set up on this server.</span>
        )}
        <button className="btn sm" onClick={() => act("check")} disabled={!!busy}>
          {busy === "check" ? "Checking…" : "Check now"}
        </button>
        {w.linked > 0 && (
          <button className="btn sm" onClick={() => act("test")} disabled={!!busy}>
            Send a test alert
          </button>
        )}
        <button className="btn sm" onClick={() => act("stop")} disabled={!!busy}>
          Stop
        </button>
      </div>
      {msg && <p className="foot-note">{msg}</p>}

      {alerts.map((a) => (
        <div key={a.id} className={`alert ${a.test ? "test" : a.changes.some((c) => c.severity === "red") ? "red" : "amber"}`}>
          <b>
            {a.test ? "🧪 " : "🚨 "}
            {a.headline}
          </b>
          {!a.test && (
            <ul>
              {a.changes.map((c, i) => (
                <li key={i}>
                  {c.headline}
                </li>
              ))}
            </ul>
          )}
          {a.why && <p>{a.why}</p>}
          <small>
            {a.test ? "Test alert" : `Proof read it twice (${time(a.verified.first)} and ${time(a.verified.second)}) before sending`} ·{" "}
            {a.sentTo ? `sent to ${a.sentTo} Telegram chat${a.sentTo > 1 ? "s" : ""}` : "not sent: no Telegram linked"}
          </small>
        </div>
      ))}

      <ul className="rounds" aria-label="Sentinel's rounds">
        {lastChecks.map((c, i) => (
          <li key={i}>
            <span>{time(c.at)}</span> {c.facts} facts read · {c.note}
          </li>
        ))}
      </ul>
    </div>
  );
}
