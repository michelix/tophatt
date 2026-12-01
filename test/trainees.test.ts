import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parseHrf } from "../src/core/hrf";
import { type FieldPosition, type Player, Role } from "../src/core/model";
import { skillsOf } from "../src/core/development";
import { effectiveStars, nextOwnStars, suggestStars } from "../src/core/trainees";

const hrf = parseHrf(readFileSync("test/fixtures/team.hrf", "utf8"));
const base = hrf.players.find((p) => p.keeper < p.playmaking)!;
let nextId = 1;
const mk = (age: number, playmaking: number, extra: Partial<Player> = {}): Player => ({ ...base, id: nextId++, age, ageDays: 0, playmaking, keeper: 1, injury: -1, ...extra });
const setup = { type: 8, intensity: 100, staminaShare: 15, coachLevel: 6, assistantsLevel: 0 };
const start = (p: Player) => skillsOf(p);

describe("Trainee-Sterne", () => {
  const im1 = mk(28, 7);
  const im2 = mk(28, 9);
  const fw = mk(28, 3); // Stürmer: keine volle Spielaufbau-Position, zählt nicht zum Vergleich
  const starters: FieldPosition[] = [
    { role: Role.leftInnerMidfield, playerId: im1.id, behaviour: 0 },
    { role: Role.rightInnerMidfield, playerId: im2.id, behaviour: 0 },
    { role: Role.centralForward, playerId: fw.id, behaviour: 0 },
  ] as FieldPosition[];
  const star = mk(17, 7);
  const mid = mk(19, 5);
  const weak = mk(18, 2);
  const old = mk(26, 6);
  const keeper = mk(17, 3, { keeper: 8 });
  const players = [im1, im2, fw, star, mid, weak, old, keeper];
  const r = suggestStars(players, starters, setup, start);

  it("sehr jung und schon gut: drei Sterne, mit Begründung", () => {
    expect(r.get(star.id)?.stars).toBe(3);
    expect(r.get(star.id)?.reason).toMatch(/^17 J\.: Spielaufbau 7,5 → \d+,\d in einer Saison/);
  });
  it("weniger Startwert gibt höchstens gleich viele Sterne", () => {
    expect(r.get(mid.id)!.stars).toBeLessThanOrEqual(r.get(star.id)!.stars);
    expect(r.get(weak.id)!.stars).toBeLessThanOrEqual(r.get(mid.id)!.stars);
    expect(r.get(weak.id)!.stars).toBeLessThan(3);
  });
  it("keine Sterne für Ältere und Torhüter bei Feldtraining", () => {
    expect(r.has(old.id)).toBe(false);
    expect(r.has(keeper.id)).toBe(false);
  });
  it("ohne trainierte Fertigkeit (Kondition) keine Sterne", () => {
    expect(suggestStars(players, starters, { ...setup, type: 1 }, start).size).toBe(0);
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
