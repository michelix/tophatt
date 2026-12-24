// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Gegner-Check: Anzeigetafel mit dem Gegner, Spielsimulation (LED-Säulen, abgespielte Beispielspiele, häufigste
// Ergebnisse), Duelle je Seite und Verteilungen. Gerechnet wird in core/simulation.ts mit HOs Spielmodell.

import { type HoMatch, MATCH_TYPE_DE, WEATHER_DE, roundOf, standings } from "../core/hodata";
import { type FieldPosition, type MatchSettings, Tactic } from "../core/model";
import { type MatchPlan, MODELLED_TACTICS, type Side, evaluateSettings } from "../core/matchplan";
import { type OpponentProfile, TACTIC_DE, duels, oddsVerdict } from "../core/opponent";
import { RATING_SECTORS, type RatingSector, type SectorRatings } from "../core/rating";
import { type Odds, type SampleAttack, type Simulation, simulate } from "../core/simulation";
import { TACTIC_NAME } from "../core/tactics";
import { SECTOR_DE } from "../core/weakness";
import { hatStatsOf } from "../core/optimizer";
import { fixed, loc } from "../core/locale";
import { $, fmtDate, fmtDateTime, playersById, state, teamState } from "./app-state";
import { esc, ratingHtml } from "./html";
import { currentLang, t } from "./i18n";
import { LED_AMBER, LED_CYAN, LED_THEM, LED_US, LED_WHITE, Led, type LedPart } from "./led";
import { motionOff } from "./skin";
import { readJson, writeJson } from "./storage";

const GAMES = 10_000;
/** Spielminuten je Sekunde beim Abspielen */
const SPEED = 3.6;
const RUN_MS = 2600;
const MANAGERS_KEY = "tophatt.managers";
/** Taktikstärke des Gegners ist selten bekannt; derselbe Wert wie in der Spielvorhersage */
const THEIR_LEVEL = 8;

export interface OpponentContext {
  match: HoMatch;
  name: string;
  profile: OpponentProfile;
  us: { formation: string; source: string; positions: FieldPosition[] };
  plan: MatchPlan | null;
  /** Auswahl „Unsere Seite“ */
  basisOptions: string;
}

const pct = (x: number) => `${Math.round(x * 100)} %`;
/** kleine Anteile nicht auf 0 runden */
const pct1 = (x: number) => (x > 0 && x < 0.095 ? `${fixed(x * 100, 1)} %` : pct(x));
const goals = (n: number) => (n >= 4 ? "4+" : String(n));
/** Buchstaben für Sieg, Unentschieden, Niederlage je Sprache */
const FORM_LETTERS = { de: "SUN", en: "WDL", es: "VED", it: "VPS", pl: "ZRP" };
type Who = "us" | "them" | "draw";
const winner = (us: number, them: number): Who => (us > them ? "us" : us < them ? "them" : "draw");

// --- Einstellungen der Simulation ------------------------------------------------------

type Deltas = Partial<Record<RatingSector, number>>;
const sim = { matchId: 0, ours: "set", theirs: "auto", seed: 7, us: {} as Deltas, them: {} as Deltas, tuneOpen: false, managerEdit: false };
let ctx: OpponentContext | null = null;
let result: Simulation | null = null;
let resultKey = "";
let shellKey = "";
let sides: { us: Side; them: Side } | null = null;

const shifted = (r: SectorRatings, d: Deltas): SectorRatings => {
  const out = { ...r };
  for (const k of RATING_SECTORS) out[k] = Math.max(1, r[k] + (d[k] ?? 0));
  return out;
};

function buildSides(c: OpponentContext): { us: Side; them: Side } {
  const best = c.plan?.best.settings;
  const settings = sim.ours === "best" && best ? best : sim.ours === "set" ? state.settings : { ...state.settings, tactic: Number(sim.ours) as MatchSettings["tactic"] };
  const o = evaluateSettings(c.us.positions, playersById(), settings, teamState(), { ratings: c.profile.average, tactic: Tactic.normal, level: null });
  return {
    us: { ratings: shifted(o.ratings, sim.us), tactic: settings.tactic, level: o.level },
    them: { ratings: shifted(c.profile.average, sim.them), tactic: sim.theirs === "auto" ? c.profile.tactic : Number(sim.theirs), level: THEIR_LEVEL },
  };
}

// --- Bausteine -------------------------------------------------------------------------

const homeFirst = <T,>(us: T, them: T): [T, T] => (isHome() ? [us, them] : [them, us]);
const isHome = () => ctx!.match.homeId === state.hrf!.team.teamId;
const ourName = () => state.hrf!.team.teamName;
const bar = (cls: string, v: number, extra = "") => `<div class="${cls}"${extra}><i></i><em style="--v:${v}%"></em></div>`;
/** Anteil auf ganze Leuchtsegmente runden; was vorkommt, bekommt mindestens eins */
const lit = (share: number, segments: number) => (share <= 0 ? 0 : (Math.max(1, Math.round(share * segments)) / segments) * 100);

