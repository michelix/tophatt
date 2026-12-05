// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Seite „Stadion“: Lohnt sich ein Ausbau? Auslastung der Heimspiele aus HO, erwartete Nachfrage mit
// Fanwachstum, empfohlener Bauplan (Amortisation) und die Kontostand-Prognose mit den Baukosten.

import {
  ARENA_RULES,
  CATS,
  FANCLUB_RULE,
  SOLD_OUT_RULE,
  type ArenaSnapshot,
  type Attendance,
  type Cat,
  type PlanResult,
  type Seats,
  analyzeAttendance,
  evaluatePlan,
  fanTrend,
  recommend,
  soldOutGames,
  totalSeats,
  zeroSeats,
} from "../core/arena";
import { checkAffordability, type FinanceSnapshot, type PastWeek } from "../core/finance";
import { type HoArenaData, MATCH_TYPE_DE } from "../core/hodata";
import { loc } from "../core/locale";
import { financeAssumptions } from "./finance-view";

const CAT_DE: Record<Cat, string> = { terraces: "Stehplätze", basic: "Sitzplätze", roof: "Überdacht", vip: "VIP-Logen" };
const CAT_SHORT: Record<Cat, string> = { terraces: "Steh", basic: "Sitz", roof: "Dach", vip: "VIP" };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const int = (x: number) => Math.round(x).toLocaleString(loc());
const pct = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : "±"}${Math.abs(Math.round(x * 100))} %`;
const fmtDay = (d: Date) => d.toLocaleDateString(loc(), { day: "2-digit", month: "2-digit", year: "2-digit" });

interface Inputs {
  /** null = Empfehlung */
  add: Seats | null;
  /** null = Trend */
  growth: number | null;
  seasons: number;
  buildWeeks: number;
}
const DEFAULT_BUILD_WEEKS = 2;
const inputs: Inputs = { add: null, growth: null, seasons: 2, buildWeeks: DEFAULT_BUILD_WEEKS };

interface Ctx {
  arena: ArenaSnapshot;
  att: Attendance;
  trend: number;
  fin: FinanceSnapshot | null;
  finWeeks: PastWeek[];
  key: string;
}
let root: HTMLElement | null = null;
let ctx: Ctx | null = null;

export function renderArena(el: HTMLElement, arena: ArenaSnapshot | null, ho: HoArenaData | null, fin: FinanceSnapshot | null, finWeeks: PastWeek[]) {
  root = el;
  if (!arena) {
    ctx = null;
    el.innerHTML = `<p class="muted">Die geladene HRF-Datei enthält keine Stadiondaten. In HO einmal „Daten herunterladen“ und neu laden.</p>`;
    return;
  }
  const key = `${arena.name}|${totalSeats(arena.seats)}|${arena.fanclub}|${ho?.matches.length ?? 0}`;
  if (ctx?.key !== key) inputs.add = null; // neue Daten: wieder von der Empfehlung ausgehen
  const att = analyzeAttendance(ho, arena);
  const lastFan = ho?.fans.reduce((t, f) => Math.max(t, f.date.getTime()), 0) ?? 0;
  const trend = ho && lastFan ? fanTrend(ho.fans, new Date(lastFan)) : 0;
  ctx = { arena, att, trend, fin, finWeeks, key };
  el.innerHTML = skeleton(ctx);
  wire(el);
  update();
}

const eur = (x: number) => `${(Math.round(x / (ctx?.arena.currencyRate || 1)) || 0).toLocaleString(loc())} €`;
const growth = () => inputs.growth ?? ctx!.trend;

function rec() {
  return recommend(ctx!.arena, ctx!.att, growth(), inputs.seasons);
}

function skeleton(c: Ctx): string {
  const a = c.arena;
  const tile = (k: string, v: string, sub: string) => `<div class="tile fin-tile"><div class="k">${k}</div><div class="v">${v}</div><div class="sub">${sub}</div></div>`;
  const expanding = a.expanding
    ? `<p class="sub">Ausbau läuft bis ${esc(a.expansionDate.slice(0, 10) || "?")}; gerechnet wird mit dem Stand danach.</p>`
    : "";
  const fallback =
    c.att.source === "fallback"
      ? `<p class="sub">Schätzung ohne Auslastungsdaten aus HO – in HO „Daten herunterladen“ und TopHatt neu laden.</p>`
      : "";
  return `
  <div id="arVerdict"></div>
  ${expanding}${fallback}
  <div class="tiles show fin-tiles">
    ${CATS.map((k) => tile(CAT_DE[k], int(a.seats[k]), "")).join("")}
    ${tile("Fanclub", int(a.fanclub), c.trend ? `Trend ${pct(c.trend)} pro Saison` : "kein Trend bekannt")}
  </div>

  <h3>Auslastung</h3>
  ${attendanceHtml(c.att)}

  <h3>Bauplan</h3>
  <div class="fin-plan ar-plan">
    <div class="controls">
      ${CATS.map((k) => `<label>${CAT_DE[k]}<input data-cat="${k}" type="number" step="100" value="0"></label>`).join("")}
      <button type="button" id="arTakeRec">Empfehlung übernehmen</button>
    </div>
    ${c.att.vipFromKey ? `<p class="sub">Noch keine VIP-Logen: TopHatt schätzt die VIP-Nachfrage nach HOs Schlüssel (2,5 % von Fanclub × 20).</p>` : ""}
    <div class="controls" style="margin-top:10px">
      <label>Fanwachstum je Saison (%)<input id="arGrowth" type="number" step="1" value="${Math.round(growth() * 100)}" title="Standard: Trend des Fanclubs"></label>
      <button type="button" id="arTrend">Trend verwenden</button>
      <label>Zeitraum (Saisons)<input id="arSeasons" type="number" min="1" max="6" step="1" value="${inputs.seasons}"></label>
      <label>Bauzeit (Wochen)<input id="arBuild" type="number" min="0" max="16" step="1" value="${inputs.buildWeeks}"></label>
    </div>
    <p class="sub">Bauzeit nach Hattrick-Regel ungeprüft.</p>
    <div id="arResult"></div>
    <div id="arCash"></div>
  </div>

  <details><summary>Wie rechnet TopHatt?</summary>
    <p class="sub">Ticketpreise, Bau- und Unterhaltskosten wie in HO. Aus den letzten Liga-Heimspielen ergibt sich, wie viele Zuschauer je Fanclub-Mitglied pro Kategorie kamen. War eine Kategorie in mindestens der Hälfte der Spiele ausverkauft, liegt die Nachfrage vermutlich darüber; dann nimmt TopHatt HOs Schätzung (Fanclub × 20 nach HOs Schlüssel). Ohne Logen gibt es keine VIP-Verkäufe; dann gilt für VIP ebenfalls HOs Schlüssel. Gezählt werden nur Liga-Heimspiele; Pokal- und Freundschaftsspiele stehen in der Tabelle, bringen aber keinen Ertrag in die Rechnung. Der Zeitraum beginnt, wenn der Ausbau fertig ist.</p>
  </details>`;
}

function attendanceHtml(att: Attendance): string {
  if (!att.matches.length) return `<p class="sub">Keine Heimspiele aus HO bekannt.</p>`;
  const n = att.league.length;
  const summary = CATS.map((k) =>
    k === "vip" && att.vipFromKey
      ? `<span>${CAT_DE[k]}: noch keine <span class="status warning">geschätzt nach HOs Schlüssel</span></span>`
      : `<span>${CAT_DE[k]}: ${att.fullCount[k]} von ${n} ausverkauft${att.estimated[k] && att.source === "ho" ? ` <span class="status warning">geschätzt, Nachfrage über Kapazität</span>` : ""}</span>`,
  )
    .join("<br>");
  const cell = (m: Attendance["matches"][number], k: Cat) =>
    `<td class="num${m.full[k] ? " ar-full" : ""}">${int(m.sold[k])} / ${int(m.capacity[k])}</td>`;
  const rows = att.matches
    .map((m) => `<tr><td>${fmtDay(m.date)}</td><td>${esc(m.opponent)}</td><td>${MATCH_TYPE_DE[m.type] ?? m.type}</td>${CATS.map((k) => cell(m, k)).join("")}</tr>`)
    .join("");
  return `<p>${summary}</p>
    <details><summary>Heimspiele (${att.matches.length})</summary><div class="scroll"><table class="nowrap">
    <thead><tr><th>Datum</th><th>Gegner</th><th>Art</th>${CATS.map((k) => `<th class="num">${CAT_SHORT[k]}</th>`).join("")}</tr></thead>
    <tbody>${rows}</tbody></table></div>
    <p class="sub">Verkauft / Kapazität zum Spielzeitpunkt; fett = ausverkauft.</p></details>`;
}

function readAdd(el: HTMLElement): Seats {
  const add = zeroSeats();
  el.querySelectorAll<HTMLInputElement>("[data-cat]").forEach((i) => {
    const v = Math.round(Number(i.value) / 100) * 100;
    add[i.dataset.cat as Cat] = Number.isFinite(v) ? v : 0;
  });
  return add;
}

function fillAdd(el: HTMLElement, add: Seats) {
  el.querySelectorAll<HTMLInputElement>("[data-cat]").forEach((i) => {
    if (i !== document.activeElement) i.value = String(add[i.dataset.cat as Cat]);
  });
}

function wire(el: HTMLElement) {
  const num = (id: string, d: number) => {
    const v = Number(el.querySelector<HTMLInputElement>(`#${id}`)!.value);
    return Number.isFinite(v) ? v : d;
  };
  el.querySelector(".ar-plan")!.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.cat) inputs.add = readAdd(el);
    if (t.id === "arGrowth") inputs.growth = num("arGrowth", 0) / 100;
    if (t.id === "arSeasons") inputs.seasons = Math.min(6, Math.max(1, Math.round(num("arSeasons", 2))));
    if (t.id === "arBuild") inputs.buildWeeks = Math.min(16, Math.max(0, Math.round(num("arBuild", DEFAULT_BUILD_WEEKS))));
    update();
  });
  el.querySelector("#arTakeRec")!.addEventListener("click", () => {
    inputs.add = null;
    update();
  });
  el.querySelector("#arTrend")!.addEventListener("click", () => {
    inputs.growth = null;
    el.querySelector<HTMLInputElement>("#arGrowth")!.value = String(Math.round(growth() * 100));
    update();
  });
}

