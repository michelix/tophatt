// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// „Noch nicht gespielt“ gegen einen bekannten Gegner: gewinnen und möglichst viel Training. Die vollen Trainingsplätze
// bekommen nur Spieler, die diese Woche noch nicht voll trainiert haben (auch wer nur kurz auf einer anderen Position
// gespielt hat), Trainees mit Sternen zuerst. Auf allen anderen Positionen spielt, wer gegen diesen Gegner am meisten bringt.

import { type BenchSlot, type FieldPosition, type MatchSettings, type Player, isKeeperType } from "./model";
import type { TeamState } from "./rating";
import type { Side } from "./matchplan";
import { type Placement, isAvailable, pickBench, withKeeper } from "./optimizer";
import { type FitCandidate, type FitOptions, fitLineup } from "./opponentfit";
import { type TrainingDef, type WeekMinutes, DONE_FACTOR, maxTrainingSlots, trainingFor, trainingPriority, weekFactor } from "./training";
import { CUP_MAX_WIN_DROP, type TrainingGain, trainingGain } from "./trainingweek";

export interface TraineeFitOptions extends FitOptions {
  training: TrainingDef;
  /** schon gespielte Trainingsminuten dieser Woche */
  before: Map<number, WeekMinutes>;
  stars: ReadonlyMap<number, number>;
  /** „Nicht trainieren“: keine Trainingsplätze */
  exclude?: ReadonlySet<number>;
  /** so viel Siegchance darf das Training gegenüber der besten Elf kosten */
  maxDrop?: number;
}

export interface TraineeFit {
  pick: FitCandidate & TrainingGain;
  /** beste Elf gegen diesen Gegner ohne Rücksicht auf Training */
  strongest: FitCandidate & TrainingGain;
}

/** Spieler auf vollen Trainingsplätzen, denen diese Woche noch Training fehlt: nicht auswechseln */
export function trainingStarters(positions: FieldPosition[], t: TrainingDef, before: Map<number, WeekMinutes>, exclude: ReadonlySet<number> = new Set()): Set<number> {
  return new Set(positions.filter((p) => trainingFor(p.role, t) === "voll" && !exclude.has(p.playerId) && weekFactor(before.get(p.playerId)) < DONE_FACTOR).map((p) => p.playerId));
}

/** Bank aus den übrigen Spielern, die noch nicht gespielt haben (`fresh`); ohne Torwart darunter kommt ein anderer dazu */
export function freshBench(positions: FieldPosition[], players: Player[], fresh: (id: number) => boolean, allowBruised: boolean): Partial<Record<BenchSlot, number>> {
  const onField = new Set(positions.map((p) => p.playerId));
  const rest = players.filter((p) => !onField.has(p.id) && isAvailable(p, allowBruised));
  return pickBench(withKeeper(rest.filter((p) => fresh(p.id)), rest));
}

/**
 * Beste Elf gegen den Gegner mit möglichst viel Training. Zuerst die Elf ohne Rücksicht auf Training als Maßstab, dann
 * Elfen, in denen die ersten k Trainees sicher auf einem vollen Trainingsplatz stehen (k = 0 bis alle Plätze). Es gewinnt
 * die Elf mit den meisten Trainee-Sternen, dann den meisten neu Trainierten, dann den meisten erwarteten Punkten, solange
 * die Siegchance höchstens `maxDrop` unter dem Maßstab liegt.
 */
export function fitTrainees(players: Player[], settings: MatchSettings, team: TeamState, opponent: Side, opt: TraineeFitOptions): TraineeFit | null {
  const t = opt.training;
  const exclude = opt.exclude ?? new Set<number>();
  const rate = (c: FitCandidate) => ({ ...c, ...trainingGain(c.positions, opt.before, t, exclude, opt.stars) });
  const free = fitLineup(players, settings, team, opponent, opt);
  if (!free) return null;
  const strongest = rate(free.candidates[0]);
  const starOf = (p: Player) => opt.stars.get(p.id) ?? 0;
  const missing = (p: Player) => 1 - weekFactor(opt.before.get(p.id));
  const needs = (p: Player) => !exclude.has(p.id) && 1 - missing(p) < DONE_FACTOR;
  const full = (role: number) => trainingFor(role, t) === "voll";
  // Trainees in der Reihenfolge, in der sie einen Platz bekommen: Sterne mal fehlendes Training, dann Trainingsnutzen
  const trainees = players
    .filter((p) => starOf(p) > 0 && needs(p) && isAvailable(p, opt.allowBruised) && (t.skill === "keeper" || !isKeeperType(p)))
    .sort((a, b) => starOf(b) * missing(b) - starOf(a) * missing(a) || trainingPriority(b, t) - trainingPriority(a, t))
    .slice(0, maxTrainingSlots(t).full);
  const candidates = free.candidates.map(rate);
  for (let k = 0; k <= trainees.length; k++) {
    const placement: Placement = { must: new Map(trainees.slice(0, k).map((p) => [p.id, full])), allowed: (p, role) => !full(role) || needs(p) };
    const r = fitLineup(players, settings, team, opponent, { ...opt, base: undefined, placement });
    if (r) candidates.push(...r.candidates.map(rate));
  }
  const win = (c: FitCandidate) => c.plan.best.prediction.win;
  const points = (c: FitCandidate) => c.plan.best.prediction.points;
  const floor = win(strongest) - (opt.maxDrop ?? CUP_MAX_WIN_DROP);
  const pick = candidates.filter((c) => win(c) >= floor).sort((a, b) => b.starGain - a.starGain || b.newTrainees - a.newTrainees || points(b) - points(a))[0];
  return { pick: pick ?? strongest, strongest };
}
