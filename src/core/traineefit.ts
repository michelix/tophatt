// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// „Noch nicht gespielt“ gegen einen bekannten Gegner: gewinnen und möglichst viel Training. Die vollen Trainingsplätze
// bekommen nur Spieler, die diese Woche noch nicht voll trainiert haben (auch wer nur kurz auf einer anderen Position
// gespielt hat), Trainees mit Sternen zuerst. Auf allen anderen Positionen spielt, wer gegen diesen Gegner am meisten bringt.

import { type BenchSlot, type FieldPosition, type MatchSettings, type Player, isKeeperType } from "./model";
import { type TeamState, lineupSector } from "./rating";
import { MAX_SUBSTITUTIONS } from "./substitutions";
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
  /** kein weiteres Spiel in dieser Woche: überzählige Trainees auf die Bank statt auf Plätze ohne Training (Halbzeitwechsel) */
  share?: boolean;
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

/** Zwei Trainees teilen sich einen vollen Trainingsplatz */
export interface TraineeShare {
  playerOut: number;
  playerIn: number;
  role: number;
  minute: number;
}

export const HALF_TIME = 45;

/**
 * Mehr Trainees als Trainingsplätze: Wer keinen Platz bekommen hat, kommt für den Trainee mit den wenigsten Sternen
 * auf einem vollen Trainingsplatz. ★★★ spielt immer durch. Zur Halbzeit, außer einem von beiden fehlt weniger als eine
 * ganze Trainingswoche: Dann wird gewechselt, sobald er fertig ist. `later` = volle Plätze in einem späteren Spiel
 * dieser Woche; so viele Trainees warten lieber auf ihre 90 Minuten dort.
 */
export function traineeShares(
  positions: FieldPosition[],
  players: Player[],
  opt: { training: TrainingDef; before: Map<number, WeekMinutes>; stars: ReadonlyMap<number, number>; exclude?: ReadonlySet<number>; allowBruised: boolean; later?: number },
): TraineeShare[] {
  const { training: t, before, exclude } = opt;
  const starOf = (p: Player) => opt.stars.get(p.id) ?? 0;
  // volle Minuten verdrängen halbe, deshalb zählen hier nur die vollen
  const need = (p: Player) => 90 - Math.min(90, before.get(p.id)?.full ?? 0);
  const needs = (p: Player) => !exclude?.has(p.id) && weekFactor(before.get(p.id)) < DONE_FACTOR;
  const rank = (a: Player, b: Player) => starOf(b) - starOf(a) || need(b) - need(a) || trainingPriority(b, t) - trainingPriority(a, t);
  const byId = new Map(players.map((p) => [p.id, p]));
  const onField = new Set(positions.map((p) => p.playerId));
  const waiting = players
    .filter((p) => starOf(p) > 0 && needs(p) && !onField.has(p.id) && isAvailable(p, opt.allowBruised) && (t.skill === "keeper") === isKeeperType(p))
    .sort(rank)
    .slice(opt.later ?? 0)
    .slice(0, MAX_SUBSTITUTIONS);
  const starters = positions
    .filter((x) => trainingFor(x.role, t) === "voll")
    .map((x) => ({ role: x.role, p: byId.get(x.playerId) }))
    .filter((x): x is { role: FieldPosition["role"]; p: Player } => !!x.p && needs(x.p) && starOf(x.p) < 3 && isKeeperType(x.p) === (t.skill === "keeper"))
    .sort((a, b) => rank(b.p, a.p));
  return waiting.slice(0, starters.length).map((w, i) => {
    const { role, p } = starters[i];
    const minute = need(p) < 90 ? need(p) : need(w) < 90 ? 90 - need(w) : HALF_TIME;
    return { playerOut: p.id, playerIn: w.id, role, minute };
  });
}

/** Sorgt dafür, dass die Einwechselspieler der Halbzeitwechsel auf der Bank sitzen (Platz ihrer Position, sonst Joker) */
export function benchForShares(bench: Partial<Record<BenchSlot, number>>, shares: TraineeShare[]): Partial<Record<BenchSlot, number>> {
  const out = { ...bench };
  const ids = new Set(shares.map((s) => s.playerIn));
  const slotOf = { goal: "keeper", centralDefence: "centralDefender", back: "wingBack", innerMidfield: "innerMidfield", wing: "winger", forward: "forward" } as Record<string, BenchSlot>;
  for (const s of shares) {
    if (Object.values(out).includes(s.playerIn)) continue;
    const slots: BenchSlot[] = [slotOf[lineupSector(s.role)], "extra", "forward", "winger", "wingBack"];
    const slot = slots.find((x) => !ids.has(out[x] ?? 0));
    if (slot) out[slot] = s.playerIn;
  }
  return out;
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
  const waiting = players
    .filter((p) => starOf(p) > 0 && needs(p) && isAvailable(p, opt.allowBruised) && (t.skill === "keeper" || !isKeeperType(p)))
    .sort((a, b) => starOf(b) * missing(b) - starOf(a) * missing(a) || trainingPriority(b, t) - trainingPriority(a, t));
  const trainees = waiting.slice(0, maxTrainingSlots(t).full);
  const candidates = free.candidates.map(rate);
  for (let k = 0; k <= trainees.length; k++) {
    const placement: Placement = { must: new Map(trainees.slice(0, k).map((p) => [p.id, full])), allowed: (p, role) => !full(role) || needs(p) };
    const r = fitLineup(players, settings, team, opponent, { ...opt, base: undefined, placement });
    if (r) candidates.push(...r.candidates.map(rate));
  }
  // Überzählige Trainees kommen zur Halbzeit von der Bank: Elfen ohne sie auf Plätzen, die gar nichts bringen
  const idle = new Set(opt.share && waiting.length > trainees.length ? waiting.map((p) => p.id) : []);
  const stranded = (c: FitCandidate) => c.positions.filter((x) => idle.has(x.playerId) && trainingFor(x.role, t) === "keins").length;
  if (idle.size) {
    const placement: Placement = { must: new Map(trainees.map((p) => [p.id, full])), allowed: (p, role) => (full(role) ? needs(p) : !idle.has(p.id) || trainingFor(role, t) !== "keins") };
    const r = fitLineup(players, settings, team, opponent, { ...opt, base: undefined, placement });
    if (r) candidates.push(...r.candidates.map(rate));
  }
  const win = (c: FitCandidate) => c.plan.best.prediction.win;
  const points = (c: FitCandidate) => c.plan.best.prediction.points;
  const floor = win(strongest) - (opt.maxDrop ?? CUP_MAX_WIN_DROP);
  const pick = candidates.filter((c) => win(c) >= floor).sort((a, b) => b.starGain - a.starGain || stranded(a) - stranded(b) || b.newTrainees - a.newTrainees || points(b) - points(a))[0];
  return { pick: pick ?? strongest, strongest };
}
