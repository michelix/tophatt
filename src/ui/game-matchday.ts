// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Spielmodus: Spieltag-Bildschirm mit beiden Vereinen, dem Einlauf der eingestellten Elf und den Duellen.

import { MATCH_TYPE_DE } from "../core/hodata";
import { duels } from "../core/opponent";
import { $, app, fmtDateTime, playersById, state } from "./app-state";
import { avatarHtml } from "./avatar";
import { esc } from "./html";
import { GRID } from "./labels";
import { shirtNo } from "./lineup-inspect";

const crest = (name: string, us: boolean) =>
  `<svg class="md-crest${us ? " us" : ""}" viewBox="0 0 80 92" aria-hidden="true" data-no-i18n><path d="M6 6H74V48Q74 74 40 88Q6 74 6 48Z"/><text x="40" y="54" text-anchor="middle">${esc([...name.trim()][0]?.toUpperCase() ?? "?")}</text></svg>`;

/** Duellbalken aus dem Gegner-Check, auch auf der Startseite */
export function duelsHtml(): string {
  const O = state.opponent;
  if (!O || !state.league) return `<h3>Gegner noch unbekannt</h3><p>In HO den Gegnercheck machen und TopHatt.bat starten, dann stehen hier die Duelle.</p>`;
  return `<h3>Duelle</h3><p class="md-verdict">${esc(app.opponentVerdict() ?? "")}</p>${duels(app.ourSide().ratings, O.average)
    .map((d, i) => `<div class="md-duel" style="--n:${i}"><span>${esc(d.label)}</span><span class="md-bar"><i style="width:${(d.share * 100).toFixed(0)}%"></i></span><b>${Math.round(d.share * 100)} %</b></div>`)
    .join("")}`;
}

const CLOSE = `<button type="button" class="btn icon md-close" data-md="close" aria-label="Schließen" title="Schließen"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>`;

function matchdayHtml(): string {
  const m = state.match;
  const hrf = state.hrf;
  if (!m || !hrf) return "";
  const home = m.homeId === hrf.team.teamId;
  const ours = state.league ? app.ourSide() : null;
  const byId = playersById();
  const eleven = (ours?.positions ?? []).filter((p) => byId.has(p.playerId) && GRID[p.role]);
  const side = (name: string, us: boolean, label: string) => `<div class="md-side${us ? " us" : ""}">${crest(name, us)}<div><span>${label}</span><b data-no-i18n>${esc(name)}</b></div></div>`;
  return `${CLOSE}
    <div class="md-vs">${side(m.homeName, home, "Heim")}<strong class="md-mid"><span>${esc(MATCH_TYPE_DE[m.type] ?? "Spiel")}</span><span>${fmtDateTime(m.date)}</span></strong>${side(m.awayName, !home, "Gast")}</div>
    <div class="md-body">
      <div class="md-field">${
        eleven.length
          ? eleven
              .map((pos, i) => {
                const p = byId.get(pos.playerId)!;
                const [row, col] = GRID[pos.role];
                return `<span class="md-p" style="grid-row:${row + 1};grid-column:${col + 1};--n:${i}"><span class="md-img" aria-hidden="true">${avatarHtml(p.id, state.ho?.avatars, shirtNo(p), false)}</span><span data-no-i18n>${esc(p.name.split(" ").slice(-1)[0])}</span></span>`;
              })
              .join("")
          : `<p>Es steht noch keine Elf.</p>`
      }</div>
      <div class="md-duels">${duelsHtml()}
        <div class="md-act"><a class="btn primary" href="#aufstellung" data-md="close">Zur Aufstellung</a><a class="btn" href="#gegner" data-md="close">Gegner-Check</a><button type="button" class="btn" data-md="replay">Nochmal abspielen</button></div>
      </div>
    </div>`;
}

export function openMatchday() {
  const dlg = $<HTMLDialogElement>("#matchday");
  const html = matchdayHtml();
  if (!html) return;
  dlg.innerHTML = `<div class="md-in">${html}</div>`;
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
}

export function initMatchday() {
  const dlg = $<HTMLDialogElement>("#matchday");
  dlg.addEventListener("click", (e) => {
    const act = (e.target as HTMLElement).closest<HTMLElement>("[data-md]")?.dataset.md;
    if (act === "replay") openMatchday();
    // Klick auf den Rand (das Dialogelement selbst) schließt ebenfalls
    else if (act === "close" || e.target === dlg) dlg.close();
  });
}
