// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Zeichnungen für das Vereinsgelände (SVG, selbst gezeichnet). g-body wird abends abgedunkelt,
// g-lit (Fenster, Flutlicht) leuchtet dann. Farben stehen in game.css.

import type { BuildingKey } from "../core/clubgrounds";

const svg = (box: string, body: string, lit = "") =>
  `<svg viewBox="${box}" aria-hidden="true"><g class="g-body">${body}</g><g class="g-lit">${lit}</g></svg>`;
const rect = (x: number, y: number, w: number, h: number, cls: string, rx = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" class="${cls}"/>`;
const shadow = (cx: number, cy: number, rx: number) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${(rx * 0.16).toFixed(1)}" class="a-shadow"/>`;

/** Sitzreihen als Punkte auf einer Ellipse */
function crowd(cx: number, cy: number, rx: number, ry: number, n: number): string {
  let out = "";
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    out += `<circle cx="${(cx + rx * Math.cos(a)).toFixed(1)}" cy="${(cy + ry * Math.sin(a)).toFixed(1)}" r="2.6" class="a-fan${(i * 7) % 4}"/>`;
  }
  return out;
}

/** Stadion von schräg oben; mit der Stufe wachsen Wandhöhe, Ränge und Dach */
export function stadiumSvg(tier: 1 | 2 | 3 | 4): string {
  const cx = 220;
  const rx = 138 + tier * 16;
  const ry = 50 + tier * 5;
  const h = 22 + tier * 9;
  const base = 232;
  const top = base - ry - h;
  const px = 92;
  const py = 30;
  let rows = "";
  for (let i = 0; i <= tier; i++) {
    const k = (i + 0.6) / (tier + 1.2);
    rows += crowd(cx, top + 10 * k, rx - (rx - px - 14) * k, ry - (ry - py - 5) * k, 64 - i * 8);
  }
  let arches = "";
  const n = 7 + tier * 2;
  for (let i = 0; i < n; i++) {
    const a = Math.PI * (0.1 + (0.8 * i) / (n - 1));
    const x = cx + rx * Math.cos(a);
    const y = top + ry * Math.sin(a);
    const w = 14 * Math.max(0.35, Math.sin(a));
    arches += `<path d="M${(x - w / 2).toFixed(1)} ${(y + h - 4).toFixed(1)}v-${(h * 0.45).toFixed(1)}a${(w / 2).toFixed(1)} ${(w / 2).toFixed(1)} 0 0 1 ${w.toFixed(1)} 0v${(h * 0.45).toFixed(1)}z"/>`;
  }
  const masts = [-0.93, 0.93].map((s) => {
    const x = cx + s * rx;
    const y = top - 34 - tier * 6;
    return { x, y, post: `<path d="M${x} ${top + 14}V${y}" class="a-post"/>${rect(x - 15, y - 14, 30, 16, "a-ink", 3)}` };
  });
  const lamps = masts.map((m) => [-9, 0, 9].map((d) => `<circle cx="${m.x + d}" cy="${m.y - 6}" r="3.4" class="a-lamp"/>`).join("")).join("");
  const beams = masts.map((m) => `<path d="M${m.x} ${m.y - 6}L${cx - 70} ${top + 12}L${cx + 70} ${top + 12}Z" class="a-beam"/>`).join("");
  const roof = tier >= 3 ? `<path d="M${cx - rx} ${top}A${rx} ${ry} 0 0 1 ${cx + rx} ${top}L${cx + rx - 30} ${top - 4}A${rx - 30} ${ry - 17} 0 0 0 ${cx - rx + 30} ${top - 4}Z" class="a-roof"/>` : "";
  const flag = `<path d="M${cx} ${top - ry}v-36" class="a-post"/><path d="M${cx} ${top - ry - 36}q14 -8 26 0t24 -1v18q-12 7 -24 1t-26 0z" class="a-flag"/>`;
  return svg(
    "0 0 440 262",
    `<ellipse cx="${cx}" cy="${base - ry + 8}" rx="${rx + 12}" ry="${ry + 4}" class="a-shadow"/>${masts.map((m) => m.post).join("")}${flag}
    <path d="M${cx - rx} ${top}v${h}A${rx} ${ry} 0 0 0 ${cx + rx} ${top + h}v-${h}Z" class="a-wall"/>
    <path d="M${cx - rx} ${top}v10A${rx} ${ry} 0 0 0 ${cx + rx} ${top + 10}v-10Z" class="a-gold"/>
    <g class="a-dark">${arches}</g>
    <ellipse cx="${cx}" cy="${top}" rx="${rx}" ry="${ry}" class="a-stand"/>${rows}
    <ellipse cx="${cx}" cy="${top + 10}" rx="${px + 7}" ry="${py + 3}" class="a-track"/>
    <ellipse cx="${cx}" cy="${top + 10}" rx="${px}" ry="${py}" class="a-grass"/>
    <path d="M${cx} ${top + 10 - py}v${py * 2}" class="a-line"/><ellipse cx="${cx}" cy="${top + 10}" rx="20" ry="8" class="a-line"/>${roof}`,
    `${beams}${lamps}`,
  );
}

