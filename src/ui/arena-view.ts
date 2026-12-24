// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Seite „Stadion“: Lohnt sich ein Ausbau? Auslastung der Heimspiele aus HO, erwartete Nachfrage mit
// Fanwachstum, empfohlener Bauplan (Amortisation) und die Kontostand-Prognose mit den Baukosten.

import { setBoard } from "./boards";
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
    setBoard("stadion", null);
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
  setBoard("stadion", {
    head: [arena.name ? { text: arena.name, raw: true } : { text: "Dein Stadion" }],
    ticker: [`Plätze gesamt ${int(totalSeats(arena.seats))}`, `${int(arena.fanclub)} Fanclub-Mitglieder`],
    right: rec() ? "Lohnt sich" : "Kein Ausbau",
  });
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
  const expanding = a.expanding
    ? `<p class="sub">Ausbau läuft bis ${esc(a.expansionDate.slice(0, 10) || "?")}; gerechnet wird mit dem Stand danach.</p>`
    : "";
  const fallback =
    c.att.source === "fallback"
      ? `<p class="sub">Schätzung ohne Auslastungsdaten aus HO – in HO „Daten herunterladen“ und TopHatt neu laden.</p>`
      : "";
  const fans = `${int(a.fanclub)} Fanclub-Mitglieder · ${c.trend ? `Trend ${pct(c.trend)} pro Saison` : "kein Trend bekannt"}`;
  return `
  <div class="ar-hero">
    <div class="ar-hero-head">
      <h3>Dein Stadion${a.name ? `: <span data-no-i18n>${esc(a.name)}</span>` : ""}</h3>
      <p class="sub">${fans}</p>
    </div>
    <figure class="ar-map" id="arMap"></figure>
    <div class="ar-stands" id="arStands"></div>
  </div>
  ${expanding}${fallback}
  <div id="arVerdict"></div>

  <h3>Bauplan</h3>
  <div class="fin-plan ar-plan">
    <p class="sub ar-plan-hint">Die Felder starten mit der Empfehlung. Ändere sie, um einen anderen Ausbau durchzurechnen; negative Zahlen bauen Plätze ab.</p>
    <div class="controls">
      ${CATS.map((k) => `<label>${CAT_DE[k]}<input data-cat="${k}" type="number" step="100" value="0"></label>`).join("")}
      <button type="button" class="btn" id="arTakeRec">Empfehlung eintragen</button>
    </div>
    ${c.att.vipFromKey ? `<p class="sub">Noch keine VIP-Logen: TopHatt schätzt die VIP-Nachfrage nach HOs Schlüssel (2,5 % von Fanclub × 20).</p>` : ""}
    <div class="controls" style="margin-top:10px">
      <label>Fanwachstum je Saison (%)<input id="arGrowth" type="number" step="1" value="${Math.round(growth() * 100)}" title="Standard: Trend des Fanclubs"></label>
      <button type="button" class="btn" id="arTrend">Trend verwenden</button>
      <label>Zeitraum (Saisons)<input id="arSeasons" type="number" min="1" max="6" step="1" value="${inputs.seasons}"></label>
      <label>Bauzeit (Wochen)<input id="arBuild" type="number" min="0" max="16" step="1" value="${inputs.buildWeeks}"></label>
    </div>
    <p class="sub">Bauzeit nach Hattrick-Regel ungeprüft.</p>
    <div id="arResult"></div>
    <div id="arCash"></div>
  </div>

  ${attendanceHtml(c.att)}

  <details><summary>Wie rechnet TopHatt?</summary>
    <p class="sub">Ticketpreise, Bau- und Unterhaltskosten wie in HO. Aus den letzten Liga-Heimspielen ergibt sich, wie viele Zuschauer je Fanclub-Mitglied pro Kategorie kamen. War eine Kategorie in mindestens der Hälfte der Spiele ausverkauft, liegt die Nachfrage vermutlich darüber; dann nimmt TopHatt HOs Schätzung (Fanclub × 20 nach HOs Schlüssel). Ohne Logen gibt es keine VIP-Verkäufe; dann gilt für VIP ebenfalls HOs Schlüssel. Gezählt werden nur Liga-Heimspiele; Pokal- und Freundschaftsspiele stehen in der Tabelle, bringen aber keinen Ertrag in die Rechnung. Der Zeitraum beginnt, wenn der Ausbau fertig ist.</p>
  </details>`;
}

/** Lage der Tribünen im Stadionplan: jede Kategorie eine Seite, Fläche ∝ Plätze. */
const SIDE: Record<Cat, "n" | "s" | "w" | "e"> = { basic: "n", roof: "s", terraces: "w", vip: "e" };
const MAP = { cx: 310, cy: 190, pw: 220, ph: 130, depth: 88 };

