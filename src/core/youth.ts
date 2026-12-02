// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Jugend: Nachwuchsspieler aus der HRF ([youthplayerNNN], wie HO sie schreibt) und, wenn vorhanden,
// Spielbewertungen, Top-3-Fähigkeiten und Scout-Gesamturteil aus der HO-Datenbank (TopHattSync).
// Daraus eine Einschätzung, welcher Spieler am wenigsten verspricht, wenn ein Platz für den Scout frei werden muss.
// HO kann nur Aufstellungen der A-Mannschaft hochladen, deshalb ist die Seite eine reine Analyse.

import { parseSections } from "./hrf";
import { loc } from "./locale";
import { levelName } from "./staff";

export type YouthSkill = "keeper" | "defending" | "playmaking" | "winger" | "passing" | "scoring" | "setPieces";

export const YOUTH_SKILL_DE: Record<YouthSkill, string> = {
  keeper: "Torwart",
  defending: "Verteidigung",
  playmaking: "Spielaufbau",
  winger: "Flügelspiel",
  passing: "Passspiel",
  scoring: "Torschuss",
  setPieces: "Standards",
};

export const YOUTH_SKILLS: YouthSkill[] = ["keeper", "defending", "playmaking", "winger", "passing", "scoring", "setPieces"];

/** Schlüsselpräfix in der HRF je Fähigkeit (HOs HRFStringBuilder) */
const HRF_SKILL: Record<YouthSkill, string> = {
  keeper: "keeperskill",
  defending: "defenderskill",
  playmaking: "playmakerskill",
  winger: "wingerskill",
  passing: "passingskill",
  scoring: "scorerskill",
  setPieces: "setpiecesskill",
};

/** Spielfeldgröße der Jugendmannschaft in Hattrick */
export const YOUTH_SQUAD_MAX = 18;

export interface YouthSkillInfo {
  /** aktueller Wert, null = unbekannt */
  value: number | null;
  /** Maximum (Potenzial), null = unbekannt */
  max: number | null;
  maxReached: boolean;
  /** laut Scout eine der drei besten Fähigkeiten; null = unbekannt */
  top3: boolean | null;
}

export interface YouthMatch {
  matchId: number;
  date: Date;
  position: number;
  minutes: number;
  rating: number;
}

export interface YouthPlayer {
  id: number;
  name: string;
  age: number;
  ageDays: number;
  arrival: Date | null;
  /** Tage, bis er in die A-Mannschaft hochgestuft werden kann (≤ 0 = jetzt) */
  promotableIn: number;
  specialty: number;
  injury: number;
  skills: Record<YouthSkill, YouthSkillInfo>;
  /** Jugendspiele, neueste zuerst (aus HO-Datenbank, sonst nur das letzte aus der HRF) */
  matches: YouthMatch[];
  /** Gesamturteil des Scouts in Hattrick-Stufen (Kommentar „durchschnittlich“ usw.), null = keins */
  scoutOverall: number | null;
}

/** Zusatzdaten aus tophatt-data.json */
export interface YouthDbData {
  matches: Map<number, YouthMatch[]>;
  top3: Map<number, Partial<Record<YouthSkill, boolean | null>>>;
  scoutOverall: Map<number, number>;
  /** Potenzial laut Scout-Kommentar (Typ 5), falls Hattrick das Maximum nicht mitliefert */
  scoutMax: Map<number, Partial<Record<YouthSkill, number>>>;
  /** Spezialität, die HO kennt (YOUTHPLAYER.SPECIALTY oder Scout-Kommentar Typ 9), auch wenn die HRF 0 schreibt */
  specialty: Map<number, number>;
  /** Jugendtraining, das der Nutzer in HO je Jugendspiel einträgt (Tabelle YOUTHTRAINING) */
  training: { matchId: number; primary: number | null; secondary: number | null }[];
}