const VERDICT = {
  ok: { cls: "good", icon: "✓", word: "Tragbar" },
  knapp: { cls: "warning", icon: "!", word: "Knapp" },
  gefahr: { cls: "critical", icon: "✕", word: "Gefahr" },
} as const;

function planText(add: Seats): string {
  return CATS.filter((k) => add[k] !== 0)
    .map((k) => `${add[k] > 0 ? "+" : "−"}${int(Math.abs(add[k]))} ${CAT_SHORT[k]}`)
    .join(", ");
}

function update() {
  if (!root || !ctx) return;
  const c = ctx;
  const r = rec();
  const add = inputs.add ?? r?.add ?? zeroSeats();
  // auch nach einem Neuzeichnen (Sprache, Auto-Reload) zeigen die Felder, womit gerechnet wird
  fillAdd(root, add);
  const res = evaluatePlan(c.arena, c.att, { add, growthPerSeason: growth(), seasons: inputs.seasons });

  const v = root.querySelector("#arVerdict")!;
  v.innerHTML = r
    ? `<div class="fin-verdict good"><span class="status good"><i>✓</i>Lohnt sich</span>
        <div>Empfohlener Ausbau: <b>${planText(r.add)}</b> · amortisiert in ~${r.result.paybackSeasons!.toLocaleString(loc(), { maximumFractionDigits: 1 })} Saisons · Kosten ${eur(r.result.buildCost)}</div>${fanclubRule(c)}</div>`
    : `<div class="fin-verdict warning"><span class="status warning"><i>!</i>Kein Ausbau</span>
        <div>Ein Ausbau lohnt sich derzeit nicht.</div><div class="sub">${reason(c.att)}</div></div>`;

  root.querySelector("#arResult")!.innerHTML = resultHtml(res);
  root.querySelector("#arCash")!.innerHTML = cashHtml(res);
}

