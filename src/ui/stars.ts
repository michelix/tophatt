// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Trainee-Sterne und künftige Trainer in der Oberfläche: Automatik, eigene Wahl (im Browser gespeichert), Anzeige am Namen.

import { type StarRating, type Stars, effectiveStars, pickStars } from "../core/trainees";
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

/** Spieler auf „Nicht trainieren“: nie Trainee, auch mit eigenen Sternen */
let blocked: ReadonlySet<number> = new Set();

export function setSuggestedStars(m: Map<number, StarRating>, noTrain: ReadonlySet<number> = new Set()) {
  suggested = m;
  blocked = noTrain;
}

export const starsOf = (id: number): Stars => (blocked.has(id) ? 0 : effectiveStars(id, suggested, own));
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

/** eigene Sterne (Spieler → 0–3), für die Automatik */
export const ownStars = (): Readonly<Record<number, number>> => own;

/** Klick auf den n-ten Stern; n = 0: zurück zur Automatik */
export function clickStar(id: number, n: Stars) {
  if (n === 0) delete own[id];
  else own[id] = pickStars(n, starsOf(id));
  write(STARS_KEY, own);
}

const n = (s: number) => `${s} ${s === 1 ? "Stern" : "Sterne"}`;

/** Alle eigenen Sterne verwerfen (zurück zur Automatik); liefert den alten Stand fürs Rückgängigmachen */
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
  const sugg = r ? ` Automatik: ${n(r.stars)}. ${r.reason}` : "";
  if (hasOwnStars(id)) return `${s ? `Von dir: ${n(s)}.` : "Von dir: kein Trainee."}${sugg}`;
  return r && r.stars ? `Automatik: ${n(r.stars)}. ${r.reason}` : "Kein Trainee.";
}

/**
 * Sterne am Namen. Mit `click` drei Knöpfe: Der n-te Stern setzt genau n Sterne. Von dir geänderte haben dahinter ↺
 * (zurück zur Automatik).
 */
export function starHtml(id: number, click = false): string {
  const s = starsOf(id);
  const mine = hasOwnStars(id);
  const title = esc(starTitle(id));
  if (!click) return s ? `<span class="tstar" title="${title}">${"★".repeat(s)}</span>` : "";
  if (blocked.has(id)) return `<span class="sub" title="Steht in der Trainingswoche auf „Nicht trainieren“.">nicht trainieren</span>`;
  const btn = (k: number) => {
    const label = esc(k === s ? "Kein Trainee" : n(k));
    return `<button type="button" class="${k <= s ? "on" : ""}" data-star="${id}:${k}" aria-label="${label}" aria-pressed="${k <= s}">★</button>`;
  };
  const back = mine ? `<button type="button" class="auto" data-star="${id}:0" title="Zurück zur Automatik" aria-label="Zurück zur Automatik">↺</button>` : "";
  return `<span class="tstars" role="group" aria-label="Trainee-Sterne" title="${title}">${[1, 2, 3].map(btn).join("")}${back}</span>`;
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