function boardHtml(c: OpponentContext): string {
  const { match: m, profile: P } = c;
  const teamId = P.teamId;
  const row = state.ho ? standings(state.ho).find((x) => x.teamId === teamId) : undefined;
  const mine = state.ho ? standings(state.ho).find((x) => x.teamId === state.hrf!.team.teamId) : undefined;
  const manager = readJson<Record<string, string>>(MANAGERS_KEY, {})[teamId] ?? "";
  const club = `https://www.hattrick.org/goto.ashx?path=/Club/?TeamID=${teamId}`;
  const form = P.matches
    .map((x) => {
      const w = winner(x.goalsFor, x.goalsAgainst);
      const [cls, k, word] = w === "us" ? (["w", 0, "Sieg"] as const) : w === "draw" ? (["d", 1, "Remis"] as const) : (["l", 2, "Niederlage"] as const);
      return `<i class="${cls}" title="${esc(`${word} · ${x.goalsFor}:${x.goalsAgainst}`)}"><span data-no-i18n>${FORM_LETTERS[currentLang()][k]}</span></i>`;
    })
    .reverse()
    .join("");
  const place = isHome() ? "Heimspiel" : m.derby ? "Auswärts-Derby" : "Auswärtsspiel";
  return `
    <div class="op-board">
      <div id="opName" role="heading" aria-level="3" aria-label="${esc(c.name)}" data-no-i18n></div>
      <div id="opTicker" aria-hidden="true"></div>
    </div>
    <dl class="op-who">
      <div><dt>Begegnung</dt><dd><span class="${isHome() ? "us" : "them"}"><i class="op-key"></i></span><span data-no-i18n>${esc(m.homeName)}</span> – <span class="${isHome() ? "them" : "us"}"><i class="op-key"></i></span><span data-no-i18n>${esc(m.awayName)}</span><small>${esc(MATCH_TYPE_DE[m.type] ?? "Spiel")} · ${place}</small></dd></div>
      <div><dt>Termin</dt><dd>${fmtDateTime(m.date)}${m.weatherForecast >= 0 ? `<small>Wetter-Prognose: ${WEATHER_DE[m.weatherForecast] ?? "?"}</small>` : ""}</dd></div>
      ${row ? `<div><dt>Liga-Position</dt><dd><span>${row.position}. Platz</span> <span data-no-i18n>${esc(state.ho!.currentLeague?.name ?? "")}</span><small><span>${row.points} Punkte, ${row.goalsFor}:${row.goalsAgainst} Tore</span>${mine ? ` · <span>wir: ${mine.position}. Platz</span>` : ""}</small></dd></div>` : `<div><dt>Liga-Position</dt><dd>andere Liga</dd></div>`}
      <div><dt>Manager</dt><dd>${
        sim.managerEdit
          ? `<input id="opManager" maxlength="60" value="${esc(manager)}" aria-label="Name des Managers"> <button class="btn" data-op="manager-save">Speichern</button>`
          : `${manager ? `<span data-no-i18n>${esc(manager)}</span> <button class="btn" data-op="manager">Ändern</button>` : `<button class="btn" data-op="manager" title="HO speichert den Namen nicht. Einmal eintragen, TopHatt merkt ihn sich je Verein.">Eintragen</button>`}<small><a href="${club}" target="_blank" rel="noopener noreferrer">Verein auf Hattrick</a></small>`
      }</dd></div>
      <div><dt>Letzte Pflichtspiele</dt><dd><div class="op-form">${form}</div></dd></div>
      <div><dt>Spielweise</dt><dd>${esc(P.formation || "?")}<small>${esc(TACTIC_DE[P.tactic] ?? String(P.tactic))}</small></dd></div>
      <div><dt>HatStats</dt><dd>${hatStatsOf(P.average).toFixed(0)}<small id="opHat"></small></dd></div>
    </dl>`;
}

const tacticOptions = (sel: string) =>
  [...new Set([...MODELLED_TACTICS])].map((x) => `<option value="${x}"${sel === String(x) ? " selected" : ""}>${esc(TACTIC_NAME[x])}</option>`).join("");
/** Kreativ und Fernschüsse kennt HOs Spielmodell nicht */
const modelNote = (tactic: number) => (MODELLED_TACTICS as number[]).includes(tactic) ? "" : " (zählt wie Normal)";

function controlsHtml(c: OpponentContext): string {
  const cur = state.settings.tactic;
  return `<div class="controls op-ctl">
      <label>Unsere Seite<select id="oppBasis"></select></label>
      <label>Unsere Taktik<select id="opOurs">
        <option value="set"${sim.ours === "set" ? " selected" : ""}>Eingestellt: ${esc(TACTIC_NAME[cur] ?? "Normal")}${modelNote(cur)}</option>
        ${c.plan ? `<option value="best"${sim.ours === "best" ? " selected" : ""}>Beste Taktik: ${esc(c.plan.best.label)}</option>` : ""}
        ${tacticOptions(sim.ours)}</select></label>
      <label>Taktik des Gegners<select id="opTheirs">
        <option value="auto"${sim.theirs === "auto" ? " selected" : ""}>Wie zuletzt: ${esc(TACTIC_DE[c.profile.tactic] ?? "Normal")}${modelNote(c.profile.tactic)}</option>
        ${tacticOptions(sim.theirs)}</select></label>
      <button class="btn primary" data-op="run">Neu simulieren</button>
    </div>
    <details class="op-tune"${sim.tuneOpen ? " open" : ""}><summary>Was wäre wenn: Bewertungen verschieben</summary>
      <div class="cols">${(["us", "them"] as const)
        .map(
          (w) => `<div class="${w}"><h4><i class="op-key"></i><span data-no-i18n>${esc(w === "us" ? ourName() : c.name)}</span></h4>${RATING_SECTORS.map(
            (k) => `<label><span>${esc(SECTOR_DE[k])}</span><input type="range" min="-3" max="3" step="0.25" value="${sim[w][k] ?? 0}" data-tune="${w}.${k}"><span data-tuned="${w}.${k}"></span></label>`,
          ).join("")}</div>`,
        )
        .join("")}</div>
      <button class="btn" data-op="reset">Zurücksetzen</button></details>`;
}

