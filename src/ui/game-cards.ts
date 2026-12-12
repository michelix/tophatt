// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Spielmodus: der Kader als Sammelkarten. Neue und verbesserte Spieler liegen verdeckt, bis man die Seite ansieht.

import { type CardChange, type SquadCard, cardChanges, parseSeen, seenFrom, squadCards } from "../core/cards";
import { DEV_SKILL_DE } from "../core/development";
import type { Hrf } from "../core/model";
import { GROUP_DE, GROUP_SHORT, GROUP_SKILLS, availability } from "../core/squad";
import { $, deNum, playersById, state } from "./app-state";
import { avatarHtml } from "./avatar";
import { SKILL_SHORT } from "./groups-view";
import { esc } from "./html";
import { SPECIALTY_DE } from "./labels";
import { shirtNo } from "./lineup-inspect";
import { isGame, motionOff } from "./skin";
import { readJson, writeJson } from "./storage";

const SEEN_KEY = "tophatt.gameCards";
const TIER_DE = { gold: "Gold", silver: "Silber", bronze: "Bronze" } as const;

let changes = new Map<number, CardChange>();
let loadedFor: Hrf | null = null;
/** noch verdeckt */
let pending = false;

/** Änderungen seit dem letzten Ansehen einlesen, einmal je geladener Datei */
function sync() {
  const hrf = state.hrf;
  if (!hrf || hrf === loadedFor) return;
  loadedFor = hrf;
  const seen = parseSeen(readJson<unknown>(SEEN_KEY, null));
  changes = cardChanges(seen, hrf.team.teamId, hrf.players);
  pending = changes.size > 0;
  // erster Besuch oder anderer Verein: nur den Stand merken
  if (!seen || seen.team !== hrf.team.teamId || !pending) writeJson(SEEN_KEY, seenFrom(hrf.team.teamId, hrf.players));
}

/** Zahl der verdeckten Karten für das Schild an der Kabine */
export function hiddenCards(): number {
  sync();
  return pending ? changes.size : 0;
}

function badge(c: CardChange | undefined): string {
  if (!c) return "";
  if (c.isNew) return `<span class="sc-up">Neu im Kader</span>`;
  return c.ups.map((u) => `<span class="sc-up"><span>${esc(DEV_SKILL_DE[u.skill])}</span> ${u.from} ➜ ${u.to}</span>`).join("");
}

function cardHtml(c: SquadCard, hidden: boolean, nth: number): string {
  const p = playersById().get(c.player.id) ?? c.player;
  const av = availability(p);
  const specialty = SPECIALTY_DE[p.specialty] ?? "";
  const skills = GROUP_SKILLS[c.group].slice(0, 3);
  return `<button type="button" class="sc sc-${c.tier}${hidden ? " down" : ""}${changes.has(p.id) ? " changed" : ""}" data-detail="${p.id}" style="--n:${nth};--ups:${changes.get(p.id)?.ups.length || 1}" title="${esc(`${GROUP_DE[c.group]}: ${Math.round(c.share * 100)} % des Kaderbesten`)}">
    <span class="sc-in"><span class="sc-face">
      <span class="sc-val"><b>${deNum(c.value)}</b><span>${GROUP_SHORT[c.group]}</span></span>
      <span class="sc-tier">${TIER_DE[c.tier]}</span>
      <span class="sc-img" aria-hidden="true">${avatarHtml(p.id, state.ho?.avatars, shirtNo(p), false)}</span>
      ${badge(changes.get(p.id))}
      <span class="sc-name" data-no-i18n>${esc(p.name)}</span>
      <span class="sc-spec">${av.status !== "fit" ? `<i class="sc-out">${esc(av.label)}</i>` : specialty ? esc(specialty) : "ohne Spezialität"}</span>
      <span class="sc-skills">${skills.map((k) => `<span title="${esc(DEV_SKILL_DE[k])}">${SKILL_SHORT[k]} <b>${p[k]}</b></span>`).join("")}</span>
    </span><span class="sc-back" aria-hidden="true"><svg viewBox="0 0 32 32"><path d="M9 4h14v18H9z"/><path d="M9 17h14v3H9z" class="band"/><ellipse cx="16" cy="24" rx="14" ry="4"/></svg></span></span></button>`;
}

/** zuletzt gezeichneter Inhalt; gleicher Inhalt wird nicht neu gesetzt, sonst bräche das Umdrehen ab */
let lastKey = "";

/** Karten zeichnen, sobald die Kader-Seite im Spielmodus offen ist; verdeckte Karten drehen sich dann um */
export function renderCards() {
  const out = $("#cards");
  const hrf = state.hrf;
  if (!isGame() || !hrf || !out.classList.contains("show")) return;
  sync();
  const down = pending && !motionOff();
  const cards = squadCards(hrf.players);
  const count = (t: SquadCard["tier"]) => cards.filter((c) => c.tier === t).length;
  let nth = 0;
  const html = `<header><h2>Sammelkarten</h2><span class="sc-sum"><i class="t-gold"></i>${count("gold")} Gold <i class="t-silver"></i>${count("silver")} Silber <i class="t-bronze"></i>${count("bronze")} Bronze</span></header>
    <p class="sub">Die Zahl ist die Positionsstärke. Gold gibt es ab 95 % des Besten im selben Mannschaftsteil deines Kaders, Silber ab 70 %.</p>
    <div class="sc-grid">${cards.map((c) => cardHtml(c, down && changes.has(c.player.id), changes.has(c.player.id) ? nth++ : 0)).join("")}</div>`;
  const key = html.replaceAll(" down", "");
  if (key !== lastKey) {
    out.innerHTML = html;
    lastKey = key;
  }
  if (!pending) return;
  pending = false;
  writeJson(SEEN_KEY, seenFrom(hrf.team.teamId, hrf.players));
  // kurz die Rückseiten zeigen, dann nacheinander umdrehen (Verzögerung je Karte im CSS über --n)
  setTimeout(() => out.querySelectorAll(".sc.down").forEach((el) => el.classList.remove("down")), 350);
}
