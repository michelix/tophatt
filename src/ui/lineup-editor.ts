// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Aufstellungs-Editor: Formationen, Spielfeld, Bank, Animation und Linien zu passenden Positionen (aus main.ts).

import { Role, Tactic, styleRange, type Hrf, type Lineup, type MatchSettings, type Player, Behaviour, type BenchSlot, type FieldPosition } from "../core/model";
import { HATSTATS_OBJECTIVE, canPlay, formationLabel, isAvailable, optimizeLineup, withKeeper, FORMATIONS, behavioursFor, rankCaptains, rankSetPieces } from "../core/optimizer";
import { type LineupSector, RATING_SECTORS, type SectorRatings, lineupSector, playerPositionRating, ratingLabel } from "../core/rating";
import { maxTrainingSlots, DONE_FACTOR, FORMATION_PREFERENCE, TRAININGS, formationSlots, planTrainingLineup, weekFactor } from "../core/training";
import { slotText } from "../core/trainingweek";
import { isFriendly, standings } from "../core/hodata";
import { DEV_SKILL_DE, type DevSkill } from "../core/development";
import { MODELLED_TACTICS, evaluateSettings, planMatch, styleName, type MatchPlan } from "../core/matchplan";
import { fitLineup } from "../core/opponentfit";
import { type TraineeShare, benchForShares, fitTrainees, freshBench, traineeShares, trainingStarters } from "../core/traineefit";
import { opponentReport } from "../core/opponentreport";
import { SECTOR_DE } from "../core/weakness";
import { GROUP_SHORT, GROUP_SKILLS, fitTable, squadGroups } from "../core/squad";
import { droppedChoices, evaluatePositions, explain, formationCode } from "../core/editor";
import { ATTITUDE_NAME, TACTIC_NAME, loddarStats, settingsEffect, tacticLevel } from "../core/tactics";
import { type PlannedMove, currentBackups, currentMarking, ordersSummary, plannedMoves, renderOrdersPage, setMarking, setSubMode, staleOrders } from "./orders-view";
import { markingOptions } from "../core/marking";
import { starHtml, starMap, starsOf } from "./stars";
import { traineeWeek } from "../core/trainees";
import { avatarHtml } from "./avatar";
import { LEVEL_DE } from "../core/staff";
import { type PortfolioEntry, ROLE_DE as PF_ROLE_DE, SETTLED_EXPERIENCE, attackOf, defenceOf, trainingPortfolio } from "../core/portfolio";
import { fixed, loc } from "../core/locale";
import { esc } from "./html";
import { $, fmtDate, type State, state, bruisedOk, myLineup, playersById, teamState, toast, startSkills, de, skillName, app } from "./app-state";
import { LED_WHITE, setBoard } from "./boards";
import { LED_THEM, LED_US } from "./led";
import { ROLE_DE, BEHAVIOUR_DE, BENCH_DE, GRID } from "./labels";
import { leagueChoice, tierOf, renderTrainingWeek, set_tierCache } from "./trainingweek-view";
import { renderWeakness, updateAnalysis } from "./analysis-view";
import { renderInspect, shirtNo } from "./lineup-inspect";
import { readText, writeText } from "./storage";

// --- Aufstellungs-Editor -------------------------------------------------------------

export const unavailable = (p: Player) => !canPlay(p);

/** Beste Elf je Formation (für die Formationsauswahl) */
export function bestPerFormation(codes: readonly string[]) {
  const hrf = state.hrf!;
  const out: State["formations"] = [];
  for (const f of codes) {
    try {
      const r = optimizeLineup(hrf.players, state.settings, teamState(), {
        minFormationExperience: 0,
        formationExperience: hrf.team.formationExperience,
        objective: HATSTATS_OBJECTIVE,
        allowBruised: $<HTMLInputElement>("#bruised").checked,
        tryBehaviours: false,
        formations: [f],
      });
      out.push({ code: f, hatStats: r.hatStats, experience: hrf.team.formationExperience[f] ?? 0, positions: r.lineup.positions, ratings: r.ratings });
    } catch {
      /* zu wenige Spieler für diese Formation */
    }
  }
  return out;
}

export let formationTimer = 0;
/** zu welchen Daten state.formations gehört */
export let formationsHrf: Hrf | null = null;
/** Alle Formationen im Hintergrund rechnen, damit die Seite sofort reagiert */
export function scheduleFormations() {
  clearTimeout(formationTimer);
  formationTimer = window.setTimeout(() => {
    if (!state.hrf) return;
    state.formations = bestPerFormation(FORMATIONS);
    renderFormationPick();
    set_tierCache(null);
    renderLineup();
    renderTrainingWeek();
    app.renderPlan();
    if (state.weakBasis !== "mine" && state.weakBasis !== "auto") {
      updateAnalysis();
      app.renderAdvice();
    }
    renderWeakness();
    // mit Gegnercheck stellt TopHatt nach neuen Daten gleich gegen den Gegner auf, statt nur nach HatStats
    if (state.autoOpp) {
      state.autoOpp = false;
      if (state.league && !state.manualEdited && vsOppOn()) applyLineup();
    }
  }, 30);
}

/** Aufstellung für die gewählte Formation (oder die beste) */
/** Abzeichen am Spieler: diese Trainingswoche schon trainiert (✓) oder halb (½), sonst nichts */
export function trainingBadge(id: number): string {
  const m = state.week?.played.get(id);
  const f = weekFactor(m);
  if (f <= 0) return "";
  const src = m!.sources.join(", ");
  return f >= DONE_FACTOR
    ? `<span class="trb done" title="Diese Trainingswoche schon trainiert (${esc(src)})">✓</span>`
    : `<span class="trb half" title="Diese Trainingswoche schon halb trainiert (${esc(src)})">½</span>`;
}

/**
 * Trainees mit Sternen fallen auf Feld und Bank auf: Rahmen um den Platz und ein Schild, was sie diese Woche an
 * Training haben. Rot, wenn ein Trainee mit dieser Elf ganz ohne Training bliebe. Sichere Wechsel zählen mit.
 */
export function traineeMark(id: number, role: number, starts: boolean, moves: Map<number, PlannedMove[]>): { cls: string; html: string } {
  const t = state.hrf && TRAININGS[state.hrf.team.trainingType];
  if (!t || !state.week || !starsOf(id) || state.noTrain.has(id)) return { cls: "", html: "" };
  const sure = (moves.get(id) ?? []).filter((m) => !m.cond && !m.bad);
  const move = sure.find((m) => m.kind === (starts ? "out" : "in"));
  const minutes = starts ? (move ? move.minute : 90) : move ? 90 - move.minute : 0;
  // wer eingewechselt wird, spielt auf dem Platz des Spielers, der rausgeht
  const at = !starts && move ? (state.manual.find((x) => x.playerId === move.other)?.role ?? role) : role;
  const before = state.week.played.get(id);
  const w = traineeWeek(at, minutes, before, t);
  const text = w.state === "done" ? "✓ trainiert" : `<span>${w.state === "full" ? 100 : Math.round(w.factor * 100)} %</span> <span class="trw">Training</span>`;
  const title = {
    done: `Trainee: hat diese Woche schon volles Training (${before?.sources.join(", ")}). Mehr geht nicht, er kann überall spielen.`,
    full: "Trainee: bekommt mit dieser Aufstellung volles Training.",
    part: "Trainee: bekommt mit dieser Aufstellung nur einen Teil des Trainings.",
    none: "Trainee: bekommt mit dieser Aufstellung kein Training. Er braucht einen Trainingsplatz.",
  }[w.state];
  return { cls: ` trainee tr-${w.state}`, html: `<div class="trpill tr-${w.state}" title="${esc(title)}">${text}</div>` };
}

// --- Aufstellungs-Optionen ------------------------------------------------------------
// Erst die Formation (automatisch oder selbst gewählt, dann bleibt sie fest), dann Optionen dazuschalten: welche
// Spieler (alle, nur wer diese Woche noch nicht gespielt hat, B-Kader), gegen den Gegner, Training bevorzugen.
// Jede Änderung stellt mit allen Optionen zusammen neu auf.

/** Alles zurück auf Standard: alle Spieler, gegen den Gegner, ohne Training, Formation automatisch */
export function resetLineupOptions() {
  for (const mode of ["einsatz", "sieg"] as const) setSubMode(undefined, mode);
  state.pool = "all";
  state.vsOpp = true;
  state.trainPref = false;
  state.formationLocked = false;
  state.formation = "";
  state.fit = null;
}

/** Option „Gegen Gegner“ greift (Gegner-Check in HO vorhanden) */
export const vsOppOn = () => state.vsOpp && !!state.opponent;
/** Option „Training“ greift (Training eingestellt, Trainingswoche bekannt) */
export const trainOn = () => state.trainPref && !!state.week && !!state.hrf && !!TRAININGS[state.hrf.team.trainingType];

/** Trainees auf Trainingsplätzen spielen durch, wenn Training bevorzugt wird, sonst fehlen ihnen Trainingsminuten */
export function protectedStarters(): ReadonlySet<number> | undefined {
  const t = state.hrf && TRAININGS[state.hrf.team.trainingType];
  return t && trainOn() ? trainingStarters(state.manual, t, state.week!.played, state.noTrain) : undefined;
}

/** Bis zum Training kommt kein Spiel mehr: überzählige Trainees teilen sich jetzt die Plätze. Nach der Liga folgt noch das zweite Spiel. */
const lastGameOfWeek = () => !!state.match && state.match.type !== 1;

/** Halbzeitwechsel: Trainees ohne Platz teilen sich einen Trainingsplatz, wenn Training bevorzugt wird */
export function sharedSlots(positions: FieldPosition[]): TraineeShare[] {
  const t = state.hrf && TRAININGS[state.hrf.team.trainingType];
  if (!t || !trainOn()) return [];
  const players = state.pool === "b" ? bSquadPlayers() : state.hrf!.players;
  return traineeShares(positions, players, { training: t, before: state.week!.played, stars: starMap(), exclude: state.noTrain, allowBruised: bruisedOk(), later: lastGameOfWeek() ? 0 : maxTrainingSlots(t).full });
}

/** Name des nächsten Gegners */
const opponentName = () => {
  const m = state.match;
  return m ? (m.homeId === state.hrf!.team.teamId ? m.awayName : m.homeName) : "den Gegner";
};

/** Hat diese Trainingswoche schon gespielt (Liga, Pokal oder Freundschaft, laut HO-Download) */
export const playedWeek = (id: number) => (state.week?.played.get(id)?.sources.length ?? 0) > 0;
/** Hat diese Woche noch nicht gespielt und steht nicht auf „Nicht trainieren“ */
const freshId = (id: number) => !playedWeek(id) && !state.noTrain.has(id);

/** Spieler für den B-Kader: der B-Kader, reicht er nicht für 11, kommt der Rest dazu (nie der A-Kader) */
export function bSquadPlayers(): Player[] {
  const all = state.hrf!.players;
  const b = all.filter((p) => tierOf(p.id) === "B");
  return withKeeper(b.filter((p) => isAvailable(p, true)).length >= 11 ? b : all.filter((p) => tierOf(p.id) !== "A"), all);
}

/** Wer diese Trainingswoche noch nicht gespielt hat (ohne „Nicht trainieren“); reicht es nicht für 11, füllen B-Kader und Rest auf */
export function freshPlayers(): { players: Player[]; fresh: number } {
  const all = state.hrf!.players;
  const fresh = all.filter((p) => freshId(p.id) && isAvailable(p, true));
  const pool = fresh.length >= 11 ? fresh : [...fresh, ...all.filter((p) => !fresh.includes(p) && tierOf(p.id) !== "A" && !state.noTrain.has(p.id))];
  return { players: withKeeper(pool, all), fresh: fresh.length };
}

/** Letztes eigenes Spiel laut HRF (das jüngste „letzte Spiel“ der Spieler) */
export function lastMatch(): { id: number; date: string } | null {
  let best: { id: number; date: string } | null = null;
  for (const p of state.hrf?.players ?? []) if (p.lastMatchId && p.lastMatchDate && (!best || p.lastMatchDate > best.date)) best = { id: p.lastMatchId, date: p.lastMatchDate };
  return best;
}
/** War im letzten Spiel nicht dabei (zum Beispiel nicht in der Pokal-Elf) */
const restedId = (id: number) => {
  const m = lastMatch();
  return !m || state.hrf!.players.find((p) => p.id === id)?.lastMatchId !== m.id;
};

/** Wer im letzten Spiel nicht dabei war; reicht es nicht für 11, füllen B-Kader und Rest auf */
export function restedPlayers(): { players: Player[]; rested: number } {
  const all = state.hrf!.players;
  const rested = all.filter((p) => restedId(p.id) && isAvailable(p, true));
  const pool = rested.length >= 11 ? rested : [...rested, ...all.filter((p) => !rested.includes(p) && tierOf(p.id) !== "A")];
  return { players: withKeeper(pool, all), rested: rested.length };
}

/** Spieler, aus denen die Option „Spieler“ aufstellt */
export function poolPlayers(): Player[] {
  if (state.pool === "b") return bSquadPlayers();
  if (state.pool === "fresh") return freshPlayers().players;
  if (state.pool === "rest") return restedPlayers().players;
  return state.hrf!.players;
}

/**
 * Trainingself je Formation aus `players`: Trainingsplätze und HatStats der so aufgestellten Elf.
 * Sortiert: meiste Trainingsplätze zuerst, dann die stärkere Elf (HatStats), dann Erfahrung, dann die ausgewogenere Formation.
 */
export function trainingChoices(players: Player[] = bSquadPlayers()) {
  const hrf = state.hrf!;
  const t = TRAININGS[hrf.team.trainingType];
  const byId = playersById();
  const stars = starMap();
  return FORMATIONS.map((f) => {
    const plan = planTrainingLineup(players, hrf.team.trainingType, state.week!.played, bruisedOk(), hrf.team.formationExperience, f, state.noTrain, stars);
    const x = formationSlots(t, f);
    const hatStats = evaluatePositions(plan.lineup.positions, byId, state.settings, teamState()).hatStats;
    return { f, plan, full: x.full, partly: x.partly, hatStats, exp: hrf.team.formationExperience[f] ?? 0 };
  }).sort(
    (a, b) =>
      b.full * 10 + b.partly - (a.full * 10 + a.partly) ||
      Math.round(b.hatStats) - Math.round(a.hatStats) ||
      b.exp - a.exp ||
      FORMATION_PREFERENCE.indexOf(a.f) - FORMATION_PREFERENCE.indexOf(b.f),
  );
}

/** Trainingself aus `players` für eine Formation ("" = meiste Trainingsplätze, bei Gleichstand stärkste Elf) */
export function trainingPlan(formation: string, players: Player[] = bSquadPlayers()) {
  const hrf = state.hrf!;
  if (formation) return planTrainingLineup(players, hrf.team.trainingType, state.week!.played, bruisedOk(), hrf.team.formationExperience, formation, state.noTrain, starMap());
  return trainingChoices(players)[0].plan;
}