function mainHtml(): string {
  const [h, a] = homeFirst<Who>("us", "them");
  const col = (w: Who, label: string) => `<div class="${w}"><span>${label}</span>${bar("op-bar shine", 0, ` data-col="${w}"`)}<b data-colv="${w}">0 %</b></div>`;
  const lane = (w: Who) => [0, 1, 2].map((i) => `<path class="lane ${w}" data-lane="${w}${i}" d="${lanePath(w, i)}"/>`).join("");
  return `<div class="op-main">
      <div class="op-panel"><div id="opCount"></div><div class="op-cols">${col("us", "Sieg")}${col("draw", "Remis")}${col("them", "Niederlage")}</div></div>
      <div class="op-panel op-live">
        <div id="opScore" role="img"></div>
        <svg class="op-pitch" viewBox="0 0 600 214" aria-hidden="true">
          <g class="ln"><rect x="14" y="10" width="572" height="194"/><path d="M300 10V204"/><circle cx="300" cy="107" r="34"/>
          <path d="M14 57h70v100h-70M586 57h-70v100h70M14 84h26v46h-26M586 84h-26v46h26M84 88a24 24 0 0 1 0 38M516 88a24 24 0 0 0 0 38"/><path d="M14 92h-9v30h9M586 92h9v30h-9" stroke-width="3"/></g>
          ${lane("us")}${lane("them")}
          <g class="${h}"><text x="24" y="28" data-no-i18n>${esc(short(ctxName(h)))}</text></g><g class="${a}"><text x="576" y="28" text-anchor="end" data-no-i18n>${esc(short(ctxName(a)))}</text></g>
          <g class="trail" id="opTrail">${Array.from({ length: 14 }, (_, i) => `<circle r="${(6 - i * 0.36).toFixed(2)}" opacity="${(0.6 * (1 - i / 14)).toFixed(2)}" cx="300" cy="107"/>`).join("")}</g>
          <circle class="ring" id="opRing" r="8" cx="300" cy="107"/><circle class="ball" id="opBall" r="6" cx="300" cy="107"/>
        </svg>
        <div class="op-odds"><span class="cap" id="opOddsCap">Siegchance im Spielverlauf</span>
          <span class="us"><i class="op-key"></i>Sieg <b data-odd="win"></b></span><span class="draw"><i class="op-key"></i>Remis <b data-odd="draw"></b></span><span class="them"><i class="op-key"></i>Niederlage <b data-odd="loss"></b></span></div>
        <div class="op-graph" id="opGraph">
          <svg viewBox="0 0 90 100" preserveAspectRatio="none" aria-hidden="true">${[25, 50, 75].map((y) => `<path class="g" d="M0 ${y}H90"/>`).join("")}${[15, 30, 45, 60, 75].map((x) => `<path class="g" d="M${x} 0V100"/>`).join("")}
            <g id="opGoals"></g>${(["draw", "them", "us"] as Who[]).map((w) => `<g class="${w}"><path class="fill" data-fill="${w}"/><path class="curve" data-curve="${w}"/></g>`).join("")}</svg>
          ${[100, 50, 0].map((y) => `<u class="y" style="top:${100 - y}%">${y} %</u>`).join("")}${[0, 15, 30, 45, 60, 75, 90].map((x) => `<u class="x" style="left:${(x / 90) * 100}%">${x}'</u>`).join("")}
          ${(["draw", "them", "us"] as Who[]).map((w) => `<s class="${w}" data-head="${w}"></s>`).join("")}<div class="hair"></div>
        </div>
        <div class="op-play"><button class="btn" data-op="play"></button><button class="btn" data-op="next">Nächstes Spiel</button><span class="sub" id="opWhich"></span></div>
      </div>
      <div class="op-panel op-res"><div id="opTopTitle"></div><ol class="op-top" id="opTop"></ol></div>
    </div>`;
}

const LANES_UI: { ours: boolean; lane: 0 | 1 | 2; duel: number }[] = [
  { ours: true, lane: 0, duel: 3 },
  { ours: true, lane: 1, duel: 2 },
  { ours: true, lane: 2, duel: 1 },
  { ours: false, lane: 2, duel: 4 },
  { ours: false, lane: 1, duel: 5 },
  { ours: false, lane: 0, duel: 6 },
];

const strip = (n: number) => `<div class="op-strip" style="--n:${n}"><i class="us" style="right:50%"></i><i class="them" style="left:50%"></i><em class="us"></em><em class="them"></em></div>`;

function lanesHtml(): string {
  const panel = (id: string, cls: string, n: number, rate = true) =>
    `<div class="op-panel op-lane ${cls}" data-duel="${id}"><div class="t"></div>${strip(n)}<div class="vals"><span></span><span></span></div>${rate ? `<p class="rate"></p>` : ""}</div>`;
  return `<div class="op-lanes">${panel("0", "draw wide", 60)}${LANES_UI.map((l) => panel(String(l.duel), l.ours ? "us" : "them", 20)).join("")}</div>`;
}

const distHtml = () => `<div class="op-dist">
    <div class="op-panel"><h3>Alle Ergebnisse</h3><table class="op-mx" id="opMx"></table></div>
    <div class="op-panel"><h3>Tore je Mannschaft</h3><div class="op-goals" id="opGoalsDist"></div></div>
    <div class="op-panel"><h3>Tordifferenz</h3><div class="op-diff" id="opDiff"></div><div class="op-ends"><span>Niederlage</span><span>Remis</span><span>Sieg</span></div></div>
  </div>`;

function matchesHtml(c: OpponentContext): string {
  return `<h3>Ausgewertete Spiele von <span data-no-i18n>${esc(c.name)}</span></h3>
    <div class="scroll"><table class="nowrap"><thead><tr><th>Datum</th><th>Gegner</th><th class="num">Ergebnis</th><th>Formation</th><th>Taktik</th><th>Mittelfeld</th></tr></thead><tbody>
    ${c.profile.matches.map((x) => `<tr><td>${fmtDate(x.date)}</td><td>${esc(x.opponentName)}${x.home ? " (H)" : " (A)"}</td><td class="num">${x.goalsFor}:${x.goalsAgainst}</td><td>${esc(x.formation)}</td><td>${esc(TACTIC_DE[x.tactic] ?? "?")}</td><td>${ratingHtml(x.ratings.midfield)}</td></tr>`).join("")}
    </tbody></table></div>
    <p class="sub">Gerechnet mit HOs Spielmodell: 10 Angriffe je Spiel, verteilt nach dem Mittelfeld, Tore nach Angriff gegen Abwehr. Verletzungen, Wetter und Spezialfähigkeiten einzelner Spieler sind nicht enthalten.</p>`;
}

const ctxName = (w: Who) => (w === "us" ? ourName() : ctx!.name);
const short = (s: string, n = 26) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// --- Livespiel: Geometrie ---------------------------------------------------------------

/** Heim greift nach rechts an. Links aus Sicht des Angreifers ist dann oben, beim Gast unten. */
const attacksRight = (w: Who) => (w === "us") === isHome();
const laneY = (w: Who, lane: number) => (attacksRight(w) ? [48, 107, 166] : [166, 107, 48])[lane];
function lanePath(w: Who, lane: number): string {
  const y = laneY(w, lane);
  return attacksRight(w) ? `M310 ${y - 17}H500L530 ${y}L500 ${y + 17}H310Z` : `M290 ${y - 17}H100L70 ${y}L100 ${y + 17}H290Z`;
}
/** Weg des Balls: u 0…1, aus dem Mittelfeld über die Seite zum Tor (oder daran vorbei) */
function attackPoint(a: SampleAttack, u: number, from: [number, number]): [number, number] {
  const w: Who = a.ours ? "us" : "them";
  const dir = attacksRight(w) ? 1 : -1;
  const y = laneY(w, a.lane);
  const wide = a.slot % 2 ? 1 : -1;
  const end: [number, number] = a.goal ? [300 + dir * 290, 107 + wide * 6] : a.slot % 3 ? [300 + dir * 282, 107 + (a.lane === 1 ? wide : Math.sign(y - 107)) * 32] : [300 + dir * 236, 107 + (y - 107) * 0.3];
  const mid: [number, number] = [300 + dir * 175, y];
  const ease = (x: number) => x * x * (3 - 2 * x);
  const mix = (p: [number, number], q: [number, number], k: number): [number, number] => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
  return u < 0.65 ? mix(from, mid, ease(u / 0.65)) : mix(mid, end, ((u - 0.65) / 0.35) ** 0.8);
}

// --- Livespiel: Ablauf ------------------------------------------------------------------

interface Live {
  index: number;
  attacks: SampleAttack[];
  minute: number;
  next: number;
  us: number;
  them: number;
  /** Stützpunkte der Kurven: Minute und Chancen */
  points: ({ m: number } & Odds)[];
  goals: { m: number; w: Who }[];
  hold: number;
  flash: { w: Who; until: number } | null;
  from: [number, number] | null;
  ball: [number, number];
  trail: [number, number][];
  over: boolean;
}
let live: Live | null = null;
let playing = true;
let hover: number | null = null;
let runStart = 0;
let leds: { name: Led; ticker: Led; count: Led; score: Led; top: Led } | null = null;
let visible = false;
let raf = 0;
let last = 0;
let observer: IntersectionObserver | null = null;

const leadIn = (a: SampleAttack) => (a.kind === "counter" ? 2.6 : 4.4);

function startGame(index: number) {
  const s = result!;
  const i = ((index % s.samples.length) + s.samples.length) % s.samples.length;
  live = { index: i, attacks: s.samples[i].attacks, minute: 0, next: 0, us: 0, them: 0, points: [{ m: 0, ...s.odds(0, 0) }], goals: [], hold: 0, flash: null, from: null, ball: [300, 107], trail: [], over: false };
  setText("#opWhich", `Beispielspiel ${i + 1} von ${s.samples.length} aus der Simulation`);
}

/** Angriff abschließen: Tor zählen, Kurve weiterführen */
function settle(g: Live, now: number, quiet = false) {
  const a = g.attacks[g.next++];
  g.from = null;
  const w: Who = a.ours ? "us" : "them";
  const before = g.points[g.points.length - 1];
  const start = a.minute - 0.8;
  if (start > before.m) g.points.push({ ...before, m: start });
  if (a.goal) {
    g[w as "us" | "them"]++;
    g.goals.push({ m: a.minute, w });
    if (!quiet) {
      g.flash = { w, until: now + 1700 };
      g.hold = now + 1300;
      ring(w, g.ball);
    }
    fireResult(g);
  }
  g.points.push({ m: a.minute, ...result!.odds(a.slot + 1, g.us - g.them) });
}

function finish(g: Live) {
  const end = result!.odds(10, g.us - g.them);
  const l = g.points[g.points.length - 1];
  if (l.m < 89) g.points.push({ ...l, m: 89 });
  g.points.push({ m: 90, ...end });
  g.minute = 90;
  g.over = true;
}

/** ohne Bewegung: das ganze Spiel auf einmal zeigen */
function completeGame() {
  const g = live!;
  while (g.next < g.attacks.length) settle(g, 0, true);
  finish(g);
}

function step(g: Live, dt: number, now: number) {
  if (g.flash && now > g.flash.until) g.flash = null;
  if (now < g.hold) return;
  if (g.over) return startGame(g.index + 1);
  g.minute += dt * SPEED;
  const a = g.attacks[g.next];
  const begin = a ? a.minute - leadIn(a) : 99;
  if (a && g.minute >= begin) {
    g.from ??= g.ball;
    const u = Math.min(1, (g.minute - begin) / leadIn(a));
    g.ball = attackPoint(a, u, g.from);
    lightLane(a, u);
    if (u >= 1) {
      lightLane(null, 0);
      settle(g, now);
    }
  } else {
    // Mittelfeldgeplänkel
    const T = now / 1000;
    const goal: [number, number] = [300 + 78 * Math.sin(T * 1.3) + 34 * Math.sin(T * 2.9), 107 + 48 * Math.sin(T * 1.8) + 18 * Math.cos(T * 3.7)];
    const k = 1 - Math.exp(-dt * 4);
    g.ball = [g.ball[0] + (goal[0] - g.ball[0]) * k, g.ball[1] + (goal[1] - g.ball[1]) * k];
  }
  g.trail.unshift(g.ball);
  g.trail.length = Math.min(g.trail.length, 28);
  if (g.minute >= 90 && !a) {
    finish(g);
    g.hold = now + 4200;
  }
}

// --- Zeichnen ---------------------------------------------------------------------------

const setText = (sel: string, text: string) => {
  const el = document.querySelector(sel);
  const v = t(text);
  if (el && el.textContent !== v) el.textContent = v;
};
let fired = "";
/** passendes Panel und Spielfeldstreifen leuchten, solange der Angriff läuft */
function lightLane(a: SampleAttack | null, u: number) {
  const id = a ? `${a.ours ? "us" : "them"}${a.lane}` : "";
  if (id !== fired) {
    document.querySelectorAll<SVGElement>("#oppOut [data-lane]").forEach((p) => (p.style.opacity = "0"));
    document.querySelectorAll("#oppOut .op-lane.fire").forEach((p) => p.classList.remove("fire"));
    const duel = a && LANES_UI.find((l) => l.ours === a.ours && l.lane === a.lane)!.duel;
    if (duel) document.querySelector(`#oppOut [data-duel="${duel}"]`)?.classList.add("fire");
    fired = id;
  }
  if (a) document.querySelector<SVGElement>(`#oppOut [data-lane="${id}"]`)!.style.opacity = String(0.34 * Math.sin(Math.PI * Math.min(1, u * 1.05)));
}

