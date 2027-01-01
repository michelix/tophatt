// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Trainingswoche: A-/B-Kader, Liga und zweites Spiel, Pokal (aus main.ts).

import { Attitude, Location, Tactic, type Lineup, type MatchSettings, type Player, type FieldPosition } from "../core/model";
import { formationLabel } from "../core/optimizer";
import { DONE_FACTOR, TRAININGS, addPlanned, maxTrainingSlots, positionShort, trainingFor, trainingPriority, weekFactor } from "../core/training";
import { type CupVariant, type LeagueChoice, type SquadTier, type WeekRow, TIER_NAME, chooseLeagueFormation, forgotten, planCup, slotText, suggestSquads, weekRows } from "../core/trainingweek";
import { type HoMatch, isFriendly, upcomingMatches } from "../core/hodata";
import { opponentProfile } from "../core/opponent";
import { completeLineup, formationCode } from "../core/editor";
import { starHtml, starMap } from "./stars";
import { setBoard } from "./boards";
import { esc, statusChip } from "./html";
import { $, fmtDate, fmtDateTime, state, bruisedOk, playersById, teamState, toast, app } from "./app-state";
import { SECTOR_TRAIN_DE } from "./labels";
import { editorChanged, formationPositions, resetLineupOptions, renderLineup, tokenFace } from "./lineup-editor";
import { division, refreshSquadPlan } from "./analysis-view";
import { tiersFromPlan } from "../core/squadplan";
import { readText, writeText } from "./storage";

// --- Trainingswoche (A-/B-Kader, Liga + zweites Spiel) -------------------------------------------------

export const SQUAD_KEY = "tophatt.kader2";
/** eigene Zuordnungen B / –; ältere (tophatt.kader) gelten nicht weiter: sie stammen meist aus dem Knopf „Einteilung übernehmen“ */
export function loadOwnSquads(): Record<number, SquadTier> {
  try {
    const raw = readText(SQUAD_KEY);
    const o = raw ? JSON.parse(raw) : {};
    return o && typeof o === "object" ? o : {};
  } catch {
    return {};
  }
}
export const NO_TRAIN_KEY = "tophatt.noTrain";
/** Liste „Nicht trainieren“ (Spieler-IDs), im Browser gespeichert */
export function loadNoTrain(): Set<number> {
  try {
    const a = JSON.parse(readText(NO_TRAIN_KEY) ?? "[]");
    return new Set(Array.isArray(a) ? a.filter((x) => typeof x === "number") : []);
  } catch {
    return new Set();
  }
}
export function saveNoTrain() {
  try {
    writeText(NO_TRAIN_KEY, JSON.stringify([...state.noTrain]));
  } catch {
    /* ohne Speicher gilt die Liste nur bis zum Neuladen */
  }
}

export function saveOwnSquads() {
  try {
    writeText(SQUAD_KEY, JSON.stringify(state.squadOwn));
  } catch {
    /* ohne Speicher gilt die Zuordnung nur bis zum Neuladen */
  }
}

/** Ligaformation für die Woche: stärkste Elf, bei fast gleicher Stärke mehr Trainingsplätze */
export function leagueChoice(): LeagueChoice | null {
  const hrf = state.hrf;
  const t = hrf && TRAININGS[hrf.team.trainingType];
  if (!hrf || !t || !state.formations.length) return null;
  return chooseLeagueFormation(state.formations, t, Number($<HTMLSelectElement>("#minExp").value));
}

/** Einteilung in A- und B-Kader, dieselbe wie auf der Seite Kaderplanung; eigene Änderungen gehen vor */
export function squadTiers(): Map<number, SquadTier> {
  const d = division();
  if (d) return tiersFromPlan(d.plan);
  const hrf = state.hrf;
  if (!hrf) return new Map();
  return suggestSquads(hrf.players, (state.league?.lineup.positions ?? []).map((p) => p.playerId), TRAININGS[hrf.team.trainingType], {}, state.noTrain, starMap());
}

/** dieselbe Einteilung ohne eigene Änderungen (zum Vergleichen) */
export function suggestedTiers(): Map<number, SquadTier> {
  const d = division();
  return d ? tiersFromPlan(d.auto) : squadTiers();
}

/** Eigene Zuordnung setzen; entspricht sie der automatischen, gilt wieder die Automatik */
export function setOwnTier(id: number, tier: SquadTier) {
  if (tier === "A") return;
  if (suggestedTiers().get(id) === tier) delete state.squadOwn[id];
  else state.squadOwn[id] = tier;
  saveOwnSquads();
}

