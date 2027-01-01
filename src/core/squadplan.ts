// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Kaderplanung für den ganzen Kader: Jeder Spieler bekommt einen Mannschaftsteil und eine Rolle
// (Stammspieler, Ersatz, B-Kader, Talent, überzählig). Wie in der Trainingswoche spielt die Elf die Liga und
// ein B-Kader aus 11 weiteren Spielern das Freundschaftsspiel fürs Training; der Ersatz gehört dazu. Daraus folgen Bedarf je Mannschaftsteil, Lücken,
// Überhang samt Gehalt und konkrete Schritte. Stärke wie in squad.ts: HO-Positionsstärke heute
// und mit den projizierten Fertigkeiten (Training und Altersabbau) in zwei Saisons.

import { type FieldPosition, type Player, Role, isKeeperType } from "./model";
import { type LineupSector, lineupSector, playerPositionRating } from "./rating";
import { DEV_SKILLS, type ProjectionPoint } from "./development";
import { GROUPS, GROUP_DE } from "./squad";
import { fixed, loc } from "./locale";
import { levelName } from "./staff";
import { type TrainingDef, maxTrainingSlots, trainingPriority } from "./training";
import type { SquadTier } from "./trainingweek";

export type SquadRole = "starter" | "backup" | "bsquad" | "talent" | "coach" | "injured" | "surplus";

export const ROLE_DE: Record<SquadRole, string> = {
  starter: "Stammspieler",
  backup: "Ersatz",
  bsquad: "B-Kader",
  talent: "Talent",
  coach: "Künftiger Trainer",
  injured: "Verletzt",
  surplus: "Überzählig",
};

/** Spieler im zweiten Spiel der Woche (Freundschaftsspiel): Ersatzleute plus Trainees, ein Torwart */
export const B_SIZE = 11;

export interface SquadPlanOptions {
  /** aktuelles Training: wer davon am meisten hat, kommt in den B-Kader */
  training?: TrainingDef;
  /** eigene Zuordnung: B kommt immer in den B-Kader, R (Rest) nie (auch nicht als Ersatz). A gilt nicht, die Liga-Elf entscheidet */
  own?: Record<number, "A" | "B" | "R">;
  /** Liste „Nicht trainieren“: nie in den B-Kader */
  exclude?: ReadonlySet<number>;
  /** Trainee-Sterne (0–3): mehr Sterne bekommen zuerst einen Platz im B-Kader */
  stars?: ReadonlyMap<number, number>;
  /** künftige Trainer (Trainer-Planung oder eigene Markierung): nie überzählig */
  futureCoaches?: ReadonlySet<number>;
  /** Vorschlag von TopHatt für den künftigen Trainer (nur ohne eigene Wahl): ebenfalls nie überzählig */
  suggestedCoach?: { id: number; maxLevel: number; currentLevel: number | null };
  /**
   * Prognose mit vollem Training im aktuellen Vereinstraining. Gilt nur für Spieler bis TALENT_MAX_AGE, die nicht auf
   * „Nicht trainieren“ stehen: Sie entscheidet, ob einer Talent ist, auch wenn er diese Woche keinen Trainingsplatz hat.
   */
  trainedProjection?: (p: Player) => ProjectionPoint[];
}

/** Stellvertretende Position je Mannschaftsteil (wie squad.ts) */
const GROUP_ROLE: Record<LineupSector, number> = {
  goal: Role.keeper,
  centralDefence: Role.middleCentralDefender,
  back: Role.leftBack,
  innerMidfield: Role.centralInnerMidfield,
  wing: Role.leftWinger,
  forward: Role.centralForward,
};

/** Wochen bis „in zwei Saisons“ */
export const PLAN_WEEKS = 32;
/** Ein Talent ist höchstens so alt … */
export const TALENT_MAX_AGE = 22;
/** … und erreicht in zwei Saisons mindestens diesen Anteil an den Stammspielern seines Mannschaftsteils */
export const TALENT_SHARE = 0.85;
/** Ein junger Stammspieler ist nur Talent, wenn er in zwei Saisons mindestens so viel stärker wird */
export const TALENT_STARTER_GROWTH = 1.03;
/** Ersatz zählt ab diesem Anteil am schwächsten Stammspieler als brauchbar (gleichwertig ab 85 %) */
export const USABLE_BACKUP = 0.6;

