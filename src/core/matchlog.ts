// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Letzte Spiele eines Spielers aus HOs Spielberichten: Sterne, Minuten, Tore, Vorlagen, Paraden, Karten.
// Hattrick nennt keine Vorlagen im eigentlichen Sinn: Bei manchen Toren (Ecke, Flanke, Pass nach Sololauf)
// steht ein Mitspieler als zweiter Spieler im Ereignis, nur diese zählen hier als Vorlage.

import type { HoData, HoMatch, MatchEventRow, PlayerMatchRow } from "./hodata";

export interface MatchLogEntry {
  matchId: number;
  matchType: number;
  date: Date | null;
  opponent: string;
  home: boolean;
  goalsFor: number;
  goalsAgainst: number;
  /** Position (100–113): beim Anpfiff, sonst am Spielende */
  position: number;
  keeper: boolean;
  /** Sterne (höchster Wert), null = keine Bewertung */
  rating: number | null;
  ratingEnd: number | null;
  minutes: number;
  subIn: number | null;
  subOut: number | null;
  /** Minuten der Tore und Vorlagen */
  goals: number[];
  assists: number[];
  /** Torwart: Schüsse gehalten; Feldspieler: Chancen des Gegners abgewehrt */
  saves: number;
  conceded: number;
  missed: number;
  yellow: number;
  red: boolean;
  /** Minute der Verletzung, null = keine */
  injury: number | null;
  best: boolean;
  worst: boolean;
}

export interface MatchLogSummary {
  games: number;
  avgRating: number | null;
  goals: number;
  assists: number;
  saves: number;
  conceded: number;
  keeperGames: number;
  yellow: number;
  red: number;
  best: number;
}

export const isGoal = (id: number) => id >= 100 && id < 200 && id !== 125;
const isMiss = (id: number) => id >= 200 && id < 300;
/** Wechsel (auch nach Verletzung, 424): playerId geht, objectId kommt */
const isSub = (id: number) => (id >= 350 && id <= 352) || id === 424;
const isYellow = (id: number) => id === 510 || id === 511;
const isRed = (id: number) => id >= 512 && id <= 514;
const isInjury = (id: number) => id >= 90 && id <= 96;
/** Verletzung, nach der der Spieler den Platz verlässt */
const leavesInjured = (id: number) => id === 91 || id === 92 || id === 93 || id === 95 || id === 96;