/** Formation, die gilt: die selbst gewählte, sonst "" (automatisch) */
export const chosenFormation = () => (state.formationLocked ? state.formation || state.league?.lineup.formation || "" : "");

/** Formation selbst festlegen ("" = wieder automatisch) und mit den Optionen neu aufstellen */
export function pickFormation(code: string) {
  state.formationLocked = !!code;
  state.formation = code;
  applyLineup();
}

/** Laufende Berechnung gegen den Gegner; eine neuere Auswahl verwirft das Ergebnis einer älteren */
let lineupRun = 0;

/** Bank und Ziel der Wechsel passend zu den Optionen */
function benchAndSubs(positions: FieldPosition[]): Partial<Record<BenchSlot, number>> | undefined {
  const fresh = state.pool === "fresh" || state.pool === "rest";
  // Wechsel: noch nicht gespielt → alle einsetzen; Training gegen den Gegner → auf Sieg; sonst wieder nach Spielart
  if (fresh) setSubMode("einsatz");
  else if (trainOn() && vsOppOn()) setSubMode("sieg");
  else for (const mode of ["einsatz", "sieg"] as const) setSubMode(undefined, mode);
  if (!fresh && !trainOn()) return undefined;
  return benchForShares(freshBench(positions, state.hrf!.players, state.pool === "rest" ? restedId : freshId, bruisedOk()), sharedSlots(positions));
}

/** Aufgestellte Elf übernehmen (Formation bleibt, wenn selbst gewählt) */
function takeLineup(positions: FieldPosition[], note: string, followSettings = false) {
  const code = formationCode(positions);
  if (!state.formationLocked) state.formation = code === state.league?.lineup.formation ? "" : code;
  state.manual = positions.map((p) => ({ ...p }));
  state.pick = null;
  const bench = benchAndSubs(positions);
  state.choices = bench ? { bench } : {};
  const byId = playersById();
  const nm = (id: number) => esc(byId.get(id)?.name ?? "?");
  const shared = sharedSlots(positions).map((s) => ` <span>Geteiltes Training: ${nm(s.playerIn)} kommt in Minute ${s.minute} für ${nm(s.playerOut)}.</span>`);
  state.fit = { positions: positions.map((p) => ({ ...p })), formation: code, note: note + shared.join("") };
  // die stärkste Elf ohne weitere Optionen folgt neuen Einstellungen (Taktik, Spielort) von selbst
  state.manualEdited = !followSettings;
}

/** Was die Option „Spieler“ bedeutet, als Satz für den Hinweis */
function poolNote(): string {
  if (state.pool === "fresh") return ` <span>Nur wer diese Woche noch nicht gespielt hat (${freshPlayers().fresh}), die übrigen davon auf die Bank.</span>`;
  if (state.pool === "b") return ` <span>Aus dem B-Kader.</span>`;
  if (state.pool === "rest") return ` <span>Nur wer im letzten Spiel nicht dabei war (${restedPlayers().rested}), die übrigen davon auf die Bank.</span>`;
  return "";
}

/** Mit allen Optionen zusammen aufstellen */
export function applyLineup() {
  const hrf = state.hrf;
  const L = state.league;
  if (!hrf || !L) return;
  const f = chosenFormation();
  lineupRun++;
  if (vsOppOn()) return fillAgainstOpponent(f);
  const own = f ? ` <span>Formation fest: ${formationLabel(f)}.</span>` : "";
  let positions: FieldPosition[];
  let note: string;
  try {
    if (state.pool === "all" && !trainOn()) {
      positions = f ? (state.formations.find((x) => x.code === f)?.positions ?? bestPerFormation([f])[0].positions) : L.lineup.positions;
      note = `<b>Stärkste Elf nach HatStats: ${formationLabel(formationCode(positions))}.</b>${own}`;
    } else if (state.pool === "all") {
      // Training: ohne feste Formation die Trainingsformation (höchstens 2 % HatStats unter der stärksten), sonst die stärkste Elf in der festen
      const lc = f ? null : leagueChoice();
      const code = f || lc?.pick.formation || L.lineup.formation;
      positions = state.formations.find((x) => x.code === code)?.positions ?? bestPerFormation([code])[0].positions;
      note = `<b>Stärkste Elf nach HatStats: ${formationLabel(code)}.</b>${lc ? ` <span>${esc(lc.reason)}</span>` : own}`;
    } else if (trainOn()) {
      const plan = trainingPlan(f, poolPlayers());
      positions = plan.lineup.positions;
      note = `<b>${esc(trainingToast(plan))}</b>${poolNote()}${own}`;
    } else {
      const res = optimizeLineup(poolPlayers(), state.settings, teamState(), {
        formationExperience: hrf.team.formationExperience,
        objective: HATSTATS_OBJECTIVE,
        allowBruised: bruisedOk(),
        tryBehaviours: false,
        minFormationExperience: f ? 0 : Number($<HTMLSelectElement>("#minExp").value),
        ...(f ? { formations: [f] } : {}),
      });
      positions = res.lineup.positions;
      note = `<b>Stärkste Elf nach HatStats: ${formationLabel(formationCode(positions))}.</b>${poolNote()}${own}`;
    }
  } catch {
    return toast("Zu wenige einsatzfähige Spieler für diese Auswahl.");
  }
  takeLineup(positions, note, state.pool === "all" && !trainOn() && !f);
  editorChanged();
  if (state.pool === "all" && !trainOn() && !f) state.manualEdited = false;
  toast(`Aufgestellt: ${formationLabel(formationCode(positions))}.`);
}

/** Formationskarte (Aufstellung, Trainingsformationen und Trainingself) */
export function formationCard(o: {
  f: string;
  hatStats: number;
  exp: number;
  on: boolean;
  reco: boolean;
  min: number;
  max: number;
  attr: string;
  extra?: string;
  /** Abzeichen oben auf der Karte (zusätzlich zu „Empfehlung“) */
  badges?: { text: string; cls?: string }[];
  /** Abstand zur Empfehlung in HatStats */
  delta?: number;
  /** Trainingsplätze als Punkte */
  slots?: { full: number; partly: number };
  /** weitere Zeilen unter der Erfahrung */
  body?: string;
}): string {
  const w = o.max > o.min ? 25 + (75 * (o.hatStats - o.min)) / (o.max - o.min) : 100;
  const badges = [...(o.reco ? [{ text: "Empfehlung", cls: "" }] : []), ...(o.badges ?? [])];
  const delta = o.delta === undefined || Math.abs(o.delta) < 0.05 ? "" : ` <span class="tf-d">${o.delta > 0 ? "+" : "−"}${fixed(Math.abs(o.delta), Math.abs(o.delta) < 10 ? 1 : 0)}</span>`;
  const dots = o.slots
    ? `<span class="tf-slots" title="${o.slots.full} volle${o.slots.partly ? `, ${o.slots.partly} halbe` : ""} Trainingsplätze"><span class="tf-dots">${"<i></i>".repeat(o.slots.full)}${`<i class="half"></i>`.repeat(o.slots.partly)}</span> ${o.slots.full}${o.slots.partly ? ` + ${o.slots.partly} halbe` : ""}</span>`
    : "";
  const lvl = LEVEL_DE[Math.max(0, Math.min(10, o.exp))];
  return `<button type="button" class="tf-card${o.on ? " on" : ""}${o.reco ? " reco" : ""}" ${o.attr} aria-pressed="${o.on}">
      ${badges.length ? `<span class="tf-badges">${badges.map((b) => `<span class="tf-reco${b.cls ? ` ${b.cls}` : ""}">${esc(b.text)}</span>`).join("")}</span>` : ""}<span class="tf-f">${formationLabel(o.f)}</span>
      <span class="tf-hs"><b>${o.hatStats.toFixed(0)}</b> HatStats${delta}${o.extra ?? ""}<i style="width:${w.toFixed(0)}%"></i></span>
      ${dots}
      <span class="tf-exp${o.exp < SETTLED_EXPERIENCE ? " low" : ""}">${o.exp < SETTLED_EXPERIENCE ? "⚠ " : ""}Erfahrung ${o.exp} · ${lvl}</span>${o.body ?? ""}
    </button>`;
}


export const ROLE_ICON: Record<PortfolioEntry["role"], string> = { stronger: "▲", even: "●", weaker: "▼" };

/** Formationswahl einklappen (gemerkt im Browser) */
export function formationPanelCollapsed(): boolean {
  try {
    return readText("tophatt.fpCollapsed") === "1";
  } catch {
    return false;
  }
}

/** Pläne je Formation, damit Formationskacheln und Gegner-Check (verschiedene Auswahl) sich den Speicher teilen */
export const formationPlanCache = new Map<string, { key: string; plan: MatchPlan }>();
/** beste Taktik und Siegchance je Formation gegen den nächsten Gegner (beste Elf der Formation) */
export function formationPlans(codes: string[]) {
  const hrf = state.hrf!;
  const opp = planOpponent();
  const fs = codes.map((c) => state.formations.find((x) => x.code === c)).filter((x): x is State["formations"][number] => !!x);
  const base = JSON.stringify([state.settings.location, opp?.label, opp?.ratings, styleRange(hrf.team)]);
  const plans = new Map<string, MatchPlan>();
  const m = state.match;
  if (opp) {
    const byId = playersById();
    for (const f of fs) {
      const key = base + JSON.stringify(f.positions.map((p) => [p.playerId, p.role, p.behaviour]));
      let hit = formationPlanCache.get(f.code);
      if (hit?.key !== key) {
        hit = { key, plan: planMatch(f.positions, byId, state.settings, teamState(), { ratings: opp.ratings, tactic: opp.tactic, level: 8 }, { cup: m?.type === 3, styleRange: styleRange(hrf.team) }) };
        formationPlanCache.set(f.code, hit);
      }
      plans.set(f.code, hit.plan);
    }
  }
  const name = m ? (m.homeId === hrf.team.teamId ? m.awayName : m.homeName) : "den Gegner";
  return { plans, opp: opp?.known ? name : "einen typischen Ligagegner", known: !!opp?.known };
}

/**
 * Formationswahl für die beste Elf, kompakt: eine Reihe Kacheln, jede Formation nur einmal (Empfehlung, mit Training,
 * Trainingsformationen je nach Gegner, eingespielte und stärkere, aber kaum eingespielte). Darunter eine Zeile mit
 * Details zur gewählten Formation, dann die übrigen als Mini-Kacheln. Erklärungen hinter ⓘ, Panel einklappbar.
 */
export function formationCardsHtml(): string {
  const F = [...state.formations].sort((a, b) => b.hatStats - a.hatStats);
  const best = state.league?.lineup.formation;
  if (!F.length || !best) return `<div class="trmode fpanel"><p class="sub" style="margin:0">Formationen werden berechnet …</p></div>`;
  const hrf = state.hrf!;
  const t = TRAININGS[hrf.team.trainingType];
  const current = state.formation || best;
  const bestHs = state.league!.hatStats;
  const minExp = Number($<HTMLSelectElement>("#minExp").value);
  const lc = leagueChoice();
  const trainPick = lc && lc.pick.formation !== best ? lc.pick.formation : "";
  const portfolio = t ? trainingPortfolio(state.formations, t) : [];
  const roleOf = new Map(portfolio.map((p) => [p.formation, p.role]));
  const settled = (x: (typeof F)[number]) => x.experience >= SETTLED_EXPERIENCE;
  // Hauptreihe: Empfehlung zuerst, dann alle eingespielten, mit Training, Trainingsformationen und stärkere, nach HatStats
  const mainCodes = new Set([best, trainPick, ...portfolio.map((p) => p.formation), ...F.filter((x) => settled(x) || x.hatStats > bestHs + 0.5).map((x) => x.code)].filter(Boolean));
  if (!mainCodes.has(current)) mainCodes.add(current);
  const main = F.filter((x) => mainCodes.has(x.code)).sort((a, b) => (a.code === best ? -1 : b.code === best ? 1 : b.hatStats - a.hatStats));
  const rest = F.filter((x) => !mainCodes.has(x.code));
  const P = formationPlans(main.map((x) => x.code));
  const top = P.plans.size > 1 ? [...P.plans].reduce((a, b) => (b[1].best.prediction.points > a[1].best.prediction.points ? b : a))[0] : "";
  const pct = (x: number) => `${Math.round(x * 100)} %`;
  const signed = (d: number) => (Math.abs(d) < 0.05 ? "" : ` <span class="tf-d">${d > 0 ? "+" : "−"}${fixed(Math.abs(d), Math.abs(d) < 10 ? 1 : 0)}</span>`);
  const tile = (x: (typeof F)[number]) => {
    const role = roleOf.get(x.code);
    const plan = P.plans.get(x.code);
    const slots = t ? formationSlots(t, x.code) : null;
    const badges = [
      ...(state.formationLocked && x.code === current ? [`<span class="tf-reco lock">📌 Fest</span>`] : []),
      ...(x.code === best ? [`<span class="tf-reco">★ Empfehlung</span>`] : []),
      ...(x.code === trainPick ? [`<span class="tf-reco train">⚑ Mit Training</span>`] : []),
      ...(x.code === top ? [`<span class="tf-reco train">Passt am besten</span>`] : []),
      ...(role ? [`<span class="tf-reco role">${ROLE_ICON[role]} ${esc(PF_ROLE_DE[role])}</span>`] : []),
      ...(!settled(x) ? [`<span class="tf-reco warn">⚠ kaum eingespielt</span>`] : []),
    ];
    const dots = slots ? `<span class="tf-dots" title="${slots.full} volle${slots.partly ? `, ${slots.partly} halbe` : ""} Trainingsplätze">${"<i></i>".repeat(slots.full)}${`<i class="half"></i>`.repeat(slots.partly)}</span>` : "";
    return `<button type="button" class="tf-card fp-tile${x.code === current ? " on" : ""}${x.code === best ? " reco" : ""}${settled(x) ? "" : " dim"}" data-fc="${x.code}" aria-pressed="${x.code === current}">
      <span class="tf-badges">${badges.join("")}</span>
      <span class="tf-f">${formationLabel(x.code)}</span>
      <span class="fp-l"><b>${x.hatStats.toFixed(0)}</b> HatStats${x.code === best ? "" : signed(x.hatStats - bestHs)}${plan ? ` · Sieg <b>${pct(plan.best.prediction.win)}</b>` : ""}</span>
      <span class="fp-l${settled(x) ? "" : " warn"}" title="Erfahrung ${x.experience} · ${LEVEL_DE[Math.max(0, Math.min(10, x.experience))]}">${dots} ${settled(x) ? "" : "⚠ "}Erfahrung ${x.experience}</span>
    </button>`;
  };
  // Details der gewählten Formation
  const cur = F.find((x) => x.code === current);
  let detail = "";
  if (cur) {
    const plan = P.plans.get(cur.code);
    const maxV = Math.max(...main.flatMap((x) => [x.ratings.midfield * 3, defenceOf(x.ratings), attackOf(x.ratings)]), 1);
    const bar = (label: string, v: number, cls: string, scale = 1) =>
      `<span class="fp-bar ${cls}">${label} <b>${fixed(v, scale > 1 ? 2 : 1)}</b><i style="width:${Math.round((60 * v * scale) / maxV)}px"></i></span>`;
    detail = `<div class="fp-detail"><span><b>${formationLabel(cur.code)}</b>${plan ? ` gegen ${esc(P.opp)}: ${esc(plan.best.label)}` : ""}</span>${bar("Mittelfeld", cur.ratings.midfield, "m", 3)}${bar("Abwehr", defenceOf(cur.ratings), "d")}${bar("Angriff", attackOf(cur.ratings), "a")}${
      !settled(cur) ? `<span class="warn">Einspielen: risikoarm in Freundschaftsspielen oder im Pokal gegen schwächere Gegner, bis Erfahrung ${SETTLED_EXPERIENCE}.</span>` : ""
    }</div>`;
  }
  const minis = rest.length
    ? `<div class="fp-minis"><span class="sub">+ ${rest.length} schwächere:</span>${rest.map((x) => `<button type="button" class="tf-card fp-mini${x.code === current ? " on" : ""}" data-fc="${x.code}" title="Erfahrung ${x.experience} · ${LEVEL_DE[Math.max(0, Math.min(10, x.experience))]}">${formationLabel(x.code)} <b>${x.hatStats.toFixed(0)}</b></button>`).join("")}</div>`
    : "";
  // Erklärungen hinter ⓘ
  const [lo, hi] = styleRange(hrf.team);
  const topPlan = top ? P.plans.get(top) : undefined;
  const info = [
    `Empfehlung ${formationLabel(best)}: die stärkste Elf nach HatStats${minExp ? ` unter den Formationen mit Erfahrung ab ${minExp}` : ""}.`,
    ...(trainPick && lc ? [`Mit Training: ${lc.reason}`] : []),
    ...(portfolio.length && t ? [`Trainingsformationen für „${t.name}“ (${portfolio[0].full} volle Trainingsplätze): ${portfolio.map((p) => `${formationLabel(p.formation)} ${PF_ROLE_DE[p.role]}`).join(", ")}.`] : []),
    ...(topPlan ? [`Gegen ${P.opp} bringt ${formationLabel(top)} die meisten erwarteten Punkte (${de(topPlan.best.prediction.points)}), mit ${topPlan.best.label}.${P.known ? "" : " Ohne Daten zum Gegner (Gegner-Check in HO) ist das nur ein Richtwert."}`] : []),
    `HatStats gehen von einer eingespielten Mannschaft aus. Unter Erfahrung ${SETTLED_EXPERIENCE} (passabel) droht im Spiel Desorganisation, die meist mehr kostet als die paar HatStats.`,
    ...(lo === hi ? [styleNoteFor(hrf.team)] : []),
  ];
  const summary = `Empfehlung ${formationLabel(best)}${trainPick && lc ? `, mit Training ${formationLabel(trainPick)} (−${fixed(lc.best.hatStats - lc.pick.hatStats, 1)} HatStats)` : ""}`;
  const collapsed = formationPanelCollapsed();
  return `<div class="trmode fpanel fp${collapsed ? " collapsed" : ""}">
    <div class="fp-head"><b>Formation</b><span class="sub">${collapsed ? `${formationLabel(current)} gewählt · ` : ""}${esc(summary)}</span>
      <details class="fp-info"><summary title="Erklärung">ⓘ</summary><div>${info.map((x) => `<p class="sub">${esc(x)}</p>`).join("")}</div></details>
      <button type="button" class="btn fp-toggle" id="fpToggle" aria-expanded="${!collapsed}">${collapsed ? "▾ aufklappen" : "▴ einklappen"}</button></div>
    ${collapsed ? "" : `<div class="fp-row">${main.map(tile).join("")}</div>${detail}${minis}`}
  </div>`;
}