function ring(w: Who, at: [number, number]) {
  const el = document.querySelector<SVGCircleElement>("#opRing");
  if (!el) return;
  el.setAttribute("class", `ring ${w}`);
  el.setAttribute("cx", String(at[0]));
  el.setAttribute("cy", String(at[1]));
  el.animate(
    [
      { r: "6px", opacity: 1 },
      { r: "120px", opacity: 0 },
    ] as Keyframe[],
    { duration: 620, iterations: 2, easing: "ease-out" },
  );
}

function fireResult(g: Live | null) {
  document.querySelectorAll<HTMLElement>("#opTop li").forEach((li) => li.classList.toggle("hit", !!g && li.dataset.res === `${g.us}-${g.them}`));
}

const oddsAt = (g: Live, m: number): Odds => {
  const i = g.points.findIndex((p) => p.m >= m);
  if (i < 0) return g.points[g.points.length - 1];
  if (i === 0) return g.points[0];
  const [p, q] = [g.points[i - 1], g.points[i]];
  const k = (m - p.m) / (q.m - p.m || 1);
  return { win: p.win + (q.win - p.win) * k, draw: p.draw + (q.draw - p.draw) * k, loss: p.loss + (q.loss - p.loss) * k };
};
const ODD: Record<Who, keyof Odds> = { us: "win", draw: "draw", them: "loss" };

