import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { FieldPosition } from "../src/core/model";
import { keepEditsOnReload, readDataset, retainPositions } from "../src/ui/dataset";

const HRF = readFileSync(new URL("./fixtures/team.hrf", import.meta.url), "utf8");
const DATA = readFileSync(new URL("./fixtures/tophatt-data.json", import.meta.url), "utf8");
const file = (name: string, text: string, lastModified = 1000) => new File([text], name, { lastModified });

describe("Daten einlesen ohne halben Zustand", () => {
  it("liest HRF, Finanzwochen und HO-Daten zusammen ein", async () => {
    const d = await readDataset(file("a.hrf", HRF), [file("a.hrf", HRF)], file("tophatt-data.json", DATA));
    expect(d.hrf.players.length).toBeGreaterThan(10);
    expect(d.name).toBe("a.hrf");
    expect(d.time).toBe(1000);
    expect(d.text).toBe(HRF);
    expect(d.ho).not.toBeNull();
  });

  it("wirft bei abgeschnittener tophatt-data.json, statt die HRF schon zu übernehmen", async () => {
    await expect(readDataset(file("a.hrf", HRF), [], file("tophatt-data.json", DATA.slice(0, DATA.length / 2)))).rejects.toThrow(/tophatt-data\.json/);
  });

  it("wirft bei einer HRF ohne Spieler mit verständlicher Meldung", async () => {
    await expect(readDataset(file("leer.hrf", "[basics]\nteamID=1\n"), [], null)).rejects.toThrow(/leer\.hrf.*keine Spieler/);
  });

  it("überspringt kaputte ältere Exporte beim Finanzverlauf", async () => {
    const broken = { name: "x.hrf", lastModified: 1, text: () => Promise.reject(new Error("weg")) } as unknown as File;
    const d = await readDataset(file("a.hrf", HRF), [broken, file("a.hrf", HRF)], null);
    expect(d.ho).toBeNull();
    expect(Array.isArray(d.financeWeeks)).toBe(true);
  });
});

describe("Neuladen behält eigene Änderungen", () => {
  it("behält sie, solange Team und nächstes Spiel gleich bleiben", () => {
    expect(keepEditsOnReload({ teamId: 5, matchId: 77 }, { teamId: 5, matchId: 77 })).toBe(true);
  });
  it("verwirft sie bei anderem Spiel oder anderem Team", () => {
    expect(keepEditsOnReload({ teamId: 5, matchId: 77 }, { teamId: 5, matchId: 78 })).toBe(false);
    expect(keepEditsOnReload({ teamId: 5, matchId: 77 }, { teamId: 6, matchId: 77 })).toBe(false);
    expect(keepEditsOnReload(null, { teamId: 5, matchId: 77 })).toBe(false);
  });
  it("behält sie auch ohne bekanntes Spiel (nur HRF), wenn das Team gleich ist", () => {
    expect(keepEditsOnReload({ teamId: 5, matchId: 0 }, { teamId: 5, matchId: 0 })).toBe(true);
  });
  it("nimmt Spieler, die nicht mehr im Kader sind, vom Feld", () => {
    const pos = [
      { role: 100, playerId: 1, behaviour: 0 },
      { role: 101, playerId: 2, behaviour: 0 },
    ] as FieldPosition[];
    expect(retainPositions(pos, new Set([1]))).toEqual([{ role: 100, playerId: 1, behaviour: 0 }]);
  });
});
