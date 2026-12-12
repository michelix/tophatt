// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Vereinsgelände im Spielmodus: schräge Parallelansicht und die Plätze der Schilder.

import type { BuildingKey } from "./clubgrounds";

export const GROUNDS = { w: 1280, h: 800 };
const SCALE = 7.1;

/** Gelände → Bild: x läuft nach rechts unten, y nach links unten, z nach oben */
export const iso = (x: number, y: number, z = 0): [number, number] => [584 + (x - y) * 0.866 * SCALE, 138 + (x + y) * 0.5 * SCALE - z * SCALE];

/** Fußpunkt des Schilds je Gebäude */
const SIGNS: Record<BuildingKey, [x: number, y: number, z: number]> = {
  stadion: [50, 8, 0],
  kabine: [64, 66, 8],
  training: [34, 60, 3],
  jugend: [12, 66, 13],
  transfers: [87.5, 67, 9],
  buero: [9, 20, 21],
  spaeher: [90.5, 20.5, 24],
};

/** Oberkante der hinteren Tribünen je Ausbaustufe */
export const STAND_HEIGHT = { 1: 5, 2: 8, 3: 10.5, 4: 13 } as const;

/** Schildplatz im Bild; am Stadion wandert das Schild mit der Tribüne nach oben */
export function signSpot(key: BuildingKey, tier: 1 | 2 | 3 | 4): [number, number] {
  const [x, y, z] = SIGNS[key];
  return iso(x, y, key === "stadion" ? STAND_HEIGHT[tier] + (tier === 1 ? 1 : 5) : z);
}