function drawGame(g: Live, now: number) {
  const root = $("#oppOut");
  // Anzeigetafel
  const [nh, na] = homeFirst(ourName(), ctx!.name);
  const [ch, ca] = homeFirst(LED_US, LED_THEM);
  const [gh, ga] = homeFirst(g.us, g.them);
  const clock = g.over ? t("Ende") : `${String(Math.floor(g.minute)).padStart(2, "0")}'`;
  const blink = g.flash && Math.floor(now / 170) % 2 === 0;
  const parts: LedPart[] = g.flash
    ? [{ text: blink ? `${t("Tor!")} ${short(ctxName(g.flash.w), 18)} ${gh}:${ga}` : "", color: g.flash.w === "us" ? LED_US : LED_THEM }]
    : [
        { text: `${short(nh, 20)} `, color: ch },
        { text: `${gh}:${ga}`, color: LED_WHITE },
        { text: ` ${short(na, 20)}`, color: ca },
      ];
  leds!.score.set(parts, { text: clock, color: LED_AMBER });
  // Ball und Schweif
  const moving = !motionOff() || playing;
  $("#opBall").setAttribute("cx", g.ball[0].toFixed(1));
  $("#opBall").setAttribute("cy", g.ball[1].toFixed(1));
  const att = g.from && g.attacks[g.next];
  const owner = att ? (att.ours ? "us" : "them") : "draw";
  const trail = $("#opTrail");
  trail.setAttribute("class", `trail ${owner}`);
  $("#opBall").setAttribute("class", `ball ${owner}`);
  Array.from(trail.children).forEach((c, i) => {
    const p = (moving && g.trail[i * 2]) || g.ball;
    c.setAttribute("cx", p[0].toFixed(1));
    c.setAttribute("cy", p[1].toFixed(1));
  });
  // Kurven bis zur laufenden Minute
  const m = Math.min(90, g.minute);
  const cur = oddsAt(g, m);
  const shown = [...g.points.filter((p) => p.m < m), { ...cur, m }];
  for (const w of ["us", "draw", "them"] as Who[]) {
    const line = shown.map((p, i) => `${i ? "L" : "M"}${p.m.toFixed(2)} ${(100 - 100 * p[ODD[w]]).toFixed(2)}`).join("");
    root.querySelector(`[data-curve="${w}"]`)!.setAttribute("d", line);
    root.querySelector(`[data-fill="${w}"]`)!.setAttribute("d", `${line}L${m.toFixed(2)} 100L0 100Z`);
    const head = root.querySelector<HTMLElement>(`[data-head="${w}"]`)!;
    head.style.left = `${(m / 90) * 100}%`;
    head.style.top = `${100 - 100 * cur[ODD[w]]}%`;
  }
  const marks = g.goals.map((x) => `<path class="goal ${x.w}" d="M${x.m} 0V100"/>`).join("");
  const gl = $("#opGoals");
  if (gl.dataset.n !== `${g.index}.${g.goals.length}`) {
    gl.dataset.n = `${g.index}.${g.goals.length}`;
    gl.innerHTML = marks;
  }
  // Werte: laufend oder an der Stelle unter der Maus
  const at = hover !== null ? Math.min(hover, m) : m;
  const o = oddsAt(g, at);
  for (const k of ["win", "draw", "loss"] as const) {
    const el = root.querySelector(`[data-odd="${k}"]`)!;
    const v = pct(o[k]);
    if (el.textContent !== v) el.textContent = v;
  }
  const hair = root.querySelector<HTMLElement>(".op-graph .hair")!;
  hair.style.display = hover === null ? "none" : "block";
  hair.style.left = `${(at / 90) * 100}%`;
  setText("#opOddsCap", hover === null ? "Siegchance im Spielverlauf" : `Siegchance in Minute ${Math.round(at)}`);
}