/** Meldung zur Trainingself: wie viele Spieler dadurch Training bekommen */
export function trainingToast(plan: ReturnType<typeof trainingPlan>): string {
  const t = TRAININGS[state.hrf!.team.trainingType];
  const n = plan.gaining.filter((id) => !state.noTrain.has(id)).length;
  return `${formationLabel(plan.lineup.formation)}: ${n} Spieler bekommen dadurch „${t.name}“-Training.`;
}

/** Die nach den Optionen aufgestellte Elf steht noch (nicht von Hand geändert) */
export const oppActive = () => !!state.fit && sameLineup(state.manual, state.fit.positions);

export const sameLineup = (a: FieldPosition[], b: FieldPosition[]) =>
  a.length === b.length && a.every((p) => b.some((q) => q.playerId === p.playerId && q.role === p.role && q.behaviour === p.behaviour));

/**
 * Gegen den Gegner aufstellen: Formation (ab der Mindesterfahrung, oder die selbst gewählte), Spieler (laut Option
 * „Spieler“), Verhalten und Taktik mit den meisten erwarteten Punkten gegen den nächsten Gegner. Mit Training bekommen
 * die Trainingsplätze Spieler, denen diese Woche noch Training fehlt, solange das höchstens 8 Punkte Siegchance kostet.
 */
export function fillAgainstOpponent(formation = "") {
  const hrf = state.hrf!;
  const L = state.league!;
  const opp = planOpponent();
  if (!opp?.known) return;
  const run = ++lineupRun;
  toast("Rechne Aufstellungen gegen den Gegner durch …");
  window.setTimeout(() => {
    // inzwischen andere Auswahl oder neue Daten
    if (run !== lineupRun || state.hrf !== hrf) return;
    const team = teamState();
    const byId = playersById();
    const oppSide = { ratings: opp.ratings, tactic: opp.tactic, level: 8 };
    const own = formation ? [formation] : undefined;
    const t = TRAININGS[hrf.team.trainingType];
    const train = trainOn();
    const players = poolPlayers();
    const common = {
      formationExperience: hrf.team.formationExperience,
      minExperience: own ? 0 : Number($<HTMLSelectElement>("#minExp").value),
      allowBruised: bruisedOk(),
      styleRange: styleRange(hrf.team),
      cup: state.match?.type === 3,
      training: t,
      formations: own,
      tryBehaviours: true,
    };
    let pick, strongestWin: number | null = null, byTraining = false;
    if (train) {
      const fit = fitTrainees(players, state.settings, team, oppSide, { ...common, training: t, before: state.week!.played, stars: starMap(), exclude: state.noTrain, share: lastGameOfWeek() });
      pick = fit?.pick;
      strongestWin = fit ? fit.strongest.plan.best.prediction.win : null;
    } else {
      // die stärkste Elf je Formation ist schon gerechnet (gleiche Einstellungen), das spart ein Drittel der Zeit
      const base = state.pool === "all" ? new Map(state.formations.map((f) => [f.code, f.positions])) : undefined;
      const fit = fitLineup(players, state.settings, team, oppSide, { ...common, base });
      pick = fit?.pick;
      byTraining = !!fit?.byTraining;
    }
    if (!pick) return toast(own ? "Zu wenige einsatzfähige Spieler für diese Auswahl." : "Keine Formation mit genug Erfahrung gefunden.");
    const s = state.settings;
    const b = pick.plan.best;
    const name = opponentName();
    const pct = (x: number) => `${Math.round(x * 100)} %`;
    const sign = (d: number, digits = 0) => `${d >= 0 ? "+" : "−"}${fixed(Math.abs(d), digits)}`;
    const parts: string[] = [];
    const strongest = L.lineup.positions;
    const unchanged = state.pool === "all" && !train && sameLineup(pick.positions, strongest) && b.settings.tactic === s.tactic && b.settings.styleOfPlay === s.styleOfPlay;
    if (unchanged) {
      parts.push(`<b>Gegen ${esc(name)} ist die stärkste Aufstellung auch die beste Wahl</b> (${formationLabel(pick.formation)}, ${esc(b.label)}, Siegchance ${pct(b.prediction.win)}).`);
    } else if (state.pool === "all" && !train) {
      const base = (MODELLED_TACTICS as number[]).includes(s.tactic)
        ? evaluateSettings(strongest, byId, s, team, oppSide)
        : planMatch(strongest, byId, s, team, oppSide, { styleRange: styleRange(hrf.team) }).best;
      const dWin = Math.round(b.prediction.win * 100) - Math.round(base.prediction.win * 100);
      const dHs = Math.round(b.hatStats) - Math.round(L.hatStats);
      parts.push(
        `<b>Gegen ${esc(name)}: ${formationLabel(pick.formation)} mit ${esc(b.label)}.</b> Siegchance ${pct(b.prediction.win)} statt ${pct(base.prediction.win)} (${sign(dWin)} %), ${b.hatStats.toFixed(0)} statt ${L.hatStats.toFixed(0)} HatStats (${sign(dHs)}) gegenüber der stärksten Aufstellung (${formationLabel(L.lineup.formation)}, ${esc(base.label)}).`,
      );
      const more = RATING_SECTORS.filter((k) => b.ratings[k] - base.ratings[k] >= 0.25).map((k) => `${SECTOR_DE[k]} ${sign(b.ratings[k] - base.ratings[k], 2)}`);
      const less = RATING_SECTORS.filter((k) => base.ratings[k] - b.ratings[k] >= 0.25).map((k) => `${SECTOR_DE[k]} ${sign(b.ratings[k] - base.ratings[k], 2)}`);
      if (more.length || less.length) parts.push(`${more.length ? `Stärker: ${more.join(", ")}.` : ""}${more.length && less.length ? " " : ""}${less.length ? `Schwächer: ${less.join(", ")}.` : ""}`);
      if (byTraining) parts.push(`Bei fast gleicher Siegchance hat die Elf mit mehr Trainingsplätzen den Vorzug bekommen (${slotText(pick)}).`);
    } else {
      parts.push(`<b>Gegen ${esc(name)}: ${formationLabel(pick.formation)} mit ${esc(b.label)}.</b> <span>Siegchance ${pct(b.prediction.win)}${strongestWin !== null ? `, ohne Rücksicht auf Training wären es ${pct(strongestWin)}` : ""}.</span>`);
      if (train && t) {
        const half = new Set(sharedSlots(pick.positions).map((x) => x.playerOut));
        const names = [...trainingStarters(pick.positions, t, state.week!.played, state.noTrain)].filter((id) => !half.has(id)).map((id) => esc(byId.get(id)?.name ?? "?")).join(", ");
        if (names) parts.push(`<span>Volles „${esc(t.name)}“-Training: ${names}.</span>`);
      }
    }
    let note = parts.join(" ") + poolNote();
    if (own) note += ` <span>Formation fest: ${formationLabel(formation)}.</span>`;
    takeLineup(pick.positions, note);
    // nur neu rechnen, wenn sich Taktik oder Ausrichtung ändern (das ändert die Bewertungen aller Formationen)
    if (b.settings.tactic !== s.tactic || b.settings.styleOfPlay !== s.styleOfPlay) {
      $<HTMLSelectElement>("#tactic").value = String(b.settings.tactic);
      $<HTMLSelectElement>("#style").value = String(b.settings.styleOfPlay);
      app.compute();
    } else editorChanged();
    toast(unchanged ? "Stärkste Aufstellung passt auch gegen diesen Gegner." : `Gegen ${name} aufgestellt: ${formationLabel(pick.formation)}, ${b.label}.`);
  }, 30);
}

export function formationPositions(): FieldPosition[] {
  const f = state.formations.find((x) => x.code === state.formation);
  return (f ? f.positions : state.league!.lineup.positions).map((p) => ({ ...p }));
}

/** Optionen über den Formationskacheln: Formation automatisch/fest, Spieler, gegen den Gegner, Training */
function lineupOptionsHtml(): string {
  const hrf = state.hrf!;
  const t = TRAININGS[hrf.team.trainingType];
  const best = state.league?.lineup.formation ?? "";
  const shown = state.formationLocked ? state.formation || best : formationCode(state.manual) || state.formation || best;
  const on = (x: boolean) => `class="${x ? "on" : ""}" aria-pressed="${x}"`;
  const chip = (key: string, x: boolean, label: string, title: string, disabled = false) =>
    `<button type="button" class="lo-chip${x ? " on" : ""}" data-lo="${key}" aria-pressed="${x}" title="${esc(title)}"${disabled ? " disabled" : ""}><i aria-hidden="true">${x ? "✓" : "+"}</i> ${label}</button>`;
  const fresh = state.week ? freshPlayers().fresh : 0;
  const lm = lastMatch();
  const name = opponentName();
  const sum: string[] = [];
  sum.push(vsOppOn() ? "Sucht Spieler, Verhalten und Taktik mit den meisten erwarteten Punkten gegen den Gegner." : "Stärkste Elf nach HatStats, ohne Rücksicht auf den Gegner.");
  if (state.pool === "fresh") sum.push("Nur wer diese Woche noch nicht gespielt hat (Liga, Pokal oder Freundschaft, ohne die Liste „Nicht trainieren“). Die übrigen davon kommen auf die Bank, bis zu 3 werden eingewechselt.");
  if (state.pool === "rest") sum.push("Nur wer im letzten Spiel nicht dabei war, zum Beispiel nicht in der Pokal-Elf. Die übrigen davon kommen auf die Bank, bis zu 3 werden eingewechselt.");
  if (state.pool === "b") sum.push("Nur der B-Kader (Ersatz, Trainees und Talente aus der Kaderplanung). Reicht er nicht für 11, kommt der Rest dazu, nie der A-Kader.");
  if (trainOn()) sum.push(vsOppOn() ? "Die Trainingsplätze bekommen Spieler, denen diese Woche noch Training fehlt, Trainees mit Sternen zuerst. Das darf höchstens 8 Punkte Siegchance kosten." : state.pool === "all" ? "Ohne feste Formation die Formation mit den meisten Trainingsplätzen, solange sie höchstens 2 % HatStats weniger hat." : "Die Trainingsplätze bekommen Spieler, denen diese Woche noch Training fehlt, Trainees mit Sternen zuerst.");
  sum.push(state.formationLocked ? "Die gewählte Formation bleibt fest, auch wenn du Optionen umschaltest." : "Formation automatisch. Kachel antippen legt sie fest.");
  const stale = state.fit && !oppActive() && state.manual.length ? `<p class="lo-stale">Von Hand geändert. „Neu aufstellen“ stellt wieder nach diesen Optionen auf.</p>` : "";
  const note = state.fit && oppActive() ? `<p class="unplayed-note">${state.fit.note}</p>` : "";
  return `<div class="trmode lopts">
    <div class="lo-row"><span class="lo-l">Formation</span><div class="seg" role="group" aria-label="Formation"><button type="button" data-lo="fauto" ${on(!state.formationLocked)}>Automatisch</button><button type="button" data-lo="ffix" ${on(state.formationLocked)} title="Diese Formation festhalten">${state.formationLocked ? "Fest: " : "Festhalten: "}${shown ? formationLabel(shown) : "-"}</button></div></div>
    <div class="lo-row"><span class="lo-l">Spieler</span><div class="seg" role="group" aria-label="Spieler"><button type="button" data-pool="all" ${on(state.pool === "all")}>Alle</button><button type="button" data-pool="fresh" ${on(state.pool === "fresh")}${state.week ? "" : " disabled"}>Noch nicht gespielt${state.week ? ` (${fresh})` : ""}</button>${lm ? `<button type="button" data-pool="rest" ${on(state.pool === "rest")} title="${esc(`Ohne die Spieler aus dem letzten Spiel (${fmtDate(new Date(lm.date.replace(" ", "T")))})`)}">Nicht im letzten Spiel (${restedPlayers().rested})</button>` : ""}<button type="button" data-pool="b" ${on(state.pool === "b")}>B-Kader</button></div></div>
    <div class="lo-row"><span class="lo-l">Dazu</span>${chip("opp", vsOppOn(), state.opponent ? `Gegen ${esc(name)}` : "Gegen Gegner", state.opponent ? "Formation, Spieler, Verhalten und Taktik mit den meisten erwarteten Punkten gegen den nächsten Gegner. Aus: stärkste Elf nach HatStats." : "Ohne Gegner-Check in HO gibt es keine Daten zum Gegner.", !state.opponent)}${t ? chip("train", trainOn(), `Training (${esc(t.name)})`, "Trainingsplätze für Spieler, denen diese Woche noch Training fehlt.", !state.week) : ""}
      <button class="btn btn2 primary lo-go" id="autoFill" type="button">Neu aufstellen</button></div>
    <p class="lo-sum">${sum.map((x) => `<span>${esc(x)}</span>`).join(" ")}</p>${note}${stale}
  </div>`;
}

