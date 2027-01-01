// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Schwachstellen und Kaderplanung: Grundlage, Formationsvergleich, Bewertung je Mannschaftsteil (aus main.ts).

import { type Lineup, type FieldPosition } from "../core/model";
import { formationLabel, hatStatsOf, FORMATIONS } from "../core/optimizer";
import { RATING_SECTORS, type RatingSector, type SectorRatings, ratingLabel } from "../core/rating";
import { TRAININGS } from "../core/training";
import { advise } from "../core/advisor";
import { assessSectors } from "../core/weakness";
import { type GroupPlan, planSquad } from "../core/squad";
import { completeLineup, formationCode } from "../core/editor";
import { searchProfiles } from "../core/scouting";
import { type SquadPlan, type SquadPlanOptions, planWholeSquad } from "../core/squadplan";
import { coachStaff, futureCoaches, starMap, suggestedCoach } from "./stars";
import { LED_GREEN, LED_RED, setBoard } from "./boards";
import { esc, ratingHtml, statusChip } from "./html";
import { $, state, teamState, app } from "./app-state";
import { sameLineup, manualEval } from "./lineup-editor";
import { leagueChoice } from "./trainingweek-view";
import { readJson, readText, writeText } from "./storage";

export const STATUS_LABEL = { critical: ["!", "Schwach"], warning: ["–", "Ausbaufähig"], good: ["✓", "Solide"], serious: ["↓", ""] } as const;


/**
 * Schwachstellen, Verstärkungs-Hebel und Suchprofile für dieselbe Grundlage wie die Schwachstellen-Seite
 * (Standard: deine Aufstellung), damit Transfers und Schwachstellen zusammenpassen.
 */
/** wofür die Schwachstellen zuletzt berechnet wurden (Grundlage und Bewertungen) */
export let analysisKey = "";
export const basisKey = (B: { positions: FieldPosition[]; ratings: SectorRatings }) => JSON.stringify([B.positions.map((p) => [p.playerId, p.role, p.behaviour]), B.ratings]);

export function updateAnalysis() {
  const hrf = state.hrf;
  const B = weakBasis();
  if (!hrf || !B) return;
  analysisKey = basisKey(B);
  const team = teamState();
  state.weak = assessSectors(hrf.players, { positions: B.positions } as Lineup, B.ratings, state.settings, team);
  const weakSet = new Set(state.weak.filter((w) => w.severity !== "good").map((w) => w.sector));
  const lineup = B.positions === state.league!.lineup.positions ? state.league!.lineup : { positions: B.positions, bench: completeLineup(B.positions, hrf.players, state.settings, $<HTMLInputElement>("#bruised").checked).bench };
  state.advice = advise(hrf.players, lineup, state.settings, team, hrf.team.trainingType, weakSet);
  state.adviceLineup = { starters: new Set(lineup.positions.map((p) => p.playerId)), bench: new Set(Object.values(lineup.bench ?? {}) as number[]) };
  state.plans = state.projection ? planSquad(hrf.players, { positions: B.positions }, state.projection) : [];
  refreshSquadPlan();
}

const LEAGUE_KEY = "tophatt.leagueLineup";
/**
 * Elf, nach der A- und B-Kader eingeteilt werden: deine Liga-Aufstellung. Steht gerade ein Pokal- oder Freundschaftsspiel
 * an (oder stellt der Editor nur aus B-Kader bzw. Ungespielten auf), gilt die zuletzt gezeigte Liga-Elf weiter, sonst
 * würde jede Aufstellung fürs zweite Spiel die Kader umwerfen.
 */
function leagueBasis(): { label: string; positions: FieldPosition[] } | null {
  const hrf = state.hrf;
  if (!hrf || !state.league) return null;
  const m = state.match;
  const has = new Set(hrf.players.map((p) => p.id));
  const complete = (ps: FieldPosition[]) => ps.length === 11 && ps.every((p) => has.has(p.playerId));
  if ((!m || m.type === 1 || m.type === 2) && state.pool === "all" && complete(state.manual)) {
    const json = JSON.stringify(state.manual);
    if (readText(LEAGUE_KEY) !== json) writeText(LEAGUE_KEY, json, true);
    return { label: "deiner Liga-Aufstellung", positions: state.manual };
  }
  const saved = readJson<unknown>(LEAGUE_KEY, null);
  if (Array.isArray(saved) && saved.every((p) => typeof p?.playerId === "number" && typeof p?.role === "number") && complete(saved as FieldPosition[]))
    return { label: "deiner letzten Liga-Aufstellung", positions: saved as FieldPosition[] };
  return { label: "der besten Liga-Elf", positions: leagueChoice()?.pick.positions ?? state.league.lineup.positions };
}

