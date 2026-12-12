// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Spielmodus: der Stadionblick als Startseite, das Vereinsgelände, die Wochenziele und die Raumleiste auf den anderen Seiten.

import { parseArena, totalSeats } from "../core/arena";
import { type GroundsFacts, clubBuildings, roomOf, stadiumTier, weekGoals } from "../core/clubgrounds";
import { euro } from "../core/history";
import { MATCH_TYPE_DE } from "../core/hodata";
import { GROUNDS, signSpot } from "../core/grounds-map";
import { Role } from "../core/model";
import { FIELD_ROLES, STAGE, lastCrowd, pitchSpot } from "../core/stadium";
import { TRAININGS } from "../core/training";
import { type WeekStep } from "../core/weekplan";
import { parseYouth } from "../core/youth";
import { $, app, fmtDateTime, playersById, state } from "./app-state";
import { hiddenCards, renderCards } from "./game-cards";
import { duelsHtml, initMatchday, openMatchday } from "./game-matchday";
import { renderTrophies } from "./game-trophies";
import { groundsSvg } from "./grounds-art";
import { esc } from "./html";
import { shirtNo } from "./lineup-inspect";
import { isGame, motionOff, toggleMotion } from "./skin";
import { stadiumSvg } from "./stadium-art";
import { readText, writeText } from "./storage";

const STAMP_KEY = "tophatt.gameStamp";
const SEASON_ROUNDS = 14;

function facts(steps: WeekStep[], seats: number | null): GroundsFacts {
  const hrf = state.hrf!;
  const step = (k: WeekStep["key"]) => steps.find((s) => s.key === k);
  return {
    seats,
    lineup: step("aufstellung")?.state ?? null,
    unavailable: hrf.players.filter((p) => p.injury > 0 || p.cards >= 3).length,
    newCards: hiddenCards(),
    training: TRAININGS[hrf.team.trainingType]?.name ?? null,
    forgotten: app.forgottenCount(),
    youth: parseYouth(hrf.raw, state.ho?.youth).length,
    gaps: state.squadPlan ? state.squadPlan.groups.filter((g) => g.missing > 0).length : null,
    surplus: state.squadPlan?.players.filter((x) => x.role === "surplus").length ?? 0,
    cash: state.finance ? euro(state.finance.cash) : null,
    opponent: app.opponentVerdict(),
    hasMatch: !!state.match,
  };
}

const seatsNow = (): number | null => {
  const arena = parseArena(state.hrf!.raw);
  return arena ? totalSeats(arena.seats) : null;
};

/** Prognose für das nächste Spiel (0 Regen … 3 Sonne), ohne Angabe leicht bewölkt */
const weather = () => String(state.match && state.match.weatherForecast >= 0 ? state.match.weatherForecast : 2);

/** gespielte Ligarunden der laufenden Saison; null ohne Spielplan */
function seasonRounds(): number | null {
  const ho = state.ho;
  const id = state.hrf!.team.teamId;
  if (!ho?.currentLeague) return null;
  const { season } = ho.currentLeague;
  const own = ho.fixtures.filter((f) => f.season === season && (f.homeId === id || f.awayId === id));
  return own.length ? own.filter((f) => f.date.getTime() < Date.now()).length : null;
}

/** Inhalt nur setzen, wenn er sich geändert hat: Das Rechnen im Hintergrund ruft die Seite mehrmals auf */
const shown = new Map<string, string>();
function put(sel: string, html: string) {
  if (shown.get(sel) === html) return;
  shown.set(sel, html);
  $(sel).innerHTML = html;
}

const INTRO_MS = 2000;
/** Beginn des Einlaufs; nur beim ersten Öffnen nach dem Laden */
let introAt = 0;
const narrow = window.matchMedia("(max-width:760px)");

const JERSEY = `<svg viewBox="0 0 46 44" aria-hidden="true"><path d="M8 4L17 0q6 5 12 0l9 4 7 13-8 4-3-5v27H12V16l-3 5-8-4z"/></svg>`;