export function renderFormationPick() {
  const sel = $<HTMLSelectElement>("#formationPick");
  const best = state.league?.lineup.formation;
  // Formation wählt man über die Kacheln; das Auswahlfeld bleibt nur als Rückfall
  sel.closest("label")!.hidden = state.formations.length > 0;
  $("#trainingModeBar").innerHTML = state.hrf ? lineupOptionsHtml() + formationCardsHtml() : "";
  sel.innerHTML =
    `<option value="">Beste${best ? `: ${formationLabel(best)}` : ""} (automatisch)</option>` +
    [...state.formations]
      .sort((a, b) => b.hatStats - a.hatStats)
      .map((f) => `<option value="${f.code}"${f.code === state.formation ? " selected" : ""}>${formationLabel(f.code)} · ${f.hatStats.toFixed(0)} HatStats · Erfahrung ${f.experience}${f.experience < 6 ? " ⚠ zu wenig Erfahrung" : ""}</option>`)
      .join("");
  sel.value = state.formation;
}

export function manualEval() {
  return evaluatePositions(state.manual, playersById(), state.settings, teamState());
}

export const initials = (name: string) => {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
};

export const FIELD_LINES = `<svg class="lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><g transform="translate(0 100) scale(1 -1)">
  <rect x="2" y="1.5" width="96" height="97" rx="0.5"/>
  <path d="M2 1.5 H98"/><path d="M38 1.5 A12 9 0 0 0 62 1.5"/><circle class="dot" cx="50" cy="1.5" r="0.7"/>
  <rect x="22" y="80" width="56" height="18.5"/><rect x="36" y="91.5" width="28" height="7"/>
  <path d="M40 80 A11 6 0 0 1 60 80"/><circle class="dot" cx="50" cy="87.5" r="0.6"/>
  <path d="M44 98.5 v1.2 h12 v-1.2"/>
</g></svg>`;


export const hsDiff = (d: number) => (Math.abs(d) < 0.5 ? "" : ` <span class="${d > 0 ? "up" : "down"}">(${d > 0 ? "+" : ""}${d.toFixed(0)} zum Vorschlag)</span>`);
export function warnText(p: Player): string {
  const w: string[] = [];
  if (p.transferListed) w.push("auf der Transferliste");
  if (p.injury === 0) w.push("angeschlagen");
  if (p.cards === 2) w.push("2 Gelbe Karten");
  if (p.stamina <= 5) w.push(`Kondition ${p.stamina}, baut in der 2. Halbzeit ab`);
  return `${p.name}: ${w.join(", ")}`;
}

/** Spielerbild auf Feld und Bank: Figur aus HO (freigestellt) auf der Fläche in Kaderfarbe */
export function tokenFace(p: Player): string {
  return `<span class="tk-img" aria-hidden="true">${avatarHtml(p.id, state.ho?.avatars, shirtNo(p), false)}</span><span class="sr-only">${esc(initials(p.name))}</span>`;
}

/** Wechsel-Markierung unter einem Spieler: ▼ raus, ▲ rein, ⇄ Tausch, mit Minute und Gegenüber */
export function movePills(id: number, moves: Map<number, PlannedMove[]>, byId: Map<number, Player>): string {
  const list = moves.get(id);
  if (!list) return "";
  const last = (pid: number) => (byId.get(pid)?.name ?? "?").split(" ").slice(-1)[0];
  return list
    .map((m) => {
      const icon = m.kind === "out" ? "▼" : m.kind === "in" ? "▲" : "⇄";
      const verb = m.kind === "out" ? `geht in Minute ${m.minute} raus, für ${byId.get(m.other)?.name ?? "?"}` : m.kind === "in" ? `kommt in Minute ${m.minute} für ${byId.get(m.other)?.name ?? "?"}` : `tauscht in Minute ${m.minute} mit ${byId.get(m.other)?.name ?? "?"}`;
      const title = m.bad ? `Passt nicht mehr zur Aufstellung: ${m.bad} Antippen zum Korrigieren.` : `${byId.get(id)?.name ?? ""} ${verb}${m.cond ? ` (nur wenn ${m.cond})` : ""}`;
      return `<button type="button" class="subpill ${m.kind}${m.bad ? " bad" : ""}" data-goto="secSubs" title="${esc(title)}"><b>${m.bad ? "!" : icon}</b>${m.minute}′${m.cond ? "*" : ""}<span class="sp-who"> ${esc(m.kind === "in" ? `für ${last(m.other)}` : last(m.other))}</span></button>`;
    })
    .join("");
}

export function editPitch(): string {
  const byId = playersById();
  const L = state.league!;
  const C = myLineup();
  const moves = plannedMoves(C, byId);
  const fit = fitTable(state.hrf!.players);
  const pick = state.pick;
  const slots = Object.entries(GRID).map(([r, [row, col]]) => {
    const role = Number(r);
    const pos = state.manual.find((x) => x.role === role);
    const style = `grid-row:${row + 1};grid-column:${col + 1}`;
    const picked = pick?.kind === "slot" && pick.role === role ? " picked" : "";
    if (!pos) return `<div class="slot empty${picked}" data-role="${role}" style="${style}"><div class="role">${ROLE_DE[role]}</div><div class="token av">+</div><div class="pname">frei</div></div>`;
    const p = byId.get(pos.playerId);
    const auto = L.lineup.positions.find((x) => x.role === role);
    const changed = !auto || auto.playerId !== pos.playerId || auto.behaviour !== pos.behaviour;
    const tags = [pos.playerId === C.captainId ? `<span class="tag">C</span>` : "", pos.playerId === C.setPiecesId ? `<span class="tag">St</span>` : "", changed ? `<span class="tag train">neu</span>` : ""].join("");
    const warn = p && (p.transferListed || p.injury === 0 || p.cards === 2 || p.stamina <= 5);
    const g = lineupSector(role);
    let fc = "fit-good";
    if (p) {
      const home = fit.home(p);
      const gap = fit.rel(p, home) - fit.rel(p, g);
      fc = home === g || gap < 0.1 ? "fit-good" : gap < 0.25 ? "fit-mid" : "fit-bad";
    }
    const ratingTitle = p ? `${p.name}: Positionsstärke ${playerPositionRating(p, role, pos.behaviour).toFixed(2)}, Form ${p.form}, Kondition ${p.stamina}${fc === "fit-good" ? "" : fc === "fit-mid" ? " · nicht ganz seine Position" : " · falsche Position"}` : "";
    const mark = traineeMark(pos.playerId, role, true, moves);
    return `<div class="slot${picked}${mark.cls}" draggable="${state.editMode}" data-role="${role}" data-pid="${pos.playerId}" style="${style}" title="${esc(ratingTitle)}">
      <div class="role">${ROLE_DE[role]}</div>
      <div class="token av tk-${tierOf(pos.playerId) ?? "R"} ${fc}">${p ? tokenFace(p) : "?"}${p ? `<span class="stat">${de(playerPositionRating(p, role, pos.behaviour), 1)}</span>` : ""}${warn ? `<span class="warn" title="${esc(warnText(p!))}">!</span>` : ""}${trainingBadge(pos.playerId)}</div>
      <div class="pname">${p ? starHtml(p.id) : ""}${esc((p?.name ?? "?").split(" ").slice(-1)[0])}</div>
      ${mark.html}
      ${pos.behaviour ? `<div class="bhp bh${pos.behaviour}" title="Verhalten: Spieler antippen zum Ändern"><i>${BEHAVIOUR_ICON[pos.behaviour]}</i> <span>${BEHAVIOUR_DE[pos.behaviour]}</span></div>` : ""}
      <div class="meta">${p ? `<span class="ml"><span>Form</span> <span>${skillName(p.form)}</span></span><span class="ml"><span>Kond.</span> <span>${skillName(p.stamina)}</span></span>` : ""} ${tags}</div>
      ${movePills(pos.playerId, moves, byId)}
    </div>`;
  });
  const mine = manualEval();
  return `${app.traineeAlert(true)}${rolesBar(C, byId)}<div class="field">${FIELD_LINES}<div class="pitch edit">${slots.join("")}</div>
    <div class="stats-strip"><span>${formationLabel(formationCode(state.manual))}</span><span><b>${mine.hatStats.toFixed(0)}</b> HatStats${hsDiff(mine.hatStats - L.hatStats)}</span><span>${state.manual.length}/11</span></div></div>
    ${benchHtml(C)}
    <div class="flow-legend"><span><i style="color:#3ddc6a"></i>passende Position</span><span><i style="color:#ffd23f"></i>geht</span><span><i style="color:#ff5a4a"></i>schwach</span><span><i style="color:#b4bcc4"></i>Notlösung</span><span>gilt für Ring und Linien · Zahl = Positionsstärke · ! = Warnung · ▲ offensiv, ▼ defensiv, ⇥ zur Mitte, ⇤ nach außen = Verhalten (Spieler antippen zum Ändern)</span><span class="tk-legend"><i class="tk-A"></i>A-Kader <i class="tk-B"></i>B-Kader <i class="tk-R"></i>Rest · Kreisfarbe = Kader (änderbar unter Trainingswoche)</span><span><b class="lg-out">▼</b> raus · <b class="lg-in">▲</b> rein · <b class="lg-swap">⇄</b> Tausch, mit Minute (* = nur unter Bedingung) · <b class="lg-bad">!</b> passt nicht mehr zur Aufstellung · antippen öffnet die Anweisungen · Res. = Reserve (zweite Bankreihe)</span>${state.week ? `<span><b class="trb done">✓</b> diese Woche schon trainiert · <b class="trb half">½</b> halb · ohne Zeichen = noch nicht trainiert</span><span class="tr-legend"><i class="tr-full"></i>Trainee mit Sternen <i class="tr-none"></i>Trainee ohne Training diese Woche</span>` : ""}</div>
`;
}

/** Zeile über dem Spielfeld: Kapitän und Standardschütze mit Auswahlfeldern (Feldspieler, bester zuerst) */
export function rolesBar(C: Lineup, byId: Map<number, Player>): string {
  const field = state.manual.map((p) => byId.get(p.playerId)).filter((p): p is Player => !!p);
  if (!field.length) return "";
  const nonKeeper = state.manual.filter((p) => p.role !== Role.keeper).map((p) => byId.get(p.playerId)).filter((p): p is Player => !!p);
  const name = (id: number) => byId.get(id)?.name ?? "-";
  const select = (id: string, label: string, chosen: number | undefined, current: number, ranked: { id: number }[], info: (p: Player) => string) => {
    const own = !!chosen && chosen === current;
    const auto = ranked[0]?.id ?? current;
    // eigene Wahl außerhalb der Liste (z. B. Torwart als Standardschütze über die Spielerkarte) bleibt wählbar
    const list = own && !ranked.some((r) => r.id === current) ? [...ranked, { id: current }] : ranked;
    const opts = [`<option value="0"${own ? "" : " selected"}>Automatisch: ${esc(name(auto))}</option>`, ...list.map((r) => `<option value="${r.id}"${own && r.id === current ? " selected" : ""}>${esc(name(r.id))} · ${esc(info(byId.get(r.id)!))}</option>`)];
    return `<label class="rb-item"><span class="rb-label">${label}:</span><select id="${id}">${opts.join("")}</select></label>`;
  };
  return `<div class="roles-bar">
    ${select("capSel", "Kapitän", state.choices.captainId, C.captainId, rankCaptains(field), (p) => `Führung ${p.leadership}, Erf. ${p.experience}`)}
    <span class="rb-sep" aria-hidden="true">·</span>
    ${select("spSel", "Standards", state.choices.setPiecesId, C.setPiecesId, rankSetPieces(nonKeeper.length ? nonKeeper : field), (p) => `Standards ${p.setPieces}`)}
  </div>`;
}

export const BEHAVIOUR_SHORT = ["", "OFF", "DEF", "MIT", "AUS"];
/** Zeichen fürs Verhalten auf dem Feld: nach vorn, nach hinten, nach innen, nach außen */
export const BEHAVIOUR_ICON = ["", "▲", "▼", "⇥", "⇤"];
export const BENCH_SHORT: Record<BenchSlot, string> = { keeper: "TW", centralDefender: "IV", wingBack: "AV", innerMidfield: "ZM", forward: "ST", winger: "FL", extra: "Joker" };
export const BENCH_ORDER: BenchSlot[] = ["keeper", "centralDefender", "wingBack", "innerMidfield", "winger", "forward", "extra"];
export const BENCH_ROLE: Record<BenchSlot, number> = {
  keeper: Role.keeper,
  centralDefender: Role.middleCentralDefender,
  wingBack: Role.rightBack,
  innerMidfield: Role.centralInnerMidfield,
  winger: Role.rightWinger,
  forward: Role.centralForward,
  extra: Role.centralForward,
};

