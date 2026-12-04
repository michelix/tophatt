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

export function analyzeAttendance(ho: HoArenaData | null, now: ArenaSnapshot): Attendance {
  const sortCap = [...(ho?.capacity ?? [])].sort((a, z) => a.date.getTime() - z.date.getTime());
  const sortFans = [...(ho?.fans ?? [])].sort((a, z) => a.date.getTime() - z.date.getTime());
  const matches: MatchUse[] = (ho?.matches ?? [])
    .filter((m) => !m.neutral)
    .map((m) => {
      const capacity = lastUpTo(sortCap, m.date)?.seats ?? now.seats;
      const fanclub = m.fanclub > 0 ? m.fanclub : (lastUpTo(sortFans, m.date)?.fanclub ?? now.fanclub);
      return { id: m.id, date: m.date, type: m.type, opponent: m.opponent, sold: m.sold, capacity, fanclub, full: perCat((k) => capacity[k] > 0 && m.sold[k] >= capacity[k]) };
    })
    .sort((a, z) => z.date.getTime() - a.date.getTime());
  const league = matches.filter((m) => m.type === 1 && m.fanclub > 0).slice(0, LEAGUE_GAMES_ANALYZED);
  const fullCount = perCat((k) => league.filter((m) => m.full[k]).length);
  const vipHasSales = league.some((m) => m.sold.vip > 0);
  const hoQuota = (k: Cat) => (k === "vip" && !vipHasSales ? 0 : ARENA_RULES.fansPerMember.normal * ARENA_RULES.hoShare[k]);
  if (!league.length) {
    return { source: "fallback", matches, league, fullCount, quota: perCat(hoQuota), estimated: perCat(() => true), vipHasSales };
  }
  const estimated = perCat((k) => (k !== "vip" || vipHasSales) && fullCount[k] >= ARENA_RULES.soldOutShare * league.length);
  const quota = perCat((k) => {
    if (k === "vip" && !vipHasSales) return 0;
    const med = median(league.map((m) => m.sold[k] / m.fanclub));
    return estimated[k] ? Math.max(med, hoQuota(k)) : med;
  });
  return { source: "ho", matches, league, fullCount, quota, estimated, vipHasSales };
}
