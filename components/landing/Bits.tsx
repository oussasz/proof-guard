"use client";

// Small moving parts of the landing page: reveal on scroll, the stamp sheet, a counter, the copy line.
import { useEffect, useRef, useState, type ReactNode } from "react";

/** Adds `in` when the element scrolls into view, once. */
export function Reveal({ children, className = "", as: Tag = "div" }: { children: ReactNode; className?: string; as?: "div" | "section" }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { threshold: 0.18 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <Tag ref={ref as never} className={`pg-reveal ${seen ? "in" : ""} ${className}`}>
      {children}
    </Tag>
  );
}

/** Counts from `from` to `to` once visible. */
export function Count({ from, to, ms = 1400 }: { from: number; to: number; ms?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [v, setV] = useState(from);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const step = (t: number) => {
        const k = Math.min(1, (t - t0) / ms);
        const ease = 1 - Math.pow(1 - k, 3);
        setV(Math.round(from + (to - from) * ease));
        if (k < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }, { threshold: 0.5 });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [from, to, ms]);
  return <span ref={ref}>{v}</span>;
}

export type Note = { label: string; reason: string; ok: boolean };

/** A printed sheet of notes, stamped one by one as it comes into view. */
export function StampSheet({ notes }: { notes: Note[] }) {
  return (
    <Reveal className="pg-sheet">
      {notes.map((n, i) => (
        <div key={i} className={`pg-note ${n.ok ? "ok" : "void"}`} style={{ ["--i" as string]: i }}>
          <span className="pg-note-label">{n.label}</span>
          <span className="pg-note-reason">{n.reason}</span>
          <span className="pg-stamp">{n.ok ? "PROOF" : "VOID"}</span>
        </div>
      ))}
    </Reveal>
  );
}

export function CopyLine({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className="pg-copyline"
      onClick={() =>
        navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1600);
        })
      }
      aria-label={`Copy ${text}`}
    >
      <span>{text}</span>
      <i>{done ? "copied" : "copy"}</i>
    </button>
  );
}