/** Knöpfe B / –; wer in der Liga-Elf steht, ist im A-Kader, das ändert man in der Aufstellung */
export function tierButtons(id: number, tier: SquadTier, attr: string): string {
  if (tier === "A") return `<span class="kd kd-A" title="Steht in der Liga-Elf. Das änderst du in der Aufstellung.">A</span>`;
  const auto = suggestedTiers().get(id);
  return (["B", "R"] as SquadTier[])
    .map((x) => `<button type="button" class="kd-btn kd-${x}${tier === x ? " on" : ""}" ${attr}="${id}:${x}" aria-pressed="${tier === x}" title="${x === "B" ? "In den B-Kader" : "Nicht in den B-Kader"}${auto === x ? " (automatisch)" : ""}">${x === "R" ? "–" : x}</button>`)
    .join("");
}

export let tierCache: Map<number, SquadTier> | null = null;
/** „Nicht vergessen“ der zuletzt gezeigten Trainingswoche (Namen); null ohne Training. Für den Wochenfahrplan. */
export let forgottenNames: string[] | null = null;
export function tierOf(id: number): SquadTier | undefined {
  if (!tierCache) tierCache = squadTiers();
  return tierCache.get(id);
}
export function tierBadge(id: number): string {
  const tier = tierOf(id);
  if (!tier) return "";
  return `<span class="kd kd-${tier}" title="${TIER_NAME[tier]}">${tier === "R" ? "–" : tier}</span>`;
}

/** Spiele in der laufenden Trainingswoche: Liga (Typ 1), Pokal (Typ 3) und vereinbartes Freundschaftsspiel */
export function weekMatches(): { league: HoMatch | null; cup: HoMatch | null; friendly: HoMatch | null } {
  const w = state.week?.window;
  if (!w || !state.ho) return { league: null, cup: null, friendly: null };
  const inWeek = upcomingMatches(state.ho).filter((m) => m.date.getTime() < w.end.getTime());
  return { league: inWeek.find((m) => m.type === 1) ?? null, cup: inWeek.find((m) => m.type === 3) ?? null, friendly: inWeek.find(isFriendly) ?? null };
}

export let cupTimer = 0;
/** Pokalvarianten im Hintergrund rechnen (dauert etwas) */
export function scheduleCup() {
  const hrf = state.hrf;
  const { cup } = weekMatches();
  const t = hrf && TRAININGS[hrf.team.trainingType];
  if (!hrf || !cup || !t || !state.week) {
    state.cup = null;
    return;
  }
  const leagueIn = weekMatches().league;
  const before = addPlanned(state.week.played, leagueIn ? state.manual : [], t, "Liga");
  const key = `${cup.id}|${hrf.team.trainingType}|${state.manual.map((p) => `${p.role}:${p.playerId}`).join(",")}|${bruisedOk()}|${$<HTMLSelectElement>("#minExp").value}|${[...state.noTrain].join(",")}|${[...starMap()].map(([id, s]) => `${id}:${s}`).join(",")}`;
  if (state.cup?.key === key) return;
  clearTimeout(cupTimer);
  cupTimer = window.setTimeout(() => {
    const teamId = hrf.team.teamId;
    const loc = cup.neutral ? Location.neutral : cup.homeId === teamId ? Location.home : Location.away;
    const settings: MatchSettings = { ...state.settings, location: loc as MatchSettings["location"], tactic: Tactic.normal, attitude: Attitude.normal };
    const oppId = cup.homeId === teamId ? cup.awayId : cup.homeId;
    const prof = state.ho ? opponentProfile(state.ho.matchRatings, oppId) : null;
    try {
      const plan = planCup(hrf.players, hrf.team.trainingType, before, settings, teamState(), {
        formationExperience: hrf.team.formationExperience,
        minExperience: Number($<HTMLSelectElement>("#minExp").value),
        allowBruised: bruisedOk(),
        opponent: prof ? { ratings: prof.average, tactic: prof.tactic, level: null } : null,
        exclude: state.noTrain,
        stars: starMap(),
      });
      state.cup = { key, plan, opponent: cup.homeId === teamId ? cup.awayName : cup.homeName, known: !!prof };
      if (!state.cupPick || !plan.variants.some((v) => v.key === state.cupPick)) state.cupPick = plan.recommended;
    } catch {
      state.cup = null;
    }
    renderTrainingWeek();
    // Trainingsplätze und Warnungen hängen vom zweiten Spiel ab
    app.renderPlan();
    renderLineup();
  }, 60);
}

