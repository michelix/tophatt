// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
import { describe, expect, it } from "vitest";
import type { HoArenaData } from "../src/core/hodata";
import { FIELD_ROLES, STAGE, lastCrowd, occupied, pitchSpot } from "../src/core/stadium";

describe("Perspektive", () => {
  for (const [name, v] of Object.entries(STAGE)) {
    it(`${name}: alle Positionen im Bild und ohne Überlappung`, () => {
      const spots = FIELD_ROLES.map((r) => v.project(...pitchSpot(r)));
      expect(spots).toHaveLength(14);
      for (const [x, y] of spots) {
        expect(x).toBeGreaterThan(v.w * 0.06);
        expect(x).toBeLessThan(v.w * 0.94);
        expect(y).toBeGreaterThan(v.h * 0.15);
        expect(y).toBeLessThan(v.h * 0.97);
      }
      spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => expect(Math.abs(a[0] - b[0]) / v.gap[0] >= 1 || Math.abs(a[1] - b[1]) / v.gap[1] >= 1).toBe(true)));
    });
    it(`${name}: weiter weg ist kleiner`, () => {
      const [far, near] = name === "wide" ? [v.project(0, 68), v.project(0, 0)] : [v.project(-52, 34), v.project(52, 34)];
      expect(far[2]).toBeLessThan(near[2]);
      expect(far[1]).toBeLessThan(near[1]);
    });
  }
});

describe("Ränge", () => {
  const seats = { terraces: 8000, basic: 3000, roof: 1000, vip: 0 };
  const match = (day: number, spectators: number, neutral = false) => ({ id: day, type: 1, date: new Date(2026, 9, day), opponent: "X", spectators, sold: seats, neutral, fanclub: 0 });
  const arena = (matches: HoArenaData["matches"], capacity: HoArenaData["capacity"] = []): HoArenaData => ({ matches, capacity, fans: [] });
  it("Auslastung des letzten Heimspiels, nicht auf neutralem Platz", () => {
    expect(lastCrowd(arena([match(3, 6000), match(1, 12000), match(5, 100, true)]), 12000)).toBe(0.5);
  });
  it("rechnet mit der Größe von damals", () => {
    expect(lastCrowd(arena([match(3, 6000)], [{ date: new Date(2026, 9, 1), seats }, { date: new Date(2026, 9, 9), seats: { ...seats, terraces: 20000 } }]), 24000)).toBe(0.5);
  });
  it("ohne Daten leer, nie über voll", () => {
    expect(lastCrowd(null, 12000)).toBe(0);
    expect(lastCrowd(arena([]), 12000)).toBe(0);
    expect(lastCrowd(arena([match(3, 6000)]), null)).toBe(0);
    expect(lastCrowd(arena([match(3, 99999)]), 12000)).toBe(1);
  });
  it("Plätze sind fest verteilt und passen zur Auslastung", () => {
    const taken = (share: number) => Array.from({ length: 4000 }, (_, i) => occupied(i, share)).filter(Boolean).length / 4000;
    expect(taken(0)).toBe(0);
    expect(taken(1)).toBe(1);
    expect(taken(0.5)).toBeCloseTo(0.5, 1);
    expect(taken(0.5)).toBe(taken(0.5));
  });
});
