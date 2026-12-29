// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
import { describe, expect, it } from "vitest";
import { weekSteps, type WeekFacts } from "../src/core/weekplan";

const base: WeekFacts = {
  staleSince: null,
  match: { date: new Date("2026-12-12T18:15"), lineupSent: false, saved: false },
  opponentKnown: true,
  second: { kind: "freundschaft", saved: false },
  forgotten: [],
  gaps: [],
};
const step = (f: Partial<WeekFacts>, key: string) => weekSteps({ ...base, ...f }).find((s) => s.key === key);

describe("weekSteps", () => {
  it("liefert alle sechs Schritte in der Wochenreihenfolge", () => {
    expect(weekSteps(base).map((s) => s.key)).toEqual(["daten", "gegner", "aufstellung", "zweites", "training", "kader"]);
  });
  it("Daten: offen, wenn seit dem Download ein Spiel war", () => {
    expect(step({}, "daten")?.state).toBe("done");
    const s = step({ staleSince: new Date("2026-12-05T18:15") }, "daten");
    expect(s?.state).toBe("open");
    expect(s?.href).toBeNull();
  });
  it("ohne nächstes Spiel fehlen Gegner und Aufstellung", () => {
    const keys = weekSteps({ ...base, match: null }).map((s) => s.key);
    expect(keys).not.toContain("gegner");
    expect(keys).not.toContain("aufstellung");
  });
  it("Gegner: offen ohne Gegnerdaten", () => {
    expect(step({ opponentKnown: false }, "gegner")?.state).toBe("open");
    expect(step({}, "gegner")?.href).toBe("#gegner");
  });
  it("Aufstellung: erledigt, wenn in HO abgegeben oder für HO gespeichert", () => {
    expect(step({}, "aufstellung")?.state).toBe("open");
    expect(step({ match: { ...base.match!, lineupSent: true } }, "aufstellung")?.state).toBe("done");
    expect(step({ match: { ...base.match!, saved: true } }, "aufstellung")?.state).toBe("done");
  });
  it("zweites Spiel: Pokal oder Freundschaftsspiel, fehlt ohne Trainingswoche", () => {
    expect(step({ second: { kind: "pokal", saved: false } }, "zweites")?.title).toContain("Pokal");
    expect(step({ second: { kind: "freundschaft", saved: true } }, "zweites")?.state).toBe("done");
    expect(step({ second: null }, "zweites")).toBeUndefined();
    // schon vereinbart: nicht mehr zum Vereinbaren auffordern
    expect(step({ second: { kind: "freundschaft", saved: false, arranged: true } }, "zweites")?.detail).not.toContain("vereinbaren");
  });
  it("Training: offen mit Namen, fehlt ohne Training", () => {
    expect(step({}, "training")?.state).toBe("done");
    const s = step({ forgotten: ["Karl Weide", "Lukas Erle"] }, "training");
    expect(s?.state).toBe("open");
    expect(s?.detail).toContain("Karl Weide");
    expect(step({ forgotten: null }, "training")).toBeUndefined();
  });
  it("Kader: Lücke ist nur ein Hinweis", () => {
    expect(step({}, "kader")?.state).toBe("done");
    const s = step({ gaps: ["Flügelverteidiger"] }, "kader");
    expect(s?.state).toBe("info");
    expect(s?.detail).toContain("Flügelverteidiger");
    expect(step({ gaps: null }, "kader")).toBeUndefined();
  });
});
