import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildCost, gameIncome, parseArena, seatsAfterExpansion, weeklyUpkeep } from "../src/core/arena";

const fixture = () => readFileSync("test/fixtures/team.hrf", "utf8");

describe("Stadion aus der HRF", () => {
  it("liest [arena] und Fanclub aus der HRF", () => {
    const a = parseArena(fixture())!;
    expect(a.seats).toEqual({ terraces: 8000, basic: 3000, roof: 1000, vip: 0 });
    expect(a.expanding).toBeNull();
    expect(a.fanclub).toBeGreaterThan(0);
  });

  it("ohne [arena] gibt es kein Stadion", () => {
    expect(parseArena("[basics]\nteamid=1\n")).toBeNull();
  });

  it("laufender Ausbau wird zum Stand danach addiert", () => {
    const a = parseArena(fixture().replace("expandingStaplats=0", "expandingStaplats=500").replace("isExpanding=0", "isExpanding=1"))!;
    expect(a.expanding?.terraces).toBe(500);
    expect(seatsAfterExpansion(a).terraces).toBe(8500);
  });
});

describe("Hattrick-Werte", () => {
  it("Unterhalt passt zu CostsArena der HRF", () => {
    // echte HRF: 8000/3000/1000/0 → CostsArena=71000 (Basiseinheit) = 7100 €
    expect(weeklyUpkeep({ terraces: 8000, basic: 3000, roof: 1000, vip: 0 })).toBe(71000);
  });

  it("Baukosten mit Grundkosten, Rückbau und ohne Änderung", () => {
    expect(buildCost({ terraces: 0, basic: 0, roof: 0, vip: 0 })).toBe(0);
    expect(buildCost({ terraces: 1000, basic: 0, roof: 0, vip: 0 })).toBe(100000 + 450000);
    expect(buildCost({ terraces: -500, basic: 200, roof: 0, vip: 0 })).toBe(100000 + 30000 + 150000);
  });

  it("Einnahmen eines vollen Hauses", () => {
    expect(gameIncome({ terraces: 8000, basic: 3000, roof: 1000, vip: 0 }) / 10).toBe(105000);
  });
});

import { analyzeAttendance, type ArenaSnapshot, type Seats } from "../src/core/arena";
import { type HoArenaData, type HoArenaMatch, parseHoData } from "../src/core/hodata";

const S = (terraces: number, basic = 0, roof = 0, vip = 0): Seats => ({ terraces, basic, roof, vip });
const snap = (over: Partial<ArenaSnapshot> = {}): ArenaSnapshot => ({
  name: "Test", seats: S(8000, 3000, 1000, 0), expanding: null, expansionDate: "", fanclub: 600,
  supportersPopularity: 5, currencyRate: 10, costsArena: 71000, ...over,
});
let nextId = 1;
const game = (date: string, sold: Seats, over: Partial<HoArenaMatch> = {}): HoArenaMatch => ({
  id: nextId++, type: 1, date: new Date(date + "T18:00:00"), opponent: "Gegner", spectators: sold.terraces + sold.basic + sold.roof + sold.vip,
  sold, neutral: false, fanclub: 600, ...over,
});
const ho = (matches: HoArenaMatch[], capacity = [{ date: new Date("2026-01-01T00:00:00"), seats: S(8000, 3000, 1000, 0) }]): HoArenaData => ({ matches, capacity, fans: [] });