/** Stadion von oben: Spielfeld in der Mitte, je Kategorie eine Tribüne; gold schraffiert = geplanter Ausbau. */
function stadiumSvg(before: Seats, after: Seats): string {
  const { cx, cy, pw, ph } = MAP;
  const x0 = cx - pw / 2, x1 = cx + pw / 2, y0 = cy - ph / 2, y1 = cy + ph / 2;
  const len = (k: Cat) => (SIDE[k] === "n" || SIDE[k] === "s" ? pw : ph);
  const need = Math.max(...CATS.map((k) => Math.max(before[k], after[k]) / len(k)), 1);
  const scale = MAP.depth / need;
  const depth = (k: Cat, n: number) => (n > 0 ? Math.max(3, (n / len(k)) * scale) : 0);
  const gap = 6;
  /** Rechteck einer Tribüne von Tiefe d0 bis d1 (vom Spielfeld aus gemessen). */
  const band = (k: Cat, d0: number, d1: number) => {
    const L = len(k);
    switch (SIDE[k]) {
      case "n": return { x: x0, y: y0 - gap - d1, w: L, h: d1 - d0 };
      case "s": return { x: x0, y: y1 + gap + d0, w: L, h: d1 - d0 };
      case "w": return { x: x0 - gap - d1, y: y0, w: d1 - d0, h: L };
      case "e": return { x: x1 + gap + d0, y: y0, w: d1 - d0, h: L };
    }
  };
  const rect = (r: { x: number; y: number; w: number; h: number }, cls: string) =>
    r.w > 0 && r.h > 0 ? `<rect class="${cls}" x="${r.x.toFixed(1)}" y="${r.y.toFixed(1)}" width="${r.w.toFixed(1)}" height="${r.h.toFixed(1)}" rx="2"/>` : "";
  const stands = CATS.map((k) => {
    const b = depth(k, before[k]);
    const a = depth(k, after[k]);
    const parts: string[] = [];
    if (!b && !a) parts.push(rect(band(k, 0, 10), "ar-empty"));
    parts.push(rect(band(k, 0, Math.min(a, b)), "ar-stand"));
    if (a > b) parts.push(rect(band(k, b, a), "ar-new"));
    if (b > a) parts.push(rect(band(k, a, b), "ar-gone"));
    return parts.join("");
  }).join("");
  const outer = (k: Cat) => Math.max(depth(k, before[k]), depth(k, after[k]), before[k] || after[k] ? 0 : 10) + gap + 10;
  const label = (k: Cat) => {
    const diff = after[k] - before[k];
    const plan = diff ? ` <tspan class="ar-plus">${diff > 0 ? "+" : "−"}${int(Math.abs(diff))}</tspan>` : "";
    const text = `<tspan class="ar-cat">${CAT_DE[k]}</tspan> <tspan class="ar-num">${int(before[k])}</tspan>${plan}`;
    switch (SIDE[k]) {
      case "n": return `<text x="${cx}" y="${y0 - outer(k)}" text-anchor="middle">${text}</text>`;
      case "s": return `<text x="${cx}" y="${y1 + outer(k) + 8}" text-anchor="middle">${text}</text>`;
      case "w": return `<text x="${x0 - outer(k)}" y="${cy}" text-anchor="end" dominant-baseline="middle">${text}</text>`;
      case "e": return `<text x="${x1 + outer(k)}" y="${cy}" text-anchor="start" dominant-baseline="middle">${text}</text>`;
    }
  };
  const stripes = Array.from({ length: 8 }, (_, i) =>
    `<rect x="${(x0 + (i * pw) / 8).toFixed(1)}" y="${y0}" width="${(pw / 8).toFixed(1)}" height="${ph}" fill="var(${i % 2 ? "--grass-a" : "--grass-b"})"/>`).join("");
  const box = (left: boolean) => {
    const bw = 30, bh = 70, x = left ? x0 : x1 - bw;
    return `<rect x="${x}" y="${cy - bh / 2}" width="${bw}" height="${bh}"/>`;
  };
  // Ausschnitt eng um Tribünen und Beschriftungen, damit kleine Stadien nicht in Leerraum schwimmen
  const reach = (side: "n" | "s" | "w" | "e") => {
    const k = CATS.find((c) => SIDE[c] === side)!;
    return outer(k);
  };
  const vx = x0 - reach("w") - 130, vy = y0 - reach("n") - 22;
  const vw = x1 + reach("e") + 130 - vx, vh = y1 + reach("s") + 16 - vy;
  const tb = totalSeats(before), ta = totalSeats(after);
  const total = `<text class="ar-total" x="${cx}" y="${ta !== tb ? cy - 4 : cy + 6}" text-anchor="middle">${int(tb)}</text>
    <text class="ar-total-sub" x="${cx}" y="${ta !== tb ? cy + 16 : cy + 26}" text-anchor="middle">Plätze gesamt</text>
    ${ta !== tb ? `<text class="ar-total-new" x="${cx}" y="${cy + 36}" text-anchor="middle">nach Ausbau ${int(ta)}</text>` : ""}`;
  return `<svg viewBox="${vx.toFixed(0)} ${vy.toFixed(0)} ${vw.toFixed(0)} ${vh.toFixed(0)}" role="img" aria-label="Stadionplan">
    <defs><pattern id="arHatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" class="ar-hatch-bg"/><line x1="0" y1="0" x2="0" y2="6" class="ar-hatch"/></pattern>
    <pattern id="arGone" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" class="ar-gone-line"/></pattern></defs>
    <g class="ar-pitch">${stripes}
      <g class="ar-lines"><rect x="${x0 + 0.5}" y="${y0 + 0.5}" width="${pw - 1}" height="${ph - 1}"/><line x1="${cx}" y1="${y0}" x2="${cx}" y2="${y1}"/><circle cx="${cx}" cy="${cy}" r="18"/>${box(true)}${box(false)}</g>
      <rect class="ar-total-bg" x="${cx - 62}" y="${cy - 28}" width="124" height="${ta !== tb ? 72 : 62}" rx="8"/>
      ${total}
    </g>
    ${stands}
    ${CATS.map(label).join("")}
  </svg>
  <figcaption class="sub">Von oben gesehen, die Fläche jeder Tribüne entspricht ihrer Platzzahl. Gold schraffiert ist der Ausbau aus dem Bauplan.</figcaption>`;
}