/** Ersatzbank als zweite Reihe unter dem Feld */
export function benchHtml(C: Lineup): string {
  const byId = playersById();
  const moves = plannedMoves(C, byId);
  const backups = currentBackups(C, byId);
  const pick = state.pick;
  const fixed = state.choices.bench ?? {};
  const cells = BENCH_ORDER.map((slot) => {
    const id = C.bench[slot];
    const p = id ? byId.get(id) : undefined;
    const own = slot in fixed;
    const picked = pick?.kind === "bench" && pick.slot === slot ? " picked" : "";
    if (!p)
      return `<div class="bslot empty${picked}" data-bench="${slot}"><div class="role">${BENCH_SHORT[slot]}</div><div class="token av">+</div><div class="pname">${own ? "leer" : "frei"}</div></div>`;
    const v = slot === "extra" ? Math.max(...[Role.leftCentralDefender, Role.leftBack, Role.leftInnerMidfield, Role.leftWinger, Role.centralForward].map((r) => playerPositionRating(p, r))) : playerPositionRating(p, BENCH_ROLE[slot]);
    const mark = traineeMark(p.id, slot === "extra" ? 0 : BENCH_ROLE[slot], false, moves);
    return `<div class="bslot${picked}${mark.cls}" draggable="${state.editMode}" data-bench="${slot}" data-pid="${p.id}" title="${esc(`${BENCH_DE[slot]}: ${p.name}, Stärke ${v.toFixed(2)}, Form ${p.form}, Kondition ${p.stamina}${own ? "" : " · automatisch gewählt"}`)}">
      <div class="role">${BENCH_SHORT[slot]}</div>
      <div class="token av tk-${tierOf(p.id) ?? "R"}">${tokenFace(p)}<span class="stat">${de(v, 1)}</span>${trainingBadge(p.id)}</div>
      <div class="pname">${starHtml(p.id)}${esc(p.name.split(" ").slice(-1)[0])}</div>
      ${mark.html}
      ${moves.has(p.id) ? movePills(p.id, moves, byId) : `<div class="meta">${own ? "von dir" : "auto"}</div>`}
      ${backups[slot] ? `<div class="bk-res" title="${esc(`Reserve: Ist ${p.name} schon eingewechselt und wird auf dieser Position noch ein Ersatz gebraucht, kommt ${byId.get(backups[slot]!)?.name ?? "?"}.`)}">Res. ${esc((byId.get(backups[slot]!)?.name ?? "?").split(" ").slice(-1)[0])}</div>` : ""}
    </div>`;
  });
  return `<div class="bench" aria-label="Ersatzbank"><div class="bench-head">Ersatzbank <span>ziehen oder antippen zum Ändern</span></div><div class="bench-row">${cells.join("")}</div></div>`;
}

/** Spieler auf einen Bankplatz setzen; steht er schon auf einem anderen, tauschen beide */
export function setBench(slot: BenchSlot, pid: number) {
  const p = playersById().get(pid);
  if (!p) return;
  if (unavailable(p)) return toast(`${p.name} ist ${p.injury > 0 ? "verletzt" : "gesperrt"}.`);
  const C = myLineup();
  const bench = { ...(state.choices.bench ?? {}) };
  const from = (Object.keys(C.bench) as BenchSlot[]).find((k) => C.bench[k] === pid);
  if (from === slot) return editorChanged();
  if (from) bench[from] = C.bench[slot] ?? 0;
  const field = state.manual.find((x) => x.playerId === pid);
  if (field) {
    // vom Feld auf die Bank: der bisherige Bankspieler bleibt draußen
    state.manual = state.manual.filter((x) => x !== field);
  }
  bench[slot] = pid;
  state.choices = { ...state.choices, bench };
  editorChanged();
}

/** Bankspieler auf eine Feldposition; ein dort stehender Spieler geht auf seinen Bankplatz */
export function benchToField(slot: BenchSlot, role: number) {
  const id = myLineup().bench[slot];
  if (!id) return;
  const occupant = state.manual.find((x) => x.role === role);
  const bench = { ...(state.choices.bench ?? {}) };
  if (occupant) bench[slot] = occupant.playerId;
  else delete bench[slot];
  state.choices = { ...state.choices, bench };
  placePlayer(id, role);
}

// --- Animation (FLIP): Spieler gleiten an ihre neue Position -----------------------------

export const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function tokenRects(): Map<number, DOMRect> {
  const m = new Map<number, DOMRect>();
  document.querySelectorAll<HTMLElement>("#pitchOut .slot[data-pid]").forEach((el) => {
    const t = el.querySelector(".token");
    if (t) m.set(Number(el.dataset.pid), t.getBoundingClientRect());
  });
  document.querySelectorAll<HTMLElement>("#poolOut .pchip[data-pid]").forEach((el) => {
    if (!m.has(Number(el.dataset.pid))) m.set(Number(el.dataset.pid), el.getBoundingClientRect());
  });
  return m;
}

