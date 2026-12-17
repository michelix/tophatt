// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
import { describe, expect, it } from "vitest";
import { cupStatus, leagueAdvice, leagueCheck, stanceFor, STANCE_TITLE, teamStrength, type Stance } from "../src/core/leaguecheck";
import { parseHoData } from "../src/core/hodata";
import DATA from "../src/i18n/translations.json";
import { createTranslator, type Table } from "../src/ui/i18n-core";

const NOW = new Date("2026-12-17T06:00:00");
const ME = 1;
const pad = (x: number) => String(x).padStart(2, "0");

interface Options {
  /** Hattrick-Bewertung je Team (Index 0 = eigenes Team); 0 = keine Spielberichte */
  levels?: number[];
  cup?: Record<string, unknown>[];
  over?: boolean;
}
/** Liga mit 8 Teams: 7 Runden gespielt (alle 1:1), Rückrunde offen */
function league({ levels = [20, 20, 20, 20, 20, 20, 20, 20], cup = [], over = false }: Options = {}) {
  const ids = [1, 2, 3, 4, 5, 6, 7, 8];
  const fixtures: Record<string, unknown>[] = [];
  const matchRatings: Record<string, unknown>[] = [];
  const ring = [...ids];
  for (let round = 1; round <= 14; round++) {
    const played = over || round <= 7;
    for (let i = 0; i < 4; i++) {
      // Heimrecht abwechselnd, in der Rückrunde getauscht
      const [h, a] = (round + i + (round > 7 ? 1 : 0)) % 2 ? [ring[i], ring[7 - i]] : [ring[7 - i], ring[i]];
      const matchid = round * 10 + i;
      const datum = round <= 7 ? `2026-12-${pad(round + 5)} 18:15:00` : `2027-01-${pad(round)} 18:15:00`;
      fixtures.push({ ligaid: 9, saison: 96, heimid: h, heimname: `T${h}`, gastid: a, gastname: `T${a}`, datum, spieltag: round, matchid, heimtore: played ? 1 : -1, gasttore: played ? 1 : -1 });
      if (round > 7) continue;
      const r: Record<string, unknown> = { matchid, matchtyp: 1, spieldatum: datum, heimid: h, heimname: `T${h}`, gastid: a, gastname: `T${a}`, heimtore: 1, gasttore: 1 };
      for (const [s, id] of [["heim", h], ["gast", a]] as const)
        for (const k of ["midfield", "leftdef", "middef", "rightdef", "leftatt", "midatt", "rightatt"]) r[s + k] = levels[id - 1];
      matchRatings.push(r);
    }
    ring.splice(1, 0, ring.pop()!);
  }
  return parseHoData(JSON.stringify({ basics: [{ teamid: ME, saison: 96 }], leagues: [{ ligaid: 9, saison: 96, liganame: "VII.1" }], fixtures, matchRatings, matches: cup }));
}
const cupGame = (date: string, goals: [number, number] | null, level = 3) => ({
  matchid: 900, matchtyp: 3, matchdate: date, heimid: 50, heimname: "Gegner", gastid: ME, gastname: "T1",
  heimtore: goals ? goals[0] : -1, gasttore: goals ? goals[1] : -1, status: goals ? 1 : 2, cuplevel: level,
});

describe("leagueCheck", () => {
  it("klar schwächstes Team: Abstieg einplanen", () => {
    const c = leagueCheck(league({ levels: [8, 30, 30, 30, 30, 30, 30, 30] }), NOW)!;
    expect(c.ownRank).toBe(8);
    expect(c.gamesLeft).toBe(7);
    expect(c.stance).toBe("down");
    expect(c.chances).toEqual([]);
  });
  it("klar stärkstes Team: Aufstieg", () => {
    const c = leagueCheck(league({ levels: [40, 15, 15, 15, 15, 15, 15, 15] }), NOW)!;
    expect(c.ownRank).toBe(1);
    expect(c.stance).toBe("up");
    expect(c.chances).toHaveLength(3);
  });
  it("gleich starke Teams: Klassenerhalt offen, Chancen ergeben zusammen 1", () => {
    const c = leagueCheck(league(), NOW)!;
    const o = c.outlook!;
    expect(c.stance).toBe("fight");
    expect(o.safe + o.qualifier + o.down).toBeCloseTo(1);
    expect(o.safe).toBeGreaterThan(0.35);
    expect(o.safe).toBeLessThan(0.65);
  });
  it("ohne eigene Spielberichte oder mit zu wenig bekannten Gegnern keine Empfehlung", () => {
    expect(leagueCheck(league({ levels: [0, 20, 20, 20, 20, 20, 20, 20] }), NOW)!.stance).toBeNull();
    const c = leagueCheck(league({ levels: [20, 20, 20, 20, 0, 0, 0, 0] }), NOW)!;
    expect(c.stance).toBeNull();
    expect(c.teams.filter((t) => t.hatStats === null)).toHaveLength(4);
  });
  it("nach dem letzten Spieltag keine Empfehlung", () => {
    const c = leagueCheck(league({ over: true }), NOW)!;
    expect(c.gamesLeft).toBe(0);
    expect(c.stance).toBeNull();
  });
  it("rechnet den Heimvorteil im Mittelfeld heraus", () => {
    const d = league();
    const m = d.matchRatings.filter((x) => x.teamId === ME && x.home)[0];
    expect(teamStrength([m], ME, NOW)!.ratings.midfield).toBeCloseTo(m.ratings.midfield / 1.19892);
  });
});

describe("cupStatus", () => {
  it("erkennt das nächste Pokalspiel samt Stufe", () => {
    expect(cupStatus(league({ cup: [cupGame("2026-12-22 18:45:00", null)] }), NOW)).toMatchObject({ level: 3, next: { homeName: "Gegner" } });
  });
  it("gewonnen ohne neuen Termin: weiter dabei, verloren: ausgeschieden", () => {
    expect(cupStatus(league({ cup: [cupGame("2026-12-15 18:45:00", [0, 4])] }), NOW)).toEqual({ level: 3, next: null });
    expect(cupStatus(league({ cup: [cupGame("2026-12-15 18:45:00", [4, 0])] }), NOW)).toBeNull();
    expect(cupStatus(league({ cup: [cupGame("2026-11-10 18:45:00", [0, 4])] }), NOW)).toBeNull();
  });
});

describe("Empfehlung", () => {
  it("Grenzen", () => {
    const o = { first: 0, safe: 0, qualifier: 0, down: 0, points: 0 };
    expect(stanceFor({ ...o, first: 0.4, safe: 1 })).toBe("up");
    expect(stanceFor({ ...o, safe: 0.8, down: 0.1 })).toBe("safe");
    expect(stanceFor({ ...o, qualifier: 0.2, down: 0.8 })).toBe("fight");
    expect(stanceFor({ ...o, qualifier: 0.1, down: 0.9 })).toBe("down");
  });
  it("berücksichtigt den Pokal und ist in alle Sprachen übersetzt", () => {
    const table = (DATA as { strings: Table }).strings;
    for (const s of Object.keys(STANCE_TITLE) as Stance[]) {
      const withCup = leagueAdvice(s, { level: 3, next: null });
      expect(withCup.length).toBe(leagueAdvice(s, null).length + 2);
      for (const text of [STANCE_TITLE[s], ...withCup]) {
        expect(table[text], text).toHaveLength(4);
        for (let i = 0; i < 4; i++) expect(createTranslator(table, i)(text)).toBe(table[text][i]);
      }
    }
  });
});