/** Faustregel des Arenasizers (ht-links): erst ab ~800 Fanclub-Mitgliedern, außer mehrfach ausverkauft. */
function fanclubRule(c: Ctx): string {
  if (c.arena.fanclub >= FANCLUB_RULE) return "";
  const n = soldOutGames(c.att);
  const rule = `Faustregel: erst ab etwa ${FANCLUB_RULE} Fanclub-Mitgliedern ausbauen, außer das Stadion ist mehrfach ausverkauft.`;
  const you =
    n >= SOLD_OUT_RULE
      ? `Bei dir war es in ${n} Liga-Heimspielen ausverkauft, der Ausbau ist also gedeckt.`
      : `Dein Fanclub hat erst ${int(c.arena.fanclub)} Mitglieder und das Stadion war nicht mehrfach ausverkauft; lieber noch warten.`;
  return `<div class="sub">${rule}<br>${you}</div>`;
}

function reason(att: Attendance): string {
  const tight = CATS.some((k) => att.fullCount[k] > 0);
  return tight
    ? "Es gab ausverkaufte Spiele, aber Bau und Unterhalt zusätzlicher Plätze verdienen sich im Zeitraum nicht zurück."
    : "Kein Engpass: keine Kategorie war ausverkauft, und das erwartete Fanwachstum füllt keine neuen Plätze.";
}

