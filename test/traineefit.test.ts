import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseHrf } from "../src/core/hrf";
import { type FieldPosition, Location, Tactic, defaultMatchSettings, isKeeperType } from "../src/core/model";
import { HATSTATS_OBJECTIVE, optimizeLineup } from "../src/core/optimizer";
import { fitTrainees, trainingStarters } from "../src/core/traineefit";
import { CUP_MAX_WIN_DROP } from "../src/core/trainingweek";
import { DONE_FACTOR, TRAININGS, type WeekMinutes, trainingFor, weekFactor } from "../src/core/training";

const hrf = parseHrf(readFileSync(new URL("./fixtures/team.hrf", import.meta.url), "utf8"));
const team = { teamSpirit: hrf.team.teamSpirit, confidence: hrf.team.confidence };
const settings = { ...defaultMatchSettings, location: Location.home, tactic: Tactic.normal };
const t = TRAININGS[8]; // Spielaufbau
const full = (role: number) => trainingFor(role, t) === "voll";
const flat = (x: number) => ({ midfield: x, defenceLeft: x, defenceCentral: x, defenceRight: x, attackLeft: x, attackCentral: x, attackRight: x });
const field = hrf.players.filter((p) => p.injury < 1 && p.cards < 3 && !isKeeperType(p));
const byPm = [...field].sort((a, b) => b.playmaking - a.playmaking);
// die zwei besten Spielmacher haben schon 90 Minuten, ein Trainee spielte nur kurz als IV (kein Training)
const trained = byPm.slice(0, 2).map((p) => p.id);
const [short, other] = byPm.slice(4, 6).map((p) => p.id);
const before = new Map<number, WeekMinutes>([
  ...trained.map((id): [number, WeekMinutes] => [id, { full: 90, partly: 0, sources: ["gespielt ZM"] }]),
  [short, { full: 0, partly: 0, sources: ["gespielt IV 22′"] }],
]);
const stars = new Map([
  [short, 2],
  [other, 3],
]);
const opt = { formationExperience: hrf.team.formationExperience, minExperience: 6, allowBruised: true, styleRange: [0, 0] as [number, number], cup: true, training: t, before, stars };
const run = (level: number, extra = {}) => fitTrainees(hrf.players, settings, team, { ratings: flat(level), tactic: Tactic.normal, level: 8 }, { ...opt, ...extra })!;

describe("Vorgaben für Plätze im Optimierer", () => {
  it("gesetzte Spieler stehen auf einer erlaubten Position, gesperrte nicht", () => {
    const r = optimizeLineup(hrf.players, settings, team, {
      minFormationExperience: 0, formationExperience: hrf.team.formationExperience, objective: HATSTATS_OBJECTIVE, allowBruised: true, tryBehaviours: false, formations: ["352"],
      placement: { must: new Map([[short, full]]), allowed: (p, role) => !full(role) || !trained.includes(p.id) },
    });
    const pos = r.lineup.positions;
    expect(pos).toHaveLength(11);
    expect(full(pos.find((p) => p.playerId === short)!.role)).toBe(true);
    expect(pos.filter((p) => full(p.role)).some((p) => trained.includes(p.playerId))).toBe(false);
  });
});

describe("Gegen den Gegner mit Training", () => {
  it("leichter Gegner: alle Trainees ohne Training spielen im Zentrum, auch wer nur kurz auf anderer Position dran war", () => {
    const r = run(2);
    const im = r.pick.positions.filter((p) => full(p.role)).map((p) => p.playerId);
    expect(im).toContain(short);
    expect(im).toContain(other);
    for (const id of im) expect(weekFactor(before.get(id))).toBeLessThan(DONE_FACTOR);
    expect(new Set(r.pick.positions.map((p) => p.playerId)).size).toBe(11);
  });
  it("Training kostet höchstens die erlaubte Siegchance", () => {
    for (const level of [4, 5, 6, 7]) {
      const r = run(level);
      expect(r.pick.plan.best.prediction.win).toBeGreaterThanOrEqual(r.strongest.plan.best.prediction.win - CUP_MAX_WIN_DROP - 1e-9);
    }
  });
  it("„Nicht trainieren“ bekommt keinen Trainingsplatz", () => {
    const im = run(2, { exclude: new Set([short]) }).pick.positions.filter((p) => full(p.role)).map((p) => p.playerId);
    expect(im).not.toContain(short);
  });
  it("nennt die Startspieler, die ihre 90 Trainingsminuten noch brauchen", () => {
    const pos = (role: number, playerId: number) => ({ role, playerId, behaviour: 0 }) as FieldPosition;
    const ids = trainingStarters([pos(107, short), pos(108, trained[0]), pos(103, other)], t, before);
    expect([...ids]).toEqual([short]);
  });
  it("feste Formation bleibt", () => {
    expect(run(5, { formations: ["442"], minExperience: 0 }).pick.formation).toBe("442");
  });
});
