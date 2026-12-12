import { describe, expect, it } from "vitest";
import { opponentReport } from "../src/core/opponentreport";
import { Tactic } from "../src/core/model";
import type { MatchRating, OpponentProfile } from "../src/core/opponent";

const ratings = { midfield: 4.3, defenceLeft: 7, defenceCentral: 6.3, defenceRight: 7.2, attackLeft: 7.8, attackCentral: 4.9, attackRight: 8.4 };
const match = (id: number): MatchRating => ({
  matchId: id, type: 1, date: new Date(2026, 11, id), teamId: 9, teamName: "Gegner", opponentName: "X", home: true,
  goalsFor: 2, goalsAgainst: 1, ratings, tactic: Tactic.attackWings, tacticLevel: 14, formation: "3-5-2",
});
const profile: OpponentProfile = { teamId: 9, matches: [1, 2, 3, 4].map(match), average: ratings, formation: "3-5-2", tactic: Tactic.attackWings };
const ours = { midfield: 3.9, defenceLeft: 6.5, defenceCentral: 6.9, defenceRight: 6.4, attackLeft: 4.6, attackCentral: 5.4, attackRight: 5.7 };

describe("Gegner-Analyse", () => {
  const R = opponentReport({
    profile,
    ours,
    lineups: [1, 2, 3].map((m) => ({ roleId: 106, name: "Flankenkönig", matchId: m })),
    styleRange: [-3, 3],
    tacticalAssistants: 3,
  });
  it("erkennt Formation, Taktik und Flügelspiel", () => {
    expect(R.style).toContain("Formation 3-5-2 in 4 von 4 Spielen.");
    expect(R.style.some((s) => s.startsWith("Taktik Angriff über die Flügel in 4 von 4 Spielen, Taktikstärke"))).toBe(true);
    expect(R.style).toContain("Er greift vor allem über die Flügel an.");
    expect(R.style).toContain("Schwächste Stelle: Abwehr Mitte.");
  });
  it("Gefahr auf der Seite seines stärkeren Flügels, Gegenmittel mit Manndeckung", () => {
    expect(R.dangers[0]).toMatch(/^Ihr Angriff rechts gegen unsere Abwehr links/);
    expect(R.measures.some((m) => m.includes("Vor allem links"))).toBe(true);
    expect(R.measures.some((m) => m.includes("Flankenkönig (3×)"))).toBe(true);
    expect(R.measures.some((m) => m.startsWith("Seine Taktik „Angriff über die Flügel“ schwächt"))).toBe(true);
  });
  it("Taktik: nichts einspielen, Taktik-Assistent erklärt", () => {
    expect(R.tactic.some((t) => t.startsWith("Taktiken musst du nicht einspielen"))).toBe(true);
    expect(R.tactic.some((t) => t.includes("zwischen −30 % und +30 %"))).toBe(true);
  });
});
