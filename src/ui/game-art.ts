// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Spielmodus: die Trophäen als schlichte Metallobjekte auf einem Sockel. Farben in game.css (m-…).

import type { TrophyKey } from "../core/trophies";

const ball = (x: number, y: number, r: number) =>
  `<circle class="m-a" cx="${x}" cy="${y}" r="${r}"/><path class="m-c" d="M${x} ${y - r * 0.42}l${r * 0.4} ${r * 0.29}-${r * 0.15} ${r * 0.47}h-${r * 0.5}l-${r * 0.15}-${r * 0.47}z"/><path class="m-b" d="M${x - r * 0.75} ${y - r * 0.3}a${r * 0.82} ${r * 0.82} 0 0 1 ${r * 0.6}-${r * 0.5}l.8 2.2a${r * 0.7} ${r * 0.7} 0 0 0-${r * 0.5} ${r * 0.42}z"/>`;

const TROPHY: Record<TrophyKey, string> = {
  hattrick: `${ball(60, 30, 14)}${ball(43, 58, 14)}${ball(77, 58, 14)}<path class="m-c" d="M34 73h52v4H34z"/>`,
  serie: `<path class="m-c" d="M34 54h15v23H34z"/><path class="m-a" d="M53 37h15v40H53z"/><path class="m-b" d="M72 18h15v59H72z"/>`,
  kantersieg: `${ball(60, 36, 23)}<path class="m-c" d="M54 59h12l5 18H49z"/>`,
  derby: `<path class="m-a" d="M60 12H34v28q0 25 26 37z"/><path class="m-c" d="M60 12h26v28q0 25-26 37z"/><path class="m-b" d="M34 12h52v5H34z"/>`,
  pokal: `<path class="m-l" d="M42 20H29q0 22 18 25M78 20h13q0 22-18 25"/><path class="m-a" d="M40 12h40q0 38-20 44-20-6-20-44z"/><path class="m-b" d="M46 17h5q0 22 5 32-10-9-10-32z"/><path class="m-c" d="M56 55h8v12h8v10H48V67h8z"/>`,
  weisseweste: `<path class="m-a" d="M46 13l8-3q6 6 12 0l8 3 16 14-10 12-6-5v43H46V34l-6 5-10-12z"/><path class="m-c" d="M66 10q-6 6-12 0l-2 1q8 9 16 0z"/><path class="m-c" d="M62 34h12v43H62z" opacity=".35"/>`,
  ausverkauft: `<path class="m-a" d="M24 28h72v11a6 6 0 0 0 0 12v11H24V51a6 6 0 0 0 0-12z"/><path class="m-c" d="M74 28h2.5v34H74z"/><path class="m-b" d="M34 37h30v4H34zM34 46h20v4H34z"/><path class="m-c" d="M56 62h8v15h-8z"/>`,
  tabelle: `<path class="m-l" d="M42 14q-22 28 8 56M78 14q22 28-8 56"/><path class="m-a" d="M52 27l12-9v46h8v7H48v-7h8V31z"/>`,
  training: `<path class="m-c" d="M44 40h32v9H44z"/><path class="m-a" d="M34 26h11v37H34zM75 26h11v37H75z"/><path class="m-b" d="M27 33h7v23h-7zM86 33h7v23h-7z"/><path class="m-c" d="M56 49h8v28h-8z"/>`,
  eigen: `<path class="m-c" d="M58 34h4v43h-4z"/><path class="m-a" d="M59 50q-25-2-27-26 25 1 27 26z"/><path class="m-b" d="M61 40q1-24 26-27 1 25-26 27z"/>`,
};

export const trophySvg = (key: TrophyKey) => `<svg viewBox="0 0 120 100" aria-hidden="true">${TROPHY[key]}<path class="m-base" d="M36 78h48v8H36z"/><path class="m-base2" d="M30 86h60v9H30z"/></svg>`;
