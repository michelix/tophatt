// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Liga-Check auf der Übersicht: Stärkevergleich der Liga, Hochrechnung und Empfehlung (Rechnung in core/leaguecheck.ts).

import { normalWeek } from "../core/finance";
import type { HoData } from "../core/hodata";
import { GOLDEN_PINEAPPLE, type CupStatus, type LeagueCheck, type Outlook, STANCE_TITLE, leagueAdvice, leagueCheck } from "../core/leaguecheck";
import { fixed, loc } from "../core/locale";
import { fmtDate, state } from "./app-state";
import { esc } from "./html";

let cache: { ho: HoData; day: string; check: LeagueCheck | null } | null = null;
/** je Datenstand und Tag nur einmal rechnen */
function checkNow(ho: HoData): LeagueCheck | null {
  const day = new Date().toDateString();
  if (cache?.ho !== ho || cache.day !== day) cache = { ho, day, check: leagueCheck(ho) };
  return cache.check;
}

/** 0 und 100 nur, wenn es wirklich nie oder immer vorkam */
const pct = (x: number) => (x > 0 && x < 0.01 ? "< 1 %" : x < 1 && x > 0.99 ? "> 99 %" : `${Math.round(x * 100)} %`);

function teamsHtml(c: LeagueCheck, teamId: number): string {
  const max = Math.max(1, ...c.teams.map((t) => t.hatStats ?? 0));
  return `<ol class="lc-teams">${c.teams
    .map(
      (t) =>
        `<li${t.teamId === teamId ? ' class="me"' : ""}><span class="lc-name" data-no-i18n title="${esc(t.name)}">${t.position}. ${esc(t.name)}</span>${t.hatStats === null ? `<span class="lc-none">noch kein Spielbericht</span>` : `<span class="lc-bar"><i style="width:${((t.hatStats / max) * 100).toFixed(1)}%"></i></span><b>${t.hatStats.toFixed(0)}</b>`}</li>`,
    )
    .join("")}</ol>`;
}

function oddsHtml(o: Outlook): string {
  return `<div class="lc-odds" aria-hidden="true">${([["s", o.safe], ["q", o.qualifier], ["d", o.down]] as const).map(([k, v]) => (v > 0 ? `<i class="${k}" style="width:${(v * 100).toFixed(1)}%"></i>` : "")).join("")}</div>
    <div class="lc-key"><span class="s"><span>Platz 1–4</span> <b>${pct(o.safe)}</b></span><span class="q"><span>Relegation (5–6)</span> <b>${pct(o.qualifier)}</b></span><span class="d"><span>Abstieg (7–8)</span> <b>${pct(o.down)}</b></span></div>`;
}

function cupHtml(c: CupStatus, teamId: number): string {
  const name = c.level === GOLDEN_PINEAPPLE ? "Goldene Ananas" : "Pokal";
  const m = c.next;
  const game = m ? `${fmtDate(m.date)} · ${esc(m.homeId === teamId ? `${m.awayName} (H)` : `${m.homeName} (A)`)}` : "";
  return `<div class="lc-games"><span class="chip"><b>${name}</b>: <span>${m ? "noch dabei" : "nächste Runde erreicht"}</span></span>${game ? `<span class="chip" data-no-i18n>${game}</span>` : ""}</div>`;
}

/** Wie lange das Geld reicht, wenn eine normale Woche Verlust bringt */
function moneyNote(): string {
  const f = state.finance;
  if (!f) return "";
  const total = normalWeek(f, state.financeWeeks).total;
  if (total >= 0 || f.cash <= 0) return "";
  const weeks = Math.floor(f.cash / -total);
  return weeks > 52 ? "" : `<li>In einer normalen Woche fehlen ${Math.round(-total).toLocaleString(loc())} €. Dein Geld reicht so noch etwa ${weeks} Wochen.</li>`;
}

export function renderLeagueCheck(out: HTMLElement) {
  const ho = state.ho;
  const c = ho ? checkNow(ho) : null;
  out.hidden = !c;
  if (!ho || !c) {
    out.innerHTML = "";
    return;
  }
  const o = c.outlook;
  const advice = c.stance
    ? `<h4>${STANCE_TITLE[c.stance]}</h4>
      ${oddsHtml(o!)}
      <ul class="lc-advice">${leagueAdvice(c.stance, c.cup).map((x) => `<li>${esc(x)}</li>`).join("")}${c.stance === "down" ? moneyNote() : ""}</ul>
      ${c.chances.length ? `<div class="sub">Deine besten Chancen auf Punkte</div><div class="lc-games">${c.chances.map((g) => `<span class="chip"><span data-no-i18n>${fmtDate(g.date)} · ${esc(g.opponent)} (${g.home ? "H" : "A"})</span> <b>${pct(g.win)}</b></span>`).join("")}</div>` : ""}`
    : `<p class="muted">${c.gamesLeft ? "Für eine Empfehlung fehlen Spielberichte. In HO die Spiele der Ligagegner laden und TopHatt.bat starten." : "Die Ligasaison ist gespielt."}</p>`;
  out.innerHTML = `<header><h3>Liga-Check</h3><span class="sub">${c.ownRank ? `Nach Stärke Platz ${c.ownRank} von ${c.teams.length}` : ""}</span></header>
    <div class="lc-cols">
      <div><div class="sub">Tabellenplatz, Team und HatStats aus den letzten Ligaspielen</div>${teamsHtml(c, ho.teamId)}</div>
      <div>${advice}${c.cup ? cupHtml(c.cup, ho.teamId) : ""}</div>
    </div>
    ${o ? `<p class="sub">Hochrechnung der restlichen ${c.gamesLeft} Spiele, etwa ${fixed(o.points, 0)} Punkte am Ende. Sie gilt, wenn alle Teams so stark bleiben wie zuletzt. In der untersten Liga gibt es keinen Abstieg.</p>` : ""}`;
}