const awning = (x: number, y: number, n: number, w: number, h: number) => {
  let out = "";
  for (let i = 0; i < n; i++) out += `<path d="M${x + i * w} ${y}h${w}v${h}a${w / 2} ${w / 2} 0 0 1 -${w} 0z" class="${i % 2 ? "a-paper" : "a-red"}"/>`;
  return out;
};

const SMALL: Record<Exclude<BuildingKey, "stadion">, () => string> = {
  kabine: () =>
    svg(
      "0 0 220 170",
      `${shadow(110, 156, 102)}${rect(18, 80, 184, 74, "a-paper", 3)}<path d="M6 84L40 40H180L214 84Z" class="a-plum"/>
      ${rect(92, 102, 36, 52, "a-wood", 3)}<circle cx="120" cy="130" r="2.6" class="a-gold"/>
      <path d="M96 30l10-7q4 6 8 0l10 7 11 12-10 8-4-4v26H99V46l-4 4-10-8z" class="a-gold"/><path d="M105 44h10l-6 16" class="a-inkline"/>`,
      `${rect(34, 100, 38, 26, "a-win", 3)}${rect(148, 100, 38, 26, "a-win", 3)}<path d="M53 100v26M167 100v26" class="a-inkline"/>`,
    ),
  training: () =>
    svg(
      "0 0 300 170",
      `<path d="M44 52H256L292 158H8Z" class="a-grass"/><path d="M52 60H248L278 150H22Z" class="a-line"/><path d="M150 60v90M112 60l-6 22h88l-6-22" class="a-line"/>
      <path d="M116 60V28h68v32" class="a-goal"/><path d="M127 28v30M138 28v30M149 28v30M160 28v30M171 28v30M116 38h68M116 48h68" class="a-net"/>
      ${[58, 84, 216, 242].map((x) => `<path d="M${x - 7} 142l7-18 7 18z" class="a-cone"/>`).join("")}`,
      "",
    ),
  jugend: () =>
    svg(
      "0 0 200 170",
      `${shadow(100, 156, 92)}${rect(20, 88, 160, 66, "a-mint", 3)}<path d="M10 92L34 62H166L190 92Z" class="a-red"/>
      ${rect(78, 44, 44, 110, "a-mint", 3)}<path d="M70 48L100 14L130 48Z" class="a-red"/><circle cx="100" cy="66" r="13" class="a-paper"/><path d="M100 58v8l6 4" class="a-inkline"/>
      <path d="M88 154v-26a12 12 0 0 1 24 0v26z" class="a-wood"/><path d="M100 14V2" class="a-post"/><path d="M100 1l18 5-18 6z" class="a-flag"/>`,
      `${rect(32, 104, 32, 24, "a-win", 3)}${rect(136, 104, 32, 24, "a-win", 3)}<path d="M48 104v24M152 104v24" class="a-inkline"/>`,
    ),
  transfers: () =>
    svg(
      "0 0 220 170",
      `${shadow(110, 156, 100)}<path d="M28 60v94M192 60v94" class="a-post"/>${rect(28, 70, 164, 46, "a-shade", 2)}
      ${[52, 92, 132].map((x, i) => `<path d="M${x} 78l7-4q4 4 8 0l7 4 5 8-6 4-2-2v18H${x + 3}V88l-2 2-6-4z" class="${["a-sky", "a-gold", "a-mint"][i]}"/>`).join("")}
      ${rect(18, 112, 184, 42, "a-wood", 4)}<path d="M18 126h184M64 112v42M110 112v42M156 112v42" class="a-inkline"/>${awning(14, 36, 8, 24, 22)}<path d="M14 38L26 18H194L206 38Z" class="a-red"/>`,
      "",
    ),
  buero: () => {
    let win = "";
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) if (r < 3 || c !== 1) win += rect(50 + c * 36, 78 + r * 30, 24, 18, "a-win", 2);
    return svg(
      "0 0 200 220",
      `${shadow(100, 206, 78)}${rect(36, 62, 128, 142, "a-sky", 4)}${rect(28, 54, 144, 14, "a-plum", 4)}${rect(86, 166, 28, 38, "a-wood", 2)}
      <path d="M78 8h44l-3 32H81z" class="a-hat"/><path d="M80 28h40l-1 9H81z" class="a-gold"/><ellipse cx="100" cy="43" rx="38" ry="9" class="a-hat"/>`,
      win,
    );
  },
  spaeher: () =>
    svg(
      "0 0 170 220",
      `${shadow(85, 206, 60)}<path d="M48 100L34 204M122 100L136 204M46 120L132 176M124 120L38 176M42 148H128" class="a-beamwood"/>
      ${rect(34, 62, 102, 42, "a-wood", 3)}<path d="M34 76h102M34 90h102" class="a-inkline"/><path d="M44 62V34M126 62V34" class="a-post"/><path d="M26 38L85 6L144 38Z" class="a-plum"/>
      <path d="M94 56L136 40l5 12-42 15z" class="a-gold"/><path d="M134 36l10-4 8 20-10 4z" class="a-hat"/>`,
      `<circle cx="66" cy="50" r="6" class="a-lamp"/>`,
    ),
};