/** Tabelle neben dem Plan: jetzt, Bauplan, nachher und wie oft ausverkauft. */
function standsHtml(att: Attendance, before: Seats, after: Seats): string {
  const n = att.league.length;
  const sold = (k: Cat) => {
    if (k === "vip" && att.vipFromKey) return `<span class="status warning">noch keine, geschätzt nach HOs Schlüssel</span>`;
    if (!n) return `<span class="muted">–</span>`;
    const f = att.fullCount[k];
    const bar = `<span class="ar-meter" aria-hidden="true"><i style="width:${Math.round((f / n) * 100)}%"></i></span>`;
    const est = att.estimated[k] && att.source === "ho" ? ` <span class="status warning">Nachfrage über Kapazität</span>` : "";
    return `${bar}${f} von ${n}${est}`;
  };
  const diff = (k: Cat) => {
    const d = after[k] - before[k];
    return d ? `<span class="ar-plus">${d > 0 ? "+" : "−"}${int(Math.abs(d))}</span>` : `<span class="muted">–</span>`;
  };
  const tb = totalSeats(before), ta = totalSeats(after);
  return `<table class="ar-table">
    <thead><tr><th></th><th class="num">Jetzt</th><th class="num">Bauplan</th><th>Ausverkauft${n ? ` <span class="muted">(Liga)</span>` : ""}</th></tr></thead>
    <tbody>${CATS.map((k) => `<tr><th scope="row">${CAT_DE[k]}</th><td class="num">${int(before[k])}</td><td class="num">${diff(k)}</td><td class="ar-sold">${sold(k)}</td></tr>`).join("")}</tbody>
    <tfoot><tr><th scope="row">Gesamt</th><td class="num">${int(tb)}</td><td class="num">${ta !== tb ? `<span class="ar-plus">${ta > tb ? "+" : "−"}${int(Math.abs(ta - tb))}</span>` : `<span class="muted">–</span>`}</td><td></td></tr></tfoot>
  </table>`;
}

