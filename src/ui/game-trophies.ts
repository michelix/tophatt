// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Spielmodus: Trophäenschrank auf der Startseite.

import { CATS, analyzeAttendance, parseArena } from "../core/arena";
import { type Trophy, trophies, youthPlayers } from "../core/trophies";
import { $, state } from "./app-state";
import { trophySvg } from "./game-art";
import { historyWeeks } from "./history-view";
import { esc } from "./html";
import { isGame } from "./skin";

/** Gegner der Heimspiele, bei denen jede vorhandene Platzart ausverkauft war */
function soldOutGames(): string[] | null {
  const arena = parseArena(state.hrf!.raw);
  if (!arena || !state.ho?.arena) return null;
  return analyzeAttendance(state.ho.arena, arena)
    .matches.filter((m) => m.capacityKnown && CATS.some((k) => m.capacity[k] > 0) && CATS.every((k) => m.capacity[k] === 0 || m.full[k]))
    .map((m) => m.opponent);
}

const text = (t: Trophy) => (t.count === null ? "Dafür fehlen noch Daten." : t.count > 0 && t.detail ? t.detail : t.how);

export function renderTrophies() {
  if (!isGame() || !state.hrf) return;
  const names = new Map<number, string>();
  for (const l of state.ho?.lineupPlayers ?? []) if (l.teamId === state.ho!.teamId) names.set(l.playerId, l.name);
  for (const p of state.hrf.players) names.set(p.id, p.name);
  const list = trophies({ ho: state.ho, names, soldOut: soldOutGames(), weeks: historyWeeks(), homegrown: youthPlayers(state.hrf) });
  const won = list.filter((t) => t.count).length;
  $("#trophies").innerHTML = `<header><h3>Trophäenschrank</h3><span class="g-count">${won} von ${list.length} geholt</span></header>
    <ul>${list
      .map(
        (t) => `<li class="${t.count ? "won" : "open"}" title="${esc(t.how)}"><span class="tr-art">${trophySvg(t.key)}${t.count && t.count > 1 && t.key !== "serie" ? `<b>${t.count}×</b>` : ""}</span><span class="tr-txt"><b>${esc(t.title)}</b><span>${esc(text(t))}</span></span></li>`,
      )
      .join("")}</ul>`;
}