function playersHtml(): string {
  const v = STAGE[narrow.matches ? "tall" : "wide"];
  const byId = playersById();
  const eleven = state.manual.filter((p) => byId.has(p.playerId) && FIELD_ROLES.includes(p.role));
  if (!eleven.length) return `<p class="st-none">Es steht noch keine Elf. <a href="#aufstellung">Zur Aufstellung</a></p>`;
  const passed = introAt ? Math.round(performance.now() - introAt) : 0;
  return eleven
    .map((pos) => ({ pos, spot: v.project(...pitchSpot(pos.role)) }))
    .sort((a, b) => a.spot[1] - b.spot[1])
    .map(({ pos, spot: [x, y, k] }, i) => {
      const p = byId.get(pos.playerId)!;
      const no = shirtNo(p);
      return `<button type="button" class="st-p${pos.role === Role.keeper ? " keeper" : ""}" data-detail="${p.id}" title="${esc(p.name)}" style="left:${((x / v.w) * 100).toFixed(2)}%;top:${((y / v.h) * 100).toFixed(2)}%;--k:${(((k * (narrow.matches ? 6.6 : 3.9)) / v.w) * 100).toFixed(2)};--d:${i * 70 - passed}ms"><span class="st-shirt">${JERSEY}${no ? `<b>${no}</b>` : ""}</span><span class="st-name" data-no-i18n>${esc(p.name.split(" ").slice(-1)[0])}</span></button>`;
    })
    .join("");
}

export function renderStage() {
  if (!isGame() || !state.hrf) return;
  const hrf = state.hrf;
  const stage = $("#stage");
  if (!stage.firstChild) {
    shown.clear();
    stage.innerHTML = `<div class="st-view"><div class="st-scene"><div class="st-bg"></div><i class="st-rain" aria-hidden="true"></i><div class="st-players"></div></div><header class="st-top"></header><nav class="st-boards" aria-label="Vereinsbereiche"></nav></div><div class="st-panels"><section class="g-goals" aria-label="Wochenziele"></section><section class="st-duels md-duels"></section></div>`;
  }
  const steps = app.weekStepsNow();
  const goals = weekGoals(steps);
  const seats = seatsNow();
  const rounds = seasonRounds();
  const m = state.match;
  const home = m?.homeId === hrf.team.teamId;

  const scene = $("#stage .st-scene");
  scene.dataset.weather = weather();
  put("#stage .st-bg", stadiumSvg(narrow.matches ? "tall" : "wide", stadiumTier(seats), lastCrowd(state.ho?.arena, seats)));
  if (!introAt && !motionOff() && stage.classList.contains("show") && state.manual.length) {
    introAt = performance.now();
    stage.classList.add("intro");
    setTimeout(() => stage.classList.remove("intro"), INTRO_MS);
  }
  put("#stage .st-players", playersHtml());
  put(
    "#stage .st-top",
    `<div class="st-club"><h2 data-no-i18n>${esc(hrf.team.teamName)}</h2><span>${rounds === null ? "Saison" : `Spieltag ${Math.min(rounds, SEASON_ROUNDS)} von ${SEASON_ROUNDS}`}</span></div>
    ${m ? `<div class="st-match"><b data-no-i18n${home ? ' class="us"' : ""}>${esc(m.homeName)}</b><span><span>${esc(MATCH_TYPE_DE[m.type] ?? "Spiel")}</span><span>${fmtDateTime(m.date)}</span></span><b data-no-i18n${home ? "" : ' class="us"'}>${esc(m.awayName)}</b></div>` : ""}
    <div class="st-cta">${m ? `<button type="button" class="btn primary" id="matchdayBtn">Zum Spieltag</button>` : ""}</div>`,
  );
  put(
    "#stage .st-boards",
    clubBuildings(facts(steps, seats))
      .map((b) => `<a href="${b.href}"${b.alert ? ' class="alert"' : ""}><b>${esc(b.title)}</b><span>${esc(b.status)}</span></a>`)
      .join(""),
  );
  put(
    "#stage .g-goals",
    `<header><h3>Diese Woche</h3><span class="g-count">${goals.done} von ${goals.total} geschafft</span>${goals.complete ? `<span class="g-ready">Bereit zum Anpfiff</span>` : ""}</header>
    <ol>${steps
      .map((s) => {
        const mark = s.state === "done" ? "erledigt" : s.state === "open" ? "offen" : "Hinweis";
        const body = `<i class="g-mark" role="img" aria-label="${mark}" title="${mark}"></i><b>${esc(s.title)}</b><span>${esc(s.detail)}</span>`;
        return `<li class="is-${s.state}">${s.href ? `<a href="${s.href}">${body}</a>` : `<div>${body}</div>`}</li>`;
      })
      .join("")}</ol>
    <button type="button" class="btn sm" id="motionBtn" aria-pressed="${document.documentElement.dataset.motion !== "off"}">Animationen</button>`,
  );
  put("#stage .st-duels", duelsHtml());
  renderTrophies();
  if (goals.complete) celebrate();
}