/** Säulen und Ergebnisliste; k 0…1 = Fortschritt des Simulationslaufs */
function drawRun(k: number) {
  const s = result!;
  const root = $("#oppOut");
  const p = k >= 1 ? { games: s.games, win: s.win, draw: s.draw, loss: s.loss } : s.trace[Math.min(s.trace.length - 1, Math.floor(k * s.trace.length))];
  for (const w of ["us", "draw", "them"] as Who[]) {
    const v = p[ODD[w]];
    root.querySelector<HTMLElement>(`[data-col="${w}"] em`)!.style.setProperty("--v", `${lit(v, 26)}%`);
    const el = root.querySelector(`[data-colv="${w}"]`)!;
    if (el.textContent !== pct(v)) el.textContent = pct(v);
  }
  leds!.count.set(t("Spiele"), p.games.toLocaleString(loc()));
}

function countdownLed(d: Date): string {
  const s = Math.floor((d.getTime() - Date.now()) / 1000);
  if (s <= 0) return t("läuft oder ist vorbei");
  const z = (x: number) => String(Math.floor(x)).padStart(2, "0");
  const days = Math.floor(s / 86400);
  const clock = `${z((s % 86400) / 3600)}:${z((s % 3600) / 60)}:${z(s % 60)}`;
  return days ? `${days === 1 ? t("1 Tag") : t("{0} Tage", days)} ${clock}` : clock;
}

function drawBoard(now: number, moving: boolean) {
  const c = ctx!;
  const m = c.match;
  const round = state.ho ? roundOf(state.ho, m.id) : 0;
  leds!.name.set([{ text: c.name, color: LED_THEM }]);
  leds!.ticker.set(`${t(MATCH_TYPE_DE[m.type] ?? "Spiel")}${round ? ` · ${t(`${round}. Spieltag`)}` : ""} · ${fmtDateTime(m.date)}`, { text: countdownLed(m.date), color: LED_AMBER });
  leds!.top.set(t("Top 10"), { text: "%", color: LED_CYAN });
  for (const l of Object.values(leds!)) l.draw(now, moving);
}

function frame(now: number) {
  raf = 0;
  if (!visible || !ctx || !result || !leds || !live || !document.querySelector("#opName")) return;
  const dt = Math.min(0.1, last ? (now - last) / 1000 : 0);
  last = now;
  const still = motionOff();
  if (runStart) {
    const k = still ? 1 : Math.max(0, Math.min(1, (now - runStart) / RUN_MS));
    drawRun(k);
    if (k >= 1) runStart = 0;
  }
  if (playing) step(live, dt, now);
  drawGame(live, now);
  drawBoard(now, !still);
  schedule();
}

function schedule() {
  if (visible && !raf) raf = requestAnimationFrame(frame);
}

// --- Werte, die an der Simulation hängen --------------------------------------------------

