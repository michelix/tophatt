// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Trainees: Wer profitiert am meisten vom aktuellen Training? Je Spieler 0 bis 3 Sterne, gemessen daran, wo die
// trainierte Fertigkeit nach einer Saison vollem Training steht, verglichen mit den Stammspielern von heute.
// Eine Saison, nicht zwei: Niedrige Stufen steigen so schnell, dass nach zwei Saisons fast jeder junge Spieler
// gleichauf läge; nach einer Saison zählen Alter und heutiger Wert noch sichtbar.

import type { FieldPosition, Player } from "./model";
import { type DevSkill, type TrainingSetup, DEV_SKILL_DE, project, trainedSkill } from "./development";
import { TRAININGS, trainingFor } from "./training";
import { fixed } from "./locale";

/** Hochrechnung über eine Saison */
export const STAR_WEEKS = 16;
/** Sterne gibt es nur für junge Spieler: dort steckt das Potenzial */
export const STAR_MAX_AGE = 23;
/** Mindestens so viele Stufen muss das Training in einer Saison bringen */
export const STAR_MIN_GAIN = 0.5;

export type Stars = 0 | 1 | 2 | 3;

export interface StarRating {
  stars: Stars;
  skill: DevSkill;
  /** trainierte Fertigkeit heute und nach einer Saison vollem Training */
  now: number;
  later: number;
  reason: string;
}

const isKeeperType = (p: Player) => p.keeper >= Math.max(p.defending, p.playmaking, p.winger, p.scoring, p.passing);

/**
 * Vorschlag für die Sterne. `start` liefert die Fertigkeiten mit Unterstufen (wie in der Spielerentwicklung),
 * `starters` ist die Aufstellung: Vergleich mit den Stammspielern auf vollen Trainingspositionen (sonst allen Feldspielern
 * der Elf). ★★★ = besser als der beste von ihnen heute, ★★ = mindestens ihr Durchschnitt, ★ = mindestens der schwächste.
 */
export function suggestStars(
  players: Player[],
  starters: FieldPosition[],
  setup: TrainingSetup,
  start: (p: Player) => Record<DevSkill, number>,
): Map<number, StarRating> {
  const out = new Map<number, StarRating>();
  const skill = trainedSkill(setup.type);
  const t = TRAININGS[setup.type];
  if (!skill || !t) return out;
  const byId = new Map(players.map((p) => [p.id, p]));
  const onFull = starters.filter((s) => byId.has(s.playerId) && trainingFor(s.role, t) === "voll").map((s) => byId.get(s.playerId)!);
  const field = starters.map((s) => byId.get(s.playerId)).filter((p): p is Player => !!p && (skill === "keeper" || !isKeeperType(p)));
  const ref = (onFull.length ? onFull : field).map((p) => start(p)[skill]);
  if (!ref.length) return out;
  const best = Math.max(...ref);
  const avg = ref.reduce((s, x) => s + x, 0) / ref.length;
  const weakest = Math.min(...ref);
  const d1 = (x: number) => fixed(x, 1);
  for (const p of players) {
    if (p.age > STAR_MAX_AGE || (skill !== "keeper" && isKeeperType(p))) continue;
    const s = start(p);
    const proj = project(s, p.age, p.ageDays, setup, 1, STAR_WEEKS);
    const now = s[skill];
    const later = proj[proj.length - 1].values[skill];
    if (later - now < STAR_MIN_GAIN) continue;
    const stars: Stars = later >= best ? 3 : later >= avg ? 2 : later >= weakest ? 1 : 0;
    const cmp = stars === 3 ? `bester Stammspieler heute ${d1(best)}` : stars === 2 ? `Stammspieler im Schnitt ${d1(avg)}` : `schwächster Stammspieler ${d1(weakest)}`;
    const reason = `${p.age} J.: ${DEV_SKILL_DE[skill]} ${d1(now)} → ${d1(later)} in einer Saison mit vollem Training (${cmp}).`;
    out.set(p.id, { stars, skill, now, later, reason });
  }
  return out;
}

/** Eigene Sterne gehen vor; ohne eigene Wahl gilt der Vorschlag */
export function effectiveStars(id: number, suggested: ReadonlyMap<number, StarRating>, own: Readonly<Record<number, number>>): Stars {
  const o = own[id];
  if (o === 0 || o === 1 || o === 2 || o === 3) return o;
  return suggested.get(id)?.stars ?? 0;
}

/** Klick auf die Sterne: Vorschlag → 0 → 1 → 2 → 3 → Vorschlag */
export function nextOwnStars(current: number | undefined): Stars | undefined {
  if (current === undefined) return 0;
  return current >= 3 ? undefined : ((current + 1) as Stars);
}
