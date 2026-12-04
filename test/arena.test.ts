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
