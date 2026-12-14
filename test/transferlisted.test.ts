import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { completeLineup, lineupWarnings } from "../src/core/editor";
import { parseHrf } from "../src/core/hrf";
import { type Player, Role, defaultMatchSettings, isKeeperType } from "../src/core/model";
import { HATSTATS_OBJECTIVE, optimizeLineup, withKeeper } from "../src/core/optimizer";
import { suggestSubstitutions } from "../src/core/substitutions";
import { TRAININGS, planTrainingLineup } from "../src/core/training";
import { freshBench } from "../src/core/traineefit";
import { suggestStars } from "../src/core/trainees";
import { skillsOf } from "../src/core/development";
import { forgotten, suggestSquads, weekRows } from "../src/core/trainingweek";

const hrf = parseHrf(readFileSync(new URL("./fixtures/team.hrf", import.meta.url), "utf8"));
const team = { teamSpirit: hrf.team.teamSpirit, confidence: hrf.team.confidence };
const t = TRAININGS[8];
const best = (players: Player[]) =>
  optimizeLineup(players, defaultMatchSettings, team, { minFormationExperience: 6, formationExperience: hrf.team.formationExperience, objective: HATSTATS_OBJECTIVE, allowBruised: true, tryBehaviours: false }).lineup;
const list = (...ids: number[]) => hrf.players.map((p) => ({ ...p, transferListed: ids.includes(p.id) }));
const base = best(list());
const starter = base.positions.find((p) => p.role !== Role.keeper)!.playerId;
const sub = Object.values(base.bench)[1]!;

describe("Spieler auf der Transferliste", () => {
  it("stehen nicht in der automatischen Elf und nicht auf der automatischen Bank", () => {
    const l = best(list(starter, sub));
    expect([...l.positions.map((p) => p.playerId), ...Object.values(l.bench)]).not.toEqual(expect.arrayContaining([starter]));
    expect([...l.positions.map((p) => p.playerId), ...Object.values(l.bench)]).not.toEqual(expect.arrayContaining([sub]));
    expect(Object.values(completeLineup(base.positions, list(sub), defaultMatchSettings, true).bench)).not.toContain(sub);
  });
  it("werden in keinem Modus eingewechselt, auch nicht von Hand auf die Bank gesetzt", () => {
    const players = list(sub);
    const lineup = completeLineup(base.positions, players, defaultMatchSettings, true, { bench: { centralDefender: sub } });
    expect(Object.values(lineup.bench)).toContain(sub); // von Hand bleibt erlaubt
    const byId = new Map(players.map((p) => [p.id, p]));
    for (const mode of ["sieg", "ausgewogen", "training", "einsatz"] as const)
      expect(suggestSubstitutions({ lineup, byId, mode, training: t }).map((x) => x.playerIn)).not.toContain(sub);
  });
  it("von Hand aufgestellt: Warnung", () => {
    const players = list(starter);
    const name = players.find((p) => p.id === starter)!.name;
    expect(lineupWarnings(base.positions, new Map(players.map((p) => [p.id, p])))).toEqual([`${name} steht auf der Transferliste.`]);
  });
  it("bekommen keine Trainingsplätze, keine Trainee-Sterne und keinen Platz im vorgeschlagenen B-Kader", () => {
    const setup = { type: 8, intensity: 100, staminaShare: 10, coachLevel: 7, assistantsLevel: 5 };
    const young = [...suggestStars(list(), setup, (p) => skillsOf(p))].find(([, s]) => s.stars > 0)![0];
    const players = list(young);
    expect(suggestStars(players, setup, (p) => skillsOf(p)).has(young)).toBe(false);
    expect(planTrainingLineup(players, 8, new Map(), true).lineup.positions.map((p) => p.playerId)).not.toContain(young);
    expect(suggestSquads(players, [], t).get(young)).toBe("R");
    const rows = weekRows(players, new Map(), t, new Map(), [], []);
    expect(forgotten(rows, t, 0).map((r) => r.player.id)).not.toContain(young);
  });
  it("Bank der Ungespielten: kein Spieler der Transferliste, dafür ein echter Torwart", () => {
    const onField = new Set(base.positions.map((p) => p.playerId));
    const spare = hrf.players.filter((p) => isKeeperType(p) && !onField.has(p.id));
    expect(spare.length).toBeGreaterThan(1);
    // einer steht auf der Transferliste, die übrigen Torhüter haben schon gespielt
    const played = new Set(spare.slice(1).map((p) => p.id));
    const bench = freshBench(base.positions, list(spare[0].id), (id) => !played.has(id), true);
    expect(played.has(bench.keeper!)).toBe(true);
    expect(Object.values(bench)).not.toContain(spare[0].id);
  });
  it("fehlt der Auswahl dadurch ein Torwart, kommt ein anderer dazu", () => {
    const field = hrf.players.filter((p) => !isKeeperType(p));
    const pool = withKeeper(field, list());
    expect(pool.some(isKeeperType)).toBe(true);
    const keepers = hrf.players.filter(isKeeperType).map((p) => p.id);
    expect(withKeeper(field, list(keepers[0])).map((p) => p.id)).not.toContain(keepers[0]);
    expect(withKeeper(pool, list())).toBe(pool);
  });
});
