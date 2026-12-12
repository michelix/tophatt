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
  it("Kacheln: Formation, Taktik, Flügelspiel, schwächste Stelle", () => {
    expect(R.facts[0]).toEqual({ label: "Formation", value: "3-5-2", note: "4 von 4 Spielen" });
    expect(R.facts[1].value).toBe("Angriff über die Flügel");
    expect(R.facts[1].note).toMatch(/^4 von 4 Spielen · Stärke 14/);
    expect(R.facts[2].value).toBe("über die Flügel");
    expect(R.facts[3].value).toBe("Abwehr Mitte");
  });
  it("Duelle aus unserer Sicht: links trifft sein rechter Angriff auf unsere linke Abwehr", () => {
    const left = R.lanes[0];
    expect(left.side).toBe("links");
    expect(left.danger).toMatchObject({ ours: 6.5, theirs: 8.4 });
    expect(left.chance).toMatchObject({ ours: 4.6, theirs: 7.2 });
    expect(left.danger.share).toBeLessThan(0.45);
    expect(R.possession.share).toBeLessThan(0.5);
  });
  it("Gegenmittel: Flügel dicht vor allem links, Manndeckung auf seinen Stamm-Flügelspieler, seine Mitte ist offen", () => {
    const t = R.measures.map((m) => m.title);
    expect(t).toEqual(expect.arrayContaining(["Flügel dichtmachen", "Manndeckung", "Seine Mitte ist offen"]));
    expect(R.measures.find((m) => m.title === "Flügel dichtmachen")!.text).toContain("Vor allem links");
    expect(R.measures.find((m) => m.title === "Manndeckung")!.text).toContain("Flankenkönig");
  });
  it("Hinweise: nichts einspielen, Taktik-Assistent", () => {
    expect(R.notes[0]).toMatch(/^Taktiken musst du nicht einspielen/);
    expect(R.notes[1]).toContain("zwischen −30 % und +30 %");
    expect(R.tactics).toEqual([]);
  });
});
