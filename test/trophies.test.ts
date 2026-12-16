// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseHoData } from "../src/core/hodata";
import { parseHrf } from "../src/core/hrf";
import { takeover, trophies, type TrophyInput, youthPlayers } from "../src/core/trophies";

const OWN = 10;
const OPP = 20;
let id = 0;
const match = (hg: number, ag: number, extra: Record<string, unknown> = {}) => {
  id++;
  return { matchid: id, matchtyp: 1, matchdate: `2026-10-${String(id).padStart(2, "0")} 18:00:00`, heimid: OWN, heimname: "Wir", gastid: OPP, gastname: "Die", heimtore: hg, gasttore: ag, status: 1, ...extra };
};
const goal = (matchid: number, teamid: number, spielerid: number, i: number) => ({ matchid, event_index: i, minute: 10 + i, match_event_id: 121, teamid, spielerid, gehilfeid: 0 });
const input = (matches: unknown[], extra: Record<string, unknown> = {}, rest: Partial<TrophyInput> = {}): TrophyInput => {
  id = 0;
  return { ho: parseHoData(JSON.stringify({ format: 1, basics: [{ teamid: OWN }], matches, ...extra })), names: new Map([[1, "Max Muster"]]), soldOut: null, weeks: [], homegrown: [], ...rest };
};
const get = (i: TrophyInput, key: string) => trophies(i).find((t) => t.key === key)!;

describe("Trophäen", () => {
  it("Siege aus Pflichtspielen, auch auswärts", () => {
    const i = input([match(1, 0), match(0, 5, { heimid: OPP, heimname: "Die", gastid: OWN, gastname: "Wir" }), match(2, 1, { matchtyp: 3, isderby: true }), match(0, 1), match(9, 0, { matchtyp: 4 })]);
    expect(get(i, "serie").count).toBe(3);
    expect(get(i, "kantersieg")).toMatchObject({ count: 1, detail: "5:0 gegen Die" });
    expect(get(i, "weisseweste").count).toBe(2);
    expect(get(i, "pokal").count).toBe(1);
    expect(get(i, "derby").count).toBe(1);
  });
  it("Serien unter drei Siegen, Remis und Spiele ohne Ergebnis zählen nicht", () => {
    const i = input([match(1, 0), match(1, 0), match(1, 1), match(1, 0), match(-1, -1), match(3, 0, { status: 0 })]);
    expect(get(i, "serie").count).toBe(0);
    expect(get(i, "weisseweste").count).toBe(3);
  });
  it("Hattrick nur mit drei eigenen Toren eines Spielers in einem Spiel", () => {
    const ev = [0, 1, 2].map((k) => goal(1, OWN, 1, k));
    expect(get(input([match(3, 0)], { matchEvents: ev }), "hattrick")).toMatchObject({ count: 1, detail: "Max Muster gegen Die" });
    expect(get(input([match(3, 0)], { matchEvents: ev.map((e) => ({ ...e, teamid: OPP })) }), "hattrick").count).toBe(0);
    expect(get(input([match(2, 0), match(1, 0)], { matchEvents: [ev[0], ev[1], { ...ev[2], matchid: 2 }] }), "hattrick").count).toBe(0);
  });
  it("nennt ehemalige Spieler ohne Namen nicht undefined", () => {
    const ev = [0, 1, 2].map((k) => goal(1, OWN, 77, k));
    expect(get(input([match(3, 0)], { matchEvents: ev }), "hattrick").detail).toBe("gegen Die");
  });
  it("fehlende Daten sind unbekannt, nicht 0", () => {
    const none = trophies({ ho: null, names: new Map(), soldOut: null, weeks: [], homegrown: ["Anna Beispiel"] });
    expect(none.filter((t) => t.count === null).map((t) => t.key).sort()).toEqual(["ausverkauft", "derby", "hattrick", "kantersieg", "pokal", "serie", "tabelle", "training", "weisseweste"]);
    expect(none.find((t) => t.key === "eigen")).toMatchObject({ count: 1, detail: "Anna Beispiel" });
    expect(get(input([match(1, 0)]), "hattrick").count).toBeNull();
  });
  it("Tabellenführung und Trainingserfolge aus dem Verlauf", () => {
    const week = (pos: number, scoring: number) => ({ week: "2026-10-02", team: { leaguePosition: pos }, squad: [{ id: 1, name: "Max Muster", keeper: 1, defending: 1, playmaking: 1, winger: 1, passing: 1, scoring, setPieces: 1, stamina: scoring }] }) as never;
    const i = input([], {}, { weeks: [week(1, 5), week(2, 6), week(1, 5)] });
    expect(get(i, "tabelle").count).toBe(2);
    expect(get(i, "training")).toMatchObject({ count: 1, detail: "Max Muster: Torschuss" });
  });
  it("Eigengewächse ohne die Mannschaft vom Vereinsstart, die Hattrick ebenso markiert", () => {
    const text = readFileSync(new URL("./fixtures/team.hrf", import.meta.url), "utf8");
    const hrf = parseHrf(text);
    expect(hrf.players.filter((p) => p.homegrown).length).toBe(20);
    expect(youthPlayers(hrf)).toHaveLength(2);
    expect(youthPlayers(parseHrf(text.replace(/^activationDate=.*$/m, "")))).toBeNull();
  });
  it("zählt nur Spiele und Wochen seit der Vereinsübernahme", () => {
    const i = input([match(5, 0), match(4, 0), match(3, 0), match(1, 0)], {}, { since: new Date("2026-10-03T00:00:00") });
    expect(get(i, "kantersieg").count).toBe(0);
    expect(get(i, "weisseweste").count).toBe(2);
    expect(get(i, "serie").count).toBe(0);
    expect(get({ ...i, since: null }, "kantersieg").count).toBe(2);
    const week = (date: string, pos: number) => ({ week: date, hrfDate: `${date} 10:00:00`, team: { leaguePosition: pos }, squad: [] }) as never;
    expect(get(input([], {}, { weeks: [week("2026-09-25", 1), week("2026-10-09", 1)], since: new Date("2026-10-01T00:00:00") }), "tabelle").count).toBe(1);
  });
  it("Übernahmedatum aus dem HRF", () => {
    const text = readFileSync(new URL("./fixtures/team.hrf", import.meta.url), "utf8");
    expect(takeover(parseHrf(text))?.toISOString().slice(0, 10)).toBe("2026-10-07");
    expect(takeover(parseHrf(text.replace(/^activationDate=.*$/m, "")))).toBeNull();
  });
  it("ausverkauftes Haus", () => {
    expect(get(input([], {}, { soldOut: ["Die", "Andere"] }), "ausverkauft")).toMatchObject({ count: 2, detail: "gegen Die" });
    expect(get(input([], {}, { soldOut: [] }), "ausverkauft").count).toBe(0);
  });
});