let memo: { hrf: unknown; projection: unknown; trained: unknown; key: string; plan: SquadPlan; auto: SquadPlan; timeline: GroupPlan[]; label: string } | null = null;
/**
 * Die eine Kadereinteilung der App (A-Kader, B-Kader, Rest) samt Kaderplanung. `auto` ist dieselbe ohne eigene Zuordnungen.
 * Gerechnet wird nur, wenn sich Liga-Elf, Sterne, eigene Zuordnungen oder Daten geändert haben.
 */
export function division() {
  const hrf = state.hrf;
  const B = leagueBasis();
  if (!hrf || !B || !state.projection) return null;
  const coach = suggestedCoach(hrf);
  const stars = starMap();
  const coaches = futureCoaches();
  const key = JSON.stringify([B.label, B.positions.map((p) => [p.playerId, p.role]), state.squadOwn, [...state.noTrain], [...stars], [...coaches], coach?.id]);
  if (memo && memo.hrf === hrf && memo.projection === state.projection && memo.trained === state.projectionTrained && memo.key === key) return memo;
  const run = (own: typeof state.squadOwn) => planWholeSquad(hrf.players, B.positions, state.projection!, planOptions(own));
  const plan = run(state.squadOwn);
  memo = {
    hrf,
    projection: state.projection,
    trained: state.projectionTrained,
    key,
    plan,
    auto: Object.keys(state.squadOwn).length ? run({}) : plan,
    timeline: planSquad(hrf.players, { positions: B.positions }, state.projection),
    label: B.label,
  };
  return memo;
}

function planOptions(own: typeof state.squadOwn): SquadPlanOptions {
  const hrf = state.hrf!;
  const coach = suggestedCoach(hrf);
  return {
    training: TRAININGS[hrf.team.trainingType],
    own,
    exclude: state.noTrain,
    stars: starMap(),
    futureCoaches: futureCoaches(),
    suggestedCoach: coach ? { id: coach.id, maxLevel: coach.maxLevel, currentLevel: coachStaff(hrf).level } : undefined,
    trainedProjection: state.projectionTrained ?? undefined,
  };
}

/** Kaderplanung neu, auch wenn sich nur die eigene Zuordnung oder „Nicht trainieren“ ändern */
export function refreshSquadPlan() {
  const hrf = state.hrf;
  const B = weakBasis();
  if (!hrf || !B) return;
  const d = division();
  state.squadPlan = d?.plan ?? null;
  // Suchprofile gehören zu den Schwachstellen: auf deren Seite kann eine andere Formation gewählt sein
  const same = d && state.weakBasis === "mine";
  const forProfiles = same || !state.projection ? state.squadPlan : planWholeSquad(hrf.players, B.positions, state.projection, planOptions(state.squadOwn));
  state.profiles = searchProfiles(hrf.players, state.weak, state.plans, forProfiles);
}

/** Grundlage der Schwachstellen: eigene Elf, automatischer Vorschlag oder beste Elf einer Formation */
export function weakBasis(): { label: string; positions: FieldPosition[]; ratings: SectorRatings; formation: string } | null {
  const L = state.league;
  if (!L) return null;
  const b = state.weakBasis;
  if (b === "mine" && state.manual.length === 11) {
    return { label: "deiner Aufstellung", positions: state.manual, ratings: manualEval().ratings, formation: formationCode(state.manual) };
  }
  const f = state.formations.find((x) => x.code === b);
  if (f) return { label: `der besten Elf im ${formationLabel(f.code)}`, positions: f.positions, ratings: f.ratings, formation: f.code };
  return { label: "dem automatischen Vorschlag", positions: L.lineup.positions, ratings: L.ratings, formation: L.lineup.formation };
}

