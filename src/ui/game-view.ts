// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Spielmodus: das Vereinsgelände als Startseite, die Wochenziele und die Raumleiste auf den anderen Seiten.

import { parseArena, totalSeats } from "../core/arena";
import { type GroundsFacts, clubBuildings, roomOf, stadiumTier, weekGoals } from "../core/clubgrounds";
import { euro } from "../core/history";
import { TRAININGS } from "../core/training";
import { type WeekStep } from "../core/weekplan";
import { parseYouth } from "../core/youth";
import { $, app, state } from "./app-state";
import { avatarHtml } from "./avatar";
import { backdropSvg, buildingSvg, cloudSvg } from "./game-art";
import { hiddenCards, renderCards } from "./game-cards";
import { initMatchday, openMatchday } from "./game-matchday";
import { renderTrophies } from "./game-trophies";
import { esc } from "./html";
import { isGame, motionOff, toggleMotion } from "./skin";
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

/** gespielte Ligarunden der laufenden Saison; null ohne Spielplan */
function seasonRounds(): number | null {
  const ho = state.ho;
  const id = state.hrf!.team.teamId;
  if (!ho?.currentLeague) return null;
  const { season } = ho.currentLeague;
  const own = ho.fixtures.filter((f) => f.season === season && (f.homeId === id || f.awayId === id));
  return own.length ? own.filter((f) => f.date.getTime() < Date.now()).length : null;
}

/** bis zu drei eigene Spieler mit Trainingsplatz, sonst aus der Elf */
function traineesOnPitch(): number[] {
  const F = state.friendly;
  const trained = F ? [...F.trainedInLeague, ...F.trainedInFriendly] : [];
  return [...new Set([...trained, ...state.manual.map((p) => p.playerId)])].filter((id) => id > 0).slice(0, 3);
}

let lastHtml = "";

export function renderGrounds() {
  if (!isGame() || !state.hrf) return;
  const hrf = state.hrf;
  const steps = app.weekStepsNow();
  const goals = weekGoals(steps);
  const arena = parseArena(hrf.raw);
  const seats = arena ? totalSeats(arena.seats) : null;
  const buildings = clubBuildings(facts(steps, seats));
  const weather = state.match && state.match.weatherForecast >= 0 ? state.match.weatherForecast : 2;
  const rounds = seasonRounds();
  const tier = stadiumTier(seats);
  const clouds = [4, 3, 2, 1][weather] ?? 2;

  const html = `
    <header class="g-hud">
      <h2 data-no-i18n>${esc(hrf.team.teamName)}</h2>
      ${rounds === null ? "" : `<div class="g-season"><span>Saison</span><span class="g-pips" aria-hidden="true">${Array.from({ length: SEASON_ROUNDS }, (_, i) => `<i${i < rounds ? ' class="on"' : ""}></i>`).join("")}</span><b>${Math.min(rounds, SEASON_ROUNDS)}/${SEASON_ROUNDS}</b></div>`}
      ${state.match ? `<button type="button" class="btn primary" id="matchdayBtn">Zum Spieltag</button>` : ""}
      <button type="button" class="btn sm" id="motionBtn" aria-pressed="${document.documentElement.dataset.motion !== "off"}">Animationen</button>
    </header>
    <div class="g-scene" data-weather="${weather}">
      <i class="g-sun" aria-hidden="true"></i><i class="g-moon" aria-hidden="true"></i>
      ${Array.from({ length: clouds }, (_, i) => `<span class="g-cloud c${i}" aria-hidden="true">${cloudSvg}</span>`).join("")}
      ${backdropSvg()}
      ${weather === 0 ? `<i class="g-rain" aria-hidden="true"></i>` : ""}
      ${buildings
        .map(
          (b) => `<a class="g-b g-${b.key}${b.alert ? " alert" : ""}" href="${b.href}">
        <span class="g-art">${buildingSvg(b.key, tier)}${b.key === "training" ? `<span class="g-squad" aria-hidden="true">${traineesOnPitch().map((id) => `<span>${avatarHtml(id, state.ho?.avatars, 0, false)}</span>`).join("")}</span>` : ""}</span>
        <span class="g-sign"><b>${esc(b.title)}</b><span>${esc(b.status)}</span></span></a>`,
        )
        .join("")}
    </div>
    <section class="g-goals${goals.complete ? " complete" : ""}" aria-label="Wochenziele">
      <header><h3>Wochenziele</h3><span class="g-count">${goals.done} von ${goals.total} geschafft</span>${goals.complete ? `<span class="g-stamp">Bereit zum Anpfiff</span>` : ""}</header>
      <ol>${steps
        .map((s) => {
          const body = `<span class="g-medal" aria-hidden="true">${s.state === "done" ? "✓" : s.state === "open" ? "!" : "i"}</span><span class="g-txt"><b>${esc(s.title)}</b><span>${esc(s.detail)}</span></span>`;
          return `<li class="is-${s.state}">${s.href ? `<a href="${s.href}">${body}</a>` : `<div>${body}</div>`}</li>`;
        })
        .join("")}</ol>
    </section>`;
  // Unverändert nicht neu setzen, sonst beginnen Wolken und Fahne bei jedem Rechnen von vorn
  if (html !== lastHtml || !$("#grounds").firstChild) $("#grounds").innerHTML = lastHtml = html;
  renderTrophies();
  if (goals.complete) celebrate();
}

