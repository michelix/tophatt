// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Spielerkarte, Abschnitt „Spiele und Tore“: Torstatistik aus der HRF und die letzten Spiele aus HOs Spielberichten.

import type { HoData } from "../core/hodata";
import { MATCH_TYPE_DE } from "../core/hodata";
import { type MatchLogEntry, playerMatchLog, summarizeMatchLog } from "../core/matchlog";
import type { Player } from "../core/model";
import { loc } from "../core/locale";
import { positionShort } from "../core/training";
import { deNum } from "./app-state";
import { esc } from "./html";

const day = (d: Date) => d.toLocaleDateString(loc(), { day: "2-digit", month: "2-digit" });
const mins = (list: number[]) => list.map((m) => `${m}′`).join(", ");
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function statTiles(p: Player): string {
  const g = p.goals;
  if (!g) return "";
  const season = g.league + g.cup + g.friendly;
  return `<div class="pc-stats">
    <div class="pc-stat"><b>${season}</b><span>${season === 1 ? "Tor diese Saison" : "Tore diese Saison"}</span><small>Liga ${g.league} · Pokal ${g.cup} · Freundschaft ${g.friendly}</small></div>
    <div class="pc-stat"><b>${g.matchesTeam}</b><span>${g.matchesTeam === 1 ? "Spiel für den Verein" : "Spiele für den Verein"}</span><small>${plural(g.team, "Tor", "Tore")}</small></div>
    <div class="pc-stat"><b>${g.career}</b><span>${g.career === 1 ? "Tor in der Karriere" : "Tore in der Karriere"}</span><small>${g.hattricks ? plural(g.hattricks, "Hattrick", "Hattricks") : "kein Hattrick"}</small></div>
  </div>`;
}

function gameRow(e: MatchLogEntry): string {
  const res = e.goalsFor < 0 || e.goalsAgainst < 0 ? "" : e.goalsFor > e.goalsAgainst ? "w" : e.goalsFor < e.goalsAgainst ? "l" : "d";
  const resTitle = res === "w" ? "Sieg" : res === "l" ? "Niederlage" : res === "d" ? "Unentschieden" : "";
  const facts: string[] = [];
  const pos = positionShort(e.position);
  facts.push(`<span>${esc(pos || "–")}</span>`);
  if (e.subIn !== null) facts.push(`<span title="eingewechselt">↑ ${e.subIn}′</span>`);
  if (e.subOut !== null) facts.push(`<span title="ausgewechselt">↓ ${e.subOut}′</span>`);
  facts.push(`<span>${e.minutes} Min.</span>`);
  const ev: string[] = [];
  if (e.goals.length) ev.push(`<span class="pg-ev good" title="${e.goals.length === 1 ? "Tor" : "Tore"}">⚽ ${mins(e.goals)}</span>`);
  if (e.assists.length) ev.push(`<span class="pg-ev good">Vorlage ${mins(e.assists)}</span>`);
  if (e.keeper && e.saves) ev.push(`<span class="pg-ev">${plural(e.saves, "Schuss gehalten", "Schüsse gehalten")}</span>`);
  else if (e.saves) ev.push(`<span class="pg-ev">${plural(e.saves, "Chance verhindert", "Chancen verhindert")}</span>`);
  if (e.keeper && e.conceded) ev.push(`<span class="pg-ev">${plural(e.conceded, "Gegentor", "Gegentore")}</span>`);
  if (e.missed) ev.push(`<span class="pg-ev">${plural(e.missed, "Chance vergeben", "Chancen vergeben")}</span>`);
  if (e.yellow) ev.push(`<span class="pg-ev warn" title="Gelbe Karte">${e.yellow > 1 ? `${e.yellow}× ` : ""}🟨</span>`);
  if (e.red) ev.push(`<span class="pg-ev bad" title="Rote Karte">🟥</span>`);
  if (e.injury !== null) ev.push(`<span class="pg-ev bad">verletzt ${e.injury}′</span>`);
  if (e.best) ev.push(`<span class="pg-ev good">Bester Spieler</span>`);
  if (e.worst) ev.push(`<span class="pg-ev">Schwächster Spieler</span>`);
  const stars = e.rating === null ? `<span class="pg-stars none">–</span>` : `<span class="pg-stars" title="${esc(`${deNum(e.rating)} Sterne${e.ratingEnd !== null && e.ratingEnd !== e.rating ? `, am Ende ${deNum(e.ratingEnd)}` : ""}`)}"><b>${deNum(e.rating)}</b> ★</span>`;
  const where = [e.home ? "Heim" : "Auswärts", MATCH_TYPE_DE[e.matchType] ?? "Spiel", e.date ? day(e.date) : ""].filter(Boolean).join(" · ");
  return `<li class="pg">
      <span class="pg-res ${res}" title="${resTitle}">${e.goalsFor >= 0 ? `${e.goalsFor}:${e.goalsAgainst}` : "–"}</span>
      <div class="pg-main"><div class="pg-l1"><b>${esc(e.opponent || "Gegner unbekannt")}</b><span class="sub">${where}</span></div>
        <div class="pg-l2">${facts.join("")}${ev.join("")}</div></div>
      ${stars}
    </li>`;
}