/** Vereinsgelände von schräg oben, mit denselben Zielen wie die Banden; schmal stehen die Schilder als Liste darunter */
export function renderGrounds() {
  const el = $("#grounds");
  if (!isGame() || !state.hrf || !el.classList.contains("show")) return;
  if (!el.firstChild) {
    shown.delete("#grounds .gr-bg");
    shown.delete("#grounds .gr-signs");
    el.innerHTML = `<div class="gr-view"><div class="gr-scene"><div class="gr-bg"></div><i class="st-rain" aria-hidden="true"></i></div><nav class="gr-signs" aria-label="Vereinsbereiche"></nav></div>`;
  }
  $("#grounds .gr-scene").dataset.weather = weather();
  const seats = seatsNow();
  const tier = stadiumTier(seats);
  put("#grounds .gr-bg", groundsSvg(tier));
  put(
    "#grounds .gr-signs",
    clubBuildings(facts(app.weekStepsNow(), seats))
      .map((b) => {
        const [x, y] = signSpot(b.key, tier);
        return `<a href="${b.href}"${b.alert ? ' class="alert"' : ""} style="--x:${((x / GROUNDS.w) * 100).toFixed(2)}%;--y:${((y / GROUNDS.h) * 100).toFixed(2)}%"><b>${esc(b.title)}</b><span>${esc(b.status)}</span></a>`;
      })
      .join(""),
  );
}

/** Flutlicht leuchtet einmal je Trainingswoche auf, und nur, wenn die Startseite gerade zu sehen ist */
function celebrate() {
  const stage = $("#stage");
  if (!stage.classList.contains("show")) return;
  const week = state.week?.window.start ?? state.match?.date;
  if (!week) return;
  const key = week.toISOString().slice(0, 10);
  if (readText(STAMP_KEY) === key) return;
  writeText(STAMP_KEY, key);
  if (motionOff()) return;
  stage.classList.add("lit");
  setTimeout(() => stage.classList.remove("lit"), 2600);
}

/** Leiste über jeder Seite: zurück zur Startseite und die anderen Seiten desselben Gebäudes */
export function renderRoomBar(view: string) {
  const bar = $("#roomBar");
  const room = isGame() && state.hrf ? roomOf(view) : null;
  bar.hidden = !room;
  bar.innerHTML = room
    ? `<a class="btn g-back-btn" href="#spieltag"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l9-8 9 8M6 9v11h12V9"/></svg>Startseite</a>
      <b>${esc(room.title)}</b>${room.views.length > 1 ? room.views.map((v) => `<a class="g-tab" href="#${v.view}"${v.view === view ? ' aria-current="page"' : ""}>${esc(v.name)}</a>`).join("") : ""}`
    : "";
}

/** alles, was nur der Spielmodus zeigt */
export function renderGame(view: string) {
  renderStage();
  renderGrounds();
  renderRoomBar(view);
  renderCards();
}

export function initGame() {
  initMatchday();
  $("#stage").addEventListener("click", (e) => {
    if ((e.target as HTMLElement).closest("#matchdayBtn")) return openMatchday();
    if (!(e.target as HTMLElement).closest("#motionBtn")) return;
    toggleMotion();
    renderStage();
    $("#motionBtn").focus();
  });
  narrow.addEventListener("change", renderStage);
}
