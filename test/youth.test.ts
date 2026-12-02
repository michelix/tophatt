import { describe, expect, it } from "vitest";
import { assessYouth, hoYouthTraining, parseYouth, parseYouthDb, promotionPlan, rateMyAcademy, trainingAdvice, trainingUsefulness } from "../src/core/youth";

/** Jugendspieler-Abschnitt wie in HOs HRF; Fähigkeiten als [Wert, Max, Max erreicht] */
function yp(id: number, first: string, last: string, o: { age?: number; days?: number; promo?: number; arrival?: string; rating?: number; pos?: number; skills?: Record<string, [string, string, boolean]> } = {}) {
  const lines = [
    `[youthplayer${id}]`,
    `FirstName=${first}`,
    "NickName=",
    `LastName=${last}`,
    `Age=${o.age ?? 16}`,
    `AgeDays=${o.days ?? 10}`,
    `ArrivalDate=${o.arrival ?? "2026-10-25 21:47:00"}`,
    `CanBePromotedIn=${o.promo ?? 80}`,
    "Specialty=0",
    "InjuryLevel=-1",
  ];
  for (const k of ["Keeper", "Defender", "Playmaker", "Winger", "Passing", "Scorer", "SetPieces"]) {
    const [v, m, r] = o.skills?.[k] ?? ["", "", false];
    lines.push(`${k}Skill=${v}`, `${k}SkillIsMaxReached=${r ? "True" : "False"}`, `${k}SkillMax=${m}`);
  }
  if (o.rating !== undefined) lines.push(`YouthMatchID=${id}9`, "YouthMatchDate=2026-11-22 20:00:00", `PositionCode=${o.pos ?? 108}`, "PlayedMinutes=90", `Rating=${o.rating}`);
  return lines.join("\n");
}

const hrf = [
  "[basics]\nTeamID=1",
  yp(1, "Achim", "Schwach", { rating: 1.5 }),
  yp(2, "Luis", "Talent", { rating: 4.5, skills: { Defender: ["", "7", false] } }),
  yp(3, "Hergen", "Gedeckelt", { rating: 2.5, skills: { Playmaker: ["2", "2", true], Defender: ["4", "4", true] } }),
  yp(4, "Manuel", "Neu", { arrival: "2026-11-25 10:00:00" }),
  yp(5, "Otto", "Mittel", { rating: 3 }),
  yp(6, "Wulf", "Torwart", { rating: 1, pos: 100, skills: { Passing: ["5", "", false] } }),
].join("\n");

