// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Spielmodus: das Stadion als SVG. Farben kommen aus game.css (Klassen s-…), damit hell und dunkel ohne
// neues Zeichnen wechseln. Das Publikum sind wenige Pfade aus Punkten, nicht tausende Elemente.

import { STAGE, type StageView, noise, occupied } from "../core/stadium";

type P3 = [number, number, number];
type P2 = [number, number];
const FANS = 6;

interface Stand {
  /** vordere Kante von a nach b, nach hinten zu a2 und b2 */
  a: P2;
  b: P2;
  a2: P2;
  b2: P2;
  main?: boolean;
  corner?: boolean;
}

const DEPTH = 30;
const N: Stand = { a: [-58, 79], b: [58, 79], a2: [-58, 79 + DEPTH], b2: [58, 79 + DEPTH], main: true };
const S: Stand = { a: [58, -11], b: [-58, -11], a2: [58, -11 - DEPTH], b2: [-58, -11 - DEPTH] };
const W: Stand = { a: [-63, -6], b: [-63, 74], a2: [-63 - DEPTH, -6], b2: [-63 - DEPTH, 74] };
const E: Stand = { a: [63, 74], b: [63, -6], a2: [63 + DEPTH, 74], b2: [63 + DEPTH, -6] };
const NW: Stand = { a: [-63, 74], b: [-58, 79], a2: [-63 - DEPTH, 74], b2: [-58, 79 + DEPTH], corner: true };
const NE: Stand = { a: [58, 79], b: [63, 74], a2: [58, 79 + DEPTH], b2: [63 + DEPTH, 74], corner: true };
const SW: Stand = { a: [-58, -11], b: [-63, -6], a2: [-58, -11 - DEPTH], b2: [-63 - DEPTH, -6], corner: true };

/** Reihen: Haupttribüne, übrige Tribünen; Dach über der Haupttribüne; Ecken und umlaufendes Dach erst bei den großen Stadien */
const TIERS = { 1: [13, 8], 2: [17, 13], 3: [20, 20], 4: [24, 24] } as const;