function attendanceHtml(att: Attendance): string {
  if (!att.matches.length) return `<p class="sub">Keine Heimspiele aus HO bekannt.</p>`;
  const cell = (m: Attendance["matches"][number], k: Cat) =>
    `<td class="num${m.full[k] ? " ar-full" : ""}">${int(m.sold[k])} / ${int(m.capacity[k])}</td>`;
  const rows = att.matches
    .map((m) => `<tr><td>${fmtDay(m.date)}</td><td>${esc(m.opponent)}</td><td>${MATCH_TYPE_DE[m.type] ?? m.type}</td>${CATS.map((k) => cell(m, k)).join("")}</tr>`)
    .join("");
  return `<details><summary>Alle Heimspiele (${att.matches.length})</summary><div class="scroll"><table class="nowrap">
    <thead><tr><th>Datum</th><th>Gegner</th><th>Art</th>${CATS.map((k) => `<th class="num">${CAT_SHORT[k]}</th>`).join("")}</tr></thead>
    <tbody>${rows}</tbody></table></div>
    <p class="sub">Verkauft / Kapazität zum Spielzeitpunkt; rot = ausverkauft.</p></details>`;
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
  root.querySelector("#arMap")!.innerHTML = stadiumSvg(res.seatsBefore, res.seatsAfter);
  root.querySelector("#arStands")!.innerHTML = standsHtml(c.att, res.seatsBefore, res.seatsAfter);
  const btn = root.querySelector<HTMLButtonElement>("#arTakeRec")!;
  btn.disabled = inputs.add === null;
  btn.title = inputs.add === null ? "Die Felder zeigen bereits die Empfehlung" : "Felder wieder auf den empfohlenen Ausbau setzen";

  const v = root.querySelector("#arVerdict")!;
  // Ein Ausbau, der sich rechnet, das Konto aber ins Minus treibt, ist keine Empfehlung für jetzt.
  const money = r ? afford(r.result) : null;
  const later = money?.verdict === "gefahr";
  const head = later
    ? `<div class="fin-verdict warning"><span class="status warning"><i>!</i>Lohnt sich, aber erst später</span>`
    : `<div class="fin-verdict good"><span class="status good"><i>✓</i>Lohnt sich</span>`;
  const moneyNote = later
    ? `<div class="sub">Die Baukosten bringen dein Konto ins Minus. Erst bauen, wenn genug Geld da ist.${money!.affordableInWeeks ? ` <span>Mit normalen Wochen ist das in etwa ${money!.affordableInWeeks} Wochen so weit.</span>` : ""}</div>`
    : money?.verdict === "knapp"
      ? `<div class="sub">Das Geld wird dabei knapp, siehe Kontostand unten.</div>`
      : "";
  v.innerHTML = r
    ? `${head}
        <div>Empfohlener Ausbau: <b>${planText(r.add)}</b> · amortisiert in ~${r.result.paybackSeasons!.toLocaleString(loc(), { maximumFractionDigits: 1 })} Saisons · Kosten ${eur(r.result.buildCost)}</div>${moneyNote}${fanclubRule(c)}</div>`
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
  const payback = r.paybackSeasons === null ? "nicht binnen 10 Saisons" : `${r.paybackSeasons.toLocaleString(loc(), { maximumFractionDigits: 1 })} Saisons`;
  return `<div class="ar-result">
    <div class="scroll"><table class="nowrap">
    <thead><tr><th></th><th class="num">Vorher</th><th class="num">Nachher</th></tr></thead>
    <tbody>
      ${row("Plätze gesamt", int(totalSeats(r.seatsBefore)), int(totalSeats(r.seatsAfter)))}
      ${row("Max. Einnahmen je Heimspiel", eur(r.maxIncomeBefore), eur(r.maxIncomeAfter))}
      ${row("Unterhalt je Woche", eur(r.upkeepBefore), eur(r.upkeepAfter))}
    </tbody></table></div>
    <div class="scroll"><table class="nowrap">
    <thead><tr><th>Rechnung</th><th class="num"></th></tr></thead>
    <tbody>
      <tr><td>Baukosten</td><td class="num">${eur(r.buildCost)}</td></tr>
      ${r.extraPerSeason.map((x, i) => `<tr><td>Mehrertrag Saison ${i + 1}</td><td class="num ${x < 0 ? "neg" : "pos"}">${eur(x)}</td></tr>`).join("")}
      <tr class="ar-payback"><td>Amortisation</td><td class="num">${payback}</td></tr>
    </tbody></table></div>
  </div>`;
}

/** Kontostand-Prüfung eines Bauplans gegen die Finanzen; null ohne Finanzdaten oder ohne Baukosten */
function afford(r: PlanResult) {
  const c = ctx!;
  if (!c.fin || r.buildCost === 0) return null;
  const weeks = inputs.seasons * ARENA_RULES.weeksPerSeason;
  const rate = c.arena.currencyRate || 1;
  const { normal, buffer } = financeAssumptions(c.fin, c.finWeeks);
  const weekly = (r.weeklyExtra / rate) * Math.max(0, weeks - inputs.buildWeeks) / weeks;
  return checkAffordability(c.fin, { oneTimeCost: r.buildCost / rate, extraWeeklyCost: -weekly }, { normal, buffer, weeks });
}

function cashHtml(r: PlanResult): string {
  const a = afford(r);
  if (!a) return "";
  const v = VERDICT[a.verdict];
  return `<div class="fin-verdict ${v.cls}"><span class="status ${v.cls}"><i>${v.icon}</i>${v.word}</span>
    <div>Kontostand mit diesem Bauplan: ${a.text.replace(/^Tragbar: /, "")}</div></div>`;
}
