// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GROUNDS_VIEW, ROOMS, clubBuildings, roomOf, stadiumTier, weekGoals, type GroundsFacts } from "../src/core/clubgrounds";
import type { StepState, WeekStep } from "../src/core/weekplan";

const step = (state: StepState): WeekStep => ({ key: "daten", state, title: "", detail: "", href: null });
const facts: GroundsFacts = {
  seats: 24500,
  lineup: "done",
  unavailable: 0,
  newCards: 0,
  training: "Spielaufbau",
  forgotten: 0,
  youth: 12,
  gaps: 0,
  surplus: 0,
  cash: "1.250.000 €",
  opponent: "leichter Vorteil für uns",
  hasMatch: true,
};
const status = (f: Partial<GroundsFacts>, key: string) => clubBuildings({ ...facts, ...f }).find((b) => b.key === key)!;

describe("Stadionstufe", () => {
  it("wächst mit der Platzzahl", () => {
    expect([null, 12000, 15000, 15001, 30000, 30001, 50000, 50001].map(stadiumTier)).toEqual([1, 1, 1, 2, 2, 3, 3, 4]);
  });
});

describe("Wochenziele", () => {
  it("zählt Hinweise nicht als Ziel und lässt sie den Stempel nicht verhindern", () => {
    expect(weekGoals([step("done"), step("done"), step("info")])).toEqual({ done: 2, total: 2, complete: true });
  });
  it("ist mit offenem Schritt nicht fertig", () => {
    expect(weekGoals([step("done"), step("open")])).toEqual({ done: 1, total: 2, complete: false });
  });
  it("ist ohne Ziele nicht fertig", () => {
    expect(weekGoals([])).toEqual({ done: 0, total: 0, complete: false });
    expect(weekGoals([step("info")]).complete).toBe(false);
  });
});

describe("Räume", () => {
  it("jede Seite der App gehört zu genau einem Gebäude", () => {
    const html = readFileSync(new URL("../src/ui/index.html", import.meta.url), "utf8");
    const menu = [...html.matchAll(/<a href="#([a-z]+)" data-view="/g)].map((m) => m[1]).filter((v) => v !== "spieltag");
    const inRooms = ROOMS.flatMap((r) => r.views.map((v) => v.view)).filter((v) => v !== GROUNDS_VIEW); // steht nicht im Menü, nur im Spielmodus
    expect(menu.length).toBeGreaterThan(10);
    expect([...inRooms].sort()).toEqual([...menu].sort());
  });
  it("findet das Gebäude einer Seite", () => {
    expect(roomOf("schwachstellen")?.key).toBe("kabine");
    expect(roomOf("spieltag")).toBeNull();
    // kurze Namen passen in die Leiste unten auf dem Handy
    for (const r of ROOMS) expect(r.short.length).toBeLessThanOrEqual(9);
  });
});

describe("Gebäude", () => {
  it("alles in Ordnung: nichts ruft", () => {
    expect(clubBuildings(facts).filter((b) => b.alert)).toEqual([]);
    expect(clubBuildings(facts).map((b) => b.key)).toEqual(ROOMS.map((r) => r.key));
  });
  it("ruft bei offener Aufstellung, fehlendem Gegnercheck und vergessenen Spielern", () => {
    expect(status({ lineup: "open", unavailable: 2 }, "kabine")).toMatchObject({ alert: true, status: "Aufstellung offen" });
    expect(status({ opponent: null }, "spaeher")).toMatchObject({ alert: true, status: "Gegnercheck fehlt" });
    expect(status({ forgotten: 1 }, "training")).toMatchObject({ alert: true, status: "1 ohne Trainingsplatz" });
  });
  it("schickt zu den verdeckten Karten, aber erst nach der offenen Aufstellung", () => {
    expect(status({ newCards: 1 }, "kabine")).toMatchObject({ status: "1 Karte aufdecken", href: "#kader", alert: false });
    expect(status({ newCards: 3 }, "kabine").status).toBe("3 Karten aufdecken");
    expect(status({ newCards: 3, lineup: "open" }, "kabine")).toMatchObject({ status: "Aufstellung offen", href: "#aufstellung" });
  });
  it("nennt Lücken vor Überzähligen, mit richtiger Einzahl", () => {
    expect(status({ gaps: 1, surplus: 3 }, "transfers").status).toBe("1 Lücke im Kader");
    expect(status({ gaps: 2 }, "transfers").status).toBe("2 Lücken im Kader");
    expect(status({ surplus: 3 }, "transfers").status).toBe("3 überzählig");
  });
  it("kommt ohne HO-Daten aus, ohne NaN, null oder undefined", () => {
    const bare = clubBuildings({ seats: null, lineup: null, unavailable: 0, newCards: 0, training: null, forgotten: null, youth: 0, gaps: null, surplus: 0, cash: null, opponent: null, hasMatch: false });
    expect(bare).toHaveLength(7);
    for (const b of bare) {
      expect(b.status).toMatch(/\S/);
      expect(b.status).not.toMatch(/NaN|null|undefined/);
      expect(b.alert).toBe(false);
    }
  });
});
