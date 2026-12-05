// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Stadion-Rechner: Lohnt sich ein Ausbau? Liest das Stadion aus der HRF, wertet die Auslastung der
// Heimspiele aus HO aus und bewertet Baupläne nach Amortisation. Hattrick-Werte wie in HO
// (tool/arenasizer), Geld in der Hattrick-Basiseinheit; Anzeige teilt durch CurrencyRate (EUR: 10).

import type { HoArenaData } from "./hodata";
import { parseSections } from "./hrf";

export type Cat = "terraces" | "basic" | "roof" | "vip";
export type Seats = Record<Cat, number>;
export const CATS: readonly Cat[] = ["terraces", "basic", "roof", "vip"];

export const ARENA_RULES = {
  /** Ticket je Heimspiel */
  ticket: { terraces: 70, basic: 100, roof: 190, vip: 350 } as Seats,
  /** Unterhalt je Platz und Woche */
  upkeep: { terraces: 5, basic: 7, roof: 10, vip: 25 } as Seats,
  /** Bau je Platz */
  build: { terraces: 450, basic: 750, roof: 900, vip: 3000 } as Seats,
  /** Rückbau je Platz */
  demolition: 60,
  /** Grundkosten je Bauauftrag */
  fixed: 100_000,
  /** HOs Aufteilung eines Stadions */
  hoShare: { terraces: 0.6, basic: 0.235, roof: 0.14, vip: 0.025 } as Seats,
  /** Zuschauer je Fanclub-Mitglied laut HO: vorsichtig / normal / optimistisch */
  fansPerMember: { low: 15, normal: 20, high: 25 },
  /** ab diesem Anteil ausverkaufter Spiele gilt die Nachfrage als über der Kapazität */
  soldOutShare: 0.5,
  weeksPerSeason: 16,
  leagueHomeGames: 7,
};

export const zeroSeats = (): Seats => ({ terraces: 0, basic: 0, roof: 0, vip: 0 });

export interface ArenaSnapshot {
  name: string;
  /** heute nutzbar */
  seats: Seats;
  /** Änderung im laufenden Ausbau, null = keiner */
  expanding: Seats | null;
  expansionDate: string;
  fanclub: number;
  supportersPopularity: number;
  currencyRate: number;
  /** Basiseinheit, aus [economy] CostsArena */
  costsArena: number;
}

