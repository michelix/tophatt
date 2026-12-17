// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Liga-Check: Stärke aller Teams der eigenen Liga aus ihren letzten Spielberichten, Hochrechnung der
// restlichen Saison und eine Empfehlung (Aufstieg, Klassenerhalt oder Abstieg einplanen), auch mit Blick auf den Pokal.
// Platz 5 und 6 spielen Relegation, Platz 7 und 8 steigen direkt ab (außer in der untersten Liga).

import { type HoData, type HoMatch, type Standing, isOwn, standings, upcomingMatches } from "./hodata";
import { type Prediction, predict, rng } from "./matchplan";
import { hatStatsOf } from "./optimizer";
import type { MatchRating } from "./opponent";
import { RATING_SECTORS, type SectorRatings } from "./rating";

/** Heimvorteil im Mittelfeld (wie in rating.ts) */
const HOME_MIDFIELD = 1.19892;
const LAST_REPORTS = 5;
const SEASONS = 4000;
const DAY_MS = 864e5;
/** Ältere Spielberichte sagen nichts mehr über die heutige Stärke */
const REPORT_MAX_AGE_MS = 120 * DAY_MS;
/** Nach einem Pokalsieg steht die nächste Runde spätestens nach einer Woche im Spielplan */
const CUP_WIN_VALID_MS = 8 * DAY_MS;
/** ab dieser Siegchance lohnt es sich, ein Spiel als Punktespiel zu behandeln */
const WINNABLE = 0.25;

export interface LeagueTeam extends Standing {
  /** mittlere HatStats ohne Heimvorteil, null = keine Spielberichte */
  hatStats: number | null;
  reports: number;
}

export interface LeagueGame {
  date: Date;
  opponent: string;
  home: boolean;
  win: number;
}

export interface Outlook {
  /** Chance auf Platz 1, 1–4, 5–6 (Relegation) und 7–8 (Abstieg) */
  first: number;
  safe: number;
  qualifier: number;
  down: number;
  /** erwartete Punkte am Saisonende */
  points: number;
}

export type Stance = "up" | "safe" | "fight" | "down";

export interface CupStatus {
  level: number;
  /** nächstes Pokalspiel; null = gewonnen, nächste Runde steht noch nicht im Spielplan */
  next: HoMatch | null;
}

export interface LeagueCheck {
  /** stärkstes Team zuerst, Teams ohne Spielberichte am Ende */
  teams: LeagueTeam[];
  /** Platz des eigenen Teams nach Stärke (0 = unbekannt) */
  ownRank: number;
  gamesLeft: number;
  /** null, wenn eigene Spielberichte fehlen, zu wenige Gegner bekannt sind oder die Saison vorbei ist */
  outlook: Outlook | null;
  stance: Stance | null;
  /** eigene Restspiele mit der besten Siegchance, nach Datum */
  chances: LeagueGame[];
  cup: CupStatus | null;
}

/** Mittel der letzten Ligaspiele (im Pokal spielt oft die zweite Elf); ohne Ligaspiele zählen Pokalspiele */
export function teamStrength(all: MatchRating[], teamId: number, now: Date): { ratings: SectorRatings; reports: number } | null {
  const own = all.filter((m) => m.teamId === teamId && now.getTime() - m.date.getTime() < REPORT_MAX_AGE_MS);
  const league = own.filter((m) => m.type === 1 || m.type === 2);
  const used = (league.length ? league : own.filter((m) => m.type === 3)).slice(0, LAST_REPORTS);
  if (!used.length) return null;
  const ratings = {} as SectorRatings;
  for (const k of RATING_SECTORS) {
    const value = (m: MatchRating) => (k === "midfield" && m.home ? m.ratings[k] / HOME_MIDFIELD : m.ratings[k]);
    ratings[k] = used.reduce((a, m) => a + value(m), 0) / used.length;
  }
  return { ratings, reports: used.length };
}

const atHome = (r: SectorRatings): SectorRatings => ({ ...r, midfield: r.midfield * HOME_MIDFIELD });
const side = (ratings: SectorRatings) => ({ ratings, tactic: 0, level: null });

/** Noch im Pokal: ein Pokalspiel steht an, oder das letzte wurde gerade gewonnen */
export function cupStatus(d: HoData, now: Date): CupStatus | null {
  const next = upcomingMatches(d, now).find((m) => m.type === 3);
  if (next) return { level: next.cupLevel ?? 0, next };
  const last = d.matches.filter((m) => m.type === 3 && m.finished && isOwn(m, d.teamId)).sort((a, b) => b.date.getTime() - a.date.getTime())[0];
  if (!last || now.getTime() - last.date.getTime() > CUP_WIN_VALID_MS) return null;
  const diff = (last.homeGoals - last.awayGoals) * (last.homeId === d.teamId ? 1 : -1);
  return diff > 0 ? { level: last.cupLevel ?? 0, next: null } : null;
}

export function stanceFor(o: Outlook): Stance {
  if (o.first >= 0.4) return "up";
  if (o.safe >= 0.8) return "safe";
  return o.down <= 0.8 ? "fight" : "down";
}

