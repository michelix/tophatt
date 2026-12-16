// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Spielmodus: der Stadionblick als Startseite, das Vereinsgelände, die Wochenziele, die Gebäudeleiste und das Menü nach Gebäuden.

import { parseArena, totalSeats } from "../core/arena";
import { type Building, type BuildingKey, type GroundsFacts, ROOMS, clubBuildings, roomOf, stadiumTier, weekGoals } from "../core/clubgrounds";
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

const ICON: Record<BuildingKey | "start", string> = {
  start: `<path d="M3 11l9-8 9 8M6 9v11h12V9"/>`,
  stadion: `<ellipse cx="12" cy="12" rx="9" ry="6"/><ellipse cx="12" cy="12" rx="4.5" ry="2.5"/><path d="M3 12v3c0 3.3 4 6 9 6s9-2.7 9-6v-3"/>`,
  kabine: `<path d="M8 3L3 6l2 5 2-1v11h10V10l2 1 2-5-5-3q-4 3-8 0z"/>`,
  training: `<path d="M6 4v16M18 4v16M6 12h12M3 8v8M21 8v8"/>`,
  jugend: `<circle cx="12" cy="6" r="3"/><path d="M8 21v-6l-2-3 3-2h6l3 2-2 3v6"/>`,
  transfers: `<path d="M4 8h14l-4-4M20 16H6l4 4"/>`,
  buero: `<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V4h6v3M3 13h18"/>`,
  spaeher: `<path d="M8 21l2-14h4l2 14M7 7h10l-1-4H8zM9 14h6"/>`,
};
const icon = (k: BuildingKey | "start") => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;

/** zuletzt besuchte Seite je Gebäude: Ein Klick aufs Gebäude führt dorthin zurück */
const lastView = new Map<BuildingKey, string>();
/** Schilder (Status, offen) der Gebäude; neu berechnet, wenn sich die Daten ändern */
let signs = new Map<BuildingKey, Building>();

function refreshSigns() {
  if (!state.hrf) return;
  signs = new Map(clubBuildings(facts(app.weekStepsNow(), seatsNow())).map((b) => [b.key, b]));
}

/**
 * Gebäudeleiste auf jeder Seite des Spielmodus: alle Gebäude mit einem Klick erreichbar, das aktuelle hervorgehoben,
 * darunter die Seiten dieses Gebäudes. Sie bleibt beim Scrollen stehen; auf dem Handy stehen die Gebäude unten.
 */
export function renderRoomBar(view: string) {
  const bar = $("#roomBar");
  const on = isGame() && !!state.hrf;
  bar.hidden = !on;
  document.documentElement.classList.toggle("g-barred", on);
  if (!on) {
    bar.innerHTML = "";
    return;
  }
  if (!signs.size) refreshSigns();
  const room = roomOf(view);
  if (room) lastView.set(room.key, view);
  const home = view === "spieltag";
  const cur = (yes: boolean, how = "page") => (yes ? ` aria-current="${how}"` : "");
  const buildings = ROOMS.map((r) => {
    const sign = signs.get(r.key);
    const here = room?.key === r.key;
    const href = here ? r.views[0].view : (lastView.get(r.key) ?? r.views[0].view);
    return `<a href="#${href}" class="g-b${sign?.alert ? " alert" : ""}"${cur(here, "true")} title="${esc(r.title)}${sign ? `: ${esc(sign.status)}` : ""}">${icon(r.key)}<span class="g-l">${esc(r.title)}</span><span class="g-s">${esc(r.short)}</span></a>`;
  }).join("");
  const tabs = room
    ? `<div class="g-rooms"><b>${esc(room.title)}</b>${room.views.length > 1 ? room.views.map((v) => `<a class="g-tab" href="#${v.view}"${cur(v.view === view)}>${esc(v.name)}</a>`).join("") : ""}</div>`
    : "";
  bar.innerHTML = `<div class="g-bld"><a href="#spieltag" class="g-b g-home"${cur(home)} title="Startseite">${icon("start")}<span class="g-l">Start</span><span class="g-s">Start</span></a>${buildings}</div>${tabs}`;
  // auf schmalen Schirmen scrollen die Seiten-Reiter seitlich: den aktuellen sichtbar machen
  const rooms = bar.querySelector<HTMLElement>(".g-rooms");
  const tab = rooms?.querySelector<HTMLElement>(".g-tab[aria-current]");
  if (rooms && tab) rooms.scrollLeft = Math.max(0, tab.offsetLeft - (rooms.clientWidth - tab.offsetWidth) / 2);
}

/** Menü (☰) im Spielmodus: dieselben Gebäude wie die Leiste, mit allen Seiten */
function renderGameNav() {
  const nav = $("#gameNav");
  if (nav.firstChild) return;
  const svgOf = (view: string) => document.querySelector(`.sidenav nav > a[data-view="${view}"] svg`)?.outerHTML ?? "";
  nav.innerHTML = `<a href="#spieltag" data-view="spieltag">${icon("start")}Startseite</a>${ROOMS.map(
    (r) => `<div class="navgroup">${esc(r.title)}</div>${r.views.map((v) => `<a href="#${v.view}" data-view="${v.view}">${svgOf(v.view) || icon(r.key)}${esc(v.name)}</a>`).join("")}`,
  ).join("")}`;
}

/** alles, was nur der Spielmodus zeigt */
export function renderGame(view: string) {
  refreshSigns();
  renderStage();
  renderGrounds();
  renderRoomBar(view);
  renderCards();
}

export function initGame() {
  initMatchday();
  renderGameNav();
  // die Leiste bleibt direkt unter der Kopfzeile stehen, deren Höhe je nach Breite schwankt
  const top = document.querySelector<HTMLElement>(".top");
  if (top && "ResizeObserver" in window) new ResizeObserver(() => document.documentElement.style.setProperty("--top-h", `${top.offsetHeight}px`)).observe(top);
  $("#stage").addEventListener("click", (e) => {
    if ((e.target as HTMLElement).closest("#matchdayBtn")) return openMatchday();
    if (!(e.target as HTMLElement).closest("#motionBtn")) return;
    toggleMotion();
    renderStage();
    $("#motionBtn").focus();
  });
  narrow.addEventListener("change", renderStage);
}
