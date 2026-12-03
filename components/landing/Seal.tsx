"use client";

// The seal: Proof Guard drawn like the security printing on a banknote. Guilloché rosettes in 3D with a
// holographic sheen, Proof Guard's portrait engraved in intaglio lines at the centre, and real trades from the
// trap test flying in: a checked one passes through stamped PROOF, a bad one stops at the seal stamped VOID
// with the check it failed.
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

export type Verdict = { label: string; ok: boolean; reason: string };

// Solana and trading colours: security lines glowing like a banknote under UV light, Solana's gradient as foil
const INK = new THREE.Color("#7ef2c6");
const UP = new THREE.Color("#14f195");
const DOWN = new THREE.Color("#ff4d5e");
const CHIP_BG = "#10141a";
const TEXT = "#f4f5f7";
const GREEN = "#14f195";
const RED = "#ff4d5e";
/** The page's own fonts, by the family names next/font gave them (a canvas can't read CSS variables). */
const family = (v: string, fallback: string) => (typeof document === "undefined" ? fallback : getComputedStyle(document.querySelector(".pg") ?? document.body).getPropertyValue(v).trim() || fallback);

/**
 * One guilloché band, the way banknote engravers draw it: rings whose radius waves n times around the circle,
 * repeated with a small phase shift so the copies weave into a moiré band.
 */
