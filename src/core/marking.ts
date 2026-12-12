// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Manndeckung durchrechnen. Hattrick-Regeln (Lineup basics): Manndecker können Innenverteidiger,
// Außenverteidiger und Innere Mittelfeldspieler sein, Ziel ist ein Stürmer, Flügel- oder Innerer
// Mittelfeldspieler. Der Manndecker trägt 50 % weniger bei, wenn das Ziel nah ist, 65 % weniger, wenn es weiter
// weg ist (alle Fähigkeiten außer Torwart und Standards), und er kann kein anderes Verhalten haben. Wie stark das
// Ziel gebremst wird, hängt von der Verteidigung des Manndeckers gegen die höchste Fähigkeit des Ziels ab. Die
// kennt TopHatt nicht (vom Gegner gibt es nur Bewertungen und Namen). Darum rechnen wir aus, was die Manndeckung
// dich kostet und ab welcher Bremsung seines Angriffs auf dieser Seite sie sich lohnt.

import { Behaviour, type FieldPosition, type MatchSettings, type Player, Role } from "./model";
import type { SectorRatings, TeamState } from "./rating";
import { type Side, evaluateSettings } from "./matchplan";

/** Wer manndecken darf */
export const MARKER_ROLES: number[] = [
  Role.rightBack,
  Role.rightCentralDefender,
  Role.middleCentralDefender,
  Role.leftCentralDefender,
  Role.leftBack,
  Role.rightInnerMidfield,
  Role.centralInnerMidfield,
  Role.leftInnerMidfield,
];

/** Seite aus unserer Sicht, auf der der Gegenspieler spielt: sein rechter Flügel spielt auf unserer linken Seite */
export type Lane = "left" | "centre" | "right";
const LEFT: number[] = [Role.leftBack, Role.leftCentralDefender, Role.leftInnerMidfield];
const RIGHT: number[] = [Role.rightBack, Role.rightCentralDefender, Role.rightInnerMidfield];
const laneOf = (role: number): Lane => (LEFT.includes(role) ? "left" : RIGHT.includes(role) ? "right" : "centre");

/** Gegner-Positionen (seine Sicht) auf unsere Seite: sein rechter Flügel/Stürmer kommt auf unserer linken Seite */
export function laneOfOpponentRole(role: number): Lane {
  if (role === Role.rightWinger || role === Role.rightForward || role === Role.rightInnerMidfield) return "left";
  if (role === Role.leftWinger || role === Role.leftForward || role === Role.leftInnerMidfield) return "right";
  return "centre";
}

/** Manndecker mit weniger Beitrag: alle Fähigkeiten außer Torwart und Standards um `cut` verringert */
export function weakened(p: Player, cut: number): Player {
  const f = 1 - cut;
  const s = (k: "defending" | "playmaking" | "passing" | "winger" | "scoring") => 1 + Math.max(0, p[k] + (p.subs?.[k] ?? 0) - 1) * f;
  const subs = { ...(p.subs ?? {}) };
  for (const k of ["defending", "playmaking", "passing", "winger", "scoring"] as const) delete subs[k];
  return { ...p, defending: s("defending"), playmaking: s("playmaking"), passing: s("passing"), winger: s("winger"), scoring: s("scoring"), subs };
}

export interface MarkingOption {
  role: number;
  playerId: number;
  /** Ziel auf derselben Seite: 50 % weniger Beitrag, sonst 65 % */
  close: boolean;
  /** Verteidigung des Manndeckers: zählt am meisten, verglichen mit der höchsten Fähigkeit des Ziels */
  defending: number;
  /** eigene Bewertungen vorher und mit Manndeckung */
  before: SectorRatings;
  after: SectorRatings;
  winBefore: number;
  /** Siegchance mit Manndeckung, wenn das Ziel gar nicht gebremst wird */
  winUnmarked: number;
  /** ab dieser Bremsung seines Angriffs auf dieser Seite (0..1) bringt die Manndeckung mehr Punkte; null = selbst 60 % reichen nicht */
  breakEven: number | null;
  /** sein Angriff auf dieser Seite, ab dem es sich lohnt */
  breakEvenRating: number | null;
}

/**
 * Jeder mögliche Manndecker gegen einen Gegenspieler auf `lane` (unsere Sicht): was es dich kostet und ab welcher
 * Bremsung seines Angriffs auf dieser Seite es sich lohnt. Ein Manndecker spielt mit normalem Verhalten.
 */
export function markingOptions(
  positions: FieldPosition[],
  byId: Map<number, Player>,
  settings: MatchSettings,
  team: TeamState,
  opponent: Side,
  lane: Lane,
): MarkingOption[] {
  const base = evaluateSettings(positions, byId, settings, team, opponent);
  // sein Angriff auf unserer linken Seite ist sein rechter Angriff
  const key: keyof SectorRatings = lane === "left" ? "attackRight" : lane === "right" ? "attackLeft" : "attackCentral";
  const out: MarkingOption[] = [];
  for (const pos of positions) {
    if (!MARKER_ROLES.includes(pos.role)) continue;
    const p = byId.get(pos.playerId);
    if (!p) continue;
    const close = laneOf(pos.role) === lane;
    const changedById = new Map(byId);
    changedById.set(p.id, weakened(p, close ? 0.5 : 0.65));
    const changed = positions.map((x) => (x.role === pos.role ? { ...x, behaviour: Behaviour.normal } : x));
    const marked = (cut: number) =>
      evaluateSettings(changed, changedById, settings, team, { ...opponent, ratings: { ...opponent.ratings, [key]: opponent.ratings[key] * (1 - cut) } });
    const unmarked = marked(0);
    let breakEven: number | null = null;
    if (marked(0.6).prediction.points > base.prediction.points) {
      let lo = 0,
        hi = 0.6;
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) / 2;
        if (marked(mid).prediction.points > base.prediction.points) hi = mid;
        else lo = mid;
      }
      breakEven = hi;
    }
    out.push({
      role: pos.role,
      playerId: p.id,
      close,
      defending: p.defending,
      before: base.ratings,
      after: unmarked.ratings,
      winBefore: base.prediction.win,
      winUnmarked: unmarked.prediction.win,
      breakEven,
      breakEvenRating: breakEven === null ? null : opponent.ratings[key] * (1 - breakEven),
    });
  }
  // zuerst die, bei denen schon wenig Bremsung reicht; bei Gleichstand die bessere Verteidigung
  return out.sort((a, b) => (a.breakEven ?? 9) - (b.breakEven ?? 9) || b.defending - a.defending);
}
