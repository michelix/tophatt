// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Trainees: Wer profitiert am meisten vom aktuellen Training? So viele Spieler, wie es volle Trainingsplätze pro Woche
// gibt, bekommen 1 bis 3 Sterne, gereiht danach, wo die trainierte Fertigkeit nach einer Saison vollem Training steht.
// Eine Saison, nicht zwei: Niedrige Stufen steigen so schnell, dass nach zwei Saisons fast jeder junge Spieler
// gleichauf läge; nach einer Saison zählen Alter und heutiger Wert noch sichtbar. Kein Vergleich mit den Stammspielern
// mehr: Der hing davon ab, wie viele ZM gerade aufgestellt sind, und ergab mit nur einem starken ZM keine Sterne.

import { type Player, isKeeperType } from "./model";
import { type DevSkill, type TrainingSetup, DEV_SKILL_DE, project, trainedSkill } from "./development";
import { type TrainingDef, type WeekMinutes, DONE_FACTOR, TRAININGS, maxTrainingSlots, trainingFor, weekFactor } from "./training";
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


/** Sterne nach Rang unter den Trainees: oberes Drittel der Trainingsplätze ★★★, mittleres ★★, unteres ★ */
export const starsForRank = (rank: number, places: number): Stars =>
  rank < 1 || rank > places ? 0 : ((3 - Math.floor(((rank - 1) * 3) / places)) as Stars);

/**
 * Vorschlag für die Sterne: So viele Trainees, wie es pro Woche volle Trainingsplätze gibt (Spielaufbau: 3 ZM je Spiel,
 * also 6). Gereiht nach der trainierten Fertigkeit nach einer Saison vollem Training (darin stecken Alter, heutiger Wert
 * und Trainingseinstellung). Die Besten bekommen ★★★, dann ★★, dann ★; wer keinen Platz hat, keinen Stern.
 * `start` liefert die Fertigkeiten mit Unterstufen (wie in der Spielerentwicklung).
 *
 * Eigene Sterne (`own`) zählen mit: Nimmst du einem die Sterne, rückt der Nächste nach; gibst du einem welche, belegt er
 * einen Platz. Für Spieler mit eigener Wahl steht hier, was sie ohne sie bekämen. `exclude`: Liste „Nicht trainieren“.
 */
export function suggestStars(
  players: Player[],
  setup: TrainingSetup,
  start: (p: Player) => Record<DevSkill, number>,
  opts: { own?: Readonly<Record<number, number>>; exclude?: ReadonlySet<number> } = {},
): Map<number, StarRating> {
  const out = new Map<number, StarRating>();
  const skill = trainedSkill(setup.type);
  const t = TRAININGS[setup.type];
  if (!skill || !t) return out;
  const places = 2 * maxTrainingSlots(t).full;
  const d1 = (x: number) => fixed(x, 1);
  const cands = players
    .filter((p) => p.age <= STAR_MAX_AGE && !p.transferListed && !opts.exclude?.has(p.id) && (skill === "keeper" || !isKeeperType(p)))
    .map((p) => {
      const s = start(p);
      const proj = project(s, p.age, p.ageDays, setup, 1, STAR_WEEKS);
      return { p, now: s[skill], later: proj[proj.length - 1].values[skill] };
    })
    .filter((c) => c.later - c.now >= STAR_MIN_GAIN)
    .sort((a, b) => b.later - a.later || a.p.age - b.p.age);
  const own = opts.own ?? {};
  const has = (p: Player, skip?: number) => p.id in own && p.id !== skip;
  // eigene Sterne belegen einen Platz, außer bei Spielern, die gar nicht trainiert werden
  const counts = (p: Player) => own[p.id] > 0 && !p.transferListed && !opts.exclude?.has(p.id);
  /** Platz unter den Trainees, wenn für `skip` die Automatik gilt und alle anderen eigenen Sterne bleiben */
  const ranking = (skip?: number) => {
    let free = Math.max(0, places - players.filter((p) => p.id !== skip && counts(p)).length);
    const trainees = cands.filter((c) => (has(c.p, skip) ? own[c.p.id] > 0 : free-- > 0));
    return new Map(trainees.map((c, k) => [c.p.id, k + 1]));
  };
  const auto = ranking();
  cands.forEach((c) => {
    const place = (c.p.id in own ? ranking(c.p.id) : auto).get(c.p.id) ?? places + 1;
    const stars = starsForRank(place, places);
    const rank = stars ? `Platz ${place} von ${places} Trainees` : `kein Trainingsplatz frei (${places} pro Woche)`;
    const reason = `${c.p.age} J.: ${DEV_SKILL_DE[skill]} ${d1(c.now)} → ${d1(c.later)} in einer Saison mit vollem Training, ${rank}.`;
    out.set(c.p.id, { stars, skill, now: c.now, later: c.later, reason });
  });
  return out;
}

/** Eigene Sterne gehen vor; ohne eigene Wahl gilt der Vorschlag */
export function effectiveStars(id: number, suggested: ReadonlyMap<number, StarRating>, own: Readonly<Record<number, number>>): Stars {
  const o = own[id];
  if (o === 0 || o === 1 || o === 2 || o === 3) return o;
  return suggested.get(id)?.stars ?? 0;
}

/** Klick auf den n-ten Stern: genau n Sterne; auf die gezeigte Zahl noch einmal: kein Trainee */
export const pickStars = (clicked: Stars, current: Stars): Stars => (clicked === current ? 0 : clicked);

/** Training eines Trainees in dieser Woche mit der aufgestellten Elf */
export interface TraineeWeek {
  /** done = schon vor dem Spiel voll trainiert, full = mit diesem Spiel voll, part = nur zum Teil, none = gar nicht */
  state: "done" | "full" | "part" | "none";
  /** Anteil der Trainingswoche nach dem Spiel, 0 … 1 */
  factor: number;
}

/** `minutes`: geplante Minuten auf der Position `role` in diesem Spiel (0 = Bank) */
export function traineeWeek(role: number, minutes: number, before: WeekMinutes | undefined, t: TrainingDef): TraineeWeek {
  const m = { full: before?.full ?? 0, partly: before?.partly ?? 0 };
  if (weekFactor(m) >= DONE_FACTOR) return { state: "done", factor: weekFactor(m) };
  const lvl = minutes > 0 ? trainingFor(role, t) : "keins";
  if (lvl === "voll") m.full += minutes;
  if (lvl === "teilweise") m.partly += minutes;
  const factor = weekFactor(m);
  return { state: factor >= DONE_FACTOR ? "full" : factor > 0 ? "part" : "none", factor };
}