const hrfNum = (p: Map<string, string>, k: string): number | null => {
  const v = p.get(k);
  if (v === undefined || v === "" || v === "null") return null;
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const hrfDate = (v: string | undefined): Date | null => {
  if (!v) return null;
  const d = new Date(v.replace(" ", "T"));
  return isNaN(d.getTime()) ? null : d;
};

/** Skill-Nummern der Scout-Kommentare (HO ScoutCommentSkillTypeID) */
const SCOUT_SKILL: Record<number, YouthSkill> = { 1: "keeper", 3: "defending", 4: "playmaking", 5: "winger", 6: "scoring", 7: "setPieces", 8: "passing" };

interface ScoutInfo {
  overall: number | null;
  max: Partial<Record<YouthSkill, number>>;
  specialty: number;
}

/** Scout-Kommentare aus der HRF (ScoutComment0Type …), wie HO sie liest. Beim Gesamturteil (Typ 6) steht die Stufe in SkillType. */
function hrfScout(p: Map<string, string>): ScoutInfo {
  const out: ScoutInfo = { overall: null, max: {}, specialty: 0 };
  for (let i = 0; i < 20; i++) {
    const type = hrfNum(p, `scoutcomment${i}type`);
    if (type === null) {
      if (!p.has(`scoutcomment${i}text`)) break;
      continue;
    }
    const st = hrfNum(p, `scoutcomment${i}skilltype`);
    const lvl = hrfNum(p, `scoutcomment${i}skilllevel`);
    if (type === 6 && st !== null) out.overall = st;
    else if (type === 5 && st !== null && lvl !== null && SCOUT_SKILL[st]) out.max[SCOUT_SKILL[st]] = lvl;
    else if (type === 9 && st !== null && st > 0) out.specialty = st;
  }
  return out;
}

export function parseYouth(hrfText: string, db?: YouthDbData | null): YouthPlayer[] {
  const out: YouthPlayer[] = [];
  for (const s of parseSections(hrfText)) {
    const m = /^youthplayer(\d+)$/.exec(s.name);
    if (!m) continue;
    const p = s.props;
    const id = Number(m[1]);
    const top3 = db?.top3.get(id) ?? {};
    const scout = hrfScout(p);
    const scoutMax = { ...scout.max, ...(db?.scoutMax.get(id) ?? {}) };
    const skills = {} as Record<YouthSkill, YouthSkillInfo>;
    for (const k of YOUTH_SKILLS) {
      const key = HRF_SKILL[k];
      skills[k] = {
        value: hrfNum(p, key),
        // wie HO: Potenzial aus dem Scout-Kommentar, solange Hattrick kein Maximum nennt
        max: hrfNum(p, key + "max") ?? scoutMax[k] ?? null,
        maxReached: (p.get(key + "ismaxreached") ?? "").toLowerCase() === "true",
        top3: top3[k] ?? null,
      };
    }
    const last: YouthMatch[] = [];
    const rating = hrfNum(p, "rating");
    const lastDate = hrfDate(p.get("youthmatchdate"));
    if (rating !== null && lastDate) {
      last.push({ matchId: hrfNum(p, "youthmatchid") ?? 0, date: lastDate, position: hrfNum(p, "positioncode") ?? 0, minutes: hrfNum(p, "playedminutes") ?? 0, rating });
    }
    // Spiele aus der Datenbank und das letzte aus der HRF zusammenführen (HRF kann neuer sein)
    const all = new Map<string, YouthMatch>();
    for (const x of [...(db?.matches.get(id) ?? []), ...last]) all.set(x.matchId ? `id${x.matchId}` : `d${x.date.getTime()}`, x);
    const name = [p.get("firstname"), p.get("nickname") ? `'${p.get("nickname")}'` : "", p.get("lastname")].filter(Boolean).join(" ");
    out.push({
      id,
      name,
      age: hrfNum(p, "age") ?? 0,
      ageDays: hrfNum(p, "agedays") ?? 0,
      arrival: hrfDate(p.get("arrivaldate")),
      promotableIn: hrfNum(p, "canbepromotedin") ?? 0,
      specialty: hrfNum(p, "specialty") || db?.specialty.get(id) || scout.specialty,
      injury: hrfNum(p, "injurylevel") ?? -1,
      skills,
      matches: [...all.values()].sort((a, z) => z.date.getTime() - a.date.getTime()),
      scoutOverall: db?.scoutOverall.get(id) ?? scout.overall,
    });
  }
  return out;
}

type Row = Record<string, unknown>;
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

/** Liest die Jugend-Abschnitte aus tophatt-data.json (fehlen bei älteren Exporten: dann null) */
export function parseYouthDb(raw: Record<string, unknown>): YouthDbData | null {
  if (!Array.isArray(raw.youthMatches)) return null;
  const matches = new Map<number, YouthMatch[]>();
  for (const r of raw.youthMatches as Row[]) {
    if (r.rating === null || r.rating === undefined) continue;
    const id = n(r.id);
    const list = matches.get(id) ?? [];
    list.push({ matchId: n(r.youthmatchid), date: new Date(String(r.youthmatchdate ?? "").replace(" ", "T")), position: n(r.positioncode), minutes: n(r.playedminutes), rating: n(r.rating) });
    matches.set(id, list);
  }
  const top3 = new Map<number, Partial<Record<YouthSkill, boolean | null>>>();
  const cols: Record<YouthSkill, string> = { keeper: "keepertop3", defending: "defendertop3", playmaking: "playmakertop3", winger: "wingertop3", passing: "passingtop3", scoring: "scorertop3", setPieces: "setpiecestop3" };
  for (const r of Array.isArray(raw.youthTop3) ? (raw.youthTop3 as Row[]) : []) {
    const t: Partial<Record<YouthSkill, boolean | null>> = {};
    for (const k of YOUTH_SKILLS) t[k] = typeof r[cols[k]] === "boolean" ? (r[cols[k]] as boolean) : null;
    top3.set(n(r.id), t);
  }
  const scoutOverall = new Map<number, number>();
  const scoutMax = new Map<number, Partial<Record<YouthSkill, number>>>();
  const specialty = new Map<number, number>();
  for (const r of Array.isArray(raw.youthScout) ? (raw.youthScout as Row[]) : []) {
    const id = n(r.youthplayer_id);
    // Typ 6 = „Durchschnittliches Fähigkeitsniveau“ (HO CommentType.AVERAGE_SKILL_LEVEL)
    if (n(r.type) === 6 && r.skilllevel !== null) scoutOverall.set(id, n(r.skilllevel));
    // Typ 5 = Potenzial einer Fähigkeit, Typ 9 = Spezialität (Nummer in SKILLTYPE)
    const skill = SCOUT_SKILL[n(r.skilltype)];
    if (n(r.type) === 5 && skill && r.skilllevel !== null && r.skilllevel !== undefined) scoutMax.set(id, { ...scoutMax.get(id), [skill]: n(r.skilllevel) });
    if (n(r.type) === 9 && n(r.skilltype) > 0) specialty.set(id, n(r.skilltype));
  }
  for (const r of Array.isArray(raw.youthSpecialty) ? (raw.youthSpecialty as Row[]) : []) if (n(r.specialty) > 0) specialty.set(n(r.id), n(r.specialty));
  const training = (Array.isArray(raw.youthTraining) ? (raw.youthTraining as Row[]) : []).map((r) => ({
    matchId: n(r.matchid),
    primary: r.training1 === null || r.training1 === undefined ? null : n(r.training1),
    secondary: r.training2 === null || r.training2 === undefined ? null : n(r.training2),
  }));
  return { matches, top3, scoutOverall, scoutMax, specialty, training };
}

// --- RMA (Rate My Academy) --------------------------------------------------------------
// Wie HO (YouthPlayer.calculateRateMyAcademyScore, Spalte „RMA“ im Jugendmodul): Punkte je Fähigkeit bis zum
// Potenzial, die höheren Stufen zählen mehr; Feldspieler- oder Torwartwert, je nachdem was höher ist;
// dazu die Spezialität und ein Abzug für jeden Tag, den der Spieler bei der frühesten Beförderung älter als 17 ist.

/** Gewicht je Fähigkeit (HO) */
export const RMA_WEIGHT: Record<YouthSkill, number> = { keeper: 130, defending: 230, playmaking: 200, winger: 140, passing: 180, scoring: 210, setPieces: 40 };
/** HOs Farbstufen: ab 2000 überdurchschnittlich, ab 2400 hoch, ab 3000 sehr hoch */
export const RMA_GOOD = 2000;
export const RMA_HIGH = 2400;
export const RMA_TOP = 3000;
/** Hattrick-Jahr in Tagen */
export const YEAR_DAYS = 112;
/** Spezialitätsnummer, die HO als „Balleroberer“ (Regainer) führt und schwächer wertet */
const REGAINER = 8;

export interface RmaPart {
  skill: YouthSkill;
  /** Stufe, bis zu der gezählt wird */
  potential: number;
  /** max = Maximum bekannt, current = aktuelle Stufe + 1, assumed = geschätzt */
  source: "max" | "current" | "assumed";
  points: number;
}

export interface Rma {
  /** Endwert wie in HO */
  score: number;
  field: number;
  keeper: number;
  specialtyBonus: number;
  /** Alter bei der frühesten Beförderung in Tagen (Jahre × 112 + Tage) */
  ageAtPromotion: number;
  /** Tage über 17 bei der frühesten Beförderung (0 = jünger) */
  daysOver17: number;
  /** Abzug fürs Alter (10 je Tag über 17, nur ab 16 Jahren) */
  penalty: number;
  parts: RmaPart[];
}

/** Alter bei der frühesten Beförderung, in Tagen gezählt (17 Jahre = 1904) */
export const ageAtPromotion = (p: YouthPlayer) => p.age * YEAR_DAYS + p.ageDays + Math.max(0, p.promotableIn);

export function rateMyAcademy(p: YouthPlayer): Rma {
  let field = 0;
  let keeper = 0;
  const parts: RmaPart[] = [];
  for (const k of YOUTH_SKILLS) {
    const s = p.skills[k];
    let potential: number;
    let source: RmaPart["source"];
    if (s.max !== null) {
      potential = s.max;
      source = "max";
    } else if (s.value !== null) {
      potential = s.value + 1;
      source = "current";
    } else {
      // unbekannt: Torwart 1, Standards 3, sonst Gesamturteil des Scouts − 1, ohne Urteil 3
      potential = k === "keeper" ? 1 : k === "setPieces" ? 3 : p.scoutOverall !== null ? p.scoutOverall - 1 : 3;
      source = "assumed";
    }
    let points = 0;
    for (let lvl = 1; lvl <= potential; lvl++) points += RMA_WEIGHT[k] * Math.pow(0.87, 8 - lvl);
    parts.push({ skill: k, potential, source, points });
    if (k === "keeper") keeper += points * 2.2;
    else if (k === "defending" || k === "setPieces") {
      field += points;
      keeper += points * 2.2;
    } else field += points;
  }
  let specialtyBonus = 0;
  if (p.specialty > 0) {
    specialtyBonus = p.specialty === REGAINER ? 100 : 200;
    field += specialtyBonus;
    keeper += 100;
  }
  const atPromotion = ageAtPromotion(p);
  const daysOver17 = Math.max(0, atPromotion - 17 * YEAR_DAYS);
  // HO zieht erst ab 16 Jahren ab; befördert wird frühestens mit 17, die Differenz ist also nie negativ
  const penalty = p.age >= 16 ? 10 * daysOver17 : 0;
  return { score: Math.round(Math.max(field, keeper)) - penalty, field, keeper, specialtyBonus, ageAtPromotion: atPromotion, daysOver17, penalty, parts };
}

// --- Einschätzung -------------------------------------------------------------------

export type YouthVerdict = "keep" | "new" | "release" | "neutral";

export interface YouthAssessment {
  player: YouthPlayer;
  /** gewichteter Schnitt der Sterne (Minuten/90), null = noch kein Spiel */
  avgStars: number | null;
  /** Anzahl Spiele mit Bewertung */
  games: number;
  /** höchstes bekanntes Potenzial (Top-3 bevorzugt), null = unbekannt */
  ceiling: number | null;
  ceilingSkill: YouthSkill | null;
  /** Fähigkeiten, deren Maximum schon bei höchstens „schwach“ erreicht ist */
  cappedLow: YouthSkill[];
  daysHere: number | null;
  /** höher = mehr Aussicht */
  score: number;
  verdict: YouthVerdict;
  /** RMA-Wert wie in HO */
  rma: Rma;
  /** Rang unter den Entlass-Kandidaten (1 = zuerst entlassen), sonst 0 */
  releaseRank: number;
  reasons: string[];
}

/** Ab diesem Potenzial (passabel) ist ein Spieler für die A-Mannschaft interessant */
export const KEEP_CEILING = 6;
/** Wer kürzer da ist, wird nicht zum Entlassen vorgeschlagen */
export const NEW_DAYS = 14;
const LOW_CAP = 4;
const KEEPER_POS = 100;
/** Abzug je Lebensjahr über 15½ */
const AGE_WEIGHT = 0.6;
const AGE_BASE = 15.5;
/** RMA eines frischen 15-Jährigen ohne Aufgedecktes (alles geschätzt): Nullpunkt für den Bonus */
const RMA_BASE = 1300;
/** Bonus/Abzug je 500 RMA-Punkte über/unter RMA_BASE */
const RMA_FACTOR = 0.4;

/** Jugendtraining laut Hattrick: Haupt- und Nebentraining (Nebentraining wirkt schwächer) */
export interface YouthTraining {
  primary: YouthSkill | null;
  secondary: YouthSkill | null;
}

/** HO-Trainingsart (core.constants.TrainingType) → Fähigkeit, die sie im Jugendtraining hebt */
const TRAINING_SKILL: Record<number, YouthSkill> = {
  2: "setPieces", 3: "defending", 4: "scoring", 5: "winger", 6: "scoring", 7: "passing", 8: "playmaking", 9: "keeper", 10: "passing", 11: "defending", 12: "winger",
};

/** Jugendtraining aus HO: das des zuletzt gespielten Jugendspiels, für das eins eingetragen ist */
export function hoYouthTraining(db: YouthDbData | null): (YouthTraining & { date: Date | null }) | null {
  if (!db?.training.length) return null;
  const dates = new Map<number, Date>();
  for (const list of db.matches.values()) for (const m of list) dates.set(m.matchId, m.date);
  const withData = db.training.filter((t) => t.primary !== null || t.secondary !== null);
  if (!withData.length) return null;
  const time = (t: { matchId: number }) => dates.get(t.matchId)?.getTime() ?? 0;
  const last = [...withData].sort((a, z) => time(z) - time(a) || z.matchId - a.matchId)[0];
  return {
    primary: last.primary !== null ? (TRAINING_SKILL[last.primary] ?? null) : null,
    secondary: last.secondary !== null ? (TRAINING_SKILL[last.secondary] ?? null) : null,
    date: dates.get(last.matchId) ?? null,
  };
}

export function assessYouth(players: YouthPlayer[], now: Date, candidates = 3, training: YouthTraining = { primary: null, secondary: null }): YouthAssessment[] {
  // Spiele im Tor zählen nicht, wenn Torwart laut Scout nicht zu seinen Stärken gehört (Notbesetzung)
  const counted = (p: YouthPlayer) => p.matches.filter((m) => m.minutes > 0 && !(m.position === KEEPER_POS && p.skills.keeper.top3 === false));
  const rated = players.flatMap(counted);
  const w = (m: YouthMatch) => Math.min(90, m.minutes) / 90;
  const sumW = rated.reduce((s, m) => s + w(m), 0);
  // Mannschaftsschnitt als Ausgangswert: ein einzelnes Spiel sagt wenig
  const teamMean = sumW > 0 ? rated.reduce((s, m) => s + m.rating * w(m), 0) / sumW : 3;

  const list = players.map((p): YouthAssessment => {
    const games = counted(p);
    const gw = games.reduce((s, m) => s + w(m), 0);
    const avgStars = gw > 0 ? games.reduce((s, m) => s + m.rating * w(m), 0) / gw : null;
    const shrunk = (games.reduce((s, m) => s + m.rating * w(m), 0) + teamMean) / (gw + 1);

    const known = YOUTH_SKILLS.filter((k) => p.skills[k].max !== null || p.skills[k].value !== null);
    const top = known.filter((k) => p.skills[k].top3 === true);
    const pool = top.length ? top : known;
    let ceiling: number | null = null;
    let ceilingSkill: YouthSkill | null = null;
    for (const k of pool) {
      const s = p.skills[k];
      // Maximum unbekannt, aber noch nicht erreicht: mindestens eine Stufe über dem aktuellen Wert
      const c = s.max ?? (s.maxReached ? s.value! : s.value! + 1);
      if (ceiling === null || c > ceiling) {
        ceiling = c;
        ceilingSkill = k;
      }
    }
    const cappedLow = YOUTH_SKILLS.filter((k) => p.skills[k].maxReached && p.skills[k].max !== null && p.skills[k].max! <= LOW_CAP);
    const topAllLow = top.length > 0 && top.every((k) => p.skills[k].max !== null && p.skills[k].max! <= LOW_CAP);

    let score = shrunk;
    if (ceiling !== null) score += Math.max(0, ceiling - 5) * 0.8;
    score -= 0.4 * Math.min(2, cappedLow.length);
    if (topAllLow) score -= 1;
    // Gesamturteil des Scouts: für 15–16-Jährige ist „schwach“ (4) normal, alles darüber ein gutes Zeichen
    if (p.scoutOverall !== null) score += (p.scoutOverall - 4) * 0.7;
    if (p.specialty > 0) score += 0.3;
    // Training: Wer seine Stärken in den trainierten Fähigkeiten hat, holt am meisten heraus
    const fit: YouthSkill[] = [];
    const spent: YouthSkill[] = [];
    for (const [k, weight] of [[training.primary, 1], [training.secondary, 0.5]] as [YouthSkill | null, number][]) {
      if (!k) continue;
      const s = p.skills[k];
      if (s.maxReached && s.max !== null && s.max <= LOW_CAP) {
        score -= 0.3 * weight;
        spent.push(k);
      } else if (s.value !== null || s.max !== null || s.top3 === true) {
        score += weight * (0.4 + (s.top3 === true || (s.max ?? 0) >= KEEP_CEILING ? 0.4 : 0));
        fit.push(k);
      }
    }
    // Alter: Wer älter ist, hat weniger Trainingszeit bis zum Hochstufen (Hattrick-Jahr = 112 Tage)
    score -= AGE_WEIGHT * Math.max(0, p.age + p.ageDays / 112 - AGE_BASE);
    // RMA wie in HO: Potenzial aller Fähigkeiten, Spezialität, Alter bei der Beförderung
    const rma = rateMyAcademy(p);
    score += (RMA_FACTOR * (rma.score - RMA_BASE)) / 500;

    const daysHere = p.arrival ? Math.floor((now.getTime() - p.arrival.getTime()) / 864e5) : null;
    const reasons: string[] = [];
    if (avgStars !== null) reasons.push(`Ø ${fmt(avgStars)} Sterne in ${games.length} ${games.length === 1 ? "Spiel" : "Spielen"}`);
    else if (!p.matches.length) reasons.push("noch kein Jugendspiel");
    if (ceiling !== null && ceiling >= KEEP_CEILING) reasons.push(`Potenzial mindestens ${levelName(ceiling)}`);
    const skipped = p.matches.filter((m) => m.minutes > 0).length - games.length;
    if (skipped > 0) reasons.push(`${skipped} ${skipped === 1 ? "Spiel" : "Spiele"} im Tor nicht gezählt`);
    if (cappedLow.length) reasons.push(`Maximum schon erreicht: ${cappedLow.map((k) => `${YOUTH_SKILL_DE[k]} (${levelName(p.skills[k].max!)})`).join(", ")}`);
    if (topAllLow) reasons.push("beste Fähigkeiten laut Scout höchstens schwach");
    if (fit.length) reasons.push(`passt zum Training: ${fit.map((k) => YOUTH_SKILL_DE[k]).join(", ")}`);
    if (spent.length) reasons.push(`im Training schon ausgereizt: ${spent.map((k) => YOUTH_SKILL_DE[k]).join(", ")}`);
    if (known.length === 0) reasons.push("noch nichts aufgedeckt");
    if (p.scoutOverall !== null) reasons.push(`Scout: Gesamtniveau ${levelName(p.scoutOverall)}`);
    if (p.age >= 17) reasons.push(`schon ${p.age} Jahre`);
    if (rma.daysOver17 > 0) reasons.push(`bei der Beförderung ${rma.daysOver17} Tage über 17`);
    if (rma.score >= RMA_GOOD) reasons.push(`RMA ${rma.score}: ${rmaLabel(rma.score)}`);

    let verdict: YouthVerdict = "neutral";
    if (daysHere !== null && daysHere < NEW_DAYS) verdict = "new";
    else if ((ceiling !== null && ceiling >= KEEP_CEILING) || (p.scoutOverall ?? 0) >= 6 || (avgStars !== null && avgStars >= 4 && games.length >= 2) || rma.score >= RMA_HIGH) verdict = "keep";
    return { player: p, avgStars, games: games.length, ceiling, ceilingSkill, cappedLow, daysHere, score, verdict, rma, releaseRank: 0, reasons };
  });

  const order = list.filter((a) => a.verdict === "neutral").sort((a, z) => a.score - z.score);
  order.slice(0, candidates).forEach((a, i) => {
    a.verdict = "release";
    a.releaseRank = i + 1;
  });
  return list.sort((a, z) => (a.releaseRank || 99) - (z.releaseRank || 99) || a.score - z.score);
}

const fmt = (v: number) => v.toLocaleString(loc(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** HOs Einstufung des RMA-Werts (Farben im Jugendmodul) */
export function rmaLabel(score: number): string {
  return score >= RMA_TOP ? "sehr hoch" : score >= RMA_HIGH ? "hoch" : score >= RMA_GOOD ? "überdurchschnittlich" : "";
}

// --- Beförderungsplaner ---------------------------------------------------------------

export interface PromotionEntry {
  player: YouthPlayer;
  /** Datum der frühesten Beförderung */
  date: Date;
  /** Alter dann: Jahre und Tage */
  age: number;
  ageDays: number;
  /** Tage über 17 zu diesem Zeitpunkt */
  daysOver17: number;
}

/** Wer wann frühestens befördert werden kann und wie alt er dann ist, früheste zuerst */
export function promotionPlan(players: YouthPlayer[], now: Date): PromotionEntry[] {
  return players
    .map((p) => {
      const at = ageAtPromotion(p);
      return {
        player: p,
        date: new Date(now.getTime() + Math.max(0, p.promotableIn) * 864e5),
        age: Math.floor(at / YEAR_DAYS),
        ageDays: at % YEAR_DAYS,
        daysOver17: Math.max(0, at - 17 * YEAR_DAYS),
      };
    })
    .sort((a, z) => a.date.getTime() - z.date.getTime() || z.daysOver17 - a.daysOver17);
}

// --- Trainingsempfehlung ----------------------------------------------------------------
// Nach HOs „Trainingsnutzen“ (YouthPlayer.getTrainingUsefulness): je Spieler und Fähigkeit eine gewichtete Summe aus
// erreichbarem Maximum und aktuellem Wert. Mit 15,0 zählt nur das Maximum (100 %), mit 17,0 nur der aktuelle Wert (200 %).
// Über 17 bringt Training laut HO nichts mehr. Anders als HO schätzt TopHatt ein unbekanntes Maximum wie beim RMA
// (Gesamturteil des Scouts − 1, sonst 3) statt mit „göttlich“: sonst sähe jede unbekannte Fähigkeit am lohnendsten aus.

/** HO: Training lohnt nicht mehr, wenn das Maximum schon erreicht ist oder unter 4 (schwach) liegt */
const USEFUL_MAX = 4;
/** Gewicht des Nebentrainings im Vergleich zum Haupttraining */
const SECONDARY_WEIGHT = 0.5;

export interface TrainingBenefit {
  player: YouthPlayer;
  usefulness: number;
}

export interface TrainingOption {
  skill: YouthSkill;
  /** Summe des Trainingsnutzens über alle Spieler, die bleiben sollen */
  total: number;
  /** Spieler mit Nutzen, bester zuerst */
  players: TrainingBenefit[];
}

export interface TrainingAdvice {
  options: TrainingOption[];
  best: YouthTraining;
  /** Wert der besten Kombination und der aktuellen (Haupt voll, Neben halb) */
  bestValue: number;
  currentValue: number;
}

/** Trainingsnutzen eines Spielers in einer Fähigkeit (0 = lohnt nicht) */
export function trainingUsefulness(p: YouthPlayer, k: YouthSkill): number {
  const s = p.skills[k];
  const until17 = (17 - p.age) * YEAR_DAYS - p.ageDays;
  if (until17 <= 0 || s.maxReached || (s.max !== null && s.max < USEFUL_MAX)) return 0;
  const factorMax = until17 / 2.24; // 15,0: 100 … 17,0: 0
  const factorCurrent = 200 - factorMax; // 15,0: 100 … 17,0: 200
  const assumedMax = k === "keeper" ? 1 : k === "setPieces" ? 3 : p.scoutOverall !== null ? p.scoutOverall - 1 : 3;
  const maxLevel = s.max ?? Math.max(assumedMax, (s.value ?? 0) + 1);
  const max = maxLevel >= 8 ? 8.3 : maxLevel + 0.99;
  return Math.max(0, Math.round(max * factorMax + factorCurrent * (s.value ?? 0)));
}

/** Welches Jugendtraining bringt den Spielern am meisten, die bleiben? Entlass-Kandidaten zählen nicht. */
export function trainingAdvice(list: YouthAssessment[], current: YouthTraining): TrainingAdvice {
  const keep = list.filter((a) => a.verdict !== "release").map((a) => a.player);
  const options = YOUTH_SKILLS.map((skill) => {
    const players = keep
      .map((player) => ({ player, usefulness: trainingUsefulness(player, skill) }))
      .filter((b) => b.usefulness > 0)
      .sort((a, z) => z.usefulness - a.usefulness);
    return { skill, total: players.reduce((t, b) => t + b.usefulness, 0), players };
  }).sort((a, z) => z.total - a.total);
  const total = (k: YouthSkill | null) => (k ? (options.find((o) => o.skill === k)?.total ?? 0) : 0);
  const value = (t: YouthTraining) => total(t.primary) + (t.secondary && t.secondary !== t.primary ? SECONDARY_WEIGHT * total(t.secondary) : 0);
  const best: YouthTraining = { primary: options[0]?.total ? options[0].skill : null, secondary: options[1]?.total ? options[1].skill : null };
  return { options, best, bestValue: value(best), currentValue: value(current) };
}
