import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseHrf } from "../src/core/hrf";
import { type Player, Role, defaultMatchSettings } from "../src/core/model";
import { HATSTATS_OBJECTIVE, optimizeLineup } from "../src/core/optimizer";
import { DEV_SKILLS, type ProjectionPoint } from "../src/core/development";
import { B_SIZE, TALENT_MAX_AGE, nextStep, planWholeSquad, tiersFromPlan } from "../src/core/squadplan";
import { planViewHtml } from "../src/ui/plan-view";
import { TRAININGS, trainingPriority } from "../src/core/training";

const hrf = parseHrf(readFileSync(new URL("./fixtures/team.hrf", import.meta.url), "utf8"));
const team = { teamSpirit: hrf.team.teamSpirit, confidence: hrf.team.confidence };
const best = optimizeLineup(hrf.players, defaultMatchSettings, team, { formationExperience: hrf.team.formationExperience, objective: HATSTATS_OBJECTIVE, tryBehaviours: false, minFormationExperience: 6, allowBruised: false });
const positions = best.lineup.positions;

/** Projektion: alle Fertigkeiten bleiben gleich, nur einzelne Spieler wachsen um `grow` Stufen */
const flat =
  (grow: Record<number, number> = {}) =>
  (p: Player): ProjectionPoint[] => {
    const values = Object.fromEntries(DEV_SKILLS.map((s) => [s, p[s] + (grow[p.id] ?? 0)])) as ProjectionPoint["values"];
    const now = Object.fromEntries(DEV_SKILLS.map((s) => [s, p[s]])) as ProjectionPoint["values"];
    return [{ week: 0, age: p.age, ageDays: p.ageDays, values: now }, ...Array.from({ length: 32 }, (_, i) => ({ week: i + 1, age: p.age + (i >= 15 ? 1 : 0), ageDays: p.ageDays, values }))];
  };

/** Abschnitt der Seite (a, b, wait, hurt, coach, sell), leer, wenn es ihn nicht gibt */
const section = (html: string, key: string) => html.split("<section ").find((x) => x.startsWith(`class="sp-sec ${key}"`))?.split("</section>")[0] ?? "";