const num = (p: Map<string, string> | undefined, key: string): number => {
  const v = p?.get(key.toLowerCase());
  const n = v === undefined || v === "" ? 0 : Number(v.replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

/** null, wenn die Datei keinen [arena]-Abschnitt hat. */
export function parseArena(text: string): ArenaSnapshot | null {
  const sections = parseSections(text);
  const get = (n: string) => sections.find((s) => s.name === n)?.props;
  const a = get("arena");
  if (!a) return null;
  const expanding = num(a, "isExpanding") === 1
    ? { terraces: num(a, "expandingStaplats"), basic: num(a, "expandingSitt"), roof: num(a, "expandingTak"), vip: num(a, "expandingVIP") }
    : null;
  return {
    name: a.get("arenaname") ?? "",
    seats: { terraces: num(a, "antalStaplats"), basic: num(a, "antalSitt"), roof: num(a, "antalTak"), vip: num(a, "antalVIP") },
    expanding,
    expansionDate: a.get("expansiondate") ?? "",
    fanclub: num(get("club"), "fanclub"),
    supportersPopularity: num(get("economy"), "SupportersPopularity"),
    currencyRate: num(get("xtra"), "CurrencyRate") || 1,
    costsArena: num(get("economy"), "CostsArena"),
  };
}

export const addSeats = (a: Seats, b: Seats): Seats => ({ terraces: a.terraces + b.terraces, basic: a.basic + b.basic, roof: a.roof + b.roof, vip: a.vip + b.vip });
export const totalSeats = (s: Seats) => s.terraces + s.basic + s.roof + s.vip;

export function seatsAfterExpansion(a: ArenaSnapshot): Seats {
  return a.expanding ? addSeats(a.seats, a.expanding) : { ...a.seats };
}

export function buildCost(delta: Seats): number {
  if (CATS.every((k) => delta[k] === 0)) return 0;
  return CATS.reduce((sum, k) => sum + (delta[k] > 0 ? delta[k] * ARENA_RULES.build[k] : -delta[k] * ARENA_RULES.demolition), ARENA_RULES.fixed);
}

export function weeklyUpkeep(seats: Seats): number {
  return CATS.reduce((sum, k) => sum + seats[k] * ARENA_RULES.upkeep[k], 0);
}

export function gameIncome(sold: Seats): number {
  return CATS.reduce((sum, k) => sum + sold[k] * ARENA_RULES.ticket[k], 0);
}

export interface MatchUse {
  id: number;
  date: Date;
  type: number;
  opponent: string;
  sold: Seats;
  /** Kapazität zum Spielzeitpunkt */
  capacity: Seats;
  /** false = vor dem ersten bekannten Stadionstand, und der war nicht das Anfangsstadion (zählt nicht zur Quote) */
  capacityKnown: boolean;
  full: Record<Cat, boolean>;
  /** Fanclub zum Spiel */
  fanclub: number;
}

export interface Attendance {
  source: "ho" | "fallback";
  /** alle Heimspiele im eigenen Stadion, neueste zuerst */
  matches: MatchUse[];
  /** ausgewertete Liga-Heimspiele (die letzten 16, etwa 2 Saisons) */
  league: MatchUse[];
  fullCount: Record<Cat, number>;
  /** Zuschauer je Fanclub-Mitglied */
  quota: Seats;
  /** Nachfrage über der Kapazität, geschätzt nach HO */
  estimated: Record<Cat, boolean>;
  vipHasSales: boolean;
  /** noch keine Logen und keine VIP-Verkäufe: VIP-Nachfrage nach HOs Schlüssel geschätzt */
  vipFromKey: boolean;
}

/** so viele Liga-Heimspiele fließen in die Quote ein */
export const LEAGUE_GAMES_ANALYZED = 16;

/** letzter Eintrag mit Datum ≤ date, sonst undefined (Liste aufsteigend sortiert) */
function lastUpTo<T extends { date: Date }>(list: T[], date: Date): T | undefined {
  let hit: T | undefined;
  for (const x of list) if (x.date.getTime() <= date.getTime()) hit = x;
  return hit;
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, z) => a - z);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const perCat = <T>(f: (k: Cat) => T): Record<Cat, T> => ({ terraces: f("terraces"), basic: f("basic"), roof: f("roof"), vip: f("vip") });

const fits = (sold: Seats, cap: Seats) => CATS.every((k) => sold[k] <= cap[k]);
/** Anfangsstadion jedes neuen Vereins */
export const STARTER_ARENA: Seats = { terraces: 8000, basic: 3000, roof: 1000, vip: 0 };
const isStarter = (s: Seats) => CATS.every((k) => s[k] === STARTER_ARENA[k]);

export function analyzeAttendance(ho: HoArenaData | null, now: ArenaSnapshot): Attendance {
  const sortCap = [...(ho?.capacity ?? [])].sort((a, z) => a.date.getTime() - z.date.getTime());
  const sortFans = [...(ho?.fans ?? [])].sort((a, z) => a.date.getTime() - z.date.getTime());
  const matches: MatchUse[] = (ho?.matches ?? [])
    .filter((m) => !m.neutral)
    .map((m) => {
      // HO kennt die Stadiongröße oft erst seit kurzem. Ist der älteste Stand noch das Anfangsstadion, war es
      // vorher dasselbe (sofern die Verkäufe hineinpassen); sonst zählen Spiele davor nicht zur Quote.
      // Ohne Kapazitäts-Historie gilt das heutige Stadion.
      const first = sortCap[0];
      const known = lastUpTo(sortCap, m.date) ?? (first && isStarter(first.seats) && fits(m.sold, first.seats) ? first : undefined);
      const capacity = known?.seats ?? now.seats;
      const capacityKnown = !!known || !sortCap.length;
      const fanclub = m.fanclub > 0 ? m.fanclub : (lastUpTo(sortFans, m.date)?.fanclub ?? now.fanclub);
      return { id: m.id, date: m.date, type: m.type, opponent: m.opponent, sold: m.sold, capacity, capacityKnown, fanclub, full: perCat((k) => capacity[k] > 0 && m.sold[k] >= capacity[k]) };
    })
    .sort((a, z) => z.date.getTime() - a.date.getTime());
  const league = matches.filter((m) => m.type === 1 && m.fanclub > 0 && m.capacityKnown).slice(0, LEAGUE_GAMES_ANALYZED);
  const fullCount = perCat((k) => league.filter((m) => m.full[k]).length);
  const vipHasSales = league.some((m) => m.sold.vip > 0);
  // Ohne Logen kann es keine VIP-Verkäufe geben; dann gilt HOs Schlüssel (wie der Arenasizer).
  // Gab es Logen und niemand kaufte, ist die Nachfrage wirklich 0.
  const vipFromKey = !vipHasSales && league.every((m) => m.capacity.vip === 0);
  const hoQuota = (k: Cat) => ARENA_RULES.fansPerMember.normal * ARENA_RULES.hoShare[k];
  if (!league.length) {
    return { source: "fallback", matches, league, fullCount, quota: perCat(hoQuota), estimated: perCat(() => true), vipHasSales, vipFromKey };
  }
  const estimated = perCat((k) => (k === "vip" && vipFromKey) || fullCount[k] >= ARENA_RULES.soldOutShare * league.length);
  const quota = perCat((k) => {
    if (k === "vip" && vipFromKey) return hoQuota(k);
    const med = median(league.map((m) => m.sold[k] / m.fanclub));
    return estimated[k] ? Math.max(med, hoQuota(k)) : med;
  });
  return { source: "ho", matches, league, fullCount, quota, estimated, vipHasSales, vipFromKey };
}

const DAY = 86_400_000;
/** so weit zurück zählt der Fantrend (16 Wochen = 1 Saison) */
const TREND_DAYS = 112;

/** Relatives Fanclub-Wachstum je Saison aus der Historie (lineare Regression der letzten 112 Tage). */
export function fanTrend(fans: { date: Date; fanclub: number }[], now: Date): number {
  const pts = fans.filter((f) => f.date.getTime() <= now.getTime() && now.getTime() - f.date.getTime() <= TREND_DAYS * DAY && f.fanclub > 0);
  if (pts.length < 2) return 0;
  const xs = pts.map((p) => p.date.getTime() / DAY);
  if (Math.max(...xs) - Math.min(...xs) < 28) return 0;
  const mx = xs.reduce((a, x) => a + x, 0) / xs.length;
  const my = pts.reduce((a, p) => a + p.fanclub, 0) / pts.length;
  let num = 0;
  let den = 0;
  pts.forEach((p, i) => {
    num += (xs[i] - mx) * (p.fanclub - my);
    den += (xs[i] - mx) ** 2;
  });
  const latest = pts.reduce((a, p) => (p.date > a.date ? p : a));
  return den ? ((num / den) * TREND_DAYS) / latest.fanclub : 0;
}

export interface PlanInput {
  add: Seats;
  growthPerSeason: number;
  /** Amortisationszeitraum, Standard 2 */
  seasons: number;
}

export interface PlanResult {
  seatsBefore: Seats;
  seatsAfter: Seats;
  /** Basiseinheit */
  buildCost: number;
  /** je Woche */
  upkeepBefore: number;
  upkeepAfter: number;
  /** volles Haus je Heimspiel */
  maxIncomeBefore: number;
  maxIncomeAfter: number;
  /** Länge = seasons */
  extraPerSeason: number[];
  gain: number;
  worthIt: boolean;
  /** null = nicht binnen 10 Saisons */
  paybackSeasons: number | null;
  /** gain / (seasons × 16), für die Kontoprognose */
  weeklyExtra: number;
}

const MAX_PAYBACK_SEASONS = 10;

/** erwartete Einnahmen eines Liga-Heimspiels bei Fanclub f und Kapazität cap */
function expectedIncome(quota: Seats, f: number, cap: Seats): number {
  return gameIncome(perCat((k) => Math.min(quota[k] * f, cap[k])));
}

/** Mehrertrag in Saison s (1-basiert) durch den Wechsel before → after */
function extraInSeason(a: ArenaSnapshot, att: Attendance, before: Seats, after: Seats, g: number, s: number): number {
  const f = a.fanclub * (1 + g) ** (s - 0.5);
  const R = ARENA_RULES;
  return R.leagueHomeGames * (expectedIncome(att.quota, f, after) - expectedIncome(att.quota, f, before)) - R.weeksPerSeason * (weeklyUpkeep(after) - weeklyUpkeep(before));
}

export function evaluatePlan(a: ArenaSnapshot, att: Attendance, input: PlanInput): PlanResult {
  const seatsBefore = seatsAfterExpansion(a);
  const seatsAfter = addSeats(seatsBefore, input.add);
  const cost = buildCost(input.add);
  const extra = (s: number) => extraInSeason(a, att, seatsBefore, seatsAfter, input.growthPerSeason, s);
  const extraPerSeason = Array.from({ length: input.seasons }, (_, i) => extra(i + 1));
  const gain = extraPerSeason.reduce((x, y) => x + y, 0);
  let paybackSeasons: number | null = null;
  if (cost > 0) {
    let cum = 0;
    for (let s = 1; s <= MAX_PAYBACK_SEASONS && paybackSeasons === null; s++) {
      const e = extra(s);
      if (e > 0 && cum + e >= cost) paybackSeasons = s - 1 + (cost - cum) / e;
      cum += e;
    }
  }
  return {
    seatsBefore,
    seatsAfter,
    buildCost: cost,
    upkeepBefore: weeklyUpkeep(seatsBefore),
    upkeepAfter: weeklyUpkeep(seatsAfter),
    maxIncomeBefore: gameIncome(seatsBefore),
    maxIncomeAfter: gameIncome(seatsAfter),
    extraPerSeason,
    gain,
    worthIt: cost > 0 && gain >= cost,
    paybackSeasons,
    weeklyExtra: gain / (input.seasons * ARENA_RULES.weeksPerSeason),
  };
}

const STEP = 100;

/**
 * Größter lohnender Ausbau: gierig in 100er-Schritten, jeweils der Schritt mit dem größten Grenzwert
 * (Mehrertrag über den Zeitraum minus Baukosten des Schritts); zum Schluss das Paket mit Grundkosten prüfen.
 */
export function recommend(a: ArenaSnapshot, att: Attendance, growthPerSeason: number, seasons: number): { add: Seats; result: PlanResult } | null {
  const base = seatsAfterExpansion(a);
  const add = zeroSeats();
  const gainOver = (before: Seats, after: Seats) => {
    let sum = 0;
    for (let s = 1; s <= seasons; s++) sum += extraInSeason(a, att, before, after, growthPerSeason, s);
    return sum;
  };
  for (let guard = 0; guard < 2000; guard++) {
    const cur = addSeats(base, add);
    let best: Cat | null = null;
    let bestValue = 0;
    for (const k of CATS) {
      const next = { ...cur, [k]: cur[k] + STEP };
      const value = gainOver(cur, next) - STEP * ARENA_RULES.build[k];
      if (value > bestValue) {
        best = k;
        bestValue = value;
      }
    }
    if (!best) break;
    add[best] += STEP;
  }
  if (CATS.every((k) => add[k] === 0)) return null;
  const result = evaluatePlan(a, att, { add, growthPerSeason, seasons });
  return result.worthIt ? { add, result } : null;
}

/** Faustregel (ht-links Arenasizer): erst ab so vielen Fanclub-Mitgliedern ausbauen … */
export const FANCLUB_RULE = 800;
/** … außer das Stadion war mindestens so oft ausverkauft */
export const SOLD_OUT_RULE = 2;

/** Wie oft war das Stadion in den ausgewerteten Liga-Heimspielen in mindestens einer Kategorie ausverkauft? */
export function soldOutGames(att: Attendance): number {
  return att.league.filter((m) => CATS.some((k) => m.full[k])).length;
}