function hrfLast(p: Player): string {
  return p.lastMatchDate && (p.lastMatchMinutes ?? 0) > 0
    ? `${day(new Date(p.lastMatchDate.replace(" ", "T")))} · ${esc(positionShort(p.lastMatchPosition) || "–")} · ${p.lastMatchMinutes} Minuten${p.lastMatchRating ? ` · ${deNum(p.lastMatchRating)} Sterne` : ""}`
    : "kein Spiel bekannt";
}

/** Abschnitt „Spiele und Tore“ der Spielerkarte */
export function matchLogSection(p: Player, ho: HoData | null): string {
  const log = playerMatchLog(ho, p.id, 5);
  let games: string;
  if (log === null) {
    const why = ho
      ? "Tore, Vorlagen und Paraden je Spiel liefert der neue TopHatt-Sync: einmal neu synchronisieren."
      : "Tore, Vorlagen und Paraden je Spiel zeigt TopHatt mit den HO-Daten (TopHatt-Sync).";
    games = `<p class="sub">Letztes Spiel: ${hrfLast(p)}</p><p class="sub pc-note">${why}</p>`;
  } else if (!log.length) {
    games = `<p class="sub">In HOs Spielberichten noch kein Einsatz. Letztes Spiel laut Hattrick: ${hrfLast(p)}</p>`;
  } else {
    const s = summarizeMatchLog(log);
    const sum = [
      s.avgRating !== null ? `Ø ${deNum(s.avgRating)} Sterne` : "",
      s.goals || !s.keeperGames ? plural(s.goals, "Tor", "Tore") : "",
      s.assists ? plural(s.assists, "Vorlage", "Vorlagen") : "",
      s.keeperGames ? plural(s.saves, "Schuss gehalten", "Schüsse gehalten") : "",
      s.keeperGames ? plural(s.conceded, "Gegentor", "Gegentore") : "",
      s.best ? `${s.best}× Bester Spieler` : "",
    ].filter(Boolean);
    games = `<div class="pg-head"><span>${log.length === 1 ? "Letztes Spiel" : `Letzte ${log.length} Spiele`}</span><span class="sub">${sum.map((x) => `<span>${x}</span>`).join(" · ")}</span></div>
      <ol class="pg-list">${log.map(gameRow).join("")}</ol>
      <p class="sub pc-note">Vorlagen nennt Hattrick nur bei manchen Toren (Ecke, Flanke, Pass nach Sololauf).</p>`;
  }
  return `<h3>Spiele und Tore</h3>${statTiles(p)}${games}`;
}