/** Ab diesem Verhältnis gilt ein Spieler außerhalb der Elf als deutlich stärker */
export const STRONGER_BY = 1.1;

export interface PlannedPlayer {
  player: Player;
  group: LineupSector;
  role: SquadRole;
  /** Positionsstärke heute und in zwei Saisons (im zugeordneten Mannschaftsteil) */
  now: number;
  later: number;
  ageLater: number;
  /** Anteil am Durchschnitt der Stammspieler des Mannschaftsteils (heute) */
  share: number;
  reason: string;
  /** Stärke in zwei Saisons mit vollem Training (nur junge Spieler und nur mit `trainedProjection`) */
  laterTrained?: number;
  /** hat im B-Kader einen Trainingsplatz im Freundschaftsspiel */
  trainingSlot: boolean;
  /** junger Spieler, der fast Stammspieler-Niveau erreicht, egal welche Rolle er heute hat; Anteil in zwei Saisons */
  talent?: { group: LineupSector; share: number; withTraining: boolean };
  /** als künftiger Trainer vorgesehen, auch wenn er gerade eine andere Rolle hat (Stamm, Ersatz, B-Kader, Talent) */
  futureCoach: boolean;
  /** Stammspieler: ein einsatzbereiter Spieler außerhalb der Elf ist auf dieser Position deutlich stärker */
  stronger?: { id: number; name: string; value: number };
  /** eigene Zuordnung (B oder R), die hier gilt */
  ownTier?: "B" | "R";
  /** nur vorgeschlagen, noch nicht vom Nutzer übernommen */
  coachSuggested: boolean;
}

export interface GroupNeed {
  group: LineupSector;
  name: string;
  places: number;
  /** Soll: Plätze plus ein Ersatz je Mannschaftsteil (Torwart: 2) */
  target: number;
  starters: PlannedPlayer[];
  backups: PlannedPlayer[];
  /** im B-Kader (Freundschaftsspiel), ohne die Ersatzleute */
  bsquad: PlannedPlayer[];
  talents: PlannedPlayer[];
  /** künftige Trainer, die sonst überzählig wären */
  coaches: PlannedPlayer[];
  /** länger verletzt und deshalb gerade ohne Platz */
  injured: PlannedPlayer[];
  surplus: PlannedPlayer[];
  /** fehlende brauchbare Ersatzleute (> 0 = Lücke) */
  missing: number;
  /** Durchschnitt der Stammspieler heute und in zwei Saisons */
  strengthNow: number;
  strengthLater: number;
  status: "gap" | "thin" | "ok" | "crowded";
  note: string;
}

export interface SquadAction {
  kind: "lineup" | "sell" | "fill" | "successor" | "develop" | "coach";
  /** Mannschaftsteil (bei Lücken und Nachfolgern) */
  group?: LineupSector;
  title: string;
  text: string;
  players: number[];
}

export interface SquadPlan {
  players: PlannedPlayer[];
  groups: GroupNeed[];
  actions: SquadAction[];
  size: number;
  /** Plätze der Elf plus B-Kader (11): Ersatz und Trainees spielen zusammen das Freundschaftsspiel */
  target: number;
  /** Plätze der Elf */
  places: number;
  surplusSalary: number;
  salary: number;
  averageAge: number;
}

const valueIn = (p: Player, g: LineupSector) => playerPositionRating(p, GROUP_ROLE[g]);

/** Trainingsplatz in dieser Woche; null = keiner, undefined = unbekannt */
export type WeekSlotInfo = { full: boolean } | null | undefined;