/** Aufstellung des zweiten Spiels: gewählte Pokalvariante oder Freundschaftsspiel */
export function secondLineup(): { kind: "pokal" | "freundschaft"; lineup: Lineup } | null {
  const hrf = state.hrf;
  if (!hrf) return null;
  const { cup } = weekMatches();
  if (cup) {
    const v = state.cup?.plan.variants.find((x) => x.key === state.cupPick) ?? state.cup?.plan.variants.find((x) => x.key === state.cup?.plan.recommended);
    if (!v) return null;
    return { kind: "pokal", lineup: { ...completeLineup(v.positions, hrf.players, state.settings, bruisedOk()), formation: v.formation } };
  }
  return state.friendly ? { kind: "freundschaft", lineup: state.friendly.lineup } : null;
}


export function renderTrainingWeek() {
  tierCache = null;
  scheduleCup();
  const hrf = state.hrf!;
  const t = TRAININGS[hrf.team.trainingType];
  const out = $("#friendlyOut");
  if (!t || !state.week) {
    out.innerHTML = `<p class="sub">In den HO-Daten ist kein Training eingestellt.</p>`;
    forgottenNames = null;
    setBoard("training", null);
    app.renderWeekPlan();
    return;
  }
  const w = state.week.window;
  const { league, cup, friendly } = weekMatches();
  const byId = playersById();
  const lc = leagueChoice();
  const second = secondLineup();
  const leaguePositions = league ? state.manual : [];
  const tiers = squadTiers();
  tierCache = tiers;
  const rows = weekRows(hrf.players, tiers, t, state.week.played, leaguePositions, second?.lineup.positions ?? []);
  const fullCount = rows.filter((r) => r.factor >= 1).length;
  const halfCount = rows.filter((r) => r.factor > 0 && r.factor < 1).length;
  const maxFull = 2 * maxTrainingSlots(t).full;
  const list = (xs: string[]) => xs.map((x) => SECTOR_TRAIN_DE[x] ?? x).join(", ");
  $("#friendlySub").textContent = `Trainingswoche ${fmtDate(w.start)} bis ${fmtDate(w.end)}`;

  const playedNow = rows.filter((r) => weekFactor(state.week!.played.get(r.player.id)) >= DONE_FACTOR).length;
  setBoard("training", {
    head: [{ text: t.name }],
    ticker: [`Schon gespielt: ${playedNow}`, `geplant: ${fullCount} von ${maxFull}`, "Trainingsupdate", { text: fmtDateTime(w.end), raw: true }],
    until: w.end,
  });

  // Kopf mit Zeitleiste
  const now = Date.now();
  const steps: { d: Date; t: string; x: string }[] = [{ d: w.start, t: "Trainingsupdate", x: "neue Woche beginnt" }];
  const playedLeague = !league && [...state.week.played.values()].some((m) => m.sources.length);
  if (league) steps.push({ d: league.date, t: "Ligaspiel", x: "A-Kader, stärkste Elf" });
  else if (playedLeague) steps.push({ d: w.start, t: "Ligaspiel", x: "schon gespielt" });
  if (cup) steps.push({ d: cup.date, t: "Pokalspiel", x: "Sieg und Training abwägen" });
  else if (friendly) steps.push({ d: friendly.date, t: "Freundschaftsspiel", x: "nur Training, B-Kader" });
  else steps.push({ d: new Date(Math.min(w.end.getTime() - 864e5, Math.max(now, (league?.date.getTime() ?? now) + 2 * 864e5))), t: "Freundschaftsspiel", x: "nur Training, B-Kader" });
  steps.push({ d: w.end, t: "Trainingsupdate", x: "Minuten werden gezählt" });
  const timeline = steps
    .map((s, i) => {
      const cls = s.d.getTime() <= now || (i === 1 && playedLeague) ? "done" : steps.slice(0, i).every((p) => p.d.getTime() <= now) ? "now" : "";
      return `<div class="tw-tl ${cls}"><span class="dot"></span><div class="d">${s.t === "Freundschaftsspiel" && !friendly ? "frei wählbar" : fmtDateTime(s.d)}</div><div class="t">${esc(s.t)}</div><div class="x">${esc(s.x)}</div></div>`;
    })
    .join("");
  // schon gespielt (laut HRF) gegenüber nur geplant (eigene Aufstellungen)
  const playedFactor = (id: number) => weekFactor(state.week!.played.get(id));
  const playedFull = playedNow;
  const meter = Array.from({ length: maxFull }, (_, i) => `<i class="${i < playedFull ? "f" : i < fullCount ? "p" : ""}"></i>`).join("");
  const hero = `<div class="tw-hero">
    <div>
      <div class="k">Eingestelltes Training</div>
      <div class="big">${esc(t.name)}</div>
      <div class="sub2">Voll: ${esc(list(t.full))}${t.partly.length ? ` · halb: ${esc(list(t.partly))}` : ""}<br>Nächstes Update ${app.countdown(w.end)}</div>
      <div class="tw-meter" title="voll: dunkel = schon gespielt, hell = geplant">${meter}</div>
      <div class="sub2">Schon gespielt: <b>${playedFull}</b> voll trainiert · geplant: <b>${fullCount}</b> von höchstens ${maxFull} voll${halfCount ? `, ${halfCount} halb` : ""}</div>
    </div>
    <div class="tw-timeline">${timeline}</div>
  </div>`;

  // Ligaspiel
  let leagueCard = "";
  if (league) {
    const cur = formationCode(state.manual);
    const shown = lc ? lc.options.filter((o) => o === lc.best || o === lc.pick || o.hatStats >= lc.best.hatStats * 0.97).slice(0, 4) : [];
    const cards = shown
      .map(
        (o) => `<button type="button" class="tw-fc${o === lc!.pick ? " reco" : ""}${o.formation === cur ? " on" : ""}" data-twform="${o.formation}">
        ${o === lc!.pick ? `<span class="tf-reco">Empfehlung</span>` : ""}<b>${formationLabel(o.formation)}</b>
        <span>${o.hatStats.toFixed(0)} HatStats${o === lc!.best ? " · stärkste" : ""}</span>
        <span class="tf-dots">${"<i></i>".repeat(o.full)}${'<i class="half"></i>'.repeat(o.partly)}</span>
        <span class="muted">${slotText(o)} · Erf. ${o.experience}</span></button>`,
      )
      .join("");
    const lineupChips = state.manual
      .slice()
      .sort((a, b) => a.role - b.role)
      .map((p) => {
        const pl = byId.get(p.playerId);
        const lvl = trainingFor(p.role, t);
        return `<span class="tw-pl${lvl === "voll" ? " tr" : lvl === "teilweise" ? " half" : ""}">${tierBadge(p.playerId)}${starHtml(p.playerId)}${esc((pl?.name ?? "?").split(" ").slice(-1)[0])} <i>${positionShort(p.role)}</i></span>`;
      })
      .join("");
    const differs = lc && cur !== lc.pick.formation;
    leagueCard = `<div class="card tw-card"><header><h3>1. Ligaspiel · ${fmtDateTime(league.date)}</h3><span class="tw-goal">Ziel: Sieg, dann Training</span></header>
      ${lc ? `<div class="tw-forms">${cards}</div><p class="sub">${esc(lc.reason)}</p>` : `<p class="sub">Formationen werden gerechnet …</p>`}
      <div class="tw-sub">Deine Aufstellung (Aufstellungsseite) · ${formationLabel(cur)}</div>
      <div class="tw-lineup">${lineupChips}</div>
      ${differs ? `<p><button class="btn primary" data-twapply="${lc!.pick.formation}">${formationLabel(lc!.pick.formation)} in die Aufstellung übernehmen</button></p>` : ""}
    </div>`;
  } else {
    leagueCard = `<div class="card tw-card"><header><h3>1. Ligaspiel</h3><span class="tw-goal">Ziel: Sieg, dann Training</span></header>
      <p class="sub">${playedLeague ? "Das Ligaspiel dieser Trainingswoche ist schon gespielt. Wer dabei trainiert hat, steht unten als „gespielt“." : "In dieser Trainingswoche steht kein Ligaspiel mehr an."}</p></div>`;
  }

  // Zweites Spiel
  let secondCard = "";
  const chips = (positions: FieldPosition[]) =>
    positions
      .slice()
      .sort((a, b) => a.role - b.role)
      .map((p) => {
        const lvl = trainingFor(p.role, t);
        return `<span class="tw-pl${lvl === "voll" ? " tr" : lvl === "teilweise" ? " half" : ""}">${tierBadge(p.playerId)}${starHtml(p.playerId)}${esc((byId.get(p.playerId)?.name ?? "?").split(" ").slice(-1)[0])} <i>${positionShort(p.role)}</i></span>`;
      })
      .join("");
  const pct = (x: number | null) => (x === null ? "–" : `${Math.round(x * 100)} %`);
  if (cup) {
    const C = state.cup;
    const opp = cup.homeId === hrf.team.teamId ? cup.awayName : cup.homeName;
    const head = `<header><h3>2. Spiel: Pokal · ${fmtDateTime(cup.date)}</h3><span class="tw-goal b">Sieg + möglichst viel Training</span></header>`;
    if (!C) secondCard = `<div class="card tw-card">${head}<p class="sub">Pokalvarianten gegen ${esc(opp)} werden gerechnet …</p></div>`;
    else {
      const v = C.plan.variants.find((x) => x.key === state.cupPick) ?? C.plan.variants[0];
      const table = `<table class="tw-cmp"><thead><tr><th>Variante</th><th>Formation</th><th>${C.known ? "Siegchance" : "HatStats"}</th><th>neu trainiert</th></tr></thead><tbody>${C.plan.variants
        .map(
          (x) => `<tr class="${x.key === C.plan.recommended ? "rec" : ""}${x.key === v.key ? " on" : ""}" data-twcup="${x.key}"><td>${esc(x.label)}${x.key === C.plan.recommended ? ` <span class="tf-reco">Empfehlung</span>` : ""}</td><td>${formationLabel(x.formation)}</td><td>${C.known ? pct(x.win) : x.hatStats.toFixed(0)}</td><td>${x.newTrainees}</td></tr>`,
        )
        .join("")}</tbody></table>`;
      secondCard = `<div class="card tw-card">${head}
        <p class="sub">Gegner ${esc(C.opponent)}${C.known ? "" : " · keine Bewertungen bekannt, verglichen wird die eigene Stärke"}. Zeile antippen, um eine Variante zu wählen.</p>
        ${table}<p class="sub">${esc(C.plan.reason)}</p>
        <div class="tw-sub">${esc(v.label)} · ${formationLabel(v.formation)}</div><div class="tw-lineup">${chips(v.positions)}</div></div>`;
    }
  } else if (state.friendly) {
    const F = state.friendly;
    secondCard = `<div class="card tw-card"><header><h3><span>2. Spiel: Freundschaftsspiel</span>${friendly ? ` · ${fmtDateTime(friendly.date)}` : ""}</h3><span class="tw-goal b">Nur Training</span></header>
      <p class="sub">Der Sieg ist egal. Die ${maxTrainingSlots(t).full} Trainingsplätze bekommen die Spieler mit dem größten Trainingsnutzen (jung, „${esc(t.name)}“ hoch im Profil, Fertigkeit noch niedrig), die diese Woche noch nicht voll trainiert sind. Freundschaftsspiele gehen nur ohne Pokalspiel in der Woche.</p>
      <div class="tw-sub">Vorschlag · ${formationLabel(F.lineup.formation)} · ${F.trainedInFriendly.length} Trainingsplätze</div>
      <div class="tw-lineup">${chips(F.lineup.positions)}</div></div>`;
  }

  // Kader-Tabellen
  const suggested = suggestedTiers();
  const status = (r: WeekRow) => {
    const p = r.player;
    if (p.injury > 0) return statusChip("critical", `verletzt ${p.injury} W.`, "+");
    if (state.noTrain.has(p.id) && r.factor === 0) return `<span class="tw-nt" title="Auf der Liste „Nicht trainieren“">nicht trainieren</span>`;
    // Status = schon gespielt (laut HRF); was nur geplant ist, steht hell daneben
    const pf = playedFactor(p.id);
    const planned = r.factor > pf + 0.05 ? `<span class="tw-plan" title="Geplant mit deiner Liga-Aufstellung und dem zweiten Spiel, noch nicht gespielt">${r.factor >= 1 ? "voll" : `${Math.round(r.factor * 100)} %`} geplant</span>` : "";
    if (pf >= DONE_FACTOR) return statusChip("good", "voll", "✓");
    if (pf > 0) return `${statusChip("warning", `${Math.round(pf * 100)} %`, "½")}${planned ? ` ${planned}` : ""}`;
    if (planned) return planned;
    if (p.injury === 0 && !bruisedOk()) return statusChip("warning", "angeschlagen", "!");
    const kt = p.keeper >= Math.max(p.defending, p.playmaking, p.winger, p.scoring, p.passing);
    if (kt && t.skill !== "keeper") return `<span class="muted">Torwart</span>`;
    return r.benefit >= 3 ? `<span class="tw-open" title="In dieser Trainingswoche ist noch kein Trainingsplatz für ihn geplant">offen</span>` : `<span class="muted">kein</span>`;
  };
  const slot = (role: number, src: string[] = []) => {
    if (!role) return src.length ? `<span class="tw-slot played" title="${esc(src.join(", "))}">gespielt</span>` : `<span class="muted">–</span>`;
    const lvl = trainingFor(role, t);
    return `<span class="tw-slot${lvl === "voll" ? " v" : lvl === "teilweise" ? " h" : ""}">${positionShort(role)}</span>`;
  };
  const maxB = Math.max(1, ...rows.map((r) => r.benefit));
  const table = (tier: SquadTier) => {
    const rs = rows.filter((r) => r.tier === tier);
    if (!rs.length) return `<p class="sub">Keine Spieler.</p>`;
    return `<div class="scroll"><table class="tw-sq"><thead><tr><th>Spieler</th><th>Alter</th><th title="${esc(t.name)}: aktueller Wert der trainierten Fertigkeit">Wert</th><th>Nutzen</th><th>Liga</th><th>2. Spiel</th><th>Woche</th><th>Kader</th></tr></thead><tbody>${rs
      .map((r) => {
        const p = r.player;
        const own = state.squadOwn[p.id];
        const seg = tierButtons(p.id, r.tier, "data-twtier");
        return `<tr${state.noTrain.has(p.id) ? ' class="nt"' : ""}><td><span class="tw-name">${miniFace(p)}<button type="button" class="linkbtn pname-link" data-detail="${p.id}">${esc(p.name)}</button>${starHtml(p.id, true)}${own && own !== suggested.get(p.id) ? ` <span class="muted" title="von dir zugeordnet">✎</span>` : ""}</span></td><td>${p.age}</td><td>${p[t.skill]}</td>
          <td><span class="tw-nb" style="width:${Math.max(3, Math.round((56 * r.benefit) / maxB))}px" title="Trainingsnutzen ${r.benefit.toFixed(1)}"></span></td>
          <td>${slot(r.leagueRole, r.playedSources)}</td><td>${slot(r.secondRole)}</td><td>${status(r)}</td><td><span class="kd-seg">${seg}</span></td></tr>`;
      })
      .join("")}</tbody></table></div>`;
  };
  const count = (x: SquadTier) => rows.filter((r) => r.tier === x).length;
  const forgot = forgotten(rows, t, 3, state.noTrain).filter((r) => r.player.injury < 0);
  forgottenNames = forgot.map((r) => r.player.name);
  const ownCount = Object.keys(state.squadOwn).length;
  const squads = `<div class="tw-squads">
    <div class="card tw-card"><header><h3><span class="kd kd-A">A</span> A-Kader <span class="muted">Stammelf, ${count("A")}</span></h3></header>${table("A")}</div>
    <div class="card tw-card"><header><h3><span class="kd kd-B">B</span> B-Kader <span class="muted">Trainingsgruppe, ${count("B")}</span></h3></header>${table("B")}</div>
  </div>
  <div class="card tw-card"><header><h3><span class="kd kd-R">–</span> Rest <span class="muted">${count("R")}</span></h3>
    <span class="sub">Dieselbe Einteilung wie in der <a href="#kaderplanung">Kaderplanung</a>: A = deine Liga-Elf, B = Ersatz, Trainees und Talente. ${ownCount ? `${ownCount} von dir geändert · <button type="button" class="linkbtn" id="twResetTiers">Vorschlag wiederherstellen</button>` : "Mit B / – änderst du sie."}</span></header>${table("R")}</div>`;
  const alert = forgot.length
    ? `<div class="tw-alert"><b>Nicht vergessen:</b> ${forgot
        .slice(0, 6)
        .map((r) => `${esc(r.player.name)} (${r.player.age})`)
        .join(", ")} ${forgot.length === 1 ? "hat spürbaren Trainingsnutzen und bekommt" : "haben spürbaren Trainingsnutzen und bekommen"} diese Woche kein Training. Nächste Woche zuerst einplanen${fullCount >= maxFull ? " (diese Woche sind alle Plätze belegt)" : " oder im zweiten Spiel auf eine Trainingsposition stellen"}.</div>`
    : `<div class="tw-alert ok">Niemand mit spürbarem Trainingsnutzen geht diese Woche leer aus.</div>`;
  const rules = `<details class="more"><summary>So zählt „${esc(t.name)}“</summary><p class="sub">Voll: ${esc(list(t.full))}.${t.partly.length ? ` Halb: ${esc(list(t.partly))}.` : ""} Die Minuten aller Spiele einer Woche werden addiert, höchstens 90 zählen, Minuten auf voller Position zuerst. Wer im Ligaspiel schon 90 Minuten voll trainiert hat, gewinnt im zweiten Spiel nichts mehr dazu. „gespielt“ kommt aus dem HO-Download (letztes Spiel je Spieler).</p></details>`;

  // Liste „Nicht trainieren“: Spieler, die verkauft oder entlassen werden, bekommen keine Trainingsplätze mehr
  const ntPlayers = hrf.players.filter((p) => state.noTrain.has(p.id)).sort((a, b) => a.name.localeCompare(b.name));
  const ntOptions = hrf.players
    .filter((p) => !state.noTrain.has(p.id))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => `<option value="${p.id}">${esc(p.name)} (${p.age})</option>`)
    .join("");
  const noTrainCard = `<div class="card tw-card" id="noTrainCard"><header><h3>Nicht trainieren <span class="muted">Verkauf oder Entlassung, ${ntPlayers.length}</span></h3></header>
    <p class="sub">Wer hier steht, bekommt keine Trainingsplätze mehr, weder über den Knopf „B-Kader“ noch im B-Kader-Vorschlag, in der Pokal- und Freundschaftsspiel-Planung oder unter „Nicht vergessen“. Aufstellen kannst du ihn weiterhin, etwa in der Liga; „Noch nicht gespielt“ lässt ihn aber weg. Die Liste bleibt im Browser gespeichert.</p>
    <div class="nt-box">${ntPlayers.map((p) => `<span class="nt-chip">${miniFace(p)}${esc(p.name)}<button type="button" data-ntdel="${p.id}" title="Von der Liste nehmen" aria-label="${esc(p.name)} von der Liste nehmen">✕</button></span>`).join("") || `<span class="muted">Noch niemand.</span>`}
      <label class="nt-add"><select id="ntAdd"><option value="">+ Spieler hinzufügen …</option>${ntOptions}</select></label></div></div>`;

  // Abgeschlossene Woche: Spiele gespielt, Update steht noch aus. Diese Seite plant dann schon die nächste Woche.
  let closedCard = "";
  const cw = app.closedWeek();
  if (cw) {
    const names = (rs: Player[], extra?: (p: Player) => string) => rs.map((p) => `${esc(p.name)}${extra ? extra(p) : ""}`).join(", ");
    const f = (p: Player) => weekFactor(cw.played.get(p.id));
    const isKeeper = (p: Player) => p.keeper >= Math.max(p.defending, p.playmaking, p.winger, p.scoring, p.passing);
    const full = hrf.players.filter((p) => f(p) >= DONE_FACTOR);
    const half = hrf.players.filter((p) => f(p) > 0 && f(p) < DONE_FACTOR);
    const missed = hrf.players
      .filter((p) => f(p) === 0 && trainingPriority(p, t) >= 3 && !p.transferListed && !state.noTrain.has(p.id) && (t.skill === "keeper" || !isKeeper(p)))
      .sort((a, b) => trainingPriority(b, t) - trainingPriority(a, t));
    closedCard = `<div class="card tw-card tw-closed"><header><h3>Woche bis ${fmtDate(cw.window.end)} abgeschlossen</h3><span class="tw-goal">Update ${fmtDateTime(cw.window.end)}</span></header>
      <p class="sub">Die Spiele dieser Trainingswoche sind gespielt. Das Training wird im Update am ${fmtDateTime(cw.window.end)} verrechnet, ändern lässt sich daran nichts mehr. Alles darunter plant schon die nächste Woche (${fmtDate(w.start)} bis ${fmtDate(w.end)}).</p>
      <ul class="tw-closed-list">
        <li>${statusChip("good", `voll trainiert: ${full.length}`, "✓")} ${names(full) || "–"}</li>
        ${half.length ? `<li>${statusChip("warning", `halb: ${half.length}`, "½")} ${names(half, (p) => ` (${Math.round(f(p) * 100)} %)`)}</li>` : ""}
        <li>${statusChip("critical", `verpasst: ${missed.length}`, "✕")} ${names(missed) || "–"}${missed.length ? ` <span class="muted">(spürbarer Trainingsnutzen, aber kein Training: nächste Woche zuerst einplanen)</span>` : ""}</li>
      </ul>
      <p class="sub">Grundlage ist das letzte Spiel je Spieler laut HO-Download. Hat jemand in beiden Spielen gespielt, zählt nur das letzte.</p></div>`;
  }

  out.innerHTML = `${closedCard}${hero}<div class="tw-games">${leagueCard}${secondCard}</div>${app.traineeAlert()}${alert}${noTrainCard}${squads}${rules}`;
  const dl = $<HTMLButtonElement>("#dlFriendly");
  dl.textContent = second?.kind === "pokal" ? "Pokal-Aufstellung für HO speichern" : "Freundschaftsspiel für HO speichern";
  $("#friendlyIdLabel").firstChild!.textContent = second?.kind === "pokal" ? "Spiel-ID Pokalspiel" : "Spiel-ID Freundschaftsspiel";
  const secondMatch = second?.kind === "pokal" ? cup : friendly;
  if (secondMatch) $<HTMLInputElement>("#friendlyMatchId").value ||= String(secondMatch.id);
  app.renderWeekPlan();
}

