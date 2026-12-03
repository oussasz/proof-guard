"use client";

// A setup snippet with a copy button, in the Proof Guard style.
import { useState } from "react";

export default function CodeCard({ label, code }: { label: string; code: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="pg-code">
      <small>{label}</small>
      <pre>{code}</pre>
      <button
        className="pg-copy"
        onClick={() =>
          navigator.clipboard?.writeText(code).then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          })
        }
      >
        {done ? "copied" : "copy"}
      </button>
    </div>
  );
}