describe("Kaderplanung für den ganzen Kader", () => {
  const plan = planWholeSquad(hrf.players, positions, flat());

  it("jeder Spieler steht genau einmal, die Stammspieler sind die Elf der Aufstellung", () => {
    expect(plan.players.length).toBe(hrf.players.length);
    expect(new Set(plan.players.map((x) => x.player.id)).size).toBe(hrf.players.length);
    const starters = plan.players.filter((x) => x.role === "starter").map((x) => x.player.id).sort();
    expect(starters).toEqual(positions.map((p) => p.playerId).sort());
  });

  it("Soll je Mannschaftsteil: Plätze plus ein Ersatz; Ersatzplätze werden nicht überbucht; Bedarf = Elf plus B-Kader", () => {
    for (const g of plan.groups) {
      expect(g.target).toBe(g.places + 1);
      expect(g.starters.length + g.backups.length).toBeLessThanOrEqual(g.target);
      expect(g.missing).toBe(Math.max(0, g.target - g.starters.length - g.backups.length));
    }
    expect(plan.places).toBe(11);
    expect(plan.target).toBe(11 + B_SIZE);
  });

  it("B-Kader: Ersatz plus Trainees, zusammen 11 mit einem Torwart, Trainees nach Trainingsnutzen", () => {
    const t = TRAININGS[8];
    const p = planWholeSquad(hrf.players, positions, flat(), { training: t });
    const b = p.players.filter((x) => x.role === "backup" || x.role === "bsquad");
    expect(b.length).toBeLessThanOrEqual(B_SIZE);
    expect(b.some((x) => x.group === "goal")).toBe(true);
    // kein überzähliger Feldspieler hat mehr Trainingsnutzen als ein Trainee im Feld; gibt es ihn, ist der B-Kader voll
    const trainees = p.players.filter((x) => x.role === "bsquad" && x.group !== "goal" && x.player.injury <= 2 && !x.talent);
    const rest = p.players.filter((x) => x.role === "surplus" && x.group !== "goal" && x.player.injury <= 2);
    if (rest.length) expect(b.length).toBe(B_SIZE);
    if (trainees.length && rest.length)
      expect(Math.min(...trainees.map((x) => trainingPriority(x.player, t)))).toBeGreaterThanOrEqual(Math.max(...rest.map((x) => trainingPriority(x.player, t))));
  });

  it("B-Kader folgt der Trainingswoche: eigene B-Zuordnung geht vor, Rest und „Nicht trainieren“ nie", () => {
    const t = TRAININGS[8];
    const base = planWholeSquad(hrf.players, positions, flat(), { training: t });
    const out = base.players.find((x) => x.role === "surplus" && x.group !== "goal");
    const inB = base.players.find((x) => x.role === "bsquad" && x.group !== "goal");
    if (!out || !inB) return;
    const p = planWholeSquad(hrf.players, positions, flat(), { training: t, own: { [out.player.id]: "B", [inB.player.id]: "R" } });
    expect(p.players.find((x) => x.player.id === out.player.id)!.role).toBe("bsquad");
    expect(p.players.find((x) => x.player.id === inB.player.id)!.role).not.toBe("bsquad");
    const q = planWholeSquad(hrf.players, positions, flat(), { training: t, exclude: new Set([inB.player.id]) });
    expect(q.players.find((x) => x.player.id === inB.player.id)!.role).not.toBe("bsquad");
  });

  it("Trainee-Sterne gehen im B-Kader vor; künftige Trainer sind nie überzählig", () => {
    const t = TRAININGS[8];
    const base = planWholeSquad(hrf.players, positions, flat(), { training: t });
    // Konkurrenz: zehn junge Spielmacher mehr; der Feldspieler mit dem kleinsten Trainingsnutzen fällt heraus, mit Sternen nicht
    const mid = base.players.find((x) => x.role === "bsquad" && x.group === "innerMidfield")!.player;
    const crowd = [...hrf.players, ...Array.from({ length: 10 }, (_, i) => ({ ...mid, id: 900000 + i, age: 17, playmaking: 6 }))];
    const c0 = planWholeSquad(crowd, positions, flat(), { training: t });
    const loser = c0.players
      .filter((x) => x.role === "surplus" && x.group !== "goal" && x.player.injury <= 2)
      .sort((a, b) => trainingPriority(a.player, t) - trainingPriority(b.player, t))[0];
    expect(loser).toBeDefined();
    const p = planWholeSquad(crowd, positions, flat(), { training: t, stars: new Map([[loser.player.id, 2]]) });
    const got = p.players.find((x) => x.player.id === loser.player.id)!;
    expect(got.role).toBe("bsquad");
    expect(got.reason).toContain("-Training");
    // ein B-Kader-Spieler auf „Nicht trainieren“ wird überzählig, als künftiger Trainer aber nicht
    const inB = base.players.find((x) => x.role === "bsquad" && x.group !== "goal" && x.player.injury <= 0)!;
    const exclude = new Set([inB.player.id]);
    const ex = planWholeSquad(hrf.players, positions, flat(), { training: t, exclude });
    expect(ex.players.find((x) => x.player.id === inB.player.id)!.role).toBe("surplus");
    const q = planWholeSquad(hrf.players, positions, flat(), { training: t, exclude, futureCoaches: new Set([inB.player.id]) });
    expect(q.players.find((x) => x.player.id === inB.player.id)!.role).toBe("coach");
    expect(q.surplusSalary).toBeCloseTo(ex.surplusSalary - inB.player.salary, 6);
  });

  it("künftige Trainer bleiben gekennzeichnet, egal welche Rolle sie haben", () => {
    const t = TRAININGS[8];
    const base = planWholeSquad(hrf.players, positions, flat(), { training: t });
    expect(base.players.every((x) => !x.futureCoach)).toBe(true);
    for (const role of ["starter", "backup", "bsquad"] as const) {
      const id = base.players.find((x) => x.role === role)!.player.id;
      const x = planWholeSquad(hrf.players, positions, flat(), { training: t, futureCoaches: new Set([id]) }).players.find((y) => y.player.id === id)!;
      expect(x.role).toBe(role);
      expect(x.futureCoach).toBe(true);
    }
  });

  it("rückt der künftige Trainer als Auffüller in den B-Kader, bleibt er dort gekennzeichnet", () => {
    const t = TRAININGS[8];
    const base = planWholeSquad(hrf.players, positions, flat(), { training: t });
    const coach = base.players.find((x) => x.role === "bsquad" && x.group !== "goal")!.player;
    const html = planViewHtml(planWholeSquad(hrf.players, positions, flat(), { training: t, futureCoaches: new Set([coach.id]) }), [], "deiner Aufstellung");
    const row = section(html, "b").split("<tr ").find((r) => r.includes(`data-detail="${coach.id}"`))!;
    expect(row).toContain("sp-coach");
    expect(section(html, "coach")).toBe("");
  });

  it("vorgeschlagener Trainer: nie überzählig, begründet, als Schritt genannt und als Vorschlag gekennzeichnet", () => {
    const t = TRAININGS[8];
    const inB = planWholeSquad(hrf.players, positions, flat(), { training: t }).players.find((x) => x.role === "bsquad" && x.group !== "goal")!.player;
    const p = planWholeSquad(hrf.players, positions, flat(), { training: t, exclude: new Set([inB.id]), suggestedCoach: { id: inB.id, maxLevel: 5, currentLevel: 3 } });
    const x = p.players.find((y) => y.player.id === inB.id)!;
    expect(x.role).toBe("coach");
    expect(x.futureCoach).toBe(true);
    expect(x.coachSuggested).toBe(true);
    expect(x.reason).toContain("bis Stufe 5");
    expect(p.actions.find((a) => a.kind === "coach")!.players).toEqual([inB.id]);
    const html = planViewHtml(p, [], "deiner Aufstellung");
    expect(section(html, "coach")).toContain(`data-detail="${inB.id}"`);
    expect(html).toContain("Trainer-Vorschlag");
    // eigene Wahl: kein Vorschlag, kein Schritt
    const own = planWholeSquad(hrf.players, positions, flat(), { training: t, exclude: new Set([inB.id]), futureCoaches: new Set([inB.id]) });
    expect(own.players.every((y) => !y.coachSuggested)).toBe(true);
    expect(own.actions.some((a) => a.kind === "coach")).toBe(false);
  });

  it("Einteilung für die Trainingswoche: Stammspieler A, Ersatz und B-Kader B, sonst Rest", () => {
    const p = planWholeSquad(hrf.players, positions, flat(), { training: TRAININGS[8] });
    const tiers = tiersFromPlan(p);
    expect(tiers.size).toBe(hrf.players.length);
    for (const x of p.players) expect(tiers.get(x.player.id)).toBe(x.role === "starter" ? "A" : x.role === "backup" || x.role === "bsquad" ? "B" : "R");
    expect([...tiers.values()].filter((v) => v === "A").length).toBe(11);
    expect([...tiers.values()].filter((v) => v === "B").length).toBeLessThanOrEqual(B_SIZE);
  });

  it("Torhüter stehen im Tor, Feldspieler nicht", () => {
    const isKeeper = (p: Player) => p.keeper >= Math.max(p.defending, p.playmaking, p.winger, p.passing, p.scoring);
    for (const x of plan.players) if (x.role !== "starter") expect(x.group === "goal").toBe(isKeeper(x.player));
  });

  it("Überzählige kosten Gehalt, und dafür gibt es einen Schritt „verkaufen“", () => {
    const surplus = plan.players.filter((x) => x.role === "surplus" && x.player.injury <= 0);
    expect(plan.surplusSalary).toBeCloseTo(surplus.reduce((s, x) => s + x.player.salary, 0), 6);
    if (surplus.length) expect(plan.actions.some((a) => a.kind === "sell" && a.players.length === surplus.length)).toBe(true);
  });

  it("ein junger Spieler, der stark wächst, ist Talent statt überzählig", () => {
    const young = plan.players.find((x) => x.role === "surplus" && x.player.age <= 21 && x.group !== "goal");
    if (!young) return;
    const grown = planWholeSquad(hrf.players, positions, flat({ [young.player.id]: 4 }));
    const x = grown.players.find((y) => y.player.id === young.player.id)!;
    expect(["talent", "backup", "bsquad"]).toContain(x.role);
    if (x.role === "talent") expect(grown.actions.some((a) => a.kind === "develop" && a.players.includes(x.player.id))).toBe(true);
  });

  it("fehlt Ersatz, nennt der Plan die Lücke", () => {
    // nur die Elf plus ein Torwart: alle Feldgruppen ohne Ersatz
    const eleven = hrf.players.filter((p) => positions.some((q) => q.playerId === p.id));
    const p2 = planWholeSquad(eleven, positions, flat());
    const field = p2.groups.filter((g) => g.group !== "goal");
    expect(field.every((g) => g.missing === 1)).toBe(true);
    expect(p2.actions.filter((a) => a.kind === "fill").length).toBe(p2.groups.length);
    expect(p2.groups.find((g) => g.group === "goal")!.status).toBe("gap");
  });

  it("ein abbauender Stammspieler bekommt einen Nachfolger-Schritt", () => {
    const st = positions.find((p) => p.role !== Role.keeper)!.playerId;
    const p3 = planWholeSquad(hrf.players, positions, flat({ [st]: -3 }));
    expect(p3.actions.some((a) => a.kind === "successor" && a.players.includes(st))).toBe(true);
  });
});