export function renderWeakBasisPick() {
  const sel = document.querySelector<HTMLSelectElement>("#weakBasis");
  if (!sel) return;
  const exp = state.hrf?.team.formationExperience ?? {};
  const mine = state.manual.length === 11 ? ` (${formationLabel(formationCode(state.manual))})` : " (unvollständig, nutzt Vorschlag)";
  sel.innerHTML =
    `<option value="mine">Meine Aufstellung${mine}</option><option value="auto">Automatischer Vorschlag${state.league ? ` (${formationLabel(state.league.lineup.formation)})` : ""}</option>` +
    FORMATIONS.filter((f) => state.formations.some((x) => x.code === f))
      .map((f) => `<option value="${f}">Formation ${formationLabel(f)} · Erfahrung ${exp[f] ?? 0}</option>`)
      .join("");
  sel.value = state.weakBasis;
  if (sel.value !== state.weakBasis) sel.value = "mine";
}

/** Vergleich aller Formationen: Bewertung je Mannschaftsteil der jeweils besten Elf */
export function formationCompareHtml(current: string): string {
  if (!state.formations.length) return `<p class="sub">Formationen werden berechnet …</p>`;
  const exp = state.hrf?.team.formationExperience ?? {};
  const rows = [...state.formations].sort((a, b) => b.hatStats - a.hatStats);
  const colMax = Object.fromEntries(RATING_SECTORS.map((k) => [k, Math.max(...rows.map((r) => r.ratings[k]))])) as Record<RatingSector, number>;
  const colMin = Object.fromEntries(RATING_SECTORS.map((k) => [k, Math.min(...rows.map((r) => r.ratings[k]))])) as Record<RatingSector, number>;
  const cell = (r: (typeof rows)[number], k: RatingSector) => {
    const span = colMax[k] - colMin[k];
    const q = span < 0.05 ? 0.5 : (r.ratings[k] - colMin[k]) / span;
    const avg = RATING_SECTORS.reduce((s, x) => s + r.ratings[x], 0) / RATING_SECTORS.length;
    const weak = r.ratings[k] - avg <= (k === "midfield" ? -1 / 1.3 : -1);
    return `<td class="num heat${weak ? " weakcell" : ""}" style="--q:${q.toFixed(2)}" title="${esc(ratingLabel(r.ratings[k]))}">${r.ratings[k].toFixed(2)}</td>`;
  };
  const SHORT: Record<RatingSector, string> = {
    defenceRight: "Abw. r", defenceCentral: "Abw. z", defenceLeft: "Abw. l", midfield: "Mittelf.", attackRight: "Angr. r", attackCentral: "Angr. z", attackLeft: "Angr. l",
  };
  // eigene Aufstellung als eigene Zeile, wenn sie nicht genau die beste Elf ihrer Formation ist (z. B. „Gegen Gegner“)
  const mineCode = state.manual.length === 11 ? formationCode(state.manual) : "";
  const bestOfMine = rows.find((r) => r.code === mineCode);
  const mine = mineCode && bestOfMine && !sameLineup(state.manual, bestOfMine.positions) ? { code: mineCode, ...manualEval() } : null;
  const mineRow = mine
    ? `<tr class="${state.weakBasis === "mine" ? "cur" : ""}"><td><button class="linklike" data-weakbasis="mine">Deine Aufstellung (${formationLabel(mine.code)})</button></td>
        <td class="num">${exp[mine.code] ?? 0}</td><td class="num"><b>${mine.hatStats.toFixed(0)}</b></td>${RATING_SECTORS.map((k) => cell({ ratings: mine.ratings } as (typeof rows)[number], k)).join("")}</tr>`
    : "";
  return `<div class="scroll"><table class="nowrap fcmp"><thead><tr><th>Formation</th><th class="num">Erfahrung</th><th class="num">HatStats</th>${RATING_SECTORS.map((k) => `<th class="num">${SHORT[k]}</th>`).join("")}</tr></thead><tbody>
    ${mineRow}${rows
      .map(
        (r) => `<tr class="${r.code === current && !(mine && state.weakBasis === "mine") ? "cur" : ""}"><td><button class="linklike" data-weakbasis="${r.code}">${formationLabel(r.code)}</button></td>
        <td class="num">${exp[r.code] ?? 0}${(exp[r.code] ?? 0) < 6 ? ' <span class="warnmark" title="Unter 6 droht Desorganisation">⚠</span>' : ""}</td>
        <td class="num"><b>${r.hatStats.toFixed(0)}</b></td>${RATING_SECTORS.map((k) => cell(r, k)).join("")}</tr>`,
      )
      .join("")}
  </tbody></table></div>
  <p class="sub">Je Formation die beste Elf aus deinem Kader mit den Einstellungen der Aufstellungsseite. Grün = bester Wert dieser Spalte, rot umrandet = Schwachstelle in dieser Formation. ⚠ = Erfahrung unter 6, die Formation muss erst trainiert werden (Freundschaftsspiele in dieser Formation). Klick auf eine Formation zeigt oben ihre Schwachstellen.${mine ? ` „Deine Aufstellung“ ist die Elf von der Aufstellungsseite; sie weicht von der besten ${formationLabel(mine.code)} ab (z. B. nach „Gegen Gegner“).` : ""}</p>`;
}