/** Die letzten Spiele des Spielers mit Einsatz, neueste zuerst; null = Daten fehlen (alter Sync oder keine HO-Daten) */
export function playerMatchLog(ho: HoData | null, playerId: number, count = 5): MatchLogEntry[] | null {
  if (!ho?.playerMatches || !ho.matchEvents) return null;
  const rowsBy = new Map<number, PlayerMatchRow[]>();
  for (const r of ho.playerMatches) {
    if (r.playerId !== playerId) continue;
    const list = rowsBy.get(r.matchId) ?? [];
    list.push(r);
    rowsBy.set(r.matchId, list);
  }
  if (!rowsBy.size) return [];
  const matchBy = new Map<number, HoMatch>(ho.matches.map((m) => [m.id, m]));
  const eventsBy = new Map<number, MatchEventRow[]>();
  for (const e of ho.matchEvents) {
    if (!rowsBy.has(e.matchId)) continue;
    const list = eventsBy.get(e.matchId) ?? [];
    list.push(e);
    eventsBy.set(e.matchId, list);
  }
  const keeperOf = new Map<number, number>();
  const ownIn = new Map<number, Set<number>>();
  const withStart = new Set<number>();
  for (const r of ho.playerMatches) {
    if (!rowsBy.has(r.matchId)) continue;
    if (r.startPosition === 100 || (r.roleId === 100 && !keeperOf.has(r.matchId))) keeperOf.set(r.matchId, r.playerId);
    if (r.startPosition >= 100) withStart.add(r.matchId);
    const set = ownIn.get(r.matchId) ?? new Set<number>();
    set.add(r.playerId);
    ownIn.set(r.matchId, set);
  }

  const out: MatchLogEntry[] = [];
  for (const [matchId, rows] of rowsBy) {
    const m = matchBy.get(matchId);
    const events = eventsBy.get(matchId) ?? [];
    const field = rows.find((r) => r.roleId >= 100 && r.roleId <= 113);
    const replaced = rows.find((r) => r.roleId >= 19 && r.roleId <= 21);
    // ältere HO-Daten ohne Startposition: wer nicht eingewechselt wurde, stand von Anfang an auf dem Platz
    const cameIn = events.some((x) => isSub(x.eventId) && x.teamId === ho.teamId && x.objectId === playerId && x.playerId !== playerId);
    const started = withStart.has(matchId) ? rows.some((r) => r.startPosition >= 100 && r.startPosition <= 113) : !cameIn;
    const position = rows.find((r) => r.startPosition >= 100 && r.startPosition <= 113)?.startPosition ?? field?.roleId ?? replaced?.startPosition ?? 0;
    const rated = rows.filter((r) => r.rating >= 0);
    const rating = rated.length ? Math.max(...rated.map((r) => r.rating)) : null;
    const ratedEnd = rows.filter((r) => r.ratingEnd >= 0);
    const ratingEnd = ratedEnd.length ? Math.max(...ratedEnd.map((r) => r.ratingEnd)) : null;
    const teamId = ho.teamId;
    const mates = ownIn.get(matchId) ?? new Set<number>();
    const keeper = keeperOf.get(matchId) === playerId || position === 100;

    const e: MatchLogEntry = {
      matchId,
      matchType: m?.type ?? rows[0].matchType,
      date: m?.date ?? null,
      opponent: m ? (m.homeId === teamId ? m.awayName : m.homeName) : "",
      home: m ? m.homeId === teamId : true,
      goalsFor: m ? (m.homeId === teamId ? m.homeGoals : m.awayGoals) : -1,
      goalsAgainst: m ? (m.homeId === teamId ? m.awayGoals : m.homeGoals) : -1,
      position,
      keeper,
      rating,
      ratingEnd,
      minutes: 0,
      subIn: null,
      subOut: null,
      goals: [],
      assists: [],
      saves: 0,
      conceded: 0,
      missed: 0,
      yellow: 0,
      red: false,
      injury: null,
      best: false,
      worst: false,
    };
    let leftAt: number | null = null;
    for (const ev of events) {
      const id = ev.eventId;
      const own = ev.teamId === teamId;
      if (isSub(id) && ev.playerId !== ev.objectId) {
        if (own && ev.objectId === playerId && !started) e.subIn = ev.minute;
        if (own && ev.playerId === playerId) e.subOut = ev.minute;
      } else if (isGoal(id)) {
        if (own && ev.playerId === playerId) e.goals.push(ev.minute);
        else if (own && ev.objectId === playerId && mates.has(ev.playerId)) e.assists.push(ev.minute);
        else if (!own && ev.objectId === playerId && keeper) e.conceded++;
      } else if (isMiss(id)) {
        if (own && ev.playerId === playerId) e.missed++;
        else if (!own && ev.objectId === playerId) e.saves++;
      } else if (own && ev.playerId === playerId) {
        if (isYellow(id)) e.yellow++;
        else if (isRed(id)) {
          e.red = true;
          leftAt ??= ev.minute;
        } else if (isInjury(id)) {
          e.injury ??= ev.minute;
          if (leavesInjured(id)) leftAt ??= ev.minute;
        } else if (id === 41) e.best = true;
        else if (id === 42) e.worst = true;
      }
    }
    const end = events.some((x) => x.minute > 95) ? 120 : 90;
    const from = started ? 0 : (e.subIn ?? 0);
    const to = e.subOut ?? leftAt ?? end;
    e.minutes = !started && e.subIn === null ? 0 : Math.max(0, Math.min(end, to) - from);
    out.push(e);
  }
  return out
    .filter((e) => e.minutes > 0 || e.rating !== null)
    .sort((a, z) => (z.date?.getTime() ?? z.matchId) - (a.date?.getTime() ?? a.matchId))
    .slice(0, count);
}

export function summarizeMatchLog(log: MatchLogEntry[]): MatchLogSummary {
  const rated = log.filter((e) => e.rating !== null);
  return {
    games: log.length,
    avgRating: rated.length ? rated.reduce((s, e) => s + (e.rating ?? 0), 0) / rated.length : null,
    goals: log.reduce((s, e) => s + e.goals.length, 0),
    assists: log.reduce((s, e) => s + e.assists.length, 0),
    saves: log.reduce((s, e) => s + (e.keeper ? e.saves : 0), 0),
    conceded: log.reduce((s, e) => s + e.conceded, 0),
    keeperGames: log.filter((e) => e.keeper).length,
    yellow: log.reduce((s, e) => s + e.yellow, 0),
    red: log.filter((e) => e.red).length,
    best: log.filter((e) => e.best).length,
  };
}