/** Ein konkreter nächster Schritt je Spieler: was er diese Woche tut oder was du mit ihm tun solltest */
export function nextStep(x: PlannedPlayer, slot: WeekSlotInfo, stars = 0): string {
  const p = x.player;
  if (x.role === "injured") return `Noch ${p.injury} Wochen verletzt. Danach teilt TopHatt ihn neu ein.`;
  if (x.role === "coach") return x.coachSuggested ? "Als Trainer geeignet. Auf der Spielerkarte übernehmen oder ablehnen." : "Behalten, er soll Trainer werden.";
  if (x.role === "surplus") return p.transferListed ? "Steht auf der Transferliste." : `Verkaufen, spart ${Math.round(p.salary).toLocaleString(loc())} € Gehalt pro Woche.`;
  if (x.role === "talent") return x.ownTier === "R" ? "Talent, aber von dir aus dem B-Kader genommen." : "Talent auf der Warteliste. Rückt nach, sobald im B-Kader ein Platz frei ist.";
  const train = slot
    ? slot.full
      ? "Trainiert diese Woche voll."
      : "Trainiert diese Woche halb."
    : p.injury > 0
      ? "Gerade verletzt."
      : slot === undefined
      ? ""
      : stars > 0
        ? "Trainee, aber diese Woche ohne Training. Auf eine Trainingsposition stellen."
        : x.talent?.withTraining
          ? "Talent, aber diese Woche ohne Training. Ein Stern gibt ihm Vorrang auf einen Trainingsplatz."
          : "";
  const job =
    x.role === "starter"
      ? x.stronger
        ? `${x.stronger.name} ist stärker (${fixed(x.stronger.value, 1)} statt ${fixed(x.now, 1)}).`
        : x.now > 0 && (x.now - x.later) / x.now >= 0.1
          ? "Spielt die Liga, baut aber ab. Nachfolger suchen."
          : "Spielt die Liga."
      : x.role === "backup"
        ? `Springt ein, wenn in der Liga jemand ausfällt (${GROUP_DE[x.group]}).`
        : x.group === "goal"
          ? "Torwart fürs zweite Spiel der Woche."
          : train || x.talent
            ? "Spielt das zweite Spiel der Woche."
            : "Füllt die Elf im zweiten Spiel auf.";
  return train ? `${job} ${train}` : job;
}

/** Kadereinteilung für die Trainingswoche aus dem Plan: Stammspieler = A, Ersatz und B-Kader = B, alle anderen = Rest */
export function tiersFromPlan(plan: SquadPlan): Map<number, SquadTier> {
  return new Map(plan.players.map((x) => [x.player.id, x.role === "starter" ? "A" : x.role === "backup" || x.role === "bsquad" ? "B" : "R"]));
}

function atPoint(p: Player, pt: ProjectionPoint): Player {
  const q = { ...p, age: pt.age, ageDays: pt.ageDays };
  for (const sk of DEV_SKILLS) q[sk] = pt.values[sk];
  return q;
}

const pct = (x: number) => `${Math.round(x * 100)} %`;
const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);

/**
 * Plan für den ganzen Kader auf Grundlage einer Aufstellung.
 *
 * 1. Stammspieler sind die Spieler der Aufstellung, in ihrem Mannschaftsteil.
 * 2. Alle anderen kommen in den Mannschaftsteil, in dem sie relativ zu den Stammspielern dort am stärksten sind,
 *    heute oder in zwei Saisons (das Bessere zählt, damit Talente bei ihrer künftigen Position stehen).
 * 3. Je Mannschaftsteil ein Ersatzplatz (in Hattrick ermüdet niemand, Ersatz braucht es nur bei Verletzung und
 *    Sperre), besetzt mit dem Stärksten von heute, sofern er einsetzbar ist.
 * 4. B-Kader fürs zweite Spiel der Woche: die Ersatzleute plus weitere bis 11 Spieler (mit Torwart): eigene Wahl,
 *    Trainees (Sterne), Talente, dann nach Nutzen aus dem aktuellen Training. Wer auf der Transferliste steht, nie. Junge Spieler, die in zwei Saisons fast Stammspieler-Niveau erreichen,
 *    sind Talente (`talent`), auch wenn sie schon spielen oder im B-Kader stehen; nur wer sonst keine Rolle hat, steht mit
 *    der Rolle „Talent“ in der Liste. Der Rest ist überzählig: kein Platz in Liga, Ersatz, B-Kader oder Zukunft, kostet aber Gehalt.
 */