export function animateTokens(prev: Map<number, DOMRect>) {
  if (reducedMotion() || !prev.size) return;
  document.querySelectorAll<HTMLElement>("#pitchOut .slot[data-pid]").forEach((el) => {
    const t = el.querySelector<HTMLElement>(".token");
    if (!t) return;
    const before = prev.get(Number(el.dataset.pid));
    const now = t.getBoundingClientRect();
    if (!before) {
      t.classList.add("pop");
      return;
    }
    const dx = before.left + before.width / 2 - (now.left + now.width / 2);
    const dy = before.top + before.height / 2 - (now.top + now.height / 2);
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    t.animate?.([{ transform: `translate(${dx}px, ${dy}px) scale(1.1)` }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(.2,.8,.2,1)" });
  });
}

/** Einlaufen: Spieler laufen beim Öffnen der Seite von unten aufs Feld */
export function kickoffAnimation() {
  if (reducedMotion()) return;
  document.querySelectorAll<HTMLElement>("#pitchOut .slot[data-pid] .token").forEach((t, i) => {
    t.animate?.([{ transform: "translateY(70px) scale(.5)", opacity: 0 }, { transform: "none", opacity: 1 }], {
      duration: 520,
      delay: 40 * i,
      easing: "cubic-bezier(.2,.9,.3,1.2)",
      fill: "backwards",
    });
  });
}

// --- Linien vom gewählten Spieler zu seinen passenden Positionen --------------------------

/** Linien bis 70 % der besten Eignung; Farbe nach Abstand zur besten Position */
export const FLOW_CUT = 0.7;
export const FLOW_LINES = 3;
export function flowClass(share: number): string {
  if (share >= 0.97) return "fq1"; // optimal (grün)
  if (share >= 0.88) return "fq2"; // gut (gelb)
  if (share >= 0.79) return "fq3"; // mäßig (rot)
  return "fq4"; // Notlösung (grau)
}

/** Linien ausblenden und Auswahl aufheben */
export function clearFlow() {
  state.flowPid = null;
  state.inspectPreview = null;
  if (state.pick) {
    state.pick = null;
    renderLineup();
  } else {
    renderInspect();
    drawFlow();
  }
}

/** passende Positionen eines Spielers (wie die Linien): bis 70 % der besten Eignung, beste zuerst */
export function flowCands(p: Player, exceptRole?: number) {
  const fit = fitTable(state.hrf!.players);
  const groups = [...new Set(Object.keys(GRID).map((r) => lineupSector(Number(r))))];
  const best = Math.max(...groups.map((g) => fit.rel(p, g)));
  const cut = best * FLOW_CUT;
  const cands = Object.keys(GRID)
    .map(Number)
    .filter((role) => role !== exceptRole)
    .map((role) => ({ role, rel: fit.rel(p, lineupSector(role)), val: playerPositionRating(p, role) }))
    .filter((c) => c.rel >= cut)
    .sort((a, b) => b.rel - a.rel || b.val - a.val)
    .slice(0, 9);
  return { cands, best, cut };
}

export function drawFlow() {
  const ed = document.querySelector<HTMLElement>("#aufstellung .editor");
  if (!ed) return;
  ed.querySelector("svg.flow")?.remove();
  ed.classList.remove("flow-focus");
  ed.querySelectorAll(".flow-target,.flow-hint,.flow-src").forEach((x) => {
    x.classList.remove("flow-target", "flow-hint", "flow-src");
    delete (x as HTMLElement).dataset.fq;
  });
  const pick = state.pick;
  const pid =
    state.flowPid ??
    (pick?.kind === "pool" ? pick.id : pick?.kind === "slot" ? (state.manual.find((x) => x.role === pick.role)?.playerId ?? null) : pick?.kind === "bench" ? (myLineup().bench[pick.slot] ?? null) : null);
  if (!pid || !state.hrf || ed.offsetParent === null) return;
  const p = playersById().get(pid);
  if (!p) return;
  const fromSlot = state.manual.find((x) => x.playerId === pid);
  const visible = (el: HTMLElement | null) => (el && el.offsetParent !== null ? el : null);
  // Liste von der Spielerkarte verdeckt: Linien starten am Bild in der Karte
  const srcEl = fromSlot
    ? ed.querySelector<HTMLElement>(`#pitchOut .slot[data-pid="${pid}"] .token`)
    : (ed.querySelector<HTMLElement>(`#pitchOut .bslot[data-pid="${pid}"] .token`) ??
      visible(ed.querySelector<HTMLElement>(`#poolOut .pchip[data-pid="${pid}"]`)) ??
      visible(ed.querySelector<HTMLElement>(`#inspectOut .ic-av`)));
  if (!srcEl) return;
  const { cands, best, cut } = flowCands(p, fromSlot?.role);
  if (!cands.length) return;
  const box = ed.getBoundingClientRect();
  const sr = srcEl.getBoundingClientRect();
  const field = ed.querySelector<HTMLElement>(".field")!.getBoundingClientRect();
  // Startpunkt: linke Kante der Karte (Liste rechts vom Feld), sonst Oberkante (Liste unter dem Feld) oder Trikotmitte
  const sx = fromSlot ? sr.left + sr.width / 2 : sr.left > field.right - 10 ? sr.left : sr.left + sr.width / 2;
  const sy = fromSlot ? sr.top + sr.height / 2 : sr.left > field.right - 10 ? sr.top + sr.height / 2 : sr.top;
  // Liste unter dem Feld (Handy): keine langen Linien quer über die Seite, nur Ziele markieren
  const onlyTargets = !fromSlot && sr.left <= field.right - 10;
  const x0 = sx - box.left,
    y0 = sy - box.top;
  const parts: string[] = [];
  let i = 0;
  for (const c of cands) {
    const slot = ed.querySelector<HTMLElement>(`#pitchOut .slot[data-role="${c.role}"]`);
    const tok = slot?.querySelector<HTMLElement>(".token");
    if (!slot || !tok) continue;
    const q = flowClass(c.rel / best);
    // Nur die drei besten passenden Plätze (grün/gelb) bekommen eine Linie, die übrigen nur einen dezenten Ring
    if (i >= FLOW_LINES || q === "fq3" || q === "fq4") {
      slot.classList.add("flow-hint");
      slot.dataset.fq = q;
      i++;
      continue;
    }
    i++;
    slot.classList.add("flow-target");
    const tr = tok.getBoundingClientRect();
    const x1 = tr.left + tr.width / 2 - box.left,
      y1 = tr.top + tr.height / 2 - box.top;
    const k = Math.max(0, Math.min(1, (c.rel - cut) / Math.max(1e-6, best - cut)));
    const w = 1.2 + 4.3 * k;
    const op = 0.55 + 0.45 * k;
    const horizontal = Math.abs(x1 - x0) > Math.abs(y1 - y0);
    const d = horizontal
      ? `M${x0},${y0} C${(x0 + x1) / 2},${y0} ${(x0 + x1) / 2},${y1} ${x1},${y1}`
      : `M${x0},${y0} C${x0},${(y0 + y1) / 2} ${x1},${(y0 + y1) / 2} ${x1},${y1}`;
    const val = playerPositionRating(p, c.role).toFixed(1);
    // Beschriftung kurz vor dem Ziel auf der Kurve
    const t = 0.72,
      u = 1 - t;
    const [c1x, c1y, c2x, c2y] = horizontal ? [(x0 + x1) / 2, y0, (x0 + x1) / 2, y1] : [x0, (y0 + y1) / 2, x1, (y0 + y1) / 2];
    const lx = u ** 3 * x0 + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t ** 3 * x1;
    const ly = u ** 3 * y0 + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t ** 3 * y1;
    parts.push(
      onlyTargets
        ? `<g class="${q}" opacity="${op.toFixed(2)}"><circle cx="${x1}" cy="${y1}" r="${(4 + 3 * k).toFixed(1)}"/><text x="${x1}" y="${y1 - tr.height / 2 - 4}" text-anchor="middle">${val}</text></g>`
        : `<g class="${q}" opacity="${op.toFixed(2)}"><path d="${d}" stroke-width="${w.toFixed(1)}"/><circle cx="${x1}" cy="${y1}" r="${(3 + 2 * k).toFixed(1)}"/><text x="${lx}" y="${ly - 6}" text-anchor="middle">${val}</text></g>`,
    );
  }
  ed.insertAdjacentHTML("beforeend", `<svg class="flow" aria-hidden="true">${parts.join("")}</svg>`);
  // Hervorheben: in Frage kommende Positionen und der Spieler selbst bleiben, alles andere tritt zurück
  srcEl.closest(".slot, .bslot")?.classList.add("flow-src");
  ed.classList.add("flow-focus");
}

export function poolHtml(): string {
  const onField = new Set(state.manual.map((p) => p.playerId));
  const benchIds = new Set(Object.values(myLineup().bench));
  const groups = squadGroups(state.hrf!.players);
  const pick = state.pick;
  const played = state.week?.played;
  const trained = (id: number) => weekFactor(played?.get(id));
  // ausgeblendet werden: praktisch fertig trainiert (ab 95 %, z. B. 89 von 90 Minuten) und die Liste „Nicht trainieren“.
  // Wer schon gespielt hat, aber nicht (oder nur halb) auf einer Trainingsposition, kann im zweiten Spiel noch trainieren.
  const skip = (id: number) => trained(id) >= DONE_FACTOR || state.noTrain.has(id);
  const hide = (id: number) => (state.hideTrained && skip(id)) || (state.hidePlayed && playedWeek(id));
  const chip = (m: ReturnType<typeof squadGroups>[number]["members"][number], g: string, sector: LineupSector) => {
    const p = m.player;
    const off = unavailable(p);
    const tf = trained(p.id);
    const src = played?.get(p.id)?.sources.join(", ") ?? "";
    const tr =
      (tf >= DONE_FACTOR
        ? ` · <span class="status good" title="Diese Trainingswoche schon ${esc(src)}"><i>✓</i>trainiert${tf < 1 ? ` ${Math.round(tf * 100)} %` : ""}</span>`
        : tf > 0
          ? ` · <span class="status warning" title="Diese Trainingswoche schon ${esc(src)}"><i>½</i>${Math.round(tf * 100)} % trainiert</span>`
          : src
            ? ` · <span class="status" title="Diese Trainingswoche schon ${esc(src)}, aber nicht auf einer Trainingsposition">gespielt, ohne Training</span>`
            : "") + (state.noTrain.has(p.id) ? ` · <span class="status nt">nicht trainieren</span>` : "") + (p.transferListed ? ` · <span class="status nt" title="Wird nicht automatisch aufgestellt oder eingewechselt">Transferliste</span>` : "");
    const st = (m.availability.status !== "fit" ? ` · <span class="status ${off ? "critical" : "warning"}"><i>${off ? "+" : "!"}</i>${esc(m.availability.label)}</span>` : "") + tr;
    // wie die Spielerliste auf Hattrick: Bild auf Fläche in Kaderfarbe, daneben die wichtigsten Fähigkeiten als Balken
    const sk = startSkills(p);
    const keys = [...GROUP_SKILLS[sector], ...(["setPieces", "passing", "playmaking", "defending"] as DevSkill[]).filter((k) => !GROUP_SKILLS[sector].includes(k))].slice(0, 4);
    const bars = keys
      .map((k) => `<span class="pb${k === TRAININGS[state.hrf!.team.trainingType]?.skill ? " tr" : ""}"><span class="pb-bar"><i style="width:${Math.min(100, (sk[k] / 20) * 100).toFixed(1)}%"></i><b>${DEV_SKILL_DE[k]}</b></span><span class="pb-v">${Math.floor(sk[k])}</span></span>`)
      .join("");
    const tier = tierOf(p.id) ?? "R";
    return `<div class="pchip ht tier-${tier}${off ? " off" : ""}${tf >= DONE_FACTOR ? " tr-done" : tf > 0 ? " tr-half" : state.week ? " tr-open" : ""}${pick?.kind === "pool" && pick.id === p.id ? " picked" : ""}" ${off || !state.editMode ? "" : `draggable="true"`} data-pid="${p.id}">
      <span class="pc-tile token av tk-${tier}">${tokenFace(p)}${shirtNo(p) ? `<span class="no">${shirtNo(p)}</span>` : ""}</span>
      <span class="pc-main"><span class="pc-line"><span class="n">${starHtml(p.id)}${esc(p.name)}</span><span class="muted">${p.age} J. <button type="button" class="pinfo" data-detail="${p.id}" title="Details zu ${esc(p.name)}" aria-label="Details zu ${esc(p.name)}">i</button></span></span>
      <span class="pc-bars">${bars}</span>
      <span class="m">${g} ${m.value.toFixed(1)} · <span>Form</span> <b>${skillName(p.form)}</b> · <span>Kondition</span> <b>${skillName(p.stamina)}</b>${st}</span></span></div>`;
  };
  const out: string[] = [];
  const shown = new Set<number>();
  for (const g of groups) {
    // Bankspieler stehen schon unter dem Feld, deshalb hier nicht noch einmal
    const ms = g.members.filter((m) => m.home && !onField.has(m.player.id) && !benchIds.has(m.player.id) && !unavailable(m.player) && !hide(m.player.id));
    if (!ms.length) continue;
    out.push(`<h4>${esc(g.name)}</h4>${ms.map((m) => chip(m, GROUP_SHORT[g.group], g.group)).join("")}`);
    ms.forEach((m) => shown.add(m.player.id));
  }
  const off = groups.flatMap((g) => g.members.filter((m) => m.home && unavailable(m.player)).map((m) => chip(m, GROUP_SHORT[g.group], g.group)));
  if (off.length) out.push(`<h4>Nicht einsetzbar</h4>${off.join("")}`);
  const benchCount = [...benchIds].filter((id) => id && !onField.has(id)).length;
  const rest = state.hrf!.players.filter((p) => !onField.has(p.id) && !benchIds.has(p.id)).length;
  const fullyTrained = state.hrf!.players.filter((p) => trained(p.id) >= DONE_FACTOR).length;
  const noTrainCount = state.hrf!.players.filter((p) => state.noTrain.has(p.id) && trained(p.id) < DONE_FACTOR).length;
  const hidden = state.hrf!.players.filter((p) => !onField.has(p.id) && !benchIds.has(p.id) && !unavailable(p) && hide(p.id)).length;
  const playedCount = state.hrf!.players.filter((p) => playedWeek(p.id)).length;
  const w = state.week?.window;
  const since = w ? w.start.toLocaleDateString(loc(), { weekday: "short", day: "2-digit", month: "2-digit" }) : "";
  const count = [
    fullyTrained ? `${fullyTrained} seit ${since} voll trainiert` : `seit dem Trainingsupdate ${since} noch niemand voll trainiert`,
    ...(noTrainCount ? [`${noTrainCount} auf „Nicht trainieren“`] : []),
  ].join(" · ");
  const why = `Ausgeblendet wird, wer diese Trainingswoche schon (fast) voll trainiert hat (ab 95 %) oder auf der Liste „Nicht trainieren“ (Trainingswoche) steht. Wer schon gespielt hat, aber nicht auf einer Trainingsposition, bleibt sichtbar: Er kann im zweiten Spiel noch trainieren. Zählt nur Spiele, die seit dem letzten Trainingsupdate (${since}) schon gespielt wurden.`;
  const filter = state.week
    ? `<label class="trfilter" title="${esc(why)}"><input type="checkbox" id="hideTrained"${state.hideTrained ? " checked" : ""}> Schon trainierte ausblenden <span class="muted">(<span>${count}</span>)</span></label>
      <label class="trfilter" title="${esc(`Blendet jeden aus, der seit dem Trainingsupdate (${since}) schon gespielt hat, egal ob Liga, Pokal oder Freundschaft und egal auf welcher Position.`)}"><input type="checkbox" id="hidePlayed"${state.hidePlayed ? " checked" : ""}> Schon gespielte ausblenden <span class="muted">(<span>${playedCount ? `${playedCount} haben diese Woche gespielt` : "diese Woche hat noch niemand gespielt"}</span>)</span></label>
      ${w && w.start.getTime() > Date.now() && state.match ? `<div class="sub trhidden">${esc(`Das Spiel am ${fmtDate(state.match.date)} zählt schon für die neue Trainingswoche ab ${since}: Die Spiele davor werden im Update am ${since} verrechnet, deshalb hat in der neuen Woche noch niemand gespielt oder trainiert.`)}</div>` : ""}
      ${hidden ? `<div class="sub trhidden">${hidden} ausgeblendet</div>` : ""}`
    : "";
  return `<div class="sub" style="margin-bottom:6px">Nicht aufgestellt (${rest}) · ${benchCount} auf der Bank. ${state.editMode ? "Hierher ziehen = vom Feld oder von der Bank nehmen." : "Antippen zeigt die Karte. Zum Aufstellen oben auf „Ändern“ schalten."}</div>${filter}${out.join("") || "<p class='sub'>Alle Spieler sind aufgestellt.</p>"}`;
}

export function renderExplain() {
  const L = state.league!;
  const mine = manualEval();
  const E = explain({ positions: L.lineup.positions, ratings: L.ratings, hatStats: L.hatStats }, { positions: state.manual, ...mine }, state.hrf!.players, state.hrf!.team.formationExperience);
  const d = E.hatStatsMine - E.hatStatsAuto;
  const arrow = (v: number) => (Math.abs(v) < 0.05 ? `<span class="muted">±0</span>` : `<span class="delta ${v > 0 ? "up" : "down"}">${v > 0 ? "▲ +" : "▼ "}${de(v)}</span>`);
  const stale = staleOrders(myLineup(), playersById());
  const warns = [...E.warnings.map((w) => esc(w)), ...(stale.length ? [`${stale.length === 1 ? "1 Anweisung passt" : `${stale.length} Anweisungen passen`} nicht mehr zur Aufstellung. <button class="linkbtn" data-goto="secSubs">ansehen</button>`] : [])];
  $("#lineupWarn").innerHTML = warns.length ? `<div class="warnbar">${warns.map((w) => `<div><b>!</b> ${w}</div>`).join("")}</div>` : "";
  const changedRows = E.sectors.filter((x) => Math.abs(x.delta) >= 0.05);
  const changeBlock = E.same
    ? `<div class="focus ok"><b>Entspricht dem automatischen Vorschlag.</b></div>`
    : `<div class="focus ${d >= 0 ? "ok" : ""}"><b>Deine Aufstellung: ${E.hatStatsMine.toFixed(0)} HatStats</b>, automatisch ${E.hatStatsAuto.toFixed(0)} (${d >= 0 ? "+" : ""}${d.toFixed(0)}). ${
        E.formationMine !== E.formationAuto ? `Formation ${formationLabel(E.formationMine)} statt ${formationLabel(E.formationAuto)}.` : ""
      }</div>
      ${changedRows.length ? `<table class="cmp"><thead><tr><th>Mannschaftsteil</th><th class="num">Automatisch</th><th class="num">Deine</th><th class="num">Änderung</th></tr></thead><tbody>
        ${changedRows.map((x) => `<tr title="${esc(ratingLabel(x.mine))}"><td>${esc(x.name)}</td><td class="num">${de(x.auto)}</td><td class="num">${de(x.mine)}</td><td class="num">${arrow(x.delta)}</td></tr>`).join("")}
      </tbody></table>` : ""}
      ${E.changes.length ? `<ul>${E.changes.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>` : ""}`;
  const S = settingsEffect(state.manual, playersById(), state.settings, teamState());
  const sBig = S.sectors.filter((x) => Math.abs(x.delta) >= 0.05);
  const dh = S.hatStatsNow - S.hatStatsBase;
  const loddar = Math.abs(S.loddarNow - S.loddarBase) >= 0.05 ? `, <abbr title="LoddarStats (aus HO) gewichten wie HatStats die Mannschaftsteile, berücksichtigen aber auch, wohin die Angriffe laufen und die Konterstärke. Höher ist besser.">LoddarStats</abbr> ${de(S.loddarNow, 1)} statt ${de(S.loddarBase, 1)}` : "";
  const settingsBlock = S.changed.length
    ? `<h3 style="margin-top:0">Wirkung von Taktik und Einstellung</h3>
       <div class="focus ${dh >= 0 && S.loddarNow >= S.loddarBase ? "ok" : ""}"><b>${esc(S.changed.join(", "))}</b> gegenüber Normal: HatStats ${S.hatStatsNow.toFixed(0)} statt ${S.hatStatsBase.toFixed(0)} (${dh >= 0 ? "+" : ""}${dh.toFixed(0)})${loddar}.</div>
       ${sBig.length ? `<p>${sBig.map((x) => `<b>${esc(x.name)}</b> ${x.delta > 0 ? "+" : ""}${de(x.delta)}`).join(", ")}.</p>` : ""}
       <ul>${S.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>`
    : "";
  $("#explainOut").innerHTML = `<div class="explain">
    ${settingsBlock}
    <h3${settingsBlock ? "" : ' style="margin-top:0"'}>Was sich gegenüber dem Vorschlag ändert</h3>
    ${changeBlock}
  </div>`;
}

export let planKey = "";
export let planCache: { plan: MatchPlan; oppLabel: string } | null = null;

/** Gegner für die Vorhersage: Profil aus dem Gegnercheck, sonst typischer Ligagegner aus allen bekannten Spielen */
export function planOpponent(): { ratings: SectorRatings; tactic: number; label: string; known: boolean } | null {
  const O = state.opponent;
  const m = state.match;
  const teamId = state.hrf!.team.teamId;
  const name = m ? (m.homeId === teamId ? m.awayName : m.homeName) : "Gegner";
  if (O) return { ratings: O.average, tactic: O.tactic, label: `${name} (Ø aus ${O.matches.length} Spielen)`, known: true };
  // nur Teams der eigenen Liga, sonst verzerren Gegner aus anderen Ligen (z. B. aus dem Gegnercheck) den Schnitt
  const league = new Set(state.ho ? standings(state.ho).map((t) => t.teamId) : []);
  const rs = (state.ho?.matchRatings ?? []).filter((r) => r.teamId !== teamId && r.type === 1 && league.has(r.teamId));
  // erst ab drei verschiedenen Ligateams ist der Schnitt aussagekräftig
  if (new Set(rs.map((r) => r.teamId)).size < 3) return null;
  const avg = {} as SectorRatings;
  for (const k of RATING_SECTORS) avg[k] = rs.reduce((a, r) => a + r.ratings[k], 0) / rs.length;
  return { ratings: avg, tactic: Tactic.normal, label: `typischer Gegner deiner Liga (keine Daten zu ${name})`, known: false };
}

export function styleNoteFor(t: Hrf["team"]): string {
  const [lo, hi] = styleRange(t);
  const coach = t.trainerType === 2 ? "einem ausgeglichenen Trainer" : t.trainerType === 0 ? "einem defensiven Trainer" : "einem offensiven Trainer";
  return lo === hi
    ? `Ausrichtung: Mit ${coach} und ohne Taktik-Assistenten ist nur ${styleName(lo)} möglich. Jede Stufe Taktik-Assistent erweitert den Spielraum.`
    : `Ausrichtung: Mit ${coach} und Taktik-Assistenten Stufe ${t.tacticalAssistants} sind nur ${styleName(lo)} bis ${styleName(hi)} möglich.`;
}

export function renderMatchPlan() {
  if (!state.hrf) return;
  const set = (id: string, html: string) => ($(id).innerHTML = html);
  const positions = state.manual.length === 11 ? state.manual : (state.league?.lineup.positions ?? []);
  const m = state.match;
  const oppName = m ? (m.homeId === state.hrf.team.teamId ? m.awayName : m.homeName) : "den Gegner";
  const opp = positions.length < 11 ? null : planOpponent();
  const s = state.settings;
  const pct = (x: number) => `${Math.round(x * 100)} %`;
  const bar = (pr: MatchPlan["best"]["prediction"]) =>
    `<div class="wdl" title="Sieg ${pct(pr.win)}, Remis ${pct(pr.draw)}, Niederlage ${pct(pr.loss)}"><i class="w" style="width:${pr.win * 100}%"></i><i class="d" style="width:${pr.draw * 100}%"></i><i class="l" style="width:${pr.loss * 100}%"></i></div>
     <div class="sub">Sieg <b>${pct(pr.win)}</b> · Remis ${pct(pr.draw)} · Niederlage ${pct(pr.loss)} · Tore ${de(pr.goalsFor, 1)} : ${de(pr.goalsAgainst, 1)} · ${de(pr.points)} erwartete Punkte</div>`;
  if (!opp) {
    planKey = "";
    set("#planOpp", `gegen ${esc(oppName)}`);
    set("#planWarn", "");
    set("#planCur", "");
    set(
      "#planReco",
      positions.length < 11
        ? `<div class="mp-head">Empfehlung</div><p class="sub">Erst 11 Spieler aufstellen, dann rechnet TopHatt die beste Taktik aus.</p>`
        : `<div class="mp-head">Empfehlung</div><p><b>Keine Empfehlung möglich:</b> Die Stärke von ${esc(oppName)} ist unbekannt. Bis dahin ist Normal, ausgewogen, Einstellung Normal die sichere Wahl.</p>
           <p class="sub">So bekommst du eine: in HO den Gegnercheck für ${esc(oppName)} machen, TopHatt.bat starten und „Aktualisieren“ klicken.</p>`,
    );
    set("#planNotes", "");
    set("#planMore", "");
    return;
  }
  const byId = playersById();
  const oppSide = { ratings: opp.ratings, tactic: opp.tactic, level: 8 };
  const key = JSON.stringify([m?.type, positions.map((p) => [p.playerId, p.role, p.behaviour]), s.location, opp.label, opp.ratings, styleRange(state.hrf.team)]);
  if (key !== planKey) {
    planKey = key;
    const cup = m ? m.type === 3 : false;
    planCache = { plan: planMatch(positions, byId, s, teamState(), oppSide, { cup, friendly: isFriendly(m), styleRange: styleRange(state.hrf.team) }), oppLabel: opp.label };
  }
  const { plan: P } = planCache!;
  const b = P.best;
  const cur = (MODELLED_TACTICS as number[]).includes(s.tactic) ? evaluateSettings(positions, byId, s, teamState(), oppSide) : null;
  const isActive = (o: MatchPlan["options"][number]) => o.settings.tactic === s.tactic && o.settings.styleOfPlay === s.styleOfPlay;
  const reco = { tactic: b.settings.tactic, style: b.settings.styleOfPlay, attitude: P.attitude.advice };
  const applied = s.tactic === reco.tactic && s.styleOfPlay === reco.style && s.attitude === reco.attitude;
  const recoPred = reco.attitude === 0 ? b.prediction : evaluateSettings(positions, byId, { ...b.settings, attitude: reco.attitude as MatchSettings["attitude"] }, teamState(), oppSide).prediction;
  set("#planOpp", `gegen ${esc(oppName)} · Gegnerstärke: ${opp.known ? `Durchschnitt seiner letzten ${state.opponent?.matches.length ?? 5} Spiele` : "Schnitt deiner Liga (geschätzt)"}`);
  set("#planWarn", opp.known ? "" : `<p class="sub warn-note">Zu ${esc(oppName)} gibt es keine Daten. Für eine echte Empfehlung in HO den Gegnercheck machen und „Aktualisieren“ klicken.</p>`);
  set("#planCur", cur ? bar(cur.prediction) : `<div class="wdl"><i style="width:100%;background:var(--line)"></i></div><div class="sub">Keine Prognose für ${esc(TACTIC_NAME[s.tactic])}: diese Taktik bildet das Spielmodell nicht ab.</div>`);
  if (applied) {
    set("#planReco", `<div class="mp-head">Empfehlung</div><p class="mp-ok">✓ Deine Einstellung ist die beste berechnete Variante.</p>`);
  } else {
    const diffs: string[] = [];
    if (s.tactic !== reco.tactic) diffs.push(`Taktik <b>${esc(TACTIC_NAME[reco.tactic])}</b> statt ${esc(TACTIC_NAME[s.tactic])}`);
    if (s.styleOfPlay !== reco.style) diffs.push(`Ausrichtung <b>${esc(styleName(reco.style))}</b> statt ${esc(styleName(s.styleOfPlay))}`);
    if (s.attitude !== reco.attitude) diffs.push(`Einstellung <b>${esc(ATTITUDE_NAME[reco.attitude])}</b> statt ${esc(ATTITUDE_NAME[s.attitude])}`);
    const gain = cur ? recoPred.points - cur.prediction.points : null;
    set(
      "#planReco",
      `<div class="mp-head">Empfehlung${gain !== null && gain >= 0.005 ? ` <span class="up">+${de(gain)} erwartete Punkte</span>` : ""}</div>
       <ul class="mp-diff">${diffs.map((d) => `<li>${d}</li>`).join("")}</ul>
       ${bar(recoPred)}
       <button class="btn primary" id="applyPlan">Empfehlung übernehmen</button>`,
    );
  }
  const notes = [...P.notes.filter((n) => !/^Gegenüber|^Normal und ausgewogen/.test(n)), P.attitude.text];
  set("#planNotes", notes.map((t) => `<li>${esc(t)}</li>`).join(""));
  const row = (o: MatchPlan["options"][number]) =>
    `<tr class="${o === b ? "reco-row" : ""} ${isActive(o) ? "active-row" : ""}"><td>${esc(o.label)}${o === b ? ' <span class="mp-tag reco">empfohlen</span>' : ""}${isActive(o) ? ' <span class="mp-tag act">eingestellt</span>' : ""}</td><td class="num">${pct(o.prediction.win)}</td><td class="num">${pct(o.prediction.draw)}</td><td class="num">${pct(o.prediction.loss)}</td><td class="num">${de(o.prediction.goalsFor, 1)} : ${de(o.prediction.goalsAgainst, 1)}</td><td class="num">${de(o.prediction.points)}</td><td class="num">${o.hatStats.toFixed(0)}</td></tr>`;
  set(
    "#planMore",
    P.options.length > 1
      ? `<details><summary>Alle Varianten vergleichen (${P.options.length})</summary>
      <div class="scroll"><table class="nowrap mp-table"><thead><tr><th>Taktik, Ausrichtung</th><th class="num">Sieg</th><th class="num">Remis</th><th class="num">Niederl.</th><th class="num">Tore</th><th class="num">Erw. Punkte</th><th class="num">HatStats</th></tr></thead><tbody>${P.options.map(row).join("")}</tbody></table></div>
      <p class="sub">Berechnet mit HOs Spielvorhersage (10 Angriffe, Ballbesitz aus dem Mittelfeld, Torchance aus Angriff gegen Abwehr, Konter), je 3000 simulierte Spiele, alle mit Einstellung Normal.</p>
    </details>`
      : "",
  );
  document.querySelector("#applyPlan")?.addEventListener("click", () => {
    $<HTMLSelectElement>("#tactic").value = String(reco.tactic);
    $<HTMLSelectElement>("#style").value = String(reco.style);
    $<HTMLSelectElement>("#attitude").value = String(reco.attitude);
    app.compute();
    toast("Empfohlene Einstellungen übernommen.");
  });
}

/** Eigene Wahl für Kapitän/Standards verwerfen, wenn der Spieler nicht mehr auf dem Feld steht, und den automatischen Ersatz nennen */
export function dropStaleChoices(byId: Map<number, Player>) {
  const gone = droppedChoices(state.manual, state.choices);
  if (!gone.captainId && !gone.setPiecesId) return;
  state.choices = { ...state.choices, captainId: gone.captainId ? undefined : state.choices.captainId, setPiecesId: gone.setPiecesId ? undefined : state.choices.setPiecesId };
  const C = myLineup();
  const name = (id: number) => byId.get(id)?.name ?? "?";
  const msgs: string[] = [];
  // ohne Ersatz (Feld leer) gibt es nichts zu melden
  if (gone.captainId && C.captainId) msgs.push(`${name(gone.captainId)} ist nicht mehr auf dem Feld, neuer Kapitän ist automatisch ${name(C.captainId)}`);
  if (gone.setPiecesId && C.setPiecesId) msgs.push(`${name(gone.setPiecesId)} ist nicht mehr auf dem Feld, Standards schießt jetzt automatisch ${name(C.setPiecesId)}`);
  if (msgs.length) toast(msgs.join(". "));
}

export function renderLineup() {
  set_tierCache(null);
  const L = state.league;
  if (!L) return;
  const byId = playersById();
  dropStaleChoices(byId);
  const m = state.match;
  $("#lineupSub").textContent = m ? `für ${fmtDate(m.date)} gegen ${m.homeId === state.hrf!.team.teamId ? m.awayName : m.homeName}` : "";
  const boardEval = manualEval();
  setBoard("aufstellung", {
    head: [
      { text: formationLabel(formationCode(state.manual)), color: LED_US, raw: true },
      ...(m ? [{ text: " - ", color: LED_WHITE, raw: true }, { text: m.homeId === state.hrf!.team.teamId ? m.awayName : m.homeName, color: LED_THEM, raw: true }] : []),
    ],
    ticker: [TACTIC_NAME[state.settings.tactic] ?? "", styleName(state.settings.styleOfPlay), `${boardEval.hatStats.toFixed(0)} HatStats`],
    until: m?.date,
  });
  const prev = tokenRects();
  renderFormationPick();
  renderMatchPlan();
  $("#pitchOut").innerHTML = editPitch();
  $("#poolOut").innerHTML = poolHtml();
  renderInspect();
  animateTokens(prev);
  drawFlow();
  setTimeout(drawFlow, 450);
  renderExplain();
  const C = myLineup();
  const mine = manualEval();
  const ch = state.choices;
  const who = (id: number, own: boolean) => `${esc(byId.get(id)?.name ?? "-")} <span class="muted">(${own ? "von dir" : "automatisch"})</span>`;
  const anyOwn = !!(ch.captainId && C.captainId === ch.captainId) || !!(ch.setPiecesId && C.setPiecesId === ch.setPiecesId) || Object.keys(ch.bench ?? {}).length > 0;
  const benchCount = Object.values(C.bench).filter(Boolean).length;
  const tl = tacticLevel(state.manual.filter((p) => byId.has(p.playerId)).map((p) => ({ player: byId.get(p.playerId)!, role: p.role })), state.settings.tactic);
  $("#lineupSide").innerHTML = `
    <h3 style="margin-top:0">Kapitän, Standards, Bank</h3>
    <table><tbody>
      <tr><td class="muted">Kapitän</td><td>${who(C.captainId, C.captainId === ch.captainId)}</td></tr>
      <tr><td class="muted">Standards</td><td>${who(C.setPiecesId, C.setPiecesId === ch.setPiecesId)}</td></tr>
      <tr><td class="muted">Ersatzbank</td><td>${benchCount} von 7 Plätzen besetzt${Object.keys(ch.bench ?? {}).length ? ` <span class="muted">(${Object.keys(ch.bench!).length} von dir)</span>` : ""}</td></tr>
      <tr><td class="muted">Reserve, Elfmeter, Anweisungen</td><td><span id="ordersInfo">${ordersSummary(C, byId)}</span> · <button class="linkbtn" data-goto="ordersArea">ändern</button></td></tr>
      <tr><td class="muted"><abbr title="LoddarStats (aus HO) gewichten wie HatStats die Mannschaftsteile, berücksichtigen aber auch, wohin die Angriffe laufen und die Konterstärke. Höher ist besser.">LoddarStats</abbr></td><td>${de(loddarStats(mine.ratings, state.settings.tactic, tl), 1)}</td></tr>
    </tbody></table>
    <p class="sub">Spieler auf dem Feld antippen, um Kapitän und Standards zu setzen. Die Bank stellst du unter dem Feld zusammen. Alles hier landet zusammen in einer HRF-Datei für HO.</p>
    ${anyOwn ? `<button class="btn" id="choicesReset">Kapitän, Standards und Bank wieder automatisch</button>` : ""}`;
  const mi = Number($<HTMLInputElement>("#matchId").value);
  renderOrdersPage();
  app.renderMatchup();
  renderOppReport();
  $("#matchIdInfo").textContent = m && mi === m.id ? `Spiel-ID gehört zu: ${fmtDate(m.date)} gegen ${m.homeId === state.hrf!.team.teamId ? m.awayName : m.homeName}` : mi ? "Spiel-ID von Hand eingetragen." : "";
}

/** Spieler auf eine Position setzen: tauscht, wenn dort schon jemand steht */
export function placePlayer(pid: number, role: number) {
  const p = playersById().get(pid);
  if (!p) return;
  if (unavailable(p)) return toast(`${p.name} ist ${p.injury > 0 ? "verletzt" : "gesperrt"}.`);
  const M = state.manual;
  const from = M.find((x) => x.playerId === pid);
  const occupant = M.find((x) => x.role === role);
  const fit = (r: number, b: number) => (behavioursFor(r).includes(b as never) ? b : Behaviour.normal);
  if (from) {
    if (from.role === role) return;
    if (occupant) {
      occupant.role = from.role as never;
      occupant.behaviour = fit(from.role, occupant.behaviour) as never;
    }
    from.role = role as never;
    from.behaviour = fit(role, from.behaviour) as never;
  } else if (occupant) {
    occupant.playerId = pid;
    occupant.behaviour = Behaviour.normal;
  } else {
    if (M.length >= 11) return toast("Schon 11 Spieler auf dem Feld. Erst einen herausnehmen.");
    M.push({ role: role as never, playerId: pid, behaviour: Behaviour.normal });
  }
  editorChanged();
}

export function removeRole(role: number) {
  state.manual = state.manual.filter((x) => x.role !== role);
  editorChanged();
}

export function editorChanged() {
  state.manualEdited = true;
  state.pick = null;
  renderLineup();
  renderWeakness();
  app.refreshFriendly();
  app.renderFriendly();
  app.renderPlan();
}

export function initWeakness() {
  $("#oppOut").addEventListener("change", (e) => {
    const sel = (e.target as HTMLElement).closest<HTMLSelectElement>("#oppBasis");
    if (!sel) return;
    state.oppBasis = sel.value;
    app.renderOpponent();
  });
  $("#weakBasis").addEventListener("change", () => {
    state.weakBasis = $<HTMLSelectElement>("#weakBasis").value;
    updateAnalysis();
    app.render();
  });
  $("#weakOut").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-weakbasis]");
    if (!b) return;
    state.weakBasis = b.dataset.weakbasis!;
    updateAnalysis();
    app.render();
    $("#schwachstellen").scrollIntoView({ behavior: "smooth", block: "start" });
  });
}