describe("Jugend", () => {
  it("liest Jugendspieler mit bekannten und unbekannten Fähigkeiten aus der HRF", () => {
    const list = parseYouth(hrf);
    expect(list).toHaveLength(6);
    const t = list.find((p) => p.id === 2)!;
    expect(t.name).toBe("Luis Talent");
    expect(t.skills.defending).toEqual({ value: null, max: 7, maxReached: false, top3: null });
    expect(t.skills.keeper.value).toBeNull();
    expect(t.matches).toHaveLength(1);
    expect(t.matches[0].rating).toBe(4.5);
    expect(list.find((p) => p.id === 3)!.skills.playmaking).toEqual({ value: 2, max: 2, maxReached: true, top3: null });
  });

  it("schlägt den schwächsten zum Entlassen vor, schützt Talente und Neue", () => {
    const db = parseYouthDb({
      youthMatches: [
        { id: 1, youthmatchid: 11, youthmatchdate: "2026-11-08 20:00:00", positioncode: 107, playedminutes: 90, rating: 1.5 },
        { id: 1, youthmatchid: 12, youthmatchdate: "2026-11-15 20:00:00", positioncode: 104, playedminutes: 90, rating: 1 },
      ],
      youthTop3: [{ id: 6, keepertop3: false, passingtop3: true }],
      youthScout: [{ youthplayer_id: 6, type: 6, skilllevel: 5 }],
    })!;
    const a = assessYouth(parseYouth(hrf, db), new Date("2026-11-29T09:00:00"), 2);
    expect(a[0].player.id).toBe(1);
    expect(a[0].releaseRank).toBe(1);
    expect(a[0].games).toBe(3);
    const by = (id: number) => a.find((x) => x.player.id === id)!;
    expect(by(2).verdict).toBe("keep");
    expect(by(4).verdict).toBe("new");
    expect(by(3).cappedLow).toEqual(["defending", "playmaking"]);
    expect(by(3).verdict).toBe("release");
    // Spiel im Tor zählt nicht, Passspiel 5 ohne bekanntes Maximum heißt mindestens 6
    expect(by(6).games).toBe(0);
    expect(by(6).ceiling).toBe(6);
    expect(by(6).verdict).toBe("keep");
    expect(by(5).verdict).toBe("neutral");
  });

  it("entlässt bei ähnlichen Sternen eher den Älteren: der Jüngere hat mehr Zeit zum Trainieren", () => {
    const t = [yp(1, "Jung", "A", { age: 15, days: 60, rating: 1.5 }), yp(2, "Alt", "B", { age: 17, days: 5, rating: 2 }), yp(3, "Mitte", "C", { age: 16, rating: 3 })].join("\n");
    const a = assessYouth(parseYouth(t), new Date("2026-11-29T09:00:00"), 1);
    expect(a[0].player.name).toBe("Alt B");
  });

  it("Jugendtraining: Stärke im Haupttraining gibt Bonus, ausgereizte trainierte Fähigkeit Abzug", () => {
    const t = [
      yp(1, "Passt", "A", { rating: 2, skills: { Playmaker: ["3", "", false] } }),
      yp(2, "Ausgereizt", "B", { rating: 2, skills: { Playmaker: ["2", "2", true] } }),
      yp(3, "Neutral", "C", { rating: 2 }),
    ].join("\n");
    const now = new Date("2026-11-29T09:00:00");
    const ohne = assessYouth(parseYouth(t), now, 0);
    const mit = assessYouth(parseYouth(t), now, 0, { primary: "playmaking", secondary: "scoring" });
    const sc = (l: typeof mit, id: number) => l.find((x) => x.player.id === id)!.score;
    expect(sc(mit, 1)).toBeGreaterThan(sc(ohne, 1));
    expect(sc(mit, 2)).toBeLessThan(sc(ohne, 2));
    expect(sc(mit, 3)).toBe(sc(ohne, 3));
    expect(mit.find((x) => x.player.id === 1)!.reasons).toContain("passt zum Training: Spielaufbau");
  });

  it("übernimmt das in HO eingetragene Jugendtraining des letzten Jugendspiels", () => {
    const db = parseYouthDb({
      youthMatches: [
        { id: 1, youthmatchid: 11, youthmatchdate: "2026-11-15 20:00:00", positioncode: 107, playedminutes: 90, rating: 2 },
        { id: 1, youthmatchid: 12, youthmatchdate: "2026-11-22 20:00:00", positioncode: 107, playedminutes: 90, rating: 2 },
      ],
      youthTraining: [
        { matchid: 12, matchtyp: 100, training1: 8, training2: 4 },
        { matchid: 11, matchtyp: 100, training1: 9, training2: 2 },
      ],
    })!;
    const t = hoYouthTraining(db)!;
    expect([t.primary, t.secondary]).toEqual(["playmaking", "scoring"]);
    expect(t.date?.getDate()).toBe(22);
    expect(hoYouthTraining(parseYouthDb({ youthMatches: [] }))).toBeNull();
  });

  it("nennt Stufen als Wörter", () => {
    const a = assessYouth(parseYouth(hrf), new Date("2026-11-29T09:00:00"));
    expect(a.find((x) => x.player.id === 3)!.reasons).toContain("Maximum schon erreicht: Verteidigung (schwach), Spielaufbau (erbärmlich)");
    expect(a.find((x) => x.player.id === 2)!.reasons).toContain("Potenzial mindestens gut");
  });

  it("kommt ohne HO-Daten aus (ältere tophatt-data.json)", () => {
    expect(parseYouthDb({ matches: [] })).toBeNull();
    const a = assessYouth(parseYouth(hrf, null), new Date("2026-11-29T09:00:00"));
    expect(a.filter((x) => x.verdict === "release")).toHaveLength(3);
  });

  describe("RMA wie im HO-Jugendmodul", () => {
    // Werte aus dem echten HO-Jugendmodul (Dezember 2026), Namen geändert
    const adler = yp(10, "Wulf", "Adler", {
      age: 16,
      days: 47,
      promo: 84,
      skills: { Defender: ["4", "5", false], Passing: ["5", "", false], Scorer: ["", "4", false] },
    });
    const scout = ["ScoutComment0Text=x", "ScoutComment0Type=6", "ScoutComment0SkillType=5", "ScoutComment0SkillLevel=0"].join("\n");
    const welz = yp(11, "Andi", "Welz", { age: 17, days: 8, promo: 74, skills: { Playmaker: ["2", "2", true] } });

    it("rechnet Potenzial, Scout-Gesamturteil und Alter bei der Beförderung wie HO", () => {
      const [a, w] = parseYouth(`${adler}\n${scout}\n${welz}`);
      const r = rateMyAcademy(a);
      expect(r.daysOver17).toBe(19);
      expect(r.penalty).toBe(190);
      expect(r.score).toBe(2076);
      expect(r.parts.find((x) => x.skill === "passing")).toMatchObject({ potential: 6, source: "current" });
      // unbekannt, Scout sagt „durchschnittlich“: eine Stufe darunter
      expect(r.parts.find((x) => x.skill === "playmaking")).toMatchObject({ potential: 4, source: "assumed" });
      const rw = rateMyAcademy(w);
      expect(rw.daysOver17).toBe(82);
      expect(rw.score).toBe(390);
    });

    it("nimmt Spezialität und Potenzial aus HO, wenn die HRF sie nicht kennt", () => {
      const fresh = yp(12, "Rein", "Hart", { age: 16, days: 20, promo: 92 });
      expect(rateMyAcademy(parseYouth(fresh)[0]).score).toBe(1309);
      const db = parseYouthDb({
        youthMatches: [],
        youthSpecialty: [{ id: 12, specialty: 2 }],
        youthScout: [{ youthplayer_id: 12, type: 5, skilltype: 4, skilllevel: 6 }],
      })!;
      const p = parseYouth(fresh, db)[0];
      expect(p.specialty).toBe(2);
      expect(p.skills.playmaking.max).toBe(6);
      expect(rateMyAcademy(p).score).toBe(Math.round(1309 + 200 + 200 * (0.87 ** 4 + 0.87 ** 3 + 0.87 ** 2)));
    });

    it("wertet hohen RMA als Talent und plant die Beförderungen", () => {
      const now = new Date("2026-12-02T06:00:00");
      const ps = parseYouth(`${adler}\n${scout}\n${welz}`);
      const a = assessYouth(ps, now);
      expect(a.find((x) => x.player.id === 10)!.reasons).toContain("RMA 2076: überdurchschnittlich");
      expect(a.find((x) => x.player.id === 11)!.reasons).toContain("bei der Beförderung 82 Tage über 17");
      const plan = promotionPlan(ps, now);
      expect(plan.map((e) => e.player.id)).toEqual([11, 10]);
      expect(plan[0]).toMatchObject({ age: 17, ageDays: 82, daysOver17: 82 });
    });
  });

  describe("Trainingsempfehlung", () => {
    it("rechnet den Trainingsnutzen wie HO: mit 15 zählt das Maximum, mit 17 nichts mehr", () => {
      const [young, old, capped] = parseYouth(
        [
          yp(20, "Jung", "Eins", { age: 15, days: 0, skills: { Playmaker: ["2", "6", false] } }),
          yp(21, "Alt", "Zwei", { age: 17, days: 1, skills: { Playmaker: ["4", "6", false] } }),
          yp(22, "Deckel", "Drei", { age: 15, days: 0, skills: { Playmaker: ["3", "3", true] } }),
        ].join("\n"),
      );
      // 224 Tage bis 17: Maximum 6 → 6,99 × 100 + 100 × 2
      expect(trainingUsefulness(young, "playmaking")).toBe(899);
      expect(trainingUsefulness(old, "playmaking")).toBe(0);
      expect(trainingUsefulness(capped, "playmaking")).toBe(0);
    });

    it("empfiehlt Haupt- und Nebentraining nach Summe und vergleicht mit dem eigenen", () => {
      const ps = parseYouth(
        [
          yp(30, "A", "Pass", { age: 15, days: 10, skills: { Passing: ["3", "7", false] } }),
          yp(31, "B", "Pass", { age: 15, days: 20, skills: { Passing: ["2", "6", false], Defender: ["2", "5", false] } }),
          yp(32, "C", "Def", { age: 15, days: 30, skills: { Defender: ["3", "6", false] } }),
        ].join("\n"),
      );
      const tr = { primary: "scoring" as const, secondary: null };
      const adv = trainingAdvice(assessYouth(ps, new Date("2026-12-02T06:00:00"), 0, tr), tr);
      expect(adv.best).toEqual({ primary: "passing", secondary: "defending" });
      expect(adv.options[0].players.map((b) => b.player.id)).toEqual([30, 31, 32]);
      expect(adv.currentValue).toBeLessThan(adv.bestValue);
    });
  });
});