describe("Talente mit Training", () => {
  const t = TRAININGS[8];
  const base = planWholeSquad(hrf.players, positions, flat(), { training: t });
  const roles = (p: ReturnType<typeof planWholeSquad>) => p.players.map((x) => [x.player.id, x.role]).sort();

  it("ohne trainedProjection bleibt alles wie bisher", () => {
    expect(base.players.every((x) => x.laterTrained === undefined)).toBe(true);
    const same = planWholeSquad(hrf.players, positions, flat(), { training: t, trainedProjection: flat() });
    expect(roles(same)).toEqual(roles(base));
  });

  it("junger Überzähliger wird mit Training zum Talent und hat keinen Trainingsplatz", () => {
    // ein junger Feldspieler, der überzählig ist (per eigener Einteilung „–“ aus dem B-Kader gehalten)
    const young = base.players.filter((x) => x.player.age <= 21 && x.group !== "goal" && (x.role === "surplus" || x.role === "bsquad")).sort((a, b) => a.player.age - b.player.age)[0]?.player;
    expect(young).toBeDefined();
    const own = { [young.id]: "R" as const };
    const off = planWholeSquad(hrf.players, positions, flat(), { training: t, own }).players.find((x) => x.player.id === young.id)!;
    expect(off.role).toBe("surplus");
    const p = planWholeSquad(hrf.players, positions, flat(), { training: t, own, trainedProjection: flat({ [young.id]: 4 }) });
    const x = p.players.find((y) => y.player.id === young.id)!;
    expect(x.role).toBe("talent");
    expect(x.laterTrained!).toBeGreaterThan(x.later);
    expect(x.trainingSlot).toBe(false);
    expect(x.reason).toContain("noch keinen Trainingsplatz");
    // „Nicht trainieren“: dann zählt die Trainings-Prognose nicht
    const ex = planWholeSquad(hrf.players, positions, flat(), { training: t, exclude: new Set([young.id]), trainedProjection: flat({ [young.id]: 4 }) });
    expect(ex.players.find((y) => y.player.id === young.id)!.role).toBe("surplus");
  });

  it("Torhüter zählen mit Training nur im Torwarttraining", () => {
    const k = base.players.find((x) => x.group === "goal" && x.role !== "starter" && x.player.age <= 21);
    if (!k) return;
    const p = planWholeSquad(hrf.players, positions, flat(), { training: t, trainedProjection: flat({ [k.player.id]: 4 }) });
    expect(p.players.find((y) => y.player.id === k.player.id)!.laterTrained).toBeUndefined();
    const q = planWholeSquad(hrf.players, positions, flat(), { training: TRAININGS[9], trainedProjection: flat({ [k.player.id]: 4 }) });
    expect(q.players.find((y) => y.player.id === k.player.id)!.laterTrained).toBeDefined();
  });

  it("mit 22 kann ein Spieler noch Talent sein", () => {
    const young = base.players.filter((x) => x.player.age <= 21 && x.group !== "goal" && (x.role === "surplus" || x.role === "bsquad")).sort((a, b) => a.player.age - b.player.age)[0].player;
    const players = hrf.players.map((p) => (p.id === young.id ? { ...p, age: 22 } : p));
    const p = planWholeSquad(players, positions, flat(), { training: t, own: { [young.id]: "R" }, trainedProjection: flat({ [young.id]: 4 }) });
    expect(p.players.find((y) => y.player.id === young.id)!.role).toBe("talent");
  });

  it("über der Talent-Grenze zählt nur die normale Prognose", () => {
    const old = base.players.find((x) => x.role === "surplus" && x.player.age > TALENT_MAX_AGE);
    if (!old) return;
    const p = planWholeSquad(hrf.players, positions, flat(), { training: t, trainedProjection: flat({ [old.player.id]: 4 }) });
    const x = p.players.find((y) => y.player.id === old.player.id)!;
    expect(x.role).toBe("surplus");
    expect(x.laterTrained).toBeUndefined();
  });

  it("Talente zählen auch, wenn sie schon eine andere Rolle haben (früher „Talent (0)“)", () => {
    const b = base.players.find((x) => x.role === "bsquad" && x.group !== "goal" && x.player.age <= 21)!.player;
    const p = planWholeSquad(hrf.players, positions, flat(), { training: t, trainedProjection: flat({ [b.id]: 4 }) });
    const x = p.players.find((y) => y.player.id === b.id)!;
    expect(x.role).toBe("bsquad");
    expect(x.talent?.withTraining).toBe(true);
    const ids = p.players.filter((y) => y.talent).map((y) => y.player.id);
    expect(ids).toContain(b.id);
    expect([...p.actions.find((a) => a.kind === "develop")!.players].sort()).toEqual([...ids].sort());
    // ein junger Stammspieler, der nicht wächst, misst sich nur an sich selbst und ist kein Talent
    expect(p.players.some((y) => y.role === "starter" && y.talent)).toBe(false);
    const html = planViewHtml(p, [], "deiner Aufstellung", { slot: (id) => (id === b.id ? { full: false, where: "Freundschaftsspiel" } : null) });
    const table = section(html, "b");
    expect(table).toContain(`data-detail="${b.id}"`);
    // Trainingsplatz als Wort statt als Dreieck
    expect(table).toContain(">halb</span>");
    expect(html).not.toContain("△");
  });

  it("B-Kader mit Trainingsplatz bleibt B-Kader", () => {
    const b = base.players.find((x) => x.role === "bsquad" && x.group !== "goal" && x.player.age <= 21)!;
    expect(b).toBeDefined();
    const p = planWholeSquad(hrf.players, positions, flat(), { training: t, trainedProjection: flat({ [b.player.id]: 4 }) });
    const x = p.players.find((y) => y.player.id === b.player.id)!;
    expect(x.role).toBe("bsquad");
    expect(x.trainingSlot).toBe(true);
  });
});

