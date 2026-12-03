// Static engraved ornaments for the landing page, drawn by code with the same guilloché formulas as the seal.

/** A horizontal guilloché border band: woven sine waves, like the edge of a banknote. */
export function Border({ waves = 9, lines = 7 }: { waves?: number; lines?: number }) {
  const W = 1200;
  const H = 40;
  const paths: string[] = [];
  for (let k = 0; k < lines; k++) {
    const ph = (k / lines) * Math.PI * 2;
    let d = "";
    for (let x = 0; x <= W; x += 6) {
      const t = (x / W) * Math.PI * 2 * waves;
      const y = H / 2 + Math.sin(t + ph) * (H * 0.36) + Math.sin(t * 2.5 - ph) * (H * 0.08);
      d += `${x === 0 ? "M" : "L"}${x},${y.toFixed(1)}`;
    }
    paths.push(d);
  }
  return (
    <svg className="pg-border" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
      {paths.map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}

/** A small rosette, as a numbered seal for the six checks. */
export function Rosette({ n, size = 150 }: { n: number; size?: number }) {
  const lines: string[] = [];
  const copies = 9;
  for (let c = 0; c < copies; c++) {
    const ph = (c / copies) * Math.PI * 2;
    let d = "";
    for (let i = 0; i <= 360; i++) {
      const t = (i / 360) * Math.PI * 2;
      const r = 62 + 9 * Math.sin((10 + n) * t + ph) + 3 * Math.sin((22 + n) * t - ph * 2);
      d += `${i === 0 ? "M" : "L"}${(75 + r * Math.cos(t)).toFixed(1)},${(75 + r * Math.sin(t)).toFixed(1)}`;
    }
    lines.push(d);
  }
  return (
    <svg className="pg-rosette" viewBox="0 0 150 150" width={size} height={size} aria-hidden>
      {lines.map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}
