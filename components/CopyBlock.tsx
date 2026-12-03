"use client";

// A code block with a copy button, for the Connect page.
import { useState } from "react";

export default function CopyBlock({ code, label }: { code: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="copyblock">
      {label && <small>{label}</small>}
      <pre>
        <code>{code}</code>
      </pre>
      <button
        className="btn sm"
        onClick={() => {
          navigator.clipboard?.writeText(code).then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          });
        }}
      >
        {done ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