export function renderWeakness() {
  const B = weakBasis();
  if (!B || !state.hrf) return;
  // Grundlage hat sich geändert (Aufstellung bearbeitet, Formationen neu gerechnet): Werte neu bestimmen, sonst
  // zeigt die Seite die neue Grundlage mit den alten Balken
  if (basisKey(B) !== analysisKey) {
    updateAnalysis();
    app.renderTiles();
    app.renderHero();
  }
  renderWeakBasisPick();
  const W = state.weak;
  const max = Math.max(8, ...W.map((w) => w.rating));
  const avg = W.reduce((s, w) => s + w.rating, 0) / W.length;
  const worst = [...W].sort((a, b) => a.delta - b.delta).filter((w) => w.severity !== "good");
  const focus = worst.length
    ? `<div class="focus"><b>Hier verbessern: ${worst.map((w) => esc(w.name)).join(", ")}.</b> ${esc(worst[0].advice)}</div>`
    : `<div class="focus ok"><b>Keine deutliche Schwachstelle.</b> Alle Mannschaftsteile liegen nah am Durchschnitt.</div>`;
  setBoard("schwachstellen", {
    head: worst.length ? [{ text: worst[0].name, color: LED_RED }] : [{ text: "Keine deutliche Schwachstelle", color: LED_GREEN }],
    ticker: worst.length ? ["Größte Schwachstelle", ratingLabel(worst[0].rating), ...worst.slice(1).map((w) => w.name)] : ["Alle Mannschaftsteile liegen nah am Durchschnitt."],
    right: formationLabel(B.formation),
  });
  const rows = W.map((w) => {
    const [icon, label] = STATUS_LABEL[w.severity];
    return `<div class="bar-row" title="${esc(ratingLabel(w.rating))}">
      <div class="bar-name">${esc(w.name)}</div>
      <div class="bar-track">
        <div class="bar-fill ${w.severity}" style="width:${((w.rating / max) * 100).toFixed(1)}%"></div>
        <div class="bar-avg" style="left:${((avg / max) * 100).toFixed(1)}%" title="Durchschnitt ${esc(ratingLabel(avg))}"></div>
      </div>
      <div class="bar-word">${ratingHtml(w.rating)}</div>
      ${statusChip(w.severity, label, icon)}
      ${w.severity !== "good" ? `<div class="advice">${esc(w.advice)}</div>` : ""}
    </div>`;
  }).join("");
  const exp = state.hrf.team.formationExperience[B.formation] ?? 0;
  const bestSame = state.formations.find((x) => x.code === B.formation);
  const differs = state.weakBasis === "mine" && state.manual.length === 11 && bestSame && !sameLineup(state.manual, bestSame.positions);
  const basisNote = `<p class="sub">Grundlage: ${esc(B.label)}, Formation ${formationLabel(B.formation)} (Erfahrung ${exp}), ${hatStatsOf(B.ratings).toFixed(0)} HatStats.${
    differs ? ` Das ist nicht die beste ${formationLabel(B.formation)} aus der Tabelle (${bestSame!.hatStats.toFixed(0)} HatStats), sondern deine Elf mit anderen Spielern oder Positionen.` : ""
  }${state.weakBasis === "mine" && state.manual.length < 11 ? " Deine Aufstellung hat noch keine 11 Spieler, deshalb wird der Vorschlag gezeigt." : ""}</p>`;
  $("#weakOut").innerHTML = `${basisNote}${focus}<div class="bars">${rows}</div>
    <p class="sub" style="margin-top:12px">Senkrechter Strich = Durchschnitt (${esc(ratingLabel(avg))}). Das Mittelfeld zählt in den HatStats dreifach und entscheidet über den Ballbesitz, deshalb wird es strenger bewertet.</p>
    <h3>Welche Formation gleicht die Schwachstellen aus?</h3>${formationCompareHtml(B.formation)}`;
}
