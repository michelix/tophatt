// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Trophäenschrank für den Spielmodus. Jede Trophäe ist eine Zählung aus vorhandenen Daten;
// fehlt die Quelle, ist die Zahl null (unbekannt) und nicht 0. Es zählt nur, was seit der
// Vereinsübernahme geschah: Spiele davor hat ein anderer Manager (oder der Computer) bestritten.

import { SKILL_DE, type WeekSnapshot, skillChanges } from "./history";
import type { HoData, HoMatch } from "./hodata";
import { parseSections } from "./hrf";
import { isGoal } from "./matchlog";
import type { Hrf, Player } from "./model";

export type TrophyKey = "hattrick" | "serie" | "kantersieg" | "derby" | "pokal" | "weisseweste" | "ausverkauft" | "tabelle" | "training" | "eigen";

export interface Trophy {
  key: TrophyKey;
  title: string;
  /** wofür es sie gibt */
  how: string;
  /** wie oft geholt; null = dafür fehlen Daten */
  count: number | null;
  /** das letzte Mal, leer ohne Erfolg */
  detail: string;
}

export interface TrophyInput {
  ho: HoData | null;
  /** Namen bekannter Spieler */
  names: Map<number, string>;
  /** Gegner der ausverkauften Heimspiele, neueste zuerst; null ohne Stadiondaten */
  soldOut: string[] | null;
  /** Wochen aus dem Verlauf, älteste zuerst */
  weeks: WeekSnapshot[];
  /** Spieler aus der eigenen Jugend (youthPlayers), neueste zuerst; null = unbekannt */
  homegrown: string[] | null;
  /** Vereinsübernahme (takeover); Spiele und Wochen davor zählen nicht. Fehlt sie, zählt alles. */
  since?: Date | null;
}

/** Wann der Manager den Verein übernommen hat ([basics] activationDate), null wenn unbekannt */
export function takeover(hrf: Hrf): Date | null {
  const raw = parseSections(hrf.raw).find((s) => s.name.toLowerCase() === "basics")?.props.get("activationdate");
  if (!raw) return null;
  const d = new Date(raw.replace(" ", "T"));
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Spieler aus der eigenen Jugend, neueste zuerst. Hattrick führt auch die Mannschaft, mit der ein Verein
 * startet, als Eigengewächse; sie kam aber genau zur Gründung und zählt hier nicht.
 */
export function youthPlayers(hrf: Hrf): string[] | null {
  const sections = new Map(parseSections(hrf.raw).map((s) => [s.name.toLowerCase(), s.props]));
  const founded = sections.get("basics")?.get("activationdate");
  if (!founded) return null;
  const arrival = (p: Player) => sections.get(`player${p.id}`)?.get("arrivaldate") ?? "";
  return hrf.players
    .filter((p) => p.homegrown && arrival(p) > founded)
    .sort((a, z) => arrival(z).localeCompare(arrival(a)))
    .map((p) => p.name);
}

const COMPETITIVE = [1, 2, 3];
const SERIES = 3;
const BIG_WIN = 4;

export function trophies(i: TrophyInput): Trophy[] {
  const { ho } = i;
  const since = i.since?.getTime() ?? -Infinity;
  const weeks = i.weeks.filter((w) => !w.hrfDate || new Date(w.hrfDate.replace(" ", "T")).getTime() >= since);
  const games = (ho?.matches ?? [])
    .filter((m) => m.finished && m.date.getTime() >= since && COMPETITIVE.includes(m.type) && (m.homeId === ho!.teamId || m.awayId === ho!.teamId) && m.homeGoals >= 0 && m.awayGoals >= 0)
    .sort((a, z) => z.date.getTime() - a.date.getTime())
    .map((m) => {
      const home = m.homeId === ho!.teamId;
      return { m, us: home ? m.homeGoals : m.awayGoals, them: home ? m.awayGoals : m.homeGoals };
    });
  const foe = (m: HoMatch) => (m.homeId === ho!.teamId ? m.awayName : m.homeName);
  const wins = games.filter((g) => g.us > g.them);
  const fromGames = (list: typeof games): Pick<Trophy, "count" | "detail"> => (ho ? { count: list.length, detail: list[0] ? `${list[0].us}:${list[0].them} gegen ${foe(list[0].m)}` : "" } : { count: null, detail: "" });

  let best = 0;
  let run = 0;
  for (const g of games) best = Math.max(best, (run = g.us > g.them ? run + 1 : 0));

  let hattricks: { m: HoMatch; player: number }[] | null = null;
  if (ho?.matchEvents) {
    const byMatch = new Map(games.map((g) => [g.m.id, g.m]));
    const goals = new Map<string, { m: HoMatch; player: number; n: number }>();
    for (const e of ho.matchEvents) {
      const m = byMatch.get(e.matchId);
      if (!m || e.teamId !== ho.teamId || !isGoal(e.eventId)) continue;
      const key = `${e.matchId}|${e.playerId}`;
      const g = goals.get(key) ?? { m, player: e.playerId, n: 0 };
      g.n++;
      goals.set(key, g);
    }
    hattricks = [...goals.values()].filter((g) => g.n >= 3).sort((a, z) => z.m.date.getTime() - a.m.date.getTime());
  }
  const hat = hattricks?.[0];

  const ups = weeks.slice(1).flatMap((w, k) => skillChanges(weeks[k], w).filter((u) => u.to > u.from && u.skill !== "stamina"));
  const lastUp = ups[ups.length - 1];

  return [
    { key: "hattrick", title: "Hattrick", how: "Drei Tore eines Spielers in einem Pflichtspiel", count: hattricks ? hattricks.length : null, detail: hat ? [i.names.get(hat.player), `gegen ${foe(hat.m)}`].filter(Boolean).join(" ") : "" },
    { key: "serie", title: "Siegesserie", how: "Drei Pflichtspiele in Folge gewinnen", count: ho ? (best >= SERIES ? best : 0) : null, detail: best >= SERIES ? `${best} Siege in Folge` : "" },
    { key: "kantersieg", title: "Kantersieg", how: "Pflichtspiel mit vier Toren Vorsprung gewinnen", ...fromGames(wins.filter((g) => g.us - g.them >= BIG_WIN)) },
    { key: "derby", title: "Derbysieg", how: "Ein Derby gewinnen", ...fromGames(wins.filter((g) => g.m.derby)) },
    { key: "pokal", title: "Pokalabend", how: "Ein Pokalspiel gewinnen", ...fromGames(wins.filter((g) => g.m.type === 3)) },
    { key: "weisseweste", title: "Weiße Weste", how: "Pflichtspiel ohne Gegentor", ...fromGames(games.filter((g) => g.them === 0)) },
    { key: "ausverkauft", title: "Ausverkauft", how: "Heimspiel ohne freien Platz", count: i.soldOut ? i.soldOut.length : null, detail: i.soldOut?.[0] ? `gegen ${i.soldOut[0]}` : "" },
    { key: "tabelle", title: "Tabellenführer", how: "Eine Woche auf Platz 1 stehen", count: weeks.length ? weeks.filter((w) => w.team.leaguePosition === 1).length : null, detail: "" },
    { key: "training", title: "Trainingserfolg", how: "Ein Spieler steigt eine Stufe auf", count: weeks.length > 1 ? ups.length : null, detail: lastUp ? `${lastUp.name}: ${SKILL_DE[lastUp.skill]}` : "" },
    { key: "eigen", title: "Eigengewächs", how: "Ein Spieler aus der eigenen Jugend im Kader", count: i.homegrown ? i.homegrown.length : null, detail: i.homegrown?.[0] ?? "" },
  ];
}