function fillResult() {
  const c = ctx!;
  const s = result!;
  const { us, them } = sides!;
  const root = $("#oppOut");
  const D = duels(us.ratings, them.ratings);
  const v = oddsVerdict(s);
  const best = [...D.slice(1, 4)].sort((a, b) => b.share - a.share)[0];
  const danger = [...D.slice(4)].sort((a, b) => a.share - b.share)[0];
  const top = s.exact.slice(0, 10);
  const res = (r: { us: number; them: number }) => homeFirst(r.us, r.them).join(":");
  const plan = c.plan?.best;
  const better = sim.ours !== "best" && plan ? simulate({ ratings: shifted(plan.ratings, sim.us), tactic: plan.settings.tactic, level: plan.level }, them, GAMES, sim.seed) : null;
  $("#opVerdict").className = `focus ${v.edge > 0.55 ? "ok" : ""}`;
  $("#opVerdict").innerHTML = `<b>Einschätzung: ${esc(v.text)}.</b> <span>Siegchance ${pct(s.win)}, Remis ${pct(s.draw)}, Niederlage ${pct(s.loss)}.</span> <span>Häufigstes Ergebnis ${res(top[0])}, im Schnitt ${homeFirst(fixed(s.goalsUs, 1), fixed(s.goalsThem, 1)).join(":")} Tore.</span><br>
    <span>Bester Angriffsweg: ${esc(best.label.replace("Unser Angriff ", ""))}.</span> <span>Größte Gefahr: ${esc(danger.label)}.</span>${
      better && better.win - s.win >= 0.01 ? ` <span>Mehr drin mit ${esc(plan!.label)}: Siegchance ${pct(better.win)}.</span> <button class="linkbtn" data-op="best">So simulieren</button>` : ""
    }`;
  root.querySelector("#opHat")!.innerHTML = `wir: ${hatStatsOf(us.ratings).toFixed(0)}`;

  $("#opTop").innerHTML = top
    .map((r) => `<li class="${winner(r.us, r.them)}" data-res="${r.us}-${r.them}" style="--v:0" data-v="${(r.share / top[0].share).toFixed(3)}"><b>${res(r)}</b><span>${pct1(r.share)}</span></li>`)
    .join("");
  // erst im nächsten Bild füllen, damit die Balken hineinlaufen
  requestAnimationFrame(() => requestAnimationFrame(() => root.querySelectorAll<HTMLElement>("#opTop li").forEach((li) => li.style.setProperty("--v", li.dataset.v!))));
  if (motionOff()) root.querySelectorAll<HTMLElement>("#opTop li").forEach((li) => li.style.setProperty("--v", li.dataset.v!));

  D.forEach((d, i) => {
    const p = root.querySelector<HTMLElement>(`[data-duel="${i}"]`)!;
    const n = i ? 20 : 60;
    p.querySelector(".t")!.textContent = d.label;
    const strip = p.querySelector<HTMLElement>(".op-strip")!;
    strip.style.setProperty("--v", `${(Math.round(d.share * n) / n) * 100}%`);
    strip.title = `${Math.round(d.share * 100)} % für uns`;
    p.querySelectorAll(".vals > span").forEach((el, k) => (el.innerHTML = ratingHtml(k ? d.theirs : d.ours)));
    if (!i) return;
    const l = LANES_UI.find((x) => x.duel === i)!;
    const st = (l.ours ? s.lanesUs : s.lanesThem)[l.lane];
    const quote = st.attacks ? st.goals / st.attacks : 0;
    const per = st.attacks / s.games;
    p.querySelector(".rate")!.textContent = `${fixed(per, 1)} Angriffe je Spiel, ${pct(quote)} davon werden Tore`;
  });

  // Matrix: Zeilen Heim, Spalten Gast
  const max = Math.max(...s.results.flat());
  const [nh, na] = homeFirst(ourName(), c.name);
  const cell = (h: number, a: number) => {
    const [u, th] = isHome() ? [h, a] : [a, h];
    const p = s.results[u][th];
    return `<td class="${winner(u, th)}" style="--p:${Math.round(6 + 62 * (p / max))}" title="${esc(`${goals(h)}:${goals(a)} · ${pct1(p)}`)}">${p >= 0.001 ? fixed(p * 100, 1) : "–"}</td>`;
  };
  const nums = [0, 1, 2, 3, 4];
  $("#opMx").innerHTML = `<caption>Zeilen: Tore Heim, Spalten: Tore Gast. Werte in Prozent.</caption><thead><tr><th></th>${nums.map((n) => `<th scope="col">${goals(n)}</th>`).join("")}</tr></thead><tbody>${nums.map((h) => `<tr><th scope="row">${goals(h)}</th>${nums.map((a) => cell(h, a)).join("")}</tr>`).join("")}</tbody>`;
  // Tore je Mannschaft: Heim nach links, Gast nach rechts
  const [gh, ga] = homeFirst(s.goalsShareUs, s.goalsShareThem);
  const [wh, wa] = homeFirst<Who>("us", "them");
  const gmax = Math.max(...gh, ...ga);
  $("#opGoalsDist").innerHTML = `<span class="h ${wh}" data-no-i18n><i class="op-key"></i>${esc(nh)}</span><span></span><span class="h ${wa}" data-no-i18n><i class="op-key"></i>${esc(na)}</span>${nums
    .map((n) => `<span>${pct(gh[n])}</span><div class="${wh}">${bar("op-hbar l", lit(gh[n] / gmax, 14))}</div><span class="n">${goals(n)}</span><div class="${wa}">${bar("op-hbar r", lit(ga[n] / gmax, 14))}</div><span>${pct(ga[n])}</span>`)
    .join("")}`;
  const dmax = Math.max(...s.difference);
  $("#opDiff").innerHTML = s.difference
    .map((x, i) => {
      const d = i - 4;
      return `<div class="${winner(d, 0)}"><b>${x > 0 && x < 0.005 ? "&lt;1" : Math.round(x * 100)}%</b>${bar("op-bar", lit(x / dmax, 19))}<span>${d === 0 ? "0" : `${d > 0 ? "+" : "−"}${Math.abs(d)}`}</span></div>`;
    })
    .join("");
  $("#opScore").setAttribute("aria-label", t("Simuliertes Beispielspiel"));
  tuneLabels();
}

function tuneLabels() {
  document.querySelectorAll<HTMLElement>("#oppOut [data-tuned]").forEach((el) => {
    const [w, k] = el.dataset.tuned!.split(".") as ["us" | "them", RatingSector];
    el.innerHTML = ratingHtml(sides![w].ratings[k]);
  });
}

