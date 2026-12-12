// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Stadionblick im Spielmodus: Perspektive, Plätze der Elf und Publikum. Maße in Metern: x längs von unserem
// Tor (-52) zum gegnerischen (52), y quer von der nahen (0) zur fernen Seitenlinie (68), z nach oben.

import { totalSeats } from "./arena";
import type { HoArenaData } from "./hodata";
import { Role } from "./model";

export type Vec = [number, number, number];
/** Bildpunkt und Bildeinheiten je Meter an dieser Stelle */
export type Spot = [x: number, y: number, scale: number];

export interface StageView {
  w: number;
  h: number;
  /** Platz, den ein Spieler mit Namen im Bild braucht */
  gap: [number, number];
  project(x: number, y: number, z?: number): Spot;
}

const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec): Vec => {
  const l = Math.sqrt(dot(a, a));
  return [a[0] / l, a[1] / l, a[2] / l];
};

function view(w: number, h: number, gap: [number, number], cam: Vec, look: Vec, focal: number, centerY: number): StageView {
  const ahead = unit(sub(look, cam));
  const right = unit(cross(ahead, [0, 0, 1]));
  const up = cross(right, ahead);
  return {
    w,
    h,
    gap,
    project(x, y, z = 0) {
      const d = sub([x, y, z], cam);
      const k = focal / dot(d, ahead);
      return [w / 2 + dot(d, right) * k, centerY - dot(d, up) * k, k];
    },
  };
}

/** quer von der Haupttribüne; hoch (Handy) von der gegnerischen Hintertortribüne, Torwart oben wie in HO */
export const STAGE = {
  wide: view(1280, 620, [84, 50], [0, -106, 82], [0, 30, 0], 1660, 404),
  tall: view(400, 520, [46, 44], [140, 34, 170], [-4, 34, 0], 900, 292),
};

const SPOTS: Partial<Record<number, [number, number]>> = {
  [Role.keeper]: [-47, 34],
  [Role.rightBack]: [-21, 8],
  [Role.rightCentralDefender]: [-28, 20.5],
  [Role.middleCentralDefender]: [-29, 34],
  [Role.leftCentralDefender]: [-28, 47],
  [Role.leftBack]: [-21, 59],
  [Role.rightWinger]: [6, 8],
  [Role.rightInnerMidfield]: [-4, 20.5],
  [Role.centralInnerMidfield]: [-6, 34],
  [Role.leftInnerMidfield]: [-4, 47],
  [Role.leftWinger]: [6, 59],
  [Role.rightForward]: [24, 20.5],
  [Role.centralForward]: [29, 34],
  [Role.leftForward]: [24, 47],
};
export const FIELD_ROLES = Object.keys(SPOTS).map(Number);
export const pitchSpot = (role: number): [number, number] => SPOTS[role] ?? [0, 34];

/** Auslastung des letzten Heimspiels (0..1), gemessen an der Stadiongröße von damals; ohne Daten 0 */
export function lastCrowd(arena: HoArenaData | null | undefined, seatsNow: number | null): number {
  const last = [...(arena?.matches ?? [])].filter((m) => !m.neutral && m.spectators > 0).sort((a, z) => z.date.getTime() - a.date.getTime())[0];
  if (!last) return 0;
  const then = [...arena!.capacity].filter((c) => c.date <= last.date).sort((a, z) => z.date.getTime() - a.date.getTime())[0];
  const seats = then ? totalSeats(then.seats) : seatsNow;
  return seats ? Math.min(1, last.spectators / seats) : 0;
}

/** fester Zufallswert 0..1 je Nummer, damit das Bild beim Neuberechnen gleich bleibt */
export function noise(i: number): number {
  let t = (i + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Ist Platz i besetzt? */
export const occupied = (i: number, share: number) => noise(i) < share;
