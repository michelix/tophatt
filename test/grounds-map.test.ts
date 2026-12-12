// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
import { describe, expect, it } from "vitest";
import { ROOMS } from "../src/core/clubgrounds";
import { GROUNDS, iso, signSpot } from "../src/core/grounds-map";

describe("Vereinsgelände", () => {
  it("iso: Höhe geht im Bild nach oben, gleiche Summe liegt auf gleicher Zeile", () => {
    expect(iso(10, 10, 5)[1]).toBeLessThan(iso(10, 10)[1]);
    expect(iso(20, 0)[1]).toBeCloseTo(iso(0, 20)[1]);
    expect(iso(20, 0)[0]).toBeGreaterThan(iso(0, 20)[0]);
  });

  it.each([1, 2, 3, 4] as const)("Stufe %i: jedes Gebäude hat ein Schild, das ganz im Bild liegt und kein anderes verdeckt", (tier) => {
    const spots = ROOMS.map((r) => signSpot(r.key, tier));
    for (const [x, y] of spots) {
      expect(x).toBeGreaterThan(90);
      expect(x).toBeLessThan(GROUNDS.w - 90);
      expect(y).toBeGreaterThan(70);
      expect(y).toBeLessThan(GROUNDS.h);
    }
    spots.forEach(([x, y], i) => spots.slice(i + 1).forEach(([a, b]) => expect(Math.abs(x - a) >= 164 || Math.abs(y - b) >= 66).toBe(true)));
  });
});