export const buildingSvg = (key: BuildingKey, tier: 1 | 2 | 3 | 4) => (key === "stadion" ? stadiumSvg(tier) : SMALL[key]());

const tree = (x: number, y: number, s: number) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 0v-22" class="a-trunk"/><circle cx="0" cy="-38" r="22" class="a-tree"/><circle cx="-7" cy="-45" r="7" class="a-treehi"/></g>`;

/** Hügel, gemähte Wiese, Wege und Bäume hinter den Gebäuden */
export const backdropSvg = () =>
  `<svg class="g-back" viewBox="0 0 1200 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g class="g-body">
  <path d="M0 190Q160 90 330 170T690 140T1200 180V330H0Z" class="b-hill2"/><path d="M0 225Q240 150 520 215T1200 205V360H0Z" class="b-hill"/>
  <rect y="245" width="1200" height="355" class="b-turf"/>
  ${[0, 2, 4, 6, 8].map((i) => `<path d="M${i * 133} 245h133l${(i - 4) * 12 + 40} 355h-190z" class="b-mow"/>`).join("")}
  <path d="M600 305C600 420 590 435 420 450S150 440 141 235M600 350C620 430 760 440 900 440S1060 400 1056 255M600 320V600" class="b-path"/>
  ${[[30, 262, 1], [250, 250, 0.8], [292, 262, 1.1], [905, 256, 1], [950, 248, 0.75], [1176, 270, 1.1], [26, 590, 1.3], [1180, 592, 1.2]].map(([x, y, s]) => tree(x, y, s)).join("")}
  </g></svg>`;

export const cloudSvg = `<svg viewBox="0 0 120 50" aria-hidden="true"><path d="M20 46a16 16 0 0 1 2-32 24 24 0 0 1 44-6 18 18 0 0 1 28 12 13 13 0 0 1 4 26z"/></svg>`;
