// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Trainee-Sterne und künftige Trainer in der Oberfläche: Vorschlag, eigene Wahl (im Browser gespeichert), Anzeige am Namen.

import { type StarRating, type Stars, effectiveStars, nextOwnStars } from "../core/trainees";
import type { Hrf } from "../core/model";
import { type TrainerCandidate, staffFromHrf, suggestCoach } from "../core/staff";
import { esc } from "./html";
import { readText, writeText } from "./storage";

const STARS_KEY = "tophatt.stars";
const COACH_KEY = "tophatt.futureCoach";
const NO_COACH_KEY = "tophatt.noCoach";
const TRAINER_PLAN_KEY = "tophatt.trainerPlan";


function read<T>(key: string, fallback: T): T {
  try {
    const raw = readText(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    writeText(key, JSON.stringify(value));
  } catch {
    /* ohne Speicher gilt die Wahl nur bis zum Neuladen */
  }
}

let suggested = new Map<number, StarRating>();
const own: Record<number, number> = (() => {
  const o = read<Record<string, unknown>>(STARS_KEY, {});
  const out: Record<number, number> = {};
  if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) if (v === 0 || v === 1 || v === 2 || v === 3) out[Number(k)] = v;
  return out;
})();
const readIds = (key: string) => new Set<number>(((a) => (Array.isArray(a) ? a.filter((x): x is number => typeof x === "number") : []))(read<unknown>(key, [])));
const ownCoaches = readIds(COACH_KEY);
/** abgelehnte Trainer-Vorschläge */
const noCoaches = readIds(NO_COACH_KEY);

export function setSuggestedStars(m: Map<number, StarRating>) {
  suggested = m;
}

export const starsOf = (id: number): Stars => effectiveStars(id, suggested, own);
export const hasOwnStars = (id: number) => id in own;

/** Sterne aller Spieler mit mindestens einem Stern (für die Planung) */
export function starMap(): Map<number, number> {
  const ids = new Set([...suggested.keys(), ...Object.keys(own).map(Number)]);
  const out = new Map<number, number>();
  for (const id of ids) {
    const s = starsOf(id);
    if (s > 0) out.set(id, s);
  }
  return out;
}

/** Klick: Vorschlag → 0 → 1 → 2 → 3 → Vorschlag */
export function cycleStars(id: number) {
  const next = nextOwnStars(own[id]);
  if (next === undefined) delete own[id];
  else own[id] = next;
  write(STARS_KEY, own);
}

const n = (s: number) => `${s} ${s === 1 ? "Stern" : "Sterne"}`;

/** Alle eigenen Sterne verwerfen (zurück zum Vorschlag); liefert den alten Stand fürs Rückgängigmachen */
export function resetOwnStars(): Record<number, number> {
  const old = { ...own };
  for (const k of Object.keys(own)) delete own[Number(k)];
  write(STARS_KEY, own);
  return old;
}
export function restoreOwnStars(old: Record<number, number>) {
  for (const k of Object.keys(own)) delete own[Number(k)];
  Object.assign(own, old);
  write(STARS_KEY, own);
}

export function starTitle(id: number): string {
  const s = starsOf(id);
  const r = suggested.get(id);
  const sugg = r ? ` Vorschlag: ${n(r.stars)}. ${r.reason}` : "";
  if (hasOwnStars(id)) return `${s ? `Von dir: ${n(s)}.` : "Von dir: kein Trainee."}${sugg}`;
  return r && r.stars ? `Vorschlag: ${n(r.stars)}. ${r.reason}` : "Kein Trainee.";
}

/**
 * Sterne am Namen: gefüllt = von dir, hohl = Vorschlag. Mit `click` ein Knopf zum Weiterschalten
 * (ohne Sterne dann ein blasser Stern als Ziel).
 */
export function starHtml(id: number, click = false): string {
  const s = starsOf(id);
  const mine = hasOwnStars(id);
  if (!s && !click) return "";
  const sym = s ? (mine ? "★" : "☆").repeat(s) : "☆";
  const cls = `tstar${mine ? " own" : ""}${s ? "" : " none"}`;
  const title = esc(starTitle(id) + (click ? " Klick ändert." : ""));
  return click
    ? `<button type="button" class="${cls}" data-star="${id}" title="${title}" aria-label="${title}">${sym}</button>`
    : `<span class="${cls}" title="${title}">${sym}</span>`;
}

/** Künftige Trainer: eigener Spieler aus der Trainer-Planung (Trainer aus dem Kader) plus eigene Markierung */
export function plannedCoach(): number | null {
  const s = read<{ plan?: { trainerSource?: string; candidateId?: number } }>(TRAINER_PLAN_KEY, {});
  const p = s?.plan;
  return p && p.trainerSource === "internal" && typeof p.candidateId === "number" ? p.candidateId : null;
}
export function futureCoaches(): Set<number> {
  const out = new Set(ownCoaches);
  const c = plannedCoach();
  if (c !== null) out.add(c);
  return out;
}
export const isOwnCoach = (id: number) => ownCoaches.has(id);
export function toggleOwnCoach(id: number) {
  if (ownCoaches.has(id)) ownCoaches.delete(id);
  else ownCoaches.add(id);
  write(COACH_KEY, [...ownCoaches]);
  if (noCoaches.delete(id)) write(NO_COACH_KEY, [...noCoaches]);
}
/** Vorschlag ablehnen: Dann kommt der nächste Kandidat dran, falls sich einer lohnt */
export function dismissCoach(id: number) {
  noCoaches.add(id);
  write(NO_COACH_KEY, [...noCoaches]);
}

let staffOf: Hrf | null = null;
let staff: { candidates: TrainerCandidate[]; level: number | null } = { candidates: [], level: null };
/** Trainer-Kandidaten und Stufe des jetzigen Trainers, einmal je geladener Datei gelesen */
export function coachStaff(hrf: Hrf) {
  if (hrf !== staffOf) {
    const s = staffFromHrf(hrf.raw);
    staffOf = hrf;
    staff = { candidates: s.candidates, level: s.trainer?.level || null };
  }
  return staff;
}
/** Vorschlag für den künftigen Trainer, nur solange der Nutzer selbst keinen gewählt hat */
export function suggestedCoach(hrf: Hrf): TrainerCandidate | null {
  const squad = new Set(hrf.players.map((p) => p.id));
  if ([...futureCoaches()].some((id) => squad.has(id))) return null;
  const { candidates, level } = coachStaff(hrf);
  return suggestCoach(candidates.filter((c) => squad.has(c.id)), level, noCoaches);
}