export function stadiumSvg(kind: keyof typeof STAGE, tier: 1 | 2 | 3 | 4, crowd: number): string {
  const v: StageView = STAGE[kind];
  const out: string[] = [];
  const xy = (p: P3) => {
    const [x, y] = v.project(...p);
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  };
  const area = (...p: P3[]) => `M${p.map(xy).join("L")}Z`;
  const path = (cls: string, d: string) => out.push(`<path class="${cls}" d="${d}"/>`);
  const line = (...p: P3[]) => `M${p.map(xy).join("L")}`;

  // Umgebung und Umlauf
  out.push(`<rect class="s-out" width="${v.w}" height="${v.h}"/>`);
  let trees = "";
  for (let i = 0; i < 90; i++) {
    const x = -190 + (i % 45) * 8.6 + noise(i) * 5;
    const y = kind === "wide" ? 122 + Math.floor(i / 45) * 16 + noise(i + 500) * 9 : -110 + noise(i + 900) * 290;
    const at: P2 = kind === "wide" ? [x, y] : [-106 - Math.floor(i / 45) * 14 - noise(i + 500) * 8, y];
    const [a, b, k] = v.project(at[0], at[1], 0);
    const s = k * (1.5 + noise(i + 70) * 0.9);
    trees += `M${(a - s * 0.62).toFixed(1)} ${b.toFixed(1)}L${a.toFixed(1)} ${(b - s * 2.4).toFixed(1)}L${(a + s * 0.62).toFixed(1)} ${b.toFixed(1)}Z`;
  }
  path("s-tree", trees);
  path("s-apron", area([-63, -40, 0], [63, -40, 0], [63, 79, 0], [-63, 79, 0]));

  const [mainRows, otherRows] = TIERS[tier];
  const fans = new Map<string, string>();
  const roofs: (() => void)[] = [];
  let seat = 0;
  const stands = kind === "wide" ? [N, NW, NE, W, E] : [{ ...W, main: true }, NW, SW, { ...N, main: false }, S];
  for (const st of stands) {
    if (st.corner && tier < 3) continue;
    const rows = st.main ? mainRows : otherRows;
    // h: 0 vorn … 1 ganz hinten bei voller Tiefe (24 Reihen)
    const at = (row: number, s: number, lift = 0): P3 => {
      const h = row / 24;
      const l: P2 = [st.a[0] + (st.a2[0] - st.a[0]) * h, st.a[1] + (st.a2[1] - st.a[1]) * h];
      const r: P2 = [st.b[0] + (st.b2[0] - st.b[0]) * h, st.b[1] + (st.b2[1] - st.b[1]) * h];
      return [l[0] + (r[0] - l[0]) * s, l[1] + (r[1] - l[1]) * s, 2 + row * 0.62 + (tier === 4 && row > 12 ? 2 : 0) + lift];
    };
    path("s-wall", area(at(0, 0, -2), at(0, 1, -2), at(0, 1), at(0, 0)));
    const bands = ["", ""];
    for (let r = 0; r < rows; r++) {
      bands[r % 2] += area(at(r, 0), at(r, 1), at(r + 1, 1), at(r + 1, 0));
      const [p, q] = [at(r, 0), at(r, 1)];
      const n = Math.floor(Math.sqrt((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2) / 1.35);
      for (let c = 0; c < n; c++) {
        seat++;
        // Treppen alle 14 Plätze frei lassen
        if (c % 14 === 0 || !occupied(seat, crowd)) continue;
        const [x, y, k] = v.project(...at(r + 0.35, (c + 0.5) / n, 0.5));
        if (x < -4 || x > v.w + 4 || y < -4 || y > v.h + 4) continue;
        const key = `${Math.floor(noise(seat + 9999) * FANS)}|${(Math.round(k * 0.78 * 2) / 2).toFixed(1)}`;
        fans.set(key, `${fans.get(key) ?? ""}M${x.toFixed(0)} ${y.toFixed(1)}h.01`);
      }
    }
    path("s-row0", bands[0]);
    path("s-row1", bands[1]);
    if (tier === 4) path("s-trim", area(at(12.05, 0, 0.2), at(12.05, 1, 0.2), at(12.05, 1, 2.2), at(12.05, 0, 2.2)));
    if (tier >= 3 || st.main)
      roofs.push(() => {
        const [f, b, up] = [rows * 0.62, rows + 1, rows * 0.62 * 0.38 + 6];
        // Rückwand und Stützen, sonst schwebt das Dach
        path("s-back", area(at(rows, 0), at(rows, 1), at(b, 1, 5), at(b, 0, 5)));
        if (!st.corner) path("s-post", Array.from({ length: 9 }, (_, i) => line(at(rows, i / 8), at(f, i / 8, up - 1))).join(""));
        path("s-roof", area(at(b, 0, 5), at(b, 1, 5), at(f, 1, up), at(f, 0, up)));
        path("s-fascia", area(at(f, 0, up), at(f, 1, up), at(f, 1, up - 1.5), at(f, 0, up - 1.5)));
        if (st.corner) return;
        let lamps = "";
        const count = Math.round(v.w / (kind === "wide" ? 80 : 60));
        for (let i = 0; i < count; i++) {
          const [x, y, k] = v.project(...at(f, (i + 0.5) / count, up - 0.75));
          lamps += `<circle class="s-glow" cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${(k * 3.2).toFixed(0)}"/><rect class="s-lamp" x="${(x - k * 0.6).toFixed(1)}" y="${(y - k * 0.16).toFixed(1)}" width="${(k * 1.2).toFixed(1)}" height="${(k * 0.32).toFixed(1)}"/>`;
        }
        out.push(`<g class="s-lights">${lamps}</g>`);
      });
  }
  // fans erst nach allen Rängen, aber unter den Dächern
  for (const [key, d] of fans) {
    const [c, size] = key.split("|");
    out.push(`<path class="s-fan s-fan${c}" stroke-width="${size}" d="${d}"/>`);
  }
  for (const r of roofs) r();
  const mast = kind === "wide" ? 9 : 24;
  if (tier < 3)
    for (const [x, y] of kind === "wide" ? [[-66, 80], [66, 80]] : [[-64, -8], [-64, 76]]) {
      path("s-mast", line([x, y, 0], [x, y, mast]));
      const [a, b, k] = v.project(x, y, mast + 1);
      out.push(`<rect class="s-head" x="${(a - k * 2.6).toFixed(1)}" y="${(b - k * 1.4).toFixed(1)}" width="${(k * 5.2).toFixed(1)}" height="${(k * 2.8).toFixed(1)}"/><g class="s-lights"><circle class="s-glow" cx="${a.toFixed(0)}" cy="${b.toFixed(0)}" r="${(k * 11).toFixed(0)}"/></g>`);
    }

  // Rasen in Bahnen, Linien, Tore
  const turf = ["", ""];
  for (let i = 0; i < 14; i++) turf[i % 2] += area([-56 + i * 8, -4, 0], [-48 + i * 8, -4, 0], [-48 + i * 8, 72, 0], [-56 + i * 8, 72, 0]);
  path("s-turf0", turf[0]);
  path("s-turf1", turf[1]);
  path("s-shade", area([-56, 72, 0], [56, 72, 0], [56, 52, 0], [-56, 40, 0]));
  out.push(`<ellipse class="s-pool" cx="${v.w / 2}" cy="${v.project(0, 30)[1].toFixed(0)}" rx="${v.w * 0.52}" ry="${v.h * 0.4}"/>`);
  const ring: P3[] = Array.from({ length: 41 }, (_, i) => [9.15 * Math.cos((i * Math.PI) / 20), 34 + 9.15 * Math.sin((i * Math.PI) / 20), 0]);
  let marks = line([-52, 0, 0], [52, 0, 0], [52, 68, 0], [-52, 68, 0], [-52, 0, 0]) + line([0, 0, 0], [0, 68, 0]) + line(...ring);
  let goals = "";
  for (const q of [-1, 1]) {
    marks += line([q * 52, 13.8, 0], [q * 35.5, 13.8, 0], [q * 35.5, 54.2, 0], [q * 52, 54.2, 0]) + line([q * 52, 24.8, 0], [q * 46.5, 24.8, 0], [q * 46.5, 43.2, 0], [q * 52, 43.2, 0]);
    goals += line([q * 52, 30.3, 0], [q * 52, 30.3, 2.6], [q * 52, 37.7, 2.6], [q * 52, 37.7, 0]) + line([q * 52, 30.3, 2.6], [q * 54.5, 30.3, 0], [q * 54.5, 37.7, 0], [q * 52, 37.7, 2.6]);
  }
  path("s-line", marks);
  path("s-goal", goals);
  return `<svg viewBox="0 0 ${v.w} ${v.h}" preserveAspectRatio="none" aria-hidden="true"><defs><radialGradient id="sGlow"><stop offset="0" stop-color="#fff3d0" stop-opacity=".85"/><stop offset="1" stop-color="#fff3d0" stop-opacity="0"/></radialGradient><radialGradient id="sPool"><stop offset="0" stop-color="#f3ffe9" stop-opacity=".2"/><stop offset="1" stop-color="#f3ffe9" stop-opacity="0"/></radialGradient></defs>${out.join("").replaceAll('class="s-glow"', 'class="s-glow" fill="url(#sGlow)"').replaceAll('class="s-pool"', 'class="s-pool" fill="url(#sPool)"')}</svg>`;
}
