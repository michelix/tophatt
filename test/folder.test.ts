import { describe, expect, it } from "vitest";
// @ts-expect-error server.mjs hat keine Typen
import { isHoExport as serverIsHoExport } from "../server.mjs";
import { exportKind, exportName, isHoExport, pickNewest } from "../src/ui/folder";

describe("neueste HRF-Datei", () => {
  it("überspringt eigene Exporte und andere Dateien", () => {
    expect(isHoExport("700025-2026-11-15.hrf")).toBe(true);
    expect(isHoExport("700025-2026-11-15-liga.hrf")).toBe(false);
    expect(isHoExport("700025-2026-11-15-freundschaft.hrf")).toBe(false);
    expect(isHoExport("notizen.txt")).toBe(false);
  });
  it("nennt im Dateinamen die Spielart und überspringt jede eigene Datei, auch auf dem Server", () => {
    // HO-Spieltypen: 1 = Liga, 2 = Relegation, 3 = Pokal, 4 = Freundschaftsspiel
    expect([1, 2, 3, 4].map(exportKind)).toEqual(["liga", "liga", "pokal", "freundschaft"]);
    expect(exportName(700025, "2026-12-29 09:00:18", "freundschaft")).toBe("700025-2026-12-29-freundschaft.hrf");
    for (const kind of ["liga", "pokal", "freundschaft"] as const) {
      const name = exportName(700025, "2026-12-29 09:00:18", kind);
      expect(isHoExport(name)).toBe(false);
      expect(serverIsHoExport(name)).toBe(false);
    }
  });
  it("nimmt die zuletzt geänderte", () => {
    const f = pickNewest([
      { name: "a.hrf", lastModified: 100 },
      { name: "b.hrf", lastModified: 300 },
      { name: "c-liga.hrf", lastModified: 900 },
      { name: "d.HRF", lastModified: 200 },
    ]);
    expect(f?.name).toBe("b.hrf");
    expect(pickNewest([])).toBeNull();
  });
});