describe("Auslastung", () => {
  it("ausverkauft gegen die damalige Kapazität", () => {
    const att = analyzeAttendance(
      ho([game("2026-10-15", S(7000, 2000, 500)), game("2026-11-15", S(7000, 2000, 500))], [
        { date: new Date("2026-09-01T00:00:00"), seats: S(7000, 3000, 1000, 0) },
        { date: new Date("2026-11-01T00:00:00"), seats: S(8000, 3000, 1000, 0) },
      ]),
      snap(),
    );
    const byDate = (d: string) => att.matches.find((m) => m.date.toISOString().startsWith(d))!;
    expect(byDate("2026-10-15").full.terraces).toBe(true);
    expect(byDate("2026-11-15").full.terraces).toBe(false);
    expect(att.matches[0].date > att.matches[1].date).toBe(true); // neueste zuerst
  });

  it("in mindestens der Hälfte der Spiele voll: Schätzung nach HO", () => {
    const att = analyzeAttendance(
      ho([game("2026-09-01", S(8000, 1200)), game("2026-09-15", S(8000, 1200)), game("2026-10-01", S(8000, 1200)), game("2026-10-15", S(6000, 1200))]),
      snap(),
    );
    expect(att.fullCount.terraces).toBe(3);
    expect(att.estimated.terraces).toBe(true);
    expect(att.quota.terraces).toBeCloseTo(Math.max(8000 / 600, 20 * 0.6));
    expect(att.estimated.basic).toBe(false);
    expect(att.quota.basic).toBeCloseTo(1200 / 600);
  });

  it("in weniger als der Hälfte voll: nur der Median", () => {
    const att = analyzeAttendance(
      ho([game("2026-09-01", S(8000)), game("2026-09-15", S(6000)), game("2026-10-01", S(5400)), game("2026-10-15", S(4800))]),
      snap(),
    );
    expect(att.estimated.terraces).toBe(false);
    expect(att.quota.terraces).toBeCloseTo((6000 / 600 + 5400 / 600) / 2);
  });

  it("Pokal, Freundschaftsspiele und neutrale Spiele zählen nicht zur Quote", () => {
    const att = analyzeAttendance(
      ho([
        game("2026-09-01", S(3000)),
        game("2026-09-08", S(8000), { type: 3 }),
        game("2026-09-10", S(8000), { type: 4 }),
        game("2026-09-15", S(8000), { neutral: true }),
      ]),
      snap(),
    );
    expect(att.league).toHaveLength(1);
    expect(att.matches).toHaveLength(3); // neutrales Spiel fand nicht im eigenen Stadion statt
    expect(att.quota.terraces).toBeCloseTo(3000 / 600);
  });

  it("wertet nur die letzten 16 Liga-Heimspiele aus", () => {
    const games = Array.from({ length: 20 }, (_, i) => game(`2026-${String(1 + Math.floor(i / 2)).padStart(2, "0")}-${i % 2 ? "15" : "01"}`, S(1000)));
    expect(analyzeAttendance(ho(games), snap()).league).toHaveLength(16);
  });

  it("Fanclub zum Spiel aus der Historie, wenn HO ihn beim Spiel nicht kennt", () => {
    const data = ho([game("2026-10-15", S(3000), { fanclub: 0 })]);
    data.fans = [{ date: new Date("2026-10-01T00:00:00"), fanclub: 500 }, { date: new Date("2026-11-01T00:00:00"), fanclub: 900 }];
    expect(analyzeAttendance(data, snap()).quota.terraces).toBeCloseTo(3000 / 500);
  });

  it("ohne HO-Daten: Rückfall auf HOs Schlüssel", () => {
    const att = analyzeAttendance(null, snap());
    expect(att.source).toBe("fallback");
    expect(att.quota.basic).toBeCloseTo(20 * 0.235);
    expect(att.estimated.basic).toBe(true);
    expect(att.quota.vip).toBe(0);
  });

  it("ohne VIP-Verkäufe ist die VIP-Quote 0", () => {
    const att = analyzeAttendance(ho([game("2026-09-01", S(8000, 3000, 1000, 0))]), snap());
    expect(att.vipHasSales).toBe(false);
    expect(att.quota.vip).toBe(0);
  });
});

describe("HO-Daten: Stadion", () => {
  const base = { format: 1, generated: "2026-11-15T14:47:23", basics: [{ teamid: 7 }] };

  it("parseHoData liest arenaMatches, arenaHistory und fanHistory", () => {
    const d = parseHoData(JSON.stringify({
      ...base,
      arenaMatches: [{ matchid: 5, matchtyp: 1, spieldatum: "2026-11-01 18:00:00", gastname: "TuS", zuschauer: 9000, soldterraces: 6000, soldbasic: 2000, soldroof: 1000, soldvip: 0, isneutral: false, fanclubsize: 600 }],
      arenaHistory: [{ datum: "2026-10-01 10:00:00", anzsteh: 8000, anzsitz: 3000, anzdach: 1000, anzlogen: 0 }],
      fanHistory: [{ datum: "2026-10-01 10:00:00", fans: 580 }],
    }));
    expect(d.arena!.matches[0]).toMatchObject({ id: 5, type: 1, opponent: "TuS", spectators: 9000, sold: S(6000, 2000, 1000, 0), neutral: false, fanclub: 600 });
    expect(d.arena!.capacity[0].seats).toEqual(S(8000, 3000, 1000, 0));
    expect(d.arena!.fans[0].fanclub).toBe(580);
  });

  it("alte Datei ohne Abschnitt ergibt arena null", () => {
    expect(parseHoData(JSON.stringify(base)).arena).toBeNull();
  });
});