export function planWholeSquad(players: Player[], positions: FieldPosition[], projection: (p: Player) => ProjectionPoint[], opts: SquadPlanOptions = {}): SquadPlan {
  const byId = new Map(players.map((p) => [p.id, p]));
  const proposal = opts.suggestedCoach;
  const isCoach = (p: Player) => opts.futureCoaches?.has(p.id) || proposal?.id === p.id;
  const isProposal = (p: Player) => proposal?.id === p.id && !opts.futureCoaches?.has(p.id);
  const places = new Map<LineupSector, number>(GROUPS.map((g) => [g, 0]));
  const starterGroup = new Map<number, LineupSector>();
  for (const pos of positions) {
    if (!byId.has(pos.playerId) || starterGroup.has(pos.playerId)) continue;
    const g = lineupSector(pos.role);
    starterGroup.set(pos.playerId, g);
    places.set(g, places.get(g)! + 1);
  }
  const later = new Map<number, Player>();
  for (const p of players) {
    const pts = projection(p);
    later.set(p.id, atPoint(p, pts[Math.min(PLAN_WEEKS, pts.length - 1)]));
  }
  const laterTrained = new Map<number, Player>();
  if (opts.trainedProjection)
    for (const p of players) {
      if (p.age > TALENT_MAX_AGE || opts.exclude?.has(p.id)) continue;
      // Torhüter bekommen im B-Kader nur im Torwarttraining einen Trainingsplatz
      if (isKeeperType(p) && opts.training?.skill !== "keeper") continue;
      const pts = opts.trainedProjection(p);
      laterTrained.set(p.id, atPoint(p, pts[Math.min(PLAN_WEEKS, pts.length - 1)]));
    }
  const nowV = (p: Player, g: LineupSector) => valueIn(p, g);
  const laterV = (p: Player, g: LineupSector) => valueIn(later.get(p.id)!, g);
  const trainedV = (p: Player, g: LineupSector) => (laterTrained.has(p.id) ? valueIn(laterTrained.get(p.id)!, g) : undefined);

  // Bezug je Mannschaftsteil: Durchschnitt der Stammspieler (ohne Stammspieler: die zwei Besten des Kaders)
  const ref = new Map<LineupSector, number>();
  for (const g of GROUPS) {
    const st = players.filter((p) => starterGroup.get(p.id) === g).map((p) => nowV(p, g));
    const top = st.length ? st : players.map((p) => nowV(p, g)).sort((a, b) => b - a).slice(0, 2);
    ref.set(g, Math.max(1e-6, avg(top)));
  }
  const rel = (p: Player, g: LineupSector) => Math.max(nowV(p, g), laterV(p, g)) / ref.get(g)!;
  const used = GROUPS.filter((g) => places.get(g)! > 0);
  const target = (g: LineupSector) => places.get(g)! + 1;
  // Torhüter bleiben im Tor, Feldspieler im Feld
  const isKeeper = (p: Player) => p.keeper >= Math.max(p.defending, p.playmaking, p.winger, p.passing, p.scoring);
  const allowed = (p: Player, g: LineupSector) => (g === "goal") === isKeeper(p) || !used.includes(isKeeper(p) ? "goal" : g);
  const weakestNow = new Map(used.map((g) => [g, Math.max(1e-6, Math.min(...players.filter((p) => starterGroup.get(p.id) === g).map((p) => nowV(p, g))))]));

  // Ersatzplätze: je Mannschaftsteil einer, vergeben nach Anteil am schwächsten Stammspieler, jeder nur einmal.
  // So landet ein Stürmer, der auch im Mittelfeld aushelfen könnte, dort, wo er als Ersatz am meisten taugt.
  const backupOf = new Map<number, LineupSector>();
  const free = new Map(used.map((g) => [g, target(g) - places.get(g)!]));
  const own = opts.own ?? {};
  const pairs = players
    .filter((p) => !starterGroup.has(p.id) && p.injury <= 2 && !p.transferListed && own[p.id] !== "R")
    .flatMap((p) => used.filter((g) => allowed(p, g)).map((g) => ({ p, g, share: nowV(p, g) / weakestNow.get(g)! })))
    .filter((x) => x.share >= USABLE_BACKUP)
    .sort((a, b) => b.share - a.share);
  for (const { p, g } of pairs) {
    if (backupOf.has(p.id) || free.get(g)! <= 0) continue;
    backupOf.set(p.id, g);
    free.set(g, free.get(g)! - 1);
  }

  const groupOf = (p: Player) =>
    starterGroup.get(p.id) ?? backupOf.get(p.id) ?? used.filter((g) => allowed(p, g)).reduce((a, b) => (rel(p, b) > rel(p, a) ? b : a), used.find((g) => allowed(p, g)) ?? used[0]);
  // Talent: gemessen an den Stammspielern in zwei Saisons, zuerst im eigenen Mannschaftsteil, sonst dort, wo er am
  // weitesten kommt. Ein Stammspieler misst sich auch an sich selbst, daher muss er zusätzlich spürbar wachsen.
  const startersLaterOf = new Map(used.map((g) => [g, avg(players.filter((p) => starterGroup.get(p.id) === g).map((p) => laterV(p, g)))]));
  const talentOf = (p: Player, home: LineupSector): PlannedPlayer["talent"] => {
    if (p.age > TALENT_MAX_AGE || p.transferListed) return undefined;
    const fits = used
      .filter((g) => allowed(p, g) && startersLaterOf.get(g)! > 0)
      .map((g) => ({ g, potential: Math.max(laterV(p, g), trainedV(p, g) ?? 0) }))
      .filter((x) => x.potential >= (starterGroup.has(p.id) ? TALENT_STARTER_GROWTH : 1) * nowV(p, x.g))
      .map((x) => ({ group: x.g, share: x.potential / startersLaterOf.get(x.g)!, withTraining: x.potential > laterV(p, x.g) }))
      .filter((x) => x.share >= TALENT_SHARE)
      .sort((a, b) => b.share - a.share);
    return fits.find((x) => x.group === home) ?? fits[0];
  };
  /** Stärkster einsatzbereiter Spieler außerhalb der Elf, wenn er `p` im Mannschaftsteil deutlich übertrifft */
  const strongerThan = (p: Player, g: LineupSector): PlannedPlayer["stronger"] => {
    const best = players
      .filter((q) => !starterGroup.has(q.id) && allowed(q, g) && q.injury <= 0 && !q.transferListed)
      .map((q) => ({ id: q.id, name: q.name, value: nowV(q, g) }))
      .sort((x, y) => y.value - x.value)[0];
    return best && best.value >= STRONGER_BY * nowV(p, g) ? best : undefined;
  };

  // B-Kader: Die Ersatzleute spielen mit, die freien Plätze bekommen Trainees, Talente und dann der größte Trainingsnutzen.
  const exclude = opts.exclude ?? new Set<number>();
  const bOf = new Set<number>();
  const pool = players.filter((p) => !starterGroup.has(p.id) && !backupOf.has(p.id) && !p.transferListed && own[p.id] !== "R" && (own[p.id] === "B" || (p.injury <= 2 && !exclude.has(p.id))));
  let bFree = Math.max(0, B_SIZE - backupOf.size);
  if (bFree > 0 && ![...backupOf.values()].includes("goal")) {
    const keeper = pool.filter(isKeeper).sort((a, b) => nowV(b, "goal") - nowV(a, "goal"))[0];
    if (keeper) {
      bOf.add(keeper.id);
      bFree--;
    }
  }
  const benefit = (p: Player) => (opts.training ? trainingPriority(p, opts.training) : 0);
  const ownB = (p: Player) => (own[p.id] === "B" ? 1 : 0);
  const star = (p: Player) => opts.stars?.get(p.id) ?? 0;
  const talentShare = new Map(pool.map((p) => [p.id, talentOf(p, groupOf(p))?.share ?? 0]));
  // ein zweiter Torwart nur auf eigenen Wunsch
  const field = pool
    .filter((p) => !bOf.has(p.id) && (!isKeeper(p) || ownB(p)))
    .sort((a, b) => ownB(b) - ownB(a) || star(b) - star(a) || talentShare.get(b.id)! - talentShare.get(a.id)! || benefit(b) - benefit(a) || a.age - b.age);
  // so viele bekommen im Freundschaftsspiel Training (Trainingsplätze der besten Formation), der Rest füllt die Elf auf
  const slots = opts.training ? maxTrainingSlots(opts.training) : { full: 0, partly: 0 };
  const trainees = new Set(field.filter((p) => !isKeeper(p)).slice(0, Math.min(bFree, slots.full + slots.partly)).map((p) => p.id));
  // eigene Wahl gilt immer, auch über die 11 Plätze hinaus
  for (const p of field.slice(0, Math.max(bFree, field.filter(ownB).length))) bOf.add(p.id);

  const planned: PlannedPlayer[] = [];
  const groups: GroupNeed[] = [];
  for (const g of used) {
    const members = players.filter((p) => groupOf(p) === g);
    const starters = members.filter((p) => starterGroup.get(p.id) === g);
    const weakest = Math.max(1e-6, Math.min(...starters.map((p) => nowV(p, g))));
    const make = (p: Player, role: SquadRole, reason: string): PlannedPlayer => ({
      player: p,
      group: g,
      role,
      now: nowV(p, g),
      later: laterV(p, g),
      ageLater: later.get(p.id)!.age,
      share: nowV(p, g) / ref.get(g)!,
      reason,
      laterTrained: trainedV(p, g),
      trainingSlot: trainees.has(p.id),
      talent: talentOf(p, g),
      ownTier: starterGroup.has(p.id) ? undefined : own[p.id] === "B" || own[p.id] === "R" ? (own[p.id] as "B" | "R") : undefined,
      stronger: role === "starter" ? strongerThan(p, g) : undefined,
      futureCoach: !!isCoach(p),
      coachSuggested: isProposal(p),
    });
    const st = starters.map((p) => {
      const drop = (nowV(p, g) - laterV(p, g)) / nowV(p, g);
      return make(p, "starter", drop >= 0.1 ? `Spielt, baut aber ab: ${pct(drop)} schwächer in zwei Saisons.` : "Spielt in deiner Aufstellung.");
    });
    const rest = members.filter((p) => !starterGroup.has(p.id)).sort((a, b) => nowV(b, g) - nowV(a, g));
    const slots = target(g) - starters.length;
    const backups: PlannedPlayer[] = [];
    const bsquad: PlannedPlayer[] = [];
    const talents: PlannedPlayer[] = [];
    const coaches: PlannedPlayer[] = [];
    const injured: PlannedPlayer[] = [];
    const surplus: PlannedPlayer[] = [];
    for (const p of rest) {
      const share = nowV(p, g) / weakest;
      const talent = talentOf(p, g);
      // Ersatz laut Verteilung oben (kurz Verletzte bis 2 Wochen zählen mit)
      if (backupOf.get(p.id) === g) {
        backups.push(make(p, "backup", `${pct(share)} des schwächsten Stammspielers.`));
      } else if (bOf.has(p.id)) {
        const why =
          own[p.id] === "B"
            ? "Von dir in den B-Kader gesetzt."
            : g === "goal"
              ? "Torwart fürs Freundschaftsspiel."
              : opts.training && trainees.has(p.id)
                ? `Fürs Freundschaftsspiel eingeplant, Kandidat für einen „${opts.training.name}“-Trainingsplatz.`
                : opts.training
                  ? "Füllt die Elf im Freundschaftsspiel auf, ohne Trainingsplatz."
                  : "Spielt im Freundschaftsspiel.";
        bsquad.push(make(p, "bsquad", why));
      } else if (p.injury > 2 && !p.transferListed) {
        injured.push(make(p, "injured", `Noch ${p.injury} Wochen verletzt, deshalb gerade ohne Platz.`));
      } else if (talent) {
        talents.push(
          make(
            p,
            "talent",
            talent.withTraining
              ? `${p.age} Jahre, mit Training in zwei Saisons ${pct(talent.share)} der Stammspieler (ohne ${pct(laterV(p, talent.group) / startersLaterOf.get(talent.group)!)}); bekommt noch keinen Trainingsplatz.`
              : `${p.age} Jahre, in zwei Saisons ${pct(talent.share)} der Stammspieler.`,
          ),
        );
      } else if (isCoach(p)) {
        coaches.push(
          make(
            p,
            "coach",
            isProposal(p)
              ? `Als Trainer geeignet, möglich bis Stufe ${proposal!.maxLevel}. Besser nicht verkaufen.`
              : `Soll Trainer werden (Führung ${levelName(p.leadership)}, Erfahrung ${levelName(p.experience)}). Nicht verkaufen.`,
          ),
        );
      } else {
        const why = p.transferListed
          ? "steht auf der Transferliste"
          : own[p.id] === "R"
          ? "von dir aus dem B-Kader genommen"
          : exclude.has(p.id)
          ? "steht auf „Nicht trainieren“"
          : backups.length >= slots
            ? `${g === "goal" ? "Torwart" : GROUP_DE[g]}: Ersatz ist da, B-Kader voll`
            : `zu schwach als Ersatz (${pct(share)} des schwächsten Stammspielers), B-Kader voll`;
        surplus.push(make(p, "surplus", `${why}; ${p.age} Jahre, ${Math.round(p.salary).toLocaleString(loc())} €/Woche.`));
      }
    }
    const usable = backups.length;
    const missing = Math.max(0, target(g) - starters.length - usable);
    const strengthNow = avg(st.map((x) => x.now));
    const strengthLater = avg(st.map((x) => x.later));
    const count = starters.length + backups.length + bsquad.length + talents.length + coaches.length + injured.length + surplus.length;
    let status: GroupNeed["status"] = "ok";
    let note = `${count} Spieler für ${places.get(g)} ${places.get(g) === 1 ? "Platz" : "Plätze"}, Soll ${target(g)}.`;
    if (missing > 0 && backups.length === 0) {
      status = "gap";
      note += ` Kein brauchbarer Ersatz.`;
    } else if (missing > 0) {
      status = "thin";
      note += ` ${missing} Ersatz fehlt.`;
    } else if (surplus.length >= 2) {
      status = "crowded";
      note += ` ${surplus.length} zu viel.`;
    }
    groups.push({ group: g, name: GROUP_DE[g], places: places.get(g)!, target: target(g), starters: st, backups, bsquad, talents, coaches, injured, surplus, missing, strengthNow, strengthLater, status, note });
    planned.push(...st, ...backups, ...bsquad, ...talents, ...coaches, ...injured, ...surplus);
  }

  // Schritte: stärkere Spieler außerhalb der Elf und Lücken zuerst, dann Nachfolger, Verkauf, Talente
  const actions: SquadAction[] = [];
  for (const n of groups) {
    const weak = n.starters.filter((x) => x.stronger).sort((a, b) => a.now - b.now)[0];
    if (!weak) continue;
    const s = weak.stronger!;
    actions.push({
      kind: "lineup",
      title: `${n.name}: ${s.name} ist stärker als ${weak.player.name}`,
      text: `Stärke ${fixed(s.value, 1)} statt ${fixed(weak.now, 1)}. Für den Sieg in der Liga aufstellen. Spielt ${weak.player.name} dort bewusst fürs Training, passt es so.`,
      players: [s.id, weak.player.id],
      group: n.group,
    });
  }
  for (const n of groups.filter((x) => x.missing > 0)) {
    // bester Aushelfer aus anderen Mannschaftsteilen (überzählig oder Ersatz anderswo, ohne dort eine Lücke zu reißen)
    const donors = planned
      .filter((x) => x.group !== n.group && (x.role === "surplus" || x.role === "talent" || x.role === "bsquad"))
      .map((x) => ({ x, share: nowV(x.player, n.group) / Math.max(1e-6, Math.min(...n.starters.map((s) => s.now))) }))
      .sort((a, b) => b.share - a.share);
    const d = donors[0];
    const help = d && d.share >= USABLE_BACKUP ? ` ${d.x.player.name} (${d.x.player.age}) käme dort auf ${pct(d.share)} des schwächsten Stammspielers und könnte aushelfen.` : "";
    actions.push({
      kind: "fill",
      title: `${n.name}: ${n.missing} Spieler ${n.missing === 1 ? "fehlt" : "fehlen"}`,
      text: `Für ${n.places} ${n.places === 1 ? "Platz" : "Plätze"} gibt es ${n.backups.length ? `nur ${n.backups.length} brauchbaren Ersatz` : "keinen brauchbaren Ersatz"}.${help} Sonst kaufen (Suchprofil unter Transfers).`,
      players: d && d.share >= USABLE_BACKUP ? [d.x.player.id] : [],
      group: n.group,
    });
  }
  for (const n of groups) {
    const fading = n.starters.filter((s) => s.now > 0 && (s.now - s.later) / s.now >= 0.1);
    if (!fading.length) continue;
    const heirs = [...n.talents, ...n.backups, ...n.bsquad].filter((x) => x.later >= Math.min(...fading.map((f) => f.later))).sort((a, b) => b.later - a.later);
    actions.push({
      kind: "successor",
      title: `${n.name}: Nachfolger für ${fading.map((f) => f.player.name.split(" ").slice(-1)[0]).join(", ")}`,
      text: `${fading.map((f) => `${f.player.name} (${f.player.age})`).join(", ")} ${fading.length === 1 ? "verliert" : "verlieren"} bis in zwei Saisons mindestens 10 % Stärke. ${heirs.length ? `Im Kader rückt ${heirs[0].player.name} (${heirs[0].player.age}) nach.` : "Im Kader ist kein Nachfolger in Sicht."}`,
      players: [...fading.map((f) => f.player.id), ...(heirs[0] ? [heirs[0].player.id] : [])],
    });
  }
  const surplus = planned.filter((x) => x.role === "surplus" && x.player.injury <= 0);
  const surplusSalary = surplus.reduce((s, x) => s + x.player.salary, 0);
  if (surplus.length) {
    const list = [...surplus].sort((a, b) => b.player.salary - a.player.salary);
    actions.push({
      kind: "sell",
      title: `${surplus.length} Spieler verkaufen oder entlassen`,
      text: `Sie haben weder in der Elf, als Ersatz, im B-Kader noch als Talent einen Platz. Zusammen ${Math.round(surplusSalary).toLocaleString(loc())} €/Woche Gehalt. Teuerste zuerst: ${list
        .slice(0, 3)
        .map((x) => `${x.player.name} (${Math.round(x.player.salary).toLocaleString(loc())} €)`)
        .join(", ")}.`,
      players: list.map((x) => x.player.id),
    });
  }
  const talents = planned.filter((x) => x.talent).sort((a, b) => b.talent!.share - a.talent!.share);
  if (talents.length)
    actions.push({
      kind: "develop",
      title: `${talents.length} ${talents.length === 1 ? "Talent" : "Talente"} halten und trainieren`,
      text: `${talents.map((x) => `${x.player.name} (${x.player.age}, ${GROUP_DE[x.talent!.group]})`).join(", ")}. Sie erreichen in zwei Saisons mindestens ${pct(TALENT_SHARE)} der Stammspieler. Nicht verkaufen.`,
      players: talents.map((x) => x.player.id),
    });

  const coach = planned.find((x) => x.coachSuggested);
  if (coach && proposal) {
    const c = coach.player;
    actions.push({
      kind: "coach",
      title: `${c.name} als nächsten Trainer behalten`,
      text: `Bester Trainer-Kandidat im Kader: möglich bis Stufe ${proposal.maxLevel}${proposal.currentLevel ? `, dein Trainer hat Stufe ${proposal.currentLevel}` : ""}. Erfahrung ${levelName(c.experience)}, Führung ${levelName(c.leadership)}. Als Trainer fällt er als Spieler weg. Übernehmen oder ablehnen kannst du auf der Spielerkarte.`,
      players: [c.id],
    });
  }

  const salary = players.reduce((s, p) => s + p.salary, 0);
  const placesAll = groups.reduce((s, g) => s + g.places, 0);
  return {
    players: planned,
    groups,
    actions,
    size: players.length,
    target: placesAll + Math.max(B_SIZE, groups.reduce((s, g) => s + g.target - g.places, 0)),
    places: placesAll,
    surplusSalary,
    salary,
    averageAge: avg(players.map((p) => p.age + p.ageDays / 112)),
  };
}