function run(replay: boolean) {
  sides = buildSides(ctx!);
  const key = JSON.stringify([ctx!.match.id, sides, sim.seed]);
  const fresh = key !== resultKey;
  if (fresh || !result) result = simulate(sides.us, sides.them, GAMES, sim.seed);
  resultKey = key;
  fillResult();
  if (fresh || replay || !live) {
    lightLane(null, 0);
    startGame(0);
    if (!playing || motionOff()) {
      playing = playing && !motionOff();
      if (!playing) completeGame();
    }
  }
  fireResult(live);
  runStart = performance.now();
  if (!fresh && !replay) runStart -= RUN_MS;
  playLabel();
  last = 0;
  schedule();
}

const playLabel = () => setText('#oppOut [data-op="play"]', playing ? "Anhalten" : "Abspielen");

// --- Einstieg ---------------------------------------------------------------------------

export function clearOpponentView(html: string) {
  shellKey = "";
  ctx = null;
  $("#oppOut").innerHTML = html;
}

/** Wird bei jeder Änderung an der Aufstellung gerufen; baut nur neu, was sich geändert hat (die Animation läuft weiter). */
export function renderOpponentView(c: OpponentContext) {
  if (sim.matchId !== c.match.id) Object.assign(sim, { matchId: c.match.id, ours: "set", theirs: "auto", us: {}, them: {}, managerEdit: false });
  if (sim.ours === "best" && !c.plan) sim.ours = "set";
  ctx = c;
  const html = `${boardHtml(c)}<div class="focus" id="opVerdict"></div>${controlsHtml(c)}${mainHtml()}${lanesHtml()}${distHtml()}${matchesHtml(c)}`;
  const key = `${currentLang()}|${html}`;
  const root = $("#oppOut");
  if (key !== shellKey || !root.querySelector("#opName")) {
    shellKey = key;
    fired = "";
    root.innerHTML = html;
    leds = {
      name: new Led($("#opName"), [6, 3], true),
      ticker: new Led($("#opTicker"), [3, 2.5]),
      count: new Led($("#opCount"), [2.5, 1.5]),
      score: new Led($("#opScore"), [3, 2]),
      top: new Led($("#opTopTitle"), [3, 2]),
    };
    if (live) setText("#opWhich", `Beispielspiel ${live.index + 1} von ${result!.samples.length} aus der Simulation`);
    const graph = $("#opGraph");
    graph.addEventListener("pointermove", (e) => {
      const r = graph.getBoundingClientRect();
      hover = Math.max(0, Math.min(90, ((e.clientX - r.left) / r.width) * 90));
    });
    graph.addEventListener("pointerleave", () => (hover = null));
  }
  const basis = $<HTMLSelectElement>("#oppBasis");
  if (basis.dataset.html !== c.basisOptions) {
    basis.dataset.html = c.basisOptions;
    basis.innerHTML = c.basisOptions;
  }
  run(false);
}

export function initOpponentView() {
  const root = $("#oppOut");
  const again = () => {
    if (ctx) renderOpponentView(ctx);
  };
  root.addEventListener("change", (e) => {
    const el = e.target as HTMLSelectElement;
    if (el.id === "opOurs") sim.ours = el.value;
    else if (el.id === "opTheirs") sim.theirs = el.value;
    else return;
    again();
  });
  root.addEventListener("input", (e) => {
    const el = e.target as HTMLInputElement;
    if (!el.dataset.tune || !ctx) return;
    const [w, k] = el.dataset.tune.split(".") as ["us" | "them", RatingSector];
    sim[w][k] = Number(el.value);
    // nur rechnen, den Regler nicht neu aufbauen
    run(false);
  });
  root.addEventListener("toggle", (e) => {
    if ((e.target as HTMLElement).matches(".op-tune")) sim.tuneOpen = (e.target as HTMLDetailsElement).open;
  }, true);
  const saveManager = () => {
    const all = readJson<Record<string, string>>(MANAGERS_KEY, {});
    const name = $<HTMLInputElement>("#opManager").value.trim();
    if (name) all[ctx!.profile.teamId] = name;
    else delete all[ctx!.profile.teamId];
    writeJson(MANAGERS_KEY, all);
    sim.managerEdit = false;
    again();
  };
  root.addEventListener("keydown", (e) => {
    if ((e.target as HTMLElement).id === "opManager" && e.key === "Enter") saveManager();
  });
  root.addEventListener("click", (e) => {
    const op = (e.target as HTMLElement).closest<HTMLElement>("[data-op]")?.dataset.op;
    if (!op || !ctx) return;
    if (op === "run") {
      sim.seed = 1 + Math.floor(Math.random() * 1e9);
      run(true);
    } else if (op === "best") {
      sim.ours = "best";
      again();
    } else if (op === "reset") {
      sim.us = {};
      sim.them = {};
      shellKey = "";
      again();
    } else if (op === "manager") {
      sim.managerEdit = true;
      again();
      $<HTMLInputElement>("#opManager").focus();
    } else if (op === "manager-save") saveManager();
    else if (op === "next") {
      startGame(live!.index + 1);
      fireResult(live);
      if (!playing) completeGame();
    } else if (op === "play") {
      playing = !playing;
      if (playing && live!.over) startGame(live!.index);
      playLabel();
    }
    schedule();
  });
  observer?.disconnect();
  observer = new IntersectionObserver((es) => {
    visible = es[es.length - 1].isIntersecting;
    last = 0;
    schedule();
  });
  observer.observe(root);
}
