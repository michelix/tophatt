// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Spielmodus: das Vereinsgelände in schräger Parallelansicht als SVG. Gezeichnet wird von hinten nach vorn,
// Farben stehen in game.css (Klassen i-…).

import type { BuildingKey } from "../core/clubgrounds";
import { GROUNDS, STAND_HEIGHT, iso } from "../core/grounds-map";

type P3 = [x: number, y: number, z?: number];

export function groundsSvg(tier: 1 | 2 | 3 | 4): string {
  const out: string[] = [];
  const path = (cls: string, pts: P3[], closed = true) => out.push(`<path class="i-${cls}" d="M${pts.map((p) => iso(...p).map((v) => v.toFixed(1)).join(" ")).join("L")}${closed ? "Z" : ""}"/>`);
  const raw = (s: string) => out.push(s);

  const shadow = (x: number, y: number, w: number, d: number, h: number) => {
    const e = h * 0.55;
    path("shadow", [[x, y + d], [x + w, y + d], [x + w, y], [x + w + e, y + e * 0.25], [x + w + e, y + d + e * 0.25], [x + e, y + d + e * 0.25]]);
  };
  /** Quader; Farben: oben, rechte Seite, linke Seite */
  const box = (x: number, y: number, w: number, d: number, h: number, cls = ["wall0", "wall1", "wall2"], z = 0) => {
    if (!z) shadow(x, y, w, d, h);
    path(cls[2], [[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]]);
    path(cls[1], [[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]]);
    path(cls[0], [[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]]);
  };
  const DARK = ["roof", "dark", "dark"];
  const CLUB = ["club0", "club1", "club2"];
  /** Fensterreihe auf der linken (y fest) oder rechten Seite (x fest); dim: jedes wievielte Fenster dunkel ist */
  const windows = (side: "l" | "r", x: number, y: number, len: number, z: number, h: number, n: number, gap = 0.5, dim = 0) => {
    const s = len / n;
    for (let i = 0; i < n; i++) {
      const [a, b] = [i * s + gap / 2, (i + 1) * s - gap / 2];
      const q = (t: number, v: number): P3 => (side === "l" ? [x + t, y, v] : [x, y + t, v]);
      const off = dim && (i * 7 + Math.floor(z * 3)) % dim === 0;
      path(`glass${side === "r" ? " i-side" : ""}${off ? " i-off" : ""}`, [q(a, z), q(b, z), q(b, z + h), q(a, z + h)]);
    }
  };
  const pitch = (x: number, y: number, w: number, d: number, n: number) => {
    for (let i = 0; i < n; i++) path(`turf${i % 2}`, [[x + (i * w) / n, y], [x + ((i + 1) * w) / n, y], [x + ((i + 1) * w) / n, y + d], [x + (i * w) / n, y + d]]);
    const m = w * 0.035;
    path("line", [[x + m, y + m], [x + w - m, y + m], [x + w - m, y + d - m], [x + m, y + d - m]]);
    path("line", [[x + w / 2, y + m], [x + w / 2, y + d - m]], false);
    path("line", Array.from({ length: 24 }, (_, a): P3 => [x + w / 2 + Math.cos((a * Math.PI) / 12) * d * 0.14, y + d / 2 + Math.sin((a * Math.PI) / 12) * d * 0.14]));
    for (const [gx, s] of [[x + m, 1], [x + w - m, -1]]) path("line", [[gx, y + d * 0.24], [gx + s * w * 0.14, y + d * 0.24], [gx + s * w * 0.14, y + d * 0.76], [gx, y + d * 0.76]], false);
  };
  const tree = (x: number, y: number, h = 3.2) => {
    const [a, b] = iso(x, y);
    const [r, t] = [h * 2.1, b - h * 7.1];
    raw(`<ellipse class="i-shadow" cx="${(a + r * 0.5).toFixed(1)}" cy="${b.toFixed(1)}" rx="${(r * 1.1).toFixed(1)}" ry="${(r * 0.4).toFixed(1)}"/><path class="i-tree0" d="M${(a - r).toFixed(1)} ${(b - 2).toFixed(1)}L${a.toFixed(1)} ${t.toFixed(1)}V${(b + 1).toFixed(1)}Z"/><path class="i-tree1" d="M${(a + r).toFixed(1)} ${(b - 2).toFixed(1)}L${a.toFixed(1)} ${t.toFixed(1)}V${(b + 1).toFixed(1)}Z"/>`);
  };
  const lamp = (x: number, y: number, z: number, r: number) => {
    const [a, b] = iso(x, y, z);
    raw(`<circle class="i-glow" fill="url(#iGlow)" cx="${a.toFixed(1)}" cy="${b.toFixed(1)}" r="${r}"/>`);
  };
  const mast = (x: number, y: number, h: number) => {
    path("mast", [[x, y, 0], [x, y, h]], false);
    const [a, b] = iso(x, y, h);
    raw(`<rect class="i-head" x="${(a - 10).toFixed(1)}" y="${(b - 8).toFixed(1)}" width="20" height="10"/>`);
    lamp(x, y, h + 0.5, 42);
  };
  const building = (key: BuildingKey, href: string, draw: () => void) => {
    raw(`<a class="i-b" data-b="${key}" href="#${href}" tabindex="-1">`);
    draw();
    raw("</a>");
  };

  // Grundstück mit Kante, Wege, Bäume hinten
  path("edge1", [[-6, 82], [100, 82], [100, 82, -2.2], [-6, 82, -2.2]]);
  path("edge0", [[100, -6], [100, 82], [100, 82, -2.2], [100, -6, -2.2]]);
  path("plot", [[-6, -6], [100, -6], [100, 82], [-6, 82]]);
  for (const [x0, y0, x1, y1] of [[46, 46, 51, 82], [-6, 49, 100, 54], [20, 4, 24, 49], [80, 4, 84, 49]]) path("path", [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
  for (const [x, y] of [[-3, -3], [5, -3], [14, -2], [26, -3], [36, -2], [47, -3], [58, -2], [69, -3], [80, -2], [91, -3], [97, 3], [97, 12], [97, 36], [97, 44], [-3, 6], [-3, 34], [4, 38], [12, 41]]) tree(x, y);

  building("buero", "finanzen", () => {
    box(2, 14, 14, 12, 16);
    for (let z = 1.8; z < 15; z += 3.3) {
      windows("l", 2, 26, 14, z, 2, 5, 0.7, 3);
      windows("r", 16, 14, 12, z, 2, 4, 0.7, 4);
    }
    box(5, 16, 7, 6, 1.6, DARK, 16);
  });

  building("stadion", "stadion", () => {
    const [x, y, w, d] = [29, 7, 46, 34];
    const back = STAND_HEIGHT[tier];
    const front = [2, 3.2, 4, 4.8][tier - 1];
    const rows = [4, 6, 8, 10][tier - 1];
    shadow(x, y, w, d, back);
    path("dark", [[x, y], [x + w, y], [x + w, y + d], [x, y + d]]);
    pitch(x + 9, y + 8, w - 17, d - 16, 10);
    const [cx, cy] = iso(x + w / 2, y + d / 2);
    raw(`<ellipse class="i-glow" fill="url(#iPool)" cx="${cx.toFixed(0)}" cy="${cy.toFixed(0)}" rx="190" ry="95"/>`);
    // hintere Tribünen, in der Ecke auf Gehrung; von a/b (unten) nach c/e (oben)
    const seats = (a: P3, b: P3, c: P3, e: P3, alt: string) => {
      const mix = (p: P3, q: P3, k: number): P3 => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2]! + (q[2]! - p[2]!) * k];
      for (let i = 0; i < rows; i++) path(i % 2 ? "club0" : alt, [mix(a, c, i / rows), mix(b, e, i / rows), mix(b, e, (i + 1) / rows), mix(a, c, (i + 1) / rows)]);
      if (tier === 4) path("gold", [mix(a, c, 0.5), mix(b, e, 0.5), mix(b, e, 0.54), mix(a, c, 0.54)]);
    };
    seats([x + 7, y + 7, 0.8], [x + w - 6, y + 7, 0.8], [x, y, back], [x + w, y, back], "club2");
    seats([x + 7, y + 7, 0.8], [x + 7, y + d - 6, 0.8], [x, y, back], [x, y + d, back], "club1");
    if (tier >= 2) {
      const z = back + 3;
      const r = tier === 2 ? 3.5 : 4.5;
      path("wall0", [[x - 1, y - 1, z + 1], [x + w + 1, y - 1, z + 1], [x + w + 1, y + r, z], [x + r, y + r, z], [x + r, y + d + 1, z], [x - 1, y + d + 1, z + 1]]);
      path("gold", [[x + r, y + r, z], [x + w + 1, y + r, z], [x + w + 1, y + r, z - 0.7], [x + r, y + r, z - 0.7]]);
      path("gold", [[x + r, y + r, z], [x + r, y + d + 1, z], [x + r, y + d + 1, z - 0.7], [x + r, y + r, z - 0.7]]);
      if (tier >= 3)
        for (let i = 0; i < 6; i++) {
          lamp(x + r + 4 + i * 7, y + r, z - 0.4, 20);
          lamp(x + r, y + r + 3 + i * 5, z - 0.4, 20);
        }
    }
    // vordere Tribünen niedrig, damit das Spielfeld zu sehen bleibt
    box(x + 1, y + d - 6, w - 1, 6, front);
    box(x + w - 6, y + 1, 6, d - 7, front, undefined, 0.001);
    path("wall2", [[x + w - 6, y + d - 6, front], [x + w, y + d - 6, front], [x + w, y + d, front], [x + w - 6, y + d, front]]);
    windows("l", x + 2, y + d, w - 3, 0.5, front * 0.55, 14, 0.9);
    windows("r", x + w, y + 2, d - 3, 0.5, front * 0.55, 10, 0.9);
    for (let i = 0; i < 4; i++) path("row", [[x + 2, y + d - 5 + i * 1.3, front], [x + w - 5 + i * 1.3, y + d - 5 + i * 1.3, front], [x + w - 5 + i * 1.3, y + 2, front]], false);
    if (tier < 3) {
      mast(x - 2, y - 2, back + 10);
      mast(x + w + 2, y - 1, back + 9);
    }
    mast(x - 1, y + d + 2, back + 6);
    mast(x + w + 1, y + d + 1, back + 6);
  });

  building("spaeher", "gegner", () => {
    box(88, 18, 5, 5, 14);
    windows("l", 88, 23, 5, 10, 2.4, 2, 0.6);
    box(86.5, 16.5, 8, 8, 3.4, DARK, 14);
    windows("l", 87, 24.5, 7, 14.7, 2, 4, 0.4);
    windows("r", 94.5, 17, 7, 14.7, 2, 4, 0.4);
    path("mast", [[90.5, 20.5, 17.4], [90.5, 20.5, 22]], false);
  });

  building("jugend", "jugend", () => {
    box(2, 60, 20, 11, 6);
    windows("l", 2, 71, 20, 1.6, 2.6, 7, 0.8, 4);
    windows("r", 22, 60, 11, 1.6, 2.6, 4, 0.8);
    const [f, g]: P3[] = [[1.4, 65.5, 10.5], [22.6, 65.5, 10.5]];
    path("roof", [[1.4, 59.4, 6], [22.6, 59.4, 6], g, f]);
    path("club0", [[1.4, 71.6, 6], [22.6, 71.6, 6], g, f]);
    path("wall1", [[22.6, 59.4, 6], [22.6, 71.6, 6], g]);
  });

  building("training", "training", () => {
    mast(26, 57.5, 8);
    pitch(27, 58, 17, 20, 6);
    mast(44.8, 78.5, 8);
  });

  building("kabine", "aufstellung", () => {
    box(55, 60, 18, 12, 5);
    windows("l", 55, 72, 10, 1.2, 2.4, 4, 0.7);
    path("club1", [[67, 72, 0], [70, 72, 0], [70, 72, 3.8], [67, 72, 3.8]]);
    windows("r", 73, 60, 12, 1.2, 2.4, 4, 0.7);
    box(54.4, 59.4, 19.2, 13.2, 0.9, CLUB, 5);
  });

  building("transfers", "transfers", () => {
    box(79, 60, 17, 14, 6);
    windows("l", 79, 74, 17, 0.7, 4.4, 7, 0.35);
    windows("r", 96, 60, 14, 0.7, 4.4, 5, 0.35);
    box(78.4, 59.4, 18.2, 15.2, 0.8, DARK, 6);
  });

  for (const [x, y] of [[-3, 70], [-3, 79], [8, 79], [22, 79.5], [54, 79.5], [64, 79], [75, 79.5], [86, 80], [97, 79], [98, 57]]) tree(x, y, 2.7);
  return `<svg viewBox="0 0 ${GROUNDS.w} ${GROUNDS.h}" aria-hidden="true"><defs><radialGradient id="iGlow"><stop offset="0" stop-color="#fff0c8" stop-opacity=".6"/><stop offset="1" stop-color="#fff0c8" stop-opacity="0"/></radialGradient><radialGradient id="iPool"><stop offset="0" stop-color="#eaffea" stop-opacity=".32"/><stop offset="1" stop-color="#eaffea" stop-opacity="0"/></radialGradient></defs>${out.join("")}</svg>`;
}
