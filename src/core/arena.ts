// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Stadion-Rechner: Lohnt sich ein Ausbau? Liest das Stadion aus der HRF, wertet die Auslastung der
// Heimspiele aus HO aus und bewertet Baupläne nach Amortisation. Hattrick-Werte wie in HO
// (tool/arenasizer), Geld in der Hattrick-Basiseinheit; Anzeige teilt durch CurrencyRate (EUR: 10).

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