/** Konfetti einmal je Trainingswoche, und nur, wenn das Gelände gerade zu sehen ist */
function celebrate() {
  if (!$("#grounds").classList.contains("show")) return;
  const week = state.week?.window.start ?? state.match?.date;
  if (!week) return;
  const key = week.toISOString().slice(0, 10);
  if (readText(STAMP_KEY) === key) return;
  writeText(STAMP_KEY, key);
  $("#grounds .g-stamp")?.classList.add("fresh");
  if (motionOff()) return;
  const box = document.createElement("div");
  box.className = "g-confetti";
  box.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 70; i++) {
    const c = document.createElement("i");
    c.style.cssText = `left:${Math.random() * 100}%;--dx:${(Math.random() * 160 - 80).toFixed(0)}px;--r:${(Math.random() * 900 - 450).toFixed(0)}deg;animation-delay:${(Math.random() * 0.5).toFixed(2)}s`;
    c.className = `k${i % 4}`;
    box.append(c);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 3600);
}

/** Leiste über jeder Seite: zurück zum Gelände und die anderen Seiten desselben Gebäudes */
export function renderRoomBar(view: string) {
  const bar = $("#roomBar");
  const room = isGame() && state.hrf ? roomOf(view) : null;
  bar.hidden = !room;
  bar.innerHTML = room
    ? `<a class="btn g-back-btn" href="#spieltag"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l9-8 9 8M6 9v11h12V9"/></svg>Vereinsgelände</a>
      <b>${esc(room.title)}</b>${room.views.length > 1 ? room.views.map((v) => `<a class="g-tab" href="#${v.view}"${v.view === view ? ' aria-current="page"' : ""}>${esc(v.name)}</a>`).join("") : ""}`
    : "";
}

/** alles, was nur der Spielmodus zeigt */
export function renderGame(view: string) {
  renderGrounds();
  renderRoomBar(view);
  renderCards();
}

export function initGame() {
  initMatchday();
  $("#grounds").addEventListener("click", (e) => {
    if ((e.target as HTMLElement).closest("#matchdayBtn")) return openMatchday();
    const b = (e.target as HTMLElement).closest("#motionBtn");
    if (!b) return;
    toggleMotion();
    b.setAttribute("aria-pressed", String(document.documentElement.dataset.motion !== "off"));
    lastHtml = "";
  });
}