describe("Einteilung in A- und B-Kader", () => {
  const t = TRAININGS[8];
  const mid = hrf.players.find((p) => p.keeper < p.playmaking && !positions.some((x) => x.playerId === p.id))!;
  const clone = (id: number, extra: Partial<Player> = {}): Player => ({ ...mid, id, name: `Neu ${id}`, age: 19, injury: -1, transferListed: false, ...extra });
  // acht Auffüller mit viel Trainingsnutzen, damit der B-Kader sicher voll ist
  const crowd = Array.from({ length: 8 }, (_, i) => clone(910000 + i, { age: 24, playmaking: 6, defending: 1, winger: 1, passing: 1, scoring: 1 }));
  const role = (p: ReturnType<typeof planWholeSquad>, id: number) => p.players.find((x) => x.player.id === id)!.role;
  const kid = clone(920000, { age: 17, keeper: 1, playmaking: 1, defending: 2, winger: 2, passing: 2, scoring: 1, setPieces: 1, form: 5, experience: 1 });
  const players = [...hrf.players, ...crowd, kid];

  it("ein Talent ohne Sterne kommt vor Auffüllern mit mehr Trainingsnutzen in den B-Kader (Fall Wildmann)", () => {
    const before = planWholeSquad(players, positions, flat(), { training: t });
    expect(role(before, kid.id)).toBe("surplus");
    const p = planWholeSquad(players, positions, flat(), { training: t, trainedProjection: flat({ [kid.id]: 12 }) });
    expect(role(p, kid.id)).toBe("bsquad");
    expect(tiersFromPlan(p).get(kid.id)).toBe("B");
    expect([...tiersFromPlan(p).values()].filter((x) => x === "B")).toHaveLength(B_SIZE);
  });
  it("gibt es mehr Talente als Plätze, warten die übrigen; Sterne gehen vor", () => {
    const kids = Array.from({ length: 14 }, (_, i) => clone(930000 + i, { age: 17, playmaking: 2, defending: 3, winger: 1, passing: 1, scoring: 1 }));
    const grow = flat(Object.fromEntries(kids.map((k) => [k.id, 6])));
    const last = kids[13].id;
    const p = planWholeSquad([...hrf.players, ...kids], positions, flat(), { training: t, trainedProjection: grow, stars: new Map([[last, 1]]) });
    expect(role(p, last)).toBe("bsquad");
    const wait = p.players.filter((x) => x.role === "talent");
    expect(wait.length).toBeGreaterThan(0);
    expect(nextStep(wait[0], null)).toContain("Warteliste");
    expect(section(planViewHtml(p, [], "deiner Aufstellung"), "wait")).toContain("Warteliste");
  });
  it("eigene Wahl: B gilt immer, auch über 11 hinaus; – auch für den Ersatz; A zählt nicht", () => {
    const base = planWholeSquad(players, positions, flat(), { training: t });
    const own = Object.fromEntries([...crowd, kid].map((p) => [p.id, "B" as const]));
    const p = planWholeSquad(players, positions, flat(), { training: t, own });
    for (const x of [...crowd, kid]) expect(tiersFromPlan(p).get(x.id)).toBe("B");
    const backup = base.players.find((x) => x.role === "backup")!.player.id;
    const q = planWholeSquad(players, positions, flat(), { training: t, own: { [backup]: "R", [kid.id]: "A" } });
    expect(tiersFromPlan(q).get(backup)).toBe("R");
    expect(tiersFromPlan(q).get(kid.id)).toBe("R");
  });
  it("Transferliste: nie im B-Kader; lange verletzt: eigener Abschnitt statt „Abgeben“", () => {
    const listed = clone(940000, { playmaking: 9, transferListed: true });
    const hurt = clone(940001, { age: 27, playmaking: 9, injury: 5 });
    const p = planWholeSquad([...players, listed, hurt], positions, flat(), { training: t, stars: new Map([[listed.id, 3]]) });
    expect(role(p, listed.id)).toBe("surplus");
    expect(p.players.find((x) => x.player.id === listed.id)!.reason).toContain("Transferliste");
    expect(role(p, hurt.id)).toBe("injured");
    expect(p.actions.find((a) => a.kind === "sell")?.players ?? []).not.toContain(hurt.id);
  });
  it("meldet, wenn jemand außerhalb der Elf deutlich stärker ist", () => {
    const ace = clone(950000, { playmaking: 15, form: 7, stamina: 8 });
    const p = planWholeSquad([...hrf.players, ace], positions, flat(), { training: t });
    const a = p.actions.find((x) => x.kind === "lineup" && x.group === "innerMidfield")!;
    expect(a.players[0]).toBe(ace.id);
    const weak = p.players.find((x) => x.player.id === a.players[1])!;
    expect(nextStep(weak, { full: true })).toContain("ist stärker");
  });
  it("jeder Spieler hat einen nächsten Schritt", () => {
    const p = planWholeSquad(players, positions, flat(), { training: t });
    for (const x of p.players) for (const s of [undefined, null, { full: true }, { full: false }]) expect(nextStep(x, s, 0).length).toBeGreaterThan(8);
  });
});