function band(R: number, amp: number, waves: number, copies: number, z: number, twist = 0, points = 1800) {
  const pos: number[] = [];
  const along: number[] = [];
  const angle: number[] = [];
  for (let c = 0; c < copies; c++) {
    const phase = (c / copies) * Math.PI * 2;
    const rr = R + (c / copies - 0.5) * amp * 0.9;
    let prev: [number, number] | null = null;
    for (let i = 0; i <= points; i++) {
      const t = (i / points) * Math.PI * 2;
      const r = rr + amp * Math.sin(waves * t + phase) + amp * 0.35 * Math.sin((waves * 2 + twist) * t - phase * 2);
      const x = r * Math.cos(t);
      const y = r * Math.sin(t);
      if (prev) {
        pos.push(prev[0], prev[1], z, x, y, z);
        along.push((i - 1) / points, i / points);
        angle.push(Math.atan2(prev[1], prev[0]), t);
      }
      prev = [x, y];
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aAlong", new THREE.Float32BufferAttribute(along, 1));
  g.setAttribute("aAngle", new THREE.Float32BufferAttribute(angle, 1));
  return g;
}

/**
 * Engraved candles: rising ones as a hollow outline, falling ones hatched with fine lines, the wick through.
 * x spans `span` units; prices map onto [lo, hi] in y.
 */
function candleGeometry(candles: [number, number, number, number][], span: number, lo: number, hi: number) {
  const pos: number[] = [];
  const down: number[] = [];
  const min = Math.min(...candles.map((c) => c[2]));
  const max = Math.max(...candles.map((c) => c[1]));
  const y = (p: number) => lo + ((p - min) / (max - min || 1)) * (hi - lo);
  const step = span / candles.length;
  const w = step * 0.34;
  const seg = (x1: number, y1: number, x2: number, y2: number, d: number) => {
    pos.push(x1, y1, 0, x2, y2, 0);
    down.push(d, d);
  };
  candles.forEach(([o, h, l, c], i) => {
    const x = -span / 2 + (i + 0.5) * step;
    const top = y(Math.max(o, c));
    const bot = y(Math.min(o, c));
    const d = c < o ? 1 : 0;
    seg(x, y(h), x, top, d);
    seg(x, bot, x, y(l), d);
    seg(x - w, top, x + w, top, d);
    seg(x - w, bot, x + w, bot, d);
    seg(x - w, top, x - w, bot, d);
    seg(x + w, top, x + w, bot, d);
    if (d) for (let k = bot + 0.045; k < top; k += 0.045) seg(x - w, k, x + w, k, d);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aDown", new THREE.Float32BufferAttribute(down, 1));
  return g;
}

// the filled bodies, drawn under the outlines so the candles read as a real chart
function candleBodies(candles: [number, number, number, number][], span: number, lo: number, hi: number) {
  const pos: number[] = [];
  const down: number[] = [];
  const min = Math.min(...candles.map((c) => c[2]));
  const max = Math.max(...candles.map((c) => c[1]));
  const y = (p: number) => lo + ((p - min) / (max - min || 1)) * (hi - lo);
  const step = span / candles.length;
  const w = step * 0.34;
  candles.forEach(([o, , , c], i) => {
    const x = -span / 2 + (i + 0.5) * step;
    const top = Math.max(y(Math.max(o, c)), y(Math.min(o, c)) + 0.03);
    const bot = y(Math.min(o, c));
    const d = c < o ? 1 : 0;
    pos.push(x - w, bot, 0, x + w, bot, 0, x + w, top, 0, x - w, bot, 0, x + w, top, 0, x - w, top, 0);
    for (let k = 0; k < 6; k++) down.push(d);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aDown", new THREE.Float32BufferAttribute(down, 1));
  return g;
}

const candleVertex = /* glsl */ `
  attribute float aDown; varying float vDown; varying vec3 vWorld;
  void main() { vDown = aDown; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }
`;
// the market is the star: bright candles, only dimmed behind the face and under the headline
const candleFragment = /* glsl */ `
  uniform vec3 uInk; uniform vec3 uRed; uniform vec2 uCenter; uniform float uAlpha; uniform float uEdge;
  varying float vDown; varying vec3 vWorld;
  void main() {
    float d = length((vWorld.xy - uCenter) * vec2(0.82, 1.0));
    float clear = 0.12 + 0.88 * smoothstep(2.5, 4.4, d);
    float low = smoothstep(-4.8, -1.2, vWorld.y);
    float sides = 1.0 - smoothstep(uEdge * 0.78, uEdge, abs(vWorld.x));
    vec3 col = mix(uInk, uRed, vDown);
    gl_FragColor = vec4(col, uAlpha * clear * low * sides);
  }
`;

const lineVertex = /* glsl */ `
  attribute float aAlong; attribute float aAngle;
  varying float vAlong; varying float vAngle; varying vec3 vPos;
  void main() { vAlong = aAlong; vAngle = aAngle; vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
// ink lines with a holographic sweep, like foil catching the light as the note tilts
const lineFragment = /* glsl */ `
  uniform float uTime; uniform vec2 uMouse; uniform vec3 uInk; uniform float uAlpha; uniform float uFlash;
  varying float vAlong; varying float vAngle; varying vec3 vPos;
  // banknote foil: ink green through teal to pale gold, never a rainbow
  // Solana's gradient: purple through violet to green
  vec3 foilAt(float h) { vec3 purple = vec3(0.6, 0.27, 1.0); vec3 violet = vec3(0.53, 0.32, 0.95); vec3 green = vec3(0.1, 0.98, 0.61); float k = fract(h); return k < 0.5 ? mix(purple, violet, k * 2.0) : mix(violet, green, (k - 0.5) * 2.0); }
  void main() {
    float sweep = sin(vAngle * 2.0 - uTime * 0.55 + uMouse.x * 2.6 + uMouse.y * 1.4);
    float sheen = pow(max(sweep, 0.0), 7.0);
    vec3 foil = foilAt(vAngle / 6.2831 + uTime * 0.03 + length(vPos.xy) * 0.06);
    vec3 col = mix(uInk, foil, sheen * 0.75);
    col = mix(col, vec3(1.0, 0.3, 0.37), uFlash * (0.5 + 0.5 * sin(vAngle * 8.0)));
    gl_FragColor = vec4(col, uAlpha * (0.55 + 0.45 * sheen));
  }
`;

// Proof Guard's portrait in intaglio: line thickness follows the image's darkness, cross-hatched in the shadows
const portraitFragment = /* glsl */ `
  uniform sampler2D uMap; uniform float uTime; uniform vec3 uInk; uniform vec2 uMouse;
  varying vec2 vUv;
  void main() {
    vec4 tex = texture2D(uMap, vUv);
    float lum = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
    float dark = smoothstep(0.08, 0.85, lum) * tex.a;
    float wave = sin(vUv.x * 9.0 + vUv.y * 3.0) * 0.6;
    float d1 = abs(fract(vUv.y * 95.0 + wave) - 0.5);
    float w1 = pow(dark, 1.25) * 0.46 + 0.025 * tex.a;
    float ink = smoothstep(w1 + 0.06, w1, d1);
    vec2 r = vec2(vUv.x + vUv.y, vUv.y - vUv.x) * 0.7071;
    float d2 = abs(fract(r.x * 110.0) - 0.5);
    float w2 = max(dark - 0.55, 0.0) * 0.8;
    ink = max(ink, smoothstep(w2 + 0.06, w2, d2) * step(0.001, w2));
    vec2 c = vUv - 0.5;
    float disc = smoothstep(0.5, 0.485, length(c));
    float glint = pow(max(sin(atan(c.y, c.x) * 1.0 - uTime * 0.5 + uMouse.x * 2.0), 0.0), 12.0) * 0.35;
    vec3 col = mix(uInk, vec3(0.6, 0.27, 1.0), glint);
    gl_FragColor = vec4(col, ink * tex.a * disc * 0.92);
  }
`;
const portraitVertex = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

function chip(text: string, sub: string, stamp: "PROOF" | "VOID" | null): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 200;
  const g = c.getContext("2d")!;
  const monoFont = family("--pg-mono", "monospace");
  const sansFont = family("--pg-sans", "sans-serif");
  g.fillStyle = CHIP_BG;
  g.strokeStyle = "rgba(255,255,255,0.28)";
  g.lineWidth = 3;
  g.beginPath();
  g.roundRect(8, 30, 496, 140, 70);
  g.fill();
  g.stroke();
  g.fillStyle = TEXT;
  g.font = `600 50px ${monoFont}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 256, sub ? 86 : 100);
  if (sub) {
    g.font = `400 26px ${monoFont}`;
    g.globalAlpha = 0.7;
    g.fillText(sub, 256, 130);
    g.globalAlpha = 1;
  }
  if (stamp) {
    g.save();
    g.translate(400, 46);
    g.rotate(-0.2);
    g.scale(0.5, 0.5);
    const red = stamp === "VOID";
    g.strokeStyle = red ? RED : GREEN;
    g.fillStyle = red ? "rgba(255,77,94,0.16)" : "rgba(20,241,149,0.14)";
    g.lineWidth = 8;
    g.beginPath();
    g.roundRect(-150, -62, 300, 124, 14);
    g.fill();
    g.stroke();
    g.fillStyle = red ? RED : GREEN;
    g.font = `700 78px ${sansFont}`;
    g.fillText(stamp, 0, 8);
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

type Flyer = { sprite: THREE.Sprite; v: Verdict; from: THREE.Vector3; to: THREE.Vector3; out: THREE.Vector3; state: "in" | "stamped" | "out"; t: number };

export default function Seal({ verdicts, candles = [], onVerdict }: { verdicts: Verdict[]; candles?: [number, number, number, number][]; onVerdict?: (v: Verdict) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [flat, setFlat] = useState(false);

  // Without WebGL (disabled, blocked or very old): a still of the seal, and the verdicts as a ticker.
  useEffect(() => {
    if (!flat || !verdicts.length) return;
    let i = 0;
    const id = setInterval(() => onVerdict?.(verdicts[i++ % verdicts.length]), 1800);
    return () => clearInterval(id);
  }, [flat, verdicts, onVerdict]);

  useEffect(() => {
    const el = host.current;
    if (!el || flat) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // check for WebGL quietly first, so a browser without it gets the still and no console errors
    const probe = document.createElement("canvas");
    if (!(probe.getContext("webgl2") || probe.getContext("webgl"))) {
      setFlat(true);
      return;
    }
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      setFlat(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 200);
    camera.position.set(0, 0, 15);

    // the market behind: real candles, engraved, sliding slowly to the left, two copies for a seamless loop
    const tape = new THREE.Group();
    tape.position.z = -7;
    scene.add(tape);
    const SPAN = 52;
    const candleUniforms = { uInk: { value: UP }, uRed: { value: DOWN }, uCenter: { value: new THREE.Vector2(0, 1.05) }, uAlpha: { value: 0.85 }, uEdge: { value: 15 } };
    const candleMat = new THREE.ShaderMaterial({ vertexShader: candleVertex, fragmentShader: candleFragment, uniforms: candleUniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const bodyMat = new THREE.ShaderMaterial({ vertexShader: candleVertex, fragmentShader: candleFragment, uniforms: { ...candleUniforms, uAlpha: { value: 0.28 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    if (candles.length > 10) {
      const geo = candleGeometry(candles, SPAN, -4.6, 6.4);
      const fill = candleBodies(candles, SPAN, -4.6, 6.4);
      for (const x of [0, SPAN]) {
        const body = new THREE.Mesh(fill, bodyMat);
        const line = new THREE.LineSegments(geo, candleMat);
        body.position.x = line.position.x = x;
        tape.add(body, line);
      }
    }

    const seal = new THREE.Group();
    seal.position.y = 1.05;
    seal.scale.setScalar(0.86);
    scene.add(seal);
    const uniforms = { uTime: { value: 0 }, uMouse: { value: new THREE.Vector2() }, uInk: { value: INK }, uAlpha: { value: 0.5 }, uFlash: { value: 0 } };
    const mat = (alpha: number) =>
      new THREE.ShaderMaterial({ vertexShader: lineVertex, fragmentShader: lineFragment, uniforms: { ...uniforms, uAlpha: { value: alpha } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const bands = [
      // one light ring and one fine ring: a frame for the face, not a wall in front of the market
      new THREE.LineSegments(band(2.95, 0.1, 60, 6, 0.15, 2), mat(0.16)),
      new THREE.LineSegments(band(2.45, 0.08, 24, 5, 0.55, 7), mat(0.22)),
    ];
    bands.forEach((b) => seal.add(b));
    const bandMats = bands.map((b) => b.material as THREE.ShaderMaterial);

    // microprint: a ring of tiny text, as on banknotes
    {
      const c = document.createElement("canvas");
      c.width = c.height = 2048;
      const g = c.getContext("2d")!;
      g.translate(1024, 1024);
      g.fillStyle = "#7ef2c6";
      g.font = `500 40px ${family("--pg-mono", "monospace")}`;
      const text = "PROOF GUARD · NOTHING LEAVES WITHOUT PROOF · CHECKED AGAINST COINGECKO · ";
      const chars = (text + text).split("");
      const radius = 770;
      chars.forEach((ch, i) => {
        g.save();
        g.rotate((i / chars.length) * Math.PI * 2);
        g.translate(0, -radius);
        g.fillText(ch, 0, 0);
        g.restore();
      });
      const tex = new THREE.CanvasTexture(c);
      tex.anisotropy = 8;
      const micro = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 5.6), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.5, depthWrite: false }));
      micro.position.z = 0.35;
      micro.name = "micro";
      seal.add(micro);
    }

    // the portrait
    const portraitMat = new THREE.ShaderMaterial({ vertexShader: portraitVertex, fragmentShader: portraitFragment, uniforms: { uMap: { value: null }, uTime: uniforms.uTime, uInk: uniforms.uInk, uMouse: uniforms.uMouse }, transparent: true, depthWrite: false });
    const portrait = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6), portraitMat);
    portrait.position.z = 0.9;
    seal.add(portrait);
    new THREE.TextureLoader().load("/bots/proof.png", (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      portraitMat.uniforms.uMap.value = t;
    });

    // trades flying in
    const flyers: Flyer[] = [];
    let next = 0;
    let spawnAt = 0.6;
    const spawn = () => {
      if (!verdicts.length) return;
      const v = verdicts[next++ % verdicts.length];
      const mat = new THREE.SpriteMaterial({ map: chip(v.label, "", null), transparent: true, depthWrite: false });
      const s = new THREE.Sprite(mat);
      s.scale.set(1.75, 0.68, 1);
      // a chip lands in a free spot OUTSIDE the seal and never crosses the face, the rings or the headline:
      // on wide screens on the two sides of the seal, on phones above it. It flies in from further out.
      const spot = () =>
        camera.aspect < 0.8
          ? new THREE.Vector3((Math.random() * 2 - 1) * 1.5, 1.05 + 3.95 + Math.random() * 0.95, 0)
          : (() => {
              const side = Math.random() < 0.5 ? -1 : 1;
              const a = Math.random() * 0.85;
              return new THREE.Vector3(side * Math.cos(a) * 4.7, 1.05 + Math.sin(a) * 3.0, 0);
            })();
      const busy = (p: THREE.Vector3) => flyers.some((f) => Math.abs(f.to.x - p.x) < 1.95 && Math.abs(f.to.y - p.y) < 0.8);
      let to = spot();
      for (let k = 0; k < 12 && busy(to); k++) to = spot();
      if (busy(to)) return;
      const dir = new THREE.Vector3(to.x, to.y - 1.05, 0).normalize();
      const from = to.clone().addScaledVector(dir, 3.2).setZ(-10);
      s.position.copy(from);
      (mat as THREE.SpriteMaterial).opacity = 0;
      flyers.push({ sprite: s, v, from, to, out: dir, state: "in", t: 0 });
      scene.add(s);
    };

    const mouse = new THREE.Vector2();
    const target = new THREE.Vector2();
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      target.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // keep the whole seal in view on narrow screens
      camera.position.z = w / h < 0.8 ? 24 : 15;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(el);

    const clock = new THREE.Clock();
    let raf = 0;
    let flash = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (!visible) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      uniforms.uTime.value = t;
      mouse.lerp(target, 0.05);
      uniforms.uMouse.value.copy(mouse);
      flash = Math.max(0, flash - dt * 1.6);
      bandMats.forEach((m) => {
        m.uniforms.uTime.value = t;
        m.uniforms.uMouse.value.copy(mouse);
        m.uniforms.uFlash.value = flash;
      });
      tape.position.x -= dt * 0.55;
      if (tape.position.x < -SPAN) tape.position.x += SPAN;
      tape.position.y = mouse.y * -0.35;
      tape.rotation.y = mouse.x * 0.08;
      candleUniforms.uEdge.value = camera.position.z * 0.75 + 4;
      seal.rotation.y = mouse.x * 0.32;
      seal.rotation.x = -mouse.y * 0.24;
      bands.forEach((b, i) => (b.rotation.z = t * 0.02 * (i % 2 ? -1 : 1) * (1 + i * 0.3)));
      const micro = seal.getObjectByName("micro");
      if (micro) micro.rotation.z = -t * 0.035;

      spawnAt -= dt;
      if (spawnAt <= 0 && flyers.length < 5) {
        spawn();
        spawnAt = 1.25;
      }
      for (let i = flyers.length - 1; i >= 0; i--) {
        const f = flyers[i];
        const m = f.sprite.material as THREE.SpriteMaterial;
        if (f.state === "in") {
          f.t += dt;
          const k = Math.min(1, f.t / 0.95);
          const e = 1 - Math.pow(1 - k, 3);
          f.sprite.position.lerpVectors(f.from, f.to, e);
          m.opacity = Math.min(1, k * 1.6);
          if (k >= 1) {
            f.state = "stamped";
            f.t = 0;
            m.map?.dispose();
            m.map = chip(f.v.label, f.v.ok ? "all checks pass" : f.v.reason, f.v.ok ? "PROOF" : "VOID");
            m.needsUpdate = true;
            if (!f.v.ok) flash = 1;
            onVerdict?.(f.v);
          }
        } else if (f.state === "stamped") {
          f.t += dt;
          const pulse = 1 + Math.sin(Math.min(f.t, 0.25) * 12.5) * 0.08;
          f.sprite.scale.set(1.75 * pulse, 0.68 * pulse, 1);
          if (f.t > 1.25) {
            f.state = "out";
            f.t = 0;
          }
        } else {
          f.t += dt;
          // leave outward, away from the face: a pass glides off, a void drops away tilting
          f.sprite.position.addScaledVector(f.out, dt * (f.v.ok ? 2.4 : 1.4));
          if (!f.v.ok) {
            f.sprite.position.y -= dt * (1 + f.t * 5);
            f.sprite.material.rotation += dt * 0.8 * Math.sign(f.out.x || 1);
          }
          m.opacity = Math.max(0, 1 - f.t / 0.9);
          if (f.t > 0.9) {
            scene.remove(f.sprite);
            m.map?.dispose();
            m.dispose();
            flyers.splice(i, 1);
          }
        }
      }
      renderer.render(scene, camera);
    };
    if (reduced) {
      uniforms.uTime.value = 2;
      setTimeout(() => renderer.render(scene, camera), 300);
    } else {
      tick();
    }

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      ro.disconnect();
      io.disconnect();
      renderer.dispose();
      el.removeChild(renderer.domElement);
    };
  }, [verdicts, candles, onVerdict, flat]);

  if (flat) return <div className="seal flat" aria-hidden><img src="/landing/seal.jpg" alt="" /></div>;
  return <div ref={host} className="seal" aria-hidden />;
}