export function leagueCheck(d: HoData, now = new Date()): LeagueCheck | null {
  const table = standings(d);
  if (!d.currentLeague || !table.some((t) => t.teamId === d.teamId)) return null;
  const lg = d.currentLeague;
  const strength = new Map(table.map((t) => [t.teamId, teamStrength(d.matchRatings, t.teamId, now)]));
  const teams: LeagueTeam[] = table
    .map((t) => {
      const s = strength.get(t.teamId);
      return { ...t, hatStats: s ? hatStatsOf(s.ratings) : null, reports: s?.reports ?? 0 };
    })
    .sort((a, b) => (b.hatStats ?? -1) - (a.hatStats ?? -1) || a.position - b.position);
  const own = strength.get(d.teamId);
  const open = d.fixtures.filter((f) => f.leagueId === lg.id && f.season === lg.season && (f.homeGoals < 0 || f.awayGoals < 0));
  const known = [...strength.values()].filter((s) => s !== null);
  const result: LeagueCheck = {
    teams,
    ownRank: own ? teams.findIndex((t) => t.teamId === d.teamId) + 1 : 0,
    gamesLeft: open.filter((f) => isOwn(f, d.teamId)).length,
    outlook: null,
    stance: null,
    chances: [],
    cup: cupStatus(d, now),
  };
  if (!own || !open.length || known.length * 2 <= table.length) return result;

  // Teams ohne Spielberichte zählen als Ligadurchschnitt
  const average = {} as SectorRatings;
  for (const k of RATING_SECTORS) average[k] = known.reduce((a, s) => a + s.ratings[k], 0) / known.length;
  const ratingsOf = (id: number) => strength.get(id)?.ratings ?? average;
  const index = new Map(table.map((t, i) => [t.teamId, i]));
  const games = open.map((f) => ({ f, h: index.get(f.homeId)!, a: index.get(f.awayId)!, p: predict(side(atHome(ratingsOf(f.homeId))), side(ratingsOf(f.awayId)), 1500) }));

  result.chances = games
    .filter((g) => isOwn(g.f, d.teamId))
    .map(({ f, p }) => {
      const home = f.homeId === d.teamId;
      return { date: f.date, opponent: home ? f.awayName : f.homeName, home, win: home ? p.win : p.loss };
    })
    .filter((g) => g.win >= WINNABLE)
    .sort((a, b) => b.win - a.win)
    .slice(0, 3)
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  result.outlook = simulate(table, games, index.get(d.teamId)!);
  result.stance = stanceFor(result.outlook);
  return result;
}

/** Restsaison oft durchspielen: je Spiel 10 Angriffe, Tore nach der Spielvorhersage, Tabelle nach Punkten, Differenz, Toren */
function simulate(table: Standing[], games: { h: number; a: number; p: Prediction }[], me: number): Outlook {
  const r = rng(11);
  const out: Outlook = { first: 0, safe: 0, qualifier: 0, down: 0, points: 0 };
  // ein Wert je Team für die Reihenfolge: Punkte vor Tordifferenz vor Toren
  const start = table.map((t) => t.points * 1e6 + (t.goalsFor - t.goalsAgainst) * 1e3 + t.goalsFor);
  for (let i = 0; i < SEASONS; i++) {
    const score = [...start];
    for (const { h, a, p } of games) {
      let x = 0;
      let y = 0;
      for (let k = 0; k < 10; k++) {
        const z = r() * 10;
        if (z < p.goalsFor) x++;
        else if (z < p.goalsFor + p.goalsAgainst) y++;
      }
      score[h] += (x > y ? 3e6 : x === y ? 1e6 : 0) + (x - y) * 1e3 + x;
      score[a] += (y > x ? 3e6 : x === y ? 1e6 : 0) + (y - x) * 1e3 + y;
    }
    const place = score.filter((s, j) => s > score[me] || (s === score[me] && j < me)).length + 1;
    if (place === 1) out.first++;
    if (place <= 4) out.safe++;
    else if (place <= 6) out.qualifier++;
    else out.down++;
    out.points += Math.round(score[me] / 1e6);
  }
  for (const k of Object.keys(out) as (keyof Outlook)[]) out[k] /= SEASONS;
  return out;
}

export const STANCE_TITLE: Record<Stance, string> = {
  up: "Aufstieg angreifen",
  safe: "Die Klasse ist so gut wie sicher",
  fight: "Um den Klassenerhalt kämpfen",
  down: "Abstieg einplanen, Training und Finanzen gehen vor",
};

/** Goldene Ananas: Pokal für alle, die in den Herausforderer-Pokalen ausgeschieden sind, ohne Preisgeld */
export const GOLDEN_PINEAPPLE = 3;

/** Was zur Empfehlung zu tun ist, wichtigster Punkt zuerst */
export function leagueAdvice(stance: Stance, cup: CupStatus | null): string[] {
  const out: string[] = [];
  if (stance === "up") out.push("Stelle in den engen Spielen die stärkste Elf auf. Der Meister steigt direkt oder über die Relegation auf.");
  if (stance === "safe") out.push("Du kannst das Training vorziehen und junge Spieler einsetzen. Die stärkste Elf brauchst du nur in engen Spielen.");
  if (stance === "fight") {
    out.push("Stelle in den Spielen mit guter Siegchance die stärkste Elf auf. Platz 6 reicht schon für die Relegation.");
    out.push("Ist ein Gegner klar stärker, zählt das Training mehr als das Ergebnis.");
  }
  if (stance === "down") {
    out.push("Trainiere junge Spieler und kaufe niemanden nur für den Klassenerhalt.");
    out.push("Verliere trotzdem nicht absichtlich: Ein Abstieg kostet Fans und Einnahmen, und die neue Liga kann auch stark sein.");
  }
  if (cup) {
    if (stance === "down") out.push("Der Pokal ist jetzt dein bestes Ziel: Spiele dort auf Sieg und nimm das Training mit.");
    else out.push("Im Pokal auf Sieg und Training aufstellen, aber ohne „Spiel des Jahres“: Das drückt die Stimmung für die Liga.");
    if (cup.level === GOLDEN_PINEAPPLE) out.push(stance === "down" ? "Die Goldene Ananas bringt kein Preisgeld, aber einen Titel." : "Die Goldene Ananas bringt kein Preisgeld, im Zweifel geht die Liga vor.");
  }
  return out;
}
