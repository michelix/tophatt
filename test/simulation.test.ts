// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
import { describe, expect, it } from "vitest";
import { type Side, predict } from "../src/core/matchplan";
import { Tactic } from "../src/core/model";
import { oddsVerdict } from "../src/core/opponent";
import { simulate } from "../src/core/simulation";

const side = (midfield: number, defence: number, attack: number, tactic: number = Tactic.normal, level: number | null = null): Side => ({
  ratings: { midfield, defenceLeft: defence, defenceCentral: defence, defenceRight: defence, attackLeft: attack, attackCentral: attack, attackRight: attack },
  tactic,
  level,
});
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const us = side(5.9, 6, 5);
const them = side(6.7, 6, 7);

describe("Spielsimulation im Gegner-Check", () => {
  const s = simulate(us, them, 5000);

  it("rechnet genau wie die Spielvorhersage", () => {
    for (const [a, b] of [[us, them], [side(5, 7, 5, Tactic.counter, 9), them], [us, side(6, 6, 6, Tactic.pressing, 9)]]) {
      const p = predict(a, b, 4000);
      const x = simulate(a, b, 4000);
      expect([x.win, x.draw, x.goalsUs, x.goalsThem]).toEqual([p.win, p.draw, p.goalsFor, p.goalsAgainst]);
    }
  });

  it("alle Verteilungen ergeben zusammen 100 %", () => {
    for (const xs of [[s.win, s.draw, s.loss], s.results.flat(), s.goalsShareUs, s.goalsShareThem, s.difference]) expect(sum(xs)).toBeCloseTo(1);
  });

  it("Tordifferenz und Sieg, Remis, Niederlage passen zusammen", () => {
    expect(sum(s.difference.slice(5))).toBeCloseTo(s.win);
    expect(s.difference[4]).toBeCloseTo(s.draw);
    expect(sum(s.difference.slice(0, 4))).toBeCloseTo(s.loss);
  });

  it("Tore je Seite ergeben die Tore im Schnitt", () => {
    expect(sum(s.lanesUs.map((l) => l.goals)) / s.games).toBeCloseTo(s.goalsUs);
    expect(sum(s.lanesThem.map((l) => l.goals)) / s.games).toBeCloseTo(s.goalsThem);
  });

  it("der Verlauf endet beim Endwert", () => {
    const last = s.trace[s.trace.length - 1];
    expect(last.games).toBe(s.games);
    expect(last.win).toBeCloseTo(s.win);
  });

  it("Siegchance je Spielstand: Anstoß wie gesamt, Führung hilft, nach dem letzten Angriff steht es fest", () => {
    expect(s.odds(0, 0).win).toBeCloseTo(s.win);
    expect(s.odds(5, 1).win).toBeGreaterThan(s.odds(5, 0).win);
    expect(s.odds(10, 1)).toEqual({ win: 1, draw: 0, loss: 0 });
    expect(s.odds(10, 0)).toEqual({ win: 0, draw: 1, loss: 0 });
  });

  it("Beispielspiele: Angriffe nach Minuten geordnet, Tore passen zum Ergebnis", () => {
    for (const g of simulate(side(5, 7, 5, Tactic.counter, 9), them, 200).samples) {
      expect(g.attacks.filter((a) => a.goal && a.ours).length).toBe(g.goalsUs);
      expect(g.attacks.filter((a) => a.goal && !a.ours).length).toBe(g.goalsThem);
      const minutes = g.attacks.map((a) => a.minute);
      expect(minutes).toEqual([...minutes].sort((a, b) => a - b));
      expect(minutes.every((m) => m > 0 && m <= 90)).toBe(true);
    }
  });

  it("Einschätzung passt zur Siegchance", () => {
    expect(oddsVerdict({ win: 0.1, loss: 0.71 }).text).toBe("klarer Vorteil für den Gegner");
    expect(oddsVerdict({ win: 0.4, loss: 0.4 }).text).toBe("ausgeglichen");
    expect(oddsVerdict({ win: 0.67, loss: 0.18 }).text).toBe("klarer Vorteil für uns");
  });

  it("häufigste Ergebnisse zuerst", () => {
    expect(sum(s.exact.map((r) => r.share))).toBeCloseTo(1);
    expect(s.exact[0].share).toBe(Math.max(...s.exact.map((r) => r.share)));
    expect(s.exact.find((r) => r.us === 1 && r.them === 2)?.share).toBe(s.results[1][2]);
  });
});