export function setBenchEmpty(slot: BenchSlot) {
  state.choices = { ...state.choices, bench: { ...(state.choices.bench ?? {}), [slot]: 0 } };
  editorChanged();
}

/** Knöpfe in der Spielerkarte */

export function set_formationsHrf(v: typeof formationsHrf) {
  formationsHrf = v;
}

/**
 * Gegner-Analyse unter dem Spielfeld: Kacheln zur Spielweise des Gegners, Duelle je Seite als Balken (oben deine
 * Chancen, in der Mitte der Ballbesitz, unten die Gefahren), Gegenmittel als Karten, was die Automatik gewählt hat,
 * und der Taktik-Vergleich laut Spielvorhersage. Nur mit Daten aus dem Gegnercheck.
 */
export function renderOppReport() {
  const out = $("#oppReport");
  const O = state.opponent;
  const hrf = state.hrf;
  if (!O || !hrf || state.manual.length < 11) {
    out.innerHTML = "";
    return;
  }
  const opp = planOpponent();
  const plan = opp?.known && planCache && planCache.oppLabel === opp.label ? planCache.plan : null;
  // Bewertungen mit der eingestellten Taktik (Angriff über die Mitte schwächt z. B. die Flügelabwehr), wie HO sie zeigt
  const ours = evaluatePositions(state.manual, playersById(), state.settings, teamState()).ratings;
  const ids = new Set(O.matches.map((m) => m.matchId));
  const lineups = (state.ho?.lineupPlayers ?? []).filter((l) => l.teamId === O.teamId && ids.has(l.matchId)).map((l) => ({ roleId: l.roleId, name: l.name, matchId: l.matchId, playerId: l.playerId }));
  const R = opponentReport({ profile: O, ours, plan, lineups, styleRange: styleRange(hrf.team), tacticalAssistants: hrf.team.tacticalAssistants });
  const m = state.match;
  const name = m ? (m.homeId === hrf.team.teamId ? m.awayName : m.homeName) : "Gegner";
  const open = readText("tophatt.oppReportOpen") !== "0";
  const pct = (x: number) => `${Math.round(x * 100)} %`;
  const tone = (share: number) => (share >= 0.55 ? "good" : share >= 0.45 ? "even" : "bad");
  const facts = R.facts.map((f) => `<div class="or-fact"><span class="l">${esc(f.label)}</span><b>${esc(f.value)}</b><span class="n">${esc(f.note)}</span></div>`).join("");
  const word = (kind: "chance" | "danger", share: number) =>
    kind === "chance" ? (share >= 0.55 ? "gute Chance" : share >= 0.45 ? "offen" : "schwer") : share >= 0.55 ? "sicher" : share >= 0.45 ? "offen" : "Gefahr";
  const cell = (kind: "chance" | "danger", side: string, d: { ours: number; theirs: number; share: number }) =>
    `<div class="or-cell ${tone(d.share)}"><span class="or-side">${esc(side)}</span><span class="or-meter"><i style="width:${(d.share * 100).toFixed(0)}%"></i></span><span class="or-nums"><span>du ${de(d.ours, 1)}</span><span>er ${de(d.theirs, 1)}</span></span><span class="or-word">${word(kind, d.share)}</span></div>`;
  const P = R.possession;
  const pitch = `<div class="or-pitch">
      <div class="or-h"><i>⚽</i> <b>Deine Chancen</b> <span>dein Angriff gegen seine Abwehr</span></div>
      <div class="or-lanes">${R.lanes.map((l) => cell("chance", l.side, l.chance)).join("")}</div>
      <div class="or-mid ${tone(P.share)}"><span class="or-side">Mittelfeld</span><span class="or-meter"><i style="width:${(P.share * 100).toFixed(0)}%"></i></span><span class="or-nums"><span>du ${pct(P.share)} Ballbesitz</span><span>er ${pct(1 - P.share)}</span></span></div>
      <div class="or-lanes">${R.lanes.map((l) => cell("danger", l.side, l.danger)).join("")}</div>
      <div class="or-h"><i>🛡</i> <b>Gefahr</b> <span>sein Angriff gegen deine Abwehr</span></div>
    </div>`;
  const ICON = { defend: "🛡", attack: "⚡", info: "ℹ" } as const;
  const measures = R.measures.filter((x) => !(x.title === "Manndeckung" && R.markTarget?.playerId && opp?.known)).map((x) => `<div class="or-card ${x.kind}"><b><i>${ICON[x.kind]}</i> <span>${esc(x.title)}</span></b><span>${esc(x.text)}</span></div>`).join("");
  // was die Automatik gewählt hat: Verhalten auf dem Feld
  const moved = state.manual.filter((p) => p.behaviour).sort((a, b) => a.role - b.role);
  const byId = playersById();
  const chips = moved
    .map((p) => `<span class="or-chip bh${p.behaviour}"><b>${esc(ROLE_DE[p.role] ?? "")}</b> ${esc((byId.get(p.playerId)?.name ?? "").split(" ").slice(-1)[0])} <i>${BEHAVIOUR_ICON[p.behaviour]}</i> <span>${esc(BEHAVIOUR_DE[p.behaviour])}</span></span>`)
    .join("");
  // Gegenmittel an der eigenen Elf durchgerechnet: was jede Verhaltensänderung bringt oder kostet
  const wingAdvice = R.measures.some((x) => x.title === "Flügel dichtmachen");
  const midAdvice = R.measures.some((x) => x.title === "Mitte dichtmachen");
  let tryOut = "";
  if ((wingAdvice || midAdvice) && opp?.known) {
    const oppSide = { ratings: opp.ratings, tactic: opp.tactic, level: 8 };
    const team = teamState();
    const now = evaluateSettings(state.manual, byId, state.settings, team, oppSide);
    const wanted: [number, number][] = wingAdvice
      ? [[Role.leftBack, Behaviour.defensive], [Role.rightBack, Behaviour.defensive], [Role.leftCentralDefender, Behaviour.towardsWing], [Role.rightCentralDefender, Behaviour.towardsWing], [Role.leftWinger, Behaviour.defensive], [Role.rightWinger, Behaviour.defensive]]
      : [[Role.leftBack, Behaviour.towardsMiddle], [Role.rightBack, Behaviour.towardsMiddle]];
    const sideOf = (role: number) => ([Role.leftBack, Role.leftCentralDefender, Role.leftWinger] as number[]).includes(role) ? "defenceLeft" : ([Role.rightBack, Role.rightCentralDefender, Role.rightWinger] as number[]).includes(role) ? "defenceRight" : "defenceCentral";
    const rows: { html: string; gain: number }[] = [];
    for (const [role, bh] of wanted) {
      const pos = state.manual.find((x) => x.role === role);
      if (!pos || !behavioursFor(role).includes(bh as never)) continue;
      const who = `<b>${esc(ROLE_DE[role] ?? "")}</b> ${esc((byId.get(pos.playerId)?.name ?? "").split(" ").slice(-1)[0])}`;
      if (pos.behaviour === bh) {
        rows.push({ html: `<div class="or-try done"><span>✓ ${who} <span>${esc(BEHAVIOUR_DE[bh])}</span></span><span class="sub">schon so eingestellt</span></div>`, gain: 9 });
        continue;
      }
      const changed = state.manual.map((x) => (x.role === role ? { ...x, behaviour: bh as never } : x));
      const after = evaluateSettings(changed, byId, state.settings, team, oppSide);
      const k = sideOf(role) as keyof typeof now.ratings;
      const dWin = after.prediction.win - now.prediction.win;
      rows.push({
        gain: dWin,
        html: `<div class="or-try ${dWin >= 0.005 ? "up" : dWin <= -0.005 ? "down" : ""}"><span>${who}: <span>${esc(BEHAVIOUR_DE[pos.behaviour] || "normal")}</span> → <span>${esc(BEHAVIOUR_DE[bh])}</span></span><span class="sub"><span>${esc(SECTOR_DE[k])} ${de(now.ratings[k], 1)} → ${de(after.ratings[k], 1)}</span> · <span>Sieg ${pct(now.prediction.win)} → ${pct(after.prediction.win)}</span> · <span>Gegentore ${de(now.prediction.goalsAgainst, 1)} → ${de(after.prediction.goalsAgainst, 1)}</span></span><button class="btn" data-bhset="${role}:${bh}">Übernehmen</button></div>`,
      });
    }
    rows.sort((a, b) => b.gain - a.gain);
    const noSideCd = wingAdvice && !state.manual.some((x) => x.role === Role.leftCentralDefender || x.role === Role.rightCentralDefender);
    tryOut = rows.length || noSideCd
      ? `<div class="or-card try"><b>An deiner Elf durchgerechnet</b>${rows.map((r) => r.html).join("")}${
          noSideCd ? `<span class="sub">Innenverteidiger „nach außen“ geht nur mit einem Innenverteidiger links oder rechts. In dieser Formation steht nur einer in der Mitte.</span>` : ""
        }<span class="sub">Die Automatik nimmt nur, was laut Spielvorhersage mehr Punkte bringt. Darum fehlt ein Gegenmittel, wenn es dich vorne mehr kostet, als es hinten bringt.</span></div>`
      : "";
  }
  // Manndeckung auf seinen Stammspieler: was sie kostet und ab welcher Bremsung sie sich lohnt
  let markCard = "";
  const T = R.markTarget;
  if (T && T.playerId && opp?.known) {
    const oppSide = { ratings: opp.ratings, tactic: opp.tactic, level: 8 };
    const opts = markingOptions(state.manual, byId, state.settings, teamState(), oppSide, T.lane).slice(0, 3);
    const cur = currentMarking();
    const sideKey = T.lane === "left" ? "attackRight" : T.lane === "right" ? "attackLeft" : "attackCentral";
    const last = (id: number) => esc((byId.get(id)?.name ?? "").split(" ").slice(-1)[0]);
    const best = opts[0];
    const verdict = !best || best.breakEven === null || best.breakEven > 0.3
      ? `<span class="sub">Lohnt sich heute eher nicht: Selbst der beste Manndecker müsste seinen ${esc(SECTOR_DE[sideKey])} um mehr als ${pct(best?.breakEven ?? 0.6)} bremsen. ${esc(T.name)} ist nur ein Teil davon.</span>`
      : `<span class="sub">Kann sich lohnen: Die Bremsung hängt von der Verteidigung des Manndeckers gegen die beste Fähigkeit von ${esc(T.name)} ab (die kennt TopHatt nicht).</span>`;
    const rows = opts
      .map((o) => {
        const pos = state.manual.find((x) => x.role === o.role)!;
        const set = cur?.playerOut === o.playerId && cur.playerIn === T.playerId;
        const lose = pos.behaviour ? ` · <span>spielt dann normal statt ${esc(BEHAVIOUR_DE[pos.behaviour])}</span>` : "";
        return `<div class="or-try${set ? " done" : ""}"><span><b>${esc(ROLE_DE[o.role] ?? "")}</b> ${last(o.playerId)} · <span>Verteidigung ${o.defending}</span> · <span>${o.close ? "nah" : "weiter weg"}</span></span><span class="sub"><span>Sieg ${pct(o.winBefore)} → ${pct(o.winUnmarked)} ohne Wirkung</span> · <span>${
          o.breakEven === null ? "lohnt selbst bei 60 % Bremsung nicht" : `lohnt ab ${pct(o.breakEven)} Bremsung (${de(opp.ratings[sideKey], 1)} → ${de(o.breakEvenRating!, 1)})`
        }</span>${lose}</span>${set ? `<button class="btn" data-markset="0:0">Entfernen</button>` : `<button class="btn" data-markset="${o.playerId}:${o.role}">Setzen</button>`}</div>`;
      })
      .join("");
    markCard = `<div class="or-card mark"><b>Manndeckung auf ${esc(T.name)} durchgerechnet</b><span class="sub">Sein Spieler auf dieser Seite (zuletzt ${T.games}×). Der Manndecker trägt 50 % weniger bei (nah) oder 65 % (weiter weg) und spielt mit normalem Verhalten. Wie stark ${esc(T.name)} gebremst wird, hängt von der Verteidigung deines Manndeckers gegen seine beste Fähigkeit ab.</span>${rows}${verdict}</div>`;
  }
  const auto = `<div class="or-card auto"><b>${oppActive() ? "Was die Automatik gewählt hat" : "Verhalten auf dem Feld"}</b>${
    moved.length ? `<span class="or-chips">${chips}</span>` : `<span>Alle spielen mit normalem Verhalten.</span>`
  }<span class="sub">Ändern: Spieler auf dem Feld antippen, dann in seiner Karte das Verhalten wählen. Die Zahl daneben ist seine Positionsstärke.</span></div>`;
  const maxWin = Math.max(0.01, ...R.tactics.map((t) => t.win));
  const tactics = R.tactics.length
    ? `<div class="or-tac"><div class="or-h"><b>Taktik-Vergleich</b> <span>mit dieser Elf gegen ${esc(name)}</span></div>${R.tactics
        .map(
          (t) =>
            `<div class="or-trow${t.best ? " best" : ""}"><span class="or-tl">${t.best ? "<i>★</i> " : ""}<span>${esc(t.label)}</span></span><span class="or-tbar"><i style="width:${((t.win / maxWin) * 100).toFixed(0)}%"></i></span><span class="or-tv">Sieg ${pct(t.win)}</span><span class="or-tv">Tore ${de(t.goalsFor, 1)} : ${de(t.goalsAgainst, 1)}</span></div>`,
        )
        .join("")}</div>`
    : "";
  out.innerHTML = `<details class="opp-report"${open ? " open" : ""}>
    <summary><b>Gegner-Analyse: ${esc(name)}</b> <span class="sub">Gegnercheck, letzte ${O.matches.length} Pflichtspiele, gemessen an deiner Aufstellung mit Taktik ${esc(TACTIC_NAME[state.settings.tactic])}</span></summary>
    <div class="or-facts">${facts}</div>
    <div class="or-main">${pitch}<div class="or-cards">${measures}${tryOut}${markCard}${auto}</div></div>
    ${tactics}
    <p class="or-notes">${R.notes.map(esc).join("<br>")}</p>
  </details>`;
  // „Übernehmen“ in der durchgerechneten Liste setzt das Verhalten auf dem Feld
  out.onclick = (e) => {
    const mk = (e.target as HTMLElement).closest<HTMLElement>("[data-markset]");
    if (mk) {
      const [pid, role] = mk.dataset.markset!.split(":").map(Number);
      const target = R.markTarget;
      if (!pid || !target) {
        setMarking(0, 0);
        toast("Manndeckung entfernt.");
      } else {
        // ein Manndecker kann kein anderes Verhalten haben
        const pos = state.manual.find((x) => x.role === role);
        if (pos) pos.behaviour = Behaviour.normal;
        setMarking(pid, target.playerId);
        toast(`Manndeckung gesetzt: ${(playersById().get(pid)?.name ?? "").split(" ").slice(-1)[0]} deckt ${target.name}.`);
      }
      state.manualEdited = true;
      renderLineup();
      renderWeakness();
      return;
    }
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-bhset]");
    if (!b) return;
    const [role, bh] = b.dataset.bhset!.split(":").map(Number);
    const pos = state.manual.find((x) => x.role === role);
    if (!pos) return;
    pos.behaviour = bh as never;
    state.manualEdited = true;
    renderLineup();
    renderWeakness();
    toast(`${ROLE_DE[role]}: ${BEHAVIOUR_DE[bh]}`);
  };
  out.querySelector("details")!.addEventListener("toggle", (e) => {
    try {
      writeText("tophatt.oppReportOpen", (e.target as HTMLDetailsElement).open ? "1" : "0");
    } catch {
      /* ohne Speicher bleibt es beim Standard */
    }
  });
}
