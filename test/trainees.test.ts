import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parseHrf } from "../src/core/hrf";
import { type Player, Role } from "../src/core/model";
import { TRAININGS } from "../src/core/training";
import { skillsOf } from "../src/core/development";
import { effectiveStars, nextOwnStars, starsForRank, suggestStars, traineeWeek } from "../src/core/trainees";

const hrf = parseHrf(readFileSync("test/fixtures/team.hrf", "utf8"));
const base = hrf.players.find((p) => p.keeper < p.playmaking)!;
let nextId = 1;
const mk = (age: number, playmaking: number, extra: Partial<Player> = {}): Player => ({ ...base, id: nextId++, age, ageDays: 0, playmaking, keeper: 1, injury: -1, ...extra });
const setup = { type: 8, intensity: 100, staminaShare: 15, coachLevel: 6, assistantsLevel: 0 };
const start = (p: Player) => skillsOf(p);

describe("Trainee-Sterne", () => {
  it("Rang auf die Plätze verteilt: bei 6 Plätzen 2× ★★★, 2× ★★, 2× ★, danach keiner", () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((r) => starsForRank(r, 6))).toEqual([3, 3, 2, 2, 1, 1, 0]);
    expect([1, 2, 3, 4].map((r) => starsForRank(r, 4))).toEqual([3, 3, 2, 1]);
    expect(starsForRank(1, 0)).toBe(0);
  });

  // ein Starker, der allein schon über allen Jungen liegt, nimmt keinem einen Stern weg (früherer Fehler)
  const star = mk(17, 7);
  const young = [mk(18, 6), mk(19, 6), mk(20, 5), mk(18, 4), mk(17, 3), mk(18, 2), mk(17, 1)];
  const old = mk(26, 6);
  const keeper = mk(17, 3, { keeper: 8 });
  const veteran = mk(27, 10);
  const players = [star, ...young, old, keeper, veteran];
  const r = suggestStars(players, setup, start);

  it("Spielaufbau: genau 6 Trainees mit Sternen, der Beste zuerst, mit Begründung", () => {
    const withStars = [...r.values()].filter((x) => x.stars > 0);
    expect(withStars.length).toBe(6);
    expect(r.get(star.id)?.stars).toBe(3);
    expect(r.get(star.id)?.reason).toMatch(/^17 J\.: Spielaufbau 7,5 → \d+,\d in einer Saison mit vollem Training, Platz 1 von 6 Trainees\.$/);
    // Sterne fallen mit dem Rang
    const sorted = [...r.values()].sort((a, b) => b.later - a.later);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i].stars).toBeLessThanOrEqual(sorted[i - 1].stars);
    expect(r.get(young[young.length - 1].id)?.stars ?? 0).toBe(0);
  });
  it("keine Sterne für Ältere und Torhüter bei Feldtraining", () => {
    expect(r.has(old.id)).toBe(false);
    expect(r.has(veteran.id)).toBe(false);
    expect(r.has(keeper.id)).toBe(false);
  });
  it("ohne trainierte Fertigkeit (Kondition) keine Sterne", () => {
    expect(suggestStars(players, { ...setup, type: 1 }, start).size).toBe(0);
  });
  it("eigene Sterne gehen vor, Klick schaltet Vorschlag → 0 → 1 → 2 → 3 → Vorschlag", () => {
    expect(effectiveStars(star.id, r, {})).toBe(3);
    expect(effectiveStars(star.id, r, { [star.id]: 0 })).toBe(0);
    expect(effectiveStars(old.id, r, { [old.id]: 2 })).toBe(2);
    const seq: (number | undefined)[] = [undefined];
    for (let i = 0; i < 5; i++) seq.push(nextOwnStars(seq[seq.length - 1]));
    expect(seq).toEqual([undefined, 0, 1, 2, 3, undefined]);
  });
});

describe("Training der Trainees mit der aufgestellten Elf", () => {
  const pm = TRAININGS[8]; // Spielaufbau: ZM voll, Flügel halb
  const played = (full: number, partly = 0) => ({ full, partly, sources: ["gespielt"] });
  it("schon voll trainiert bleibt so, auch im Sturm", () => {
    expect(traineeWeek(Role.leftForward, 90, played(90), pm)).toEqual({ state: "done", factor: 1 });
  });
  it("ohne Training im Sturm und auf der Bank, volles Training im Zentrum, halbes am Flügel", () => {
    expect(traineeWeek(Role.leftForward, 90, undefined, pm).state).toBe("none");
    expect(traineeWeek(Role.leftInnerMidfield, 0, undefined, pm).state).toBe("none");
    expect(traineeWeek(Role.leftInnerMidfield, 90, undefined, pm).state).toBe("full");
    expect(traineeWeek(Role.leftWinger, 90, undefined, pm)).toEqual({ state: "part", factor: 0.5 });
  });
  it("Auswechslung zur Halbzeit: nur das halbe Training, mit Vorarbeit reicht es", () => {
    expect(traineeWeek(Role.leftInnerMidfield, 45, undefined, pm)).toEqual({ state: "part", factor: 0.5 });
    expect(traineeWeek(Role.leftInnerMidfield, 45, played(45), pm).state).toBe("full");
  });
});