function resultHtml(r: PlanResult): string {
  const row = (k: string, before: string, after: string) => `<tr><td>${k}</td><td class="num">${before}</td><td class="num">${after}</td></tr>`;
  const changed = CATS.some((k) => r.seatsAfter[k] !== r.seatsBefore[k]);
  if (!changed) return `<p class="sub">Trage Plätze ein, um einen Bauplan zu prüfen.</p>`;
  return `<div class="scroll"><table class="nowrap">
    <thead><tr><th></th><th class="num">Vorher</th><th class="num">Nachher</th></tr></thead>
    <tbody>
      ${row("Plätze gesamt", int(totalSeats(r.seatsBefore)), int(totalSeats(r.seatsAfter)))}
      ${row("Max. Einnahmen je Heimspiel", eur(r.maxIncomeBefore), eur(r.maxIncomeAfter))}
      ${row("Unterhalt je Woche", eur(r.upkeepBefore), eur(r.upkeepAfter))}
    </tbody></table></div>
    <div class="scroll"><table class="nowrap">
    <tbody>
      <tr><td>Baukosten</td><td class="num">${eur(r.buildCost)}</td></tr>
      ${r.extraPerSeason.map((x, i) => `<tr><td>Mehrertrag Saison ${i + 1}</td><td class="num ${x < 0 ? "neg" : "pos"}">${eur(x)}</td></tr>`).join("")}
      <tr><td>Amortisation</td><td class="num">${r.paybackSeasons === null ? "nicht binnen 10 Saisons" : `${r.paybackSeasons.toLocaleString(loc(), { maximumFractionDigits: 1 })} Saisons`}</td></tr>
    </tbody></table></div>`;
}

function cashHtml(r: PlanResult): string {
  const c = ctx!;
  if (!c.fin || r.buildCost === 0) return "";
  const weeks = inputs.seasons * ARENA_RULES.weeksPerSeason;
  const rate = c.arena.currencyRate || 1;
  const { normal, buffer } = financeAssumptions(c.fin, c.finWeeks);
  const weekly = (r.weeklyExtra / rate) * Math.max(0, weeks - inputs.buildWeeks) / weeks;
  const a = checkAffordability(c.fin, { oneTimeCost: r.buildCost / rate, extraWeeklyCost: -weekly }, { normal, buffer, weeks });
  const v = VERDICT[a.verdict];
  return `<div class="fin-verdict ${v.cls}"><span class="status ${v.cls}"><i>${v.icon}</i>${v.word}</span>
    <div>Kontostand mit diesem Bauplan: ${a.text.replace(/^Tragbar: /, "")}</div></div>`;
}