/** Spielerbild klein für Tabellen der Trainingswoche (Fläche in Kaderfarbe) */
export function miniFace(p: Player): string {
  return `<span class="tw-av token av tk-${tierOf(p.id) ?? "R"}">${tokenFace(p)}</span>`;
}

export function initTrainingWeek() {
  state.squadOwn = loadOwnSquads();
  state.noTrain = loadNoTrain();
  const noTrainChanged = () => {
    saveNoTrain();
    tierCache = null;
    app.refreshFriendly();
    renderTrainingWeek();
    renderLineup();
    squadPlanChanged();
  };
  const squadPlanChanged = () => {
    refreshSquadPlan();
    app.renderPlan();
  };
  $("#training").addEventListener("change", (e) => {
    const el = e.target as HTMLSelectElement;
    if (el.id !== "ntAdd" || !el.value) return;
    state.noTrain.add(Number(el.value));
    noTrainChanged();
  });
  $("#training").addEventListener("click", (e) => {
    const el = e.target as HTMLElement;
    const ntDel = el.closest<HTMLElement>("[data-ntdel]");
    if (ntDel) {
      state.noTrain.delete(Number(ntDel.dataset.ntdel));
      noTrainChanged();
      return;
    }
    const tierBtn = el.closest<HTMLElement>("[data-twtier]");
    if (tierBtn) {
      const [id, tier] = tierBtn.dataset.twtier!.split(":");
      setOwnTier(Number(id), tier as SquadTier);
      renderTrainingWeek();
      renderLineup();
      squadPlanChanged();
      return;
    }
    if (el.closest("#twResetTiers")) {
      state.squadOwn = {};
      saveOwnSquads();
      renderTrainingWeek();
      renderLineup();
      squadPlanChanged();
      return;
    }
    const cupRow = el.closest<HTMLElement>("[data-twcup]");
    if (cupRow) {
      state.cupPick = cupRow.dataset.twcup as CupVariant["key"];
      renderTrainingWeek();
      return;
    }
    const f = el.closest<HTMLElement>("[data-twapply], [data-twform]");
    if (f) {
      const code = f.dataset.twapply ?? f.dataset.twform!;
      // beste Elf nach HatStats in dieser Formation: Optionen passend setzen, Formation bleibt fest
      resetLineupOptions();
      state.vsOpp = false;
      state.formationLocked = true;
      state.formation = code;
      state.manual = formationPositions();
      state.manualEdited = true;
      state.pick = null;
      state.choices = {};
      state.fit = { positions: state.manual.map((p) => ({ ...p })), formation: code, note: `<b>Stärkste Elf nach HatStats: ${formationLabel(code)}.</b>` };
      editorChanged();
      renderTrainingWeek();
      toast(`Ligaaufstellung: beste Elf in ${formationLabel(code)}.`);
    }
  });
}

export function set_tierCache(v: typeof tierCache) {
  tierCache = v;
}
