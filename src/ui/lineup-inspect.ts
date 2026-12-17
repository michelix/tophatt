// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Spielerkarte neben dem Feld, Ansehen/Ändern-Modus und Bedienung des Aufstellungs-Editors (aus main.ts).

import { type Player, type BenchSlot } from "../core/model";
import { formationLabel, behavioursFor } from "../core/optimizer";
import { playerPositionRating } from "../core/rating";
import { TRAININGS, positionShort, weekFactor } from "../core/training";
import { TIER_NAME } from "../core/trainingweek";
import { DEV_SKILL_DE, type DevSkill } from "../core/development";
import { avatarHtml } from "./avatar";
import { loc } from "../core/locale";
import { esc } from "./html";
import { $, state, myLineup, playersById, toast, startSkills, deNum, skillName } from "./app-state";
import { ROLE_DE, BEHAVIOUR_DE, BENCH_DE } from "./labels";
import { leagueChoice, tierOf } from "./trainingweek-view";
import { leaveTrainingMode, applyUnplayed, unplayedVsOpponent, formationPanelCollapsed, applyTrainingFormation, fillAgainstOpponent, formationPositions, trainBestActive, renderFormationPick, setBench, benchToField, flowClass, clearFlow, flowCands, drawFlow, poolHtml, renderLineup, placePlayer, removeRole, editorChanged, setBenchEmpty } from "./lineup-editor";
import { renderWeakness } from "./analysis-view";
import { readText, writeText } from "./storage";

// --- Spielerkarte neben dem Feld --------------------------------------------------------
// Maus darüber: Vorschau mit Linien · Klick: festgehalten mit Aktionen · Ziehen: nur Linien · Handy: Blatt von unten

export const STAR = "★";
/** Rückennummer; Hattrick nutzt 100 für „keine“ */
export const shirtNo = (p: Player) => (p.number && p.number > 0 && p.number < 100 ? p.number : 0);
export let inspectKey = "";

/** Was die Karte gerade zeigt: festgehaltener Spieler (Auswahl) oder Vorschau */
export function inspectTarget(): { pid: number; pinned: boolean; pick: Pick } | null {
  if (state.dragging || !state.hrf) return null;
  const pick = state.pick;
  if (pick?.kind === "slot") {
    const pid = state.manual.find((x) => x.role === pick.role)?.playerId;
    return pid ? { pid, pinned: true, pick } : null;
  }
  if (pick?.kind === "bench") return { pid: myLineup().bench[pick.slot] ?? 0, pinned: true, pick };
  if (pick?.kind === "pool") return { pid: pick.id, pinned: true, pick };
  if (state.inspectPreview) return { pid: state.inspectPreview, pinned: false, pick: null };
  return null;
}
export type Pick = (typeof state)["pick"];

export function renderInspect() {
  const box = document.querySelector<HTMLElement>("#inspectOut");
  const ed = document.querySelector<HTMLElement>("#aufstellung .editor");
  if (!box || !ed) return;
  const t = inspectTarget();
  const key = t ? `${t.pinned ? "p" : "v"}:${JSON.stringify(t.pick)}:${t.pid}` : "";
  if (t?.pinned && key !== inspectKey) {
    state.inspectTab = "card";
    // Handy: erst klein (Feld bleibt sichtbar), Griff oben vergrößert
    state.inspectSmall = window.matchMedia("(max-width:860px)").matches;
  }
  inspectKey = key;
  if (!t) {
    box.hidden = true;
    box.innerHTML = "";
    ed.classList.remove("inspecting");
    document.body.classList.remove("inspect-open");
    return;
  }
  const list = t.pinned && state.inspectTab === "list";
  const tabs = t.pinned
    ? `<div class="ic-tabs" role="tablist"><button type="button" data-itab="card" aria-pressed="${!list}">Spielerkarte</button><button type="button" data-itab="list" aria-pressed="${list}">Liste der Spieler</button></div>`
    : "";
  box.hidden = false;
  box.classList.toggle("listmode", list);
  box.classList.toggle("small", state.inspectSmall);
  box.innerHTML = tabs + (list ? "" : inspectCardHtml(t.pid, t.pinned, t.pick));
  ed.classList.toggle("inspecting", !list);
  document.body.classList.toggle("inspect-open", t.pinned && !list && window.matchMedia("(max-width:860px)").matches);
}

export function inspectCardHtml(pid: number, pinned: boolean, pick: Pick): string {
  const hrf = state.hrf!;
  const p = playersById().get(pid);
  const handle = `<button type="button" class="ic-handle" data-ismall aria-label="${state.inspectSmall ? "Karte vergrößern" : "Karte verkleinern"}"><i></i></button>`;
  if (!p) {
    // leerer Bankplatz
    if (pick?.kind !== "bench") return "";
    const own = pick.slot in (state.choices.bench ?? {});
    return `${handle}<div class="ic-top"><div class="ic-id"><h4>Platz frei</h4><div class="ic-sub">Bank: ${BENCH_DE[pick.slot]}</div></div><button type="button" class="ic-pin on pm-close" aria-label="Schließen">× schließen</button></div>
      ${own ? `<div class="ic-act"><button data-bench-auto="${pick.slot}">Automatisch wählen</button></div>` : ""}
      <div class="ic-tip" style="padding-top:8px">Spieler aus der Liste antippen: kommt auf diesen Platz.</div>`;
  }
  const t = TRAININGS[hrf.team.trainingType];
  const tier = tierOf(p.id) ?? "R";
  const onField = state.manual.find((x) => x.playerId === p.id);
  const C = myLineup();
  const bench = (Object.keys(C.bench) as BenchSlot[]).find((k) => C.bench[k] === p.id);
  const where = onField ? ROLE_DE[onField.role] : bench ? `Bank: ${BENCH_DE[bench]}` : "nicht aufgestellt";
  const pin = pinned
    ? `<button type="button" class="ic-pin on pm-unpin" title="Pin lösen: Karte bleibt als Vorschau offen (Esc schließt sie)">📌 festgehalten ×</button>`
    : `<span class="ic-pin" title="Spieler anklicken, um die Karte festzuhalten">Vorschau</span>`;
  const lvl = (v: number) => (v >= 7 ? "" : v >= 5 ? "y" : "r");
  const bar = (v: number, max: number, cls = "") => `<span class="ic-bar"><i class="${cls}" style="width:${Math.min(100, (v / max) * 100).toFixed(1)}%"></i></span>`;

  const chips: string[] = [];
  const wk = state.week?.played.get(p.id);
  const wf = weekFactor(wk);
  if (t && wf >= 1) chips.push(`<span>✓ diese Woche ${esc(t.name)} trainiert</span>`);
  else if (t && wf > 0) chips.push(`<span class="w">½ diese Woche ${esc(t.name)}</span>`);
  if (p.injury > 0) chips.push(`<span class="b">verletzt, ${p.injury} ${p.injury === 1 ? "Woche" : "Wochen"}</span>`);
  else if (p.injury === 0) chips.push(`<span class="w">angeschlagen</span>`);
  if (p.cards >= 3) chips.push(`<span class="b">gesperrt</span>`);
  else if (p.cards > 0) chips.push(`<span class="w">${p.cards} ${p.cards === 1 ? "Gelbe Karte" : "Gelbe Karten"}</span>`);
  if (C.captainId === p.id) chips.push(`<span>Kapitän</span>`);
  if (C.setPiecesId === p.id) chips.push(`<span>Standards</span>`);

  const start = startSkills(p);
  const skills: DevSkill[] = ["keeper", "defending", "playmaking", "winger", "passing", "scoring", "setPieces"];
  const trained = t?.skill;
  const skillRows = [...skills]
    .sort((a, b) => (a === trained ? -1 : b === trained ? 1 : start[b] - start[a]))
    .map((k) => {
      const v = start[k];
      return `<div class="ic-sk${k === trained ? " tr" : ""}"><span>${DEV_SKILL_DE[k]}</span>${bar(v, 20)}<span class="n">${deNum(v, Number.isInteger(v) ? 0 : 1)}</span><span class="w">${skillName(v)}</span></div>`;
    })
    .join("");

  const { cands, best } = flowCands(p, onField?.role);
  const posChips = [
    onField ? `<b class="here" title="spielt hier">${ROLE_DE[onField.role]} ${deNum(playerPositionRating(p, onField.role, onField.behaviour))} · spielt hier</b>` : "",
    ...cands.slice(0, onField ? 4 : 5).map((c) => `<b class="${flowClass(c.rel / best)}">${ROLE_DE[c.role]} ${deNum(c.val)}</b>`),
  ].join("");

  const last =
    p.lastMatchDate && (p.lastMatchMinutes ?? 0) > 0
      ? `${p.lastMatchRating ? `<span class="stars" aria-label="${deNum(p.lastMatchRating)} Sterne">${STAR.repeat(Math.max(1, Math.floor(p.lastMatchRating)))}${p.lastMatchRating % 1 ? "½" : ""}</span><b>${deNum(p.lastMatchRating)}</b>` : ""}<span>${new Date(p.lastMatchDate.replace(" ", "T")).toLocaleDateString(loc(), { day: "2-digit", month: "2-digit" })} · ${esc(positionShort(p.lastMatchPosition) || "–")} · ${p.lastMatchMinutes} Min.</span>`
      : `<span class="muted">kein Spiel bekannt</span>`;

  let actions = "";
  // Verhalten (offensiv, defensiv, zur Mitte, nach außen) mit Positionsstärke, in beiden Modi umstellbar
  const bhRow = (role: number, cur: number) => {
    const opts = behavioursFor(role as never);
    return opts.length > 1
      ? `<div class="ic-bh"><span class="lbl">Verhalten</span>${opts
          .map((b) => `<button data-bh="${b}" data-bhrole="${role}" aria-pressed="${b === cur}">${BEHAVIOUR_DE[b] || "normal"} <small>${deNum(playerPositionRating(p, role as never, b))}</small></button>`)
          .join("")}</div>`
      : "";
  };
  if (pinned && !state.editMode) {
    actions = `${onField ? bhRow(onField.role, onField.behaviour) : ""}<div class="ic-act"><button data-detail="${p.id}">Ganze Entwicklung →</button><button data-setmode="edit">✎ Ändern einschalten</button></div>
      <div class="ic-tip ic-more">Ansehen: einen anderen Spieler antippen zeigt seine Karte. Zum Setzen, Tauschen oder Kapitän auf „Ändern“ schalten.</div>`;
  } else if (pinned && pick?.kind === "slot" && onField) {
    actions = `${bhRow(pick.role, onField.behaviour)}<div class="ic-act">
      <button data-cap="${p.id}" aria-pressed="${C.captainId === p.id}">${C.captainId === p.id ? "✓ Kapitän" : "Zum Kapitän"}</button>
      <button data-sp="${p.id}" aria-pressed="${C.setPiecesId === p.id}">${C.setPiecesId === p.id ? "✓ Standards" : "Standards schießen"}</button>
      <button class="pm-out" data-remove="${pick.role}">Vom Feld nehmen</button>
      <button data-detail="${p.id}">Ganze Entwicklung →</button></div>
      <div class="ic-tip ic-more">Zum Tauschen eine andere Position oder einen Bankplatz antippen, oder einen Spieler aus der Liste wählen.</div>`;
  } else if (pinned && pick?.kind === "bench") {
    const own = pick.slot in (state.choices.bench ?? {});
    actions = `<div class="ic-act">${own ? `<button data-bench-auto="${pick.slot}">Automatisch wählen</button>` : ""}<button data-bench-empty="${pick.slot}">Platz leer lassen</button><button data-detail="${p.id}">Ganze Entwicklung →</button></div>
      <div class="ic-tip ic-more">Position auf dem Feld antippen: er spielt dort von Anfang an. Einen Spieler aus der Liste wählen: er kommt auf diesen Platz.</div>`;
  } else if (pinned) {
    actions = `<div class="ic-act"><button data-detail="${p.id}">Ganze Entwicklung →</button></div>
      <div class="ic-tip ic-more">Position oder Bankplatz antippen, um ihn dorthin zu setzen. Die Linien zeigen, wo er am besten passt.</div>`;
  }

  return `${handle}<div class="ic-top"><div class="ic-av tk-${tier}">${avatarHtml(p.id, state.ho?.avatars, shirtNo(p))}</div>
      <div class="ic-id"><h4>${shirtNo(p) ? `<small>${shirtNo(p)}</small>` : ""}${esc(p.name)}</h4>
        <div class="ic-sub">${p.age} Jahre, ${p.ageDays} Tage · ${esc(where)} · ${TIER_NAME[tier]}</div>
        <div class="ic-kv"><span>TSI <b>${p.tsi.toLocaleString(loc())}</b></span><span>Gehalt <b>${p.salary.toLocaleString(loc())} €</b></span><span>Erfahrung <b>${skillName(p.experience)}</b> · Führung <b>${skillName(p.leadership)}</b></span>${p.specialtyLabel ? `<span>✦ <b>${esc(p.specialtyLabel)}</b></span>` : ""}</div>
      </div>${pin}</div>
    <div class="ic-fk"><span>Form</span>${bar(p.form, 8, lvl(p.form))}<b>${p.form} ${skillName(p.form)}</b><span>Kondition</span>${bar(p.stamina, 9, lvl(p.stamina))}<b>${p.stamina} ${skillName(p.stamina)}</b></div>
    ${chips.length ? `<div class="ic-chips">${chips.join("")}</div>` : ""}
    <div class="ic-more">
    <div class="ic-sec"><h5>Fähigkeiten</h5>${skillRows}</div>
    ${posChips ? `<div class="ic-sec"><h5>Passt am besten · gleiche Farben wie die Linien</h5><div class="ic-pos">${posChips}</div></div>` : ""}
    <div class="ic-sec ic-last"><span class="muted">Letzte Bewertung</span>${last}</div>
    </div>
    ${actions}`;
}

export function inspectClick(el: HTMLElement) {
  const sm = el.closest<HTMLElement>("[data-setmode]");
  if (sm) return setEditMode(sm.dataset.setmode === "edit");
  const tab = el.closest<HTMLElement>("[data-itab]");
  if (tab) {
    state.inspectTab = tab.dataset.itab === "list" ? "list" : "card";
    renderInspect();
    drawFlow();
    return;
  }
  if (el.closest("[data-ismall]")) {
    state.inspectSmall = !state.inspectSmall;
    renderInspect();
    return;
  }
  // Klick auf die Vorschau hält den Spieler fest
  if (!state.pick && state.inspectPreview) {
    const pid = state.inspectPreview;
    const pos = state.manual.find((x) => x.playerId === pid);
    const b = (Object.keys(myLineup().bench) as BenchSlot[]).find((k) => myLineup().bench[k] === pid);
    state.inspectPreview = null;
    state.pick = pos ? { kind: "slot", role: pos.role } : b ? { kind: "bench", slot: b } : { kind: "pool", id: pid };
    return renderLineup();
  }
  menuClick(el);
}

/** Umschalter Ansehen/Ändern: im Ansehen-Modus kann ein Klick nichts verändern */
export function setEditMode(on: boolean) {
  state.editMode = on;
  try {
    writeText("tophatt.editMode", on ? "1" : "");
  } catch {
    /* ohne Speicher geht es auch */
  }
  renderModeBar();
  renderLineup();
}

export function renderModeBar() {
  const box = document.querySelector<HTMLElement>("#modeSeg");
  if (!box) return;
  box.innerHTML = `<button type="button" data-setmode="view" class="${state.editMode ? "" : "on"}" aria-pressed="${!state.editMode}" title="Klick zeigt nur die Spielerkarte, nichts wird verändert">👁 Ansehen</button><button type="button" data-setmode="edit" class="${state.editMode ? "on" : ""}" aria-pressed="${state.editMode}" title="Klick setzt und tauscht Spieler, Ziehen ist erlaubt">✎ Ändern</button>`;
  document.querySelector("#aufstellung .editor")?.classList.toggle("editing", state.editMode);
  const hint = document.querySelector<HTMLElement>("#editorHint");
  if (hint)
    hint.textContent = state.editMode
      ? "Ändern: Spieler antippen, dann Ziel antippen, oder ziehen. Setzen und Tauschen ist aktiv."
      : "Ansehen: Maus auf einem Spieler zeigt seine Karte, Antippen hält sie fest. Nichts wird verändert.";
}

/** Maus über einem Spieler auf Feld oder Bank: nach kurzem Verweilen Vorschau und Linien */
export function initInspectHover() {
  const out = $("#pitchOut");
  const canHover = () => window.matchMedia("(hover:hover) and (min-width:861px)").matches;
  let showT = 0,
    hideT = 0;
  const hide = () => {
    clearTimeout(showT);
    clearTimeout(hideT);
    hideT = window.setTimeout(() => {
      if (!state.inspectPreview || state.pick || document.querySelector("#inspectOut:hover")) return;
      state.inspectPreview = null;
      state.flowPid = null;
      renderInspect();
      drawFlow();
    }, 350);
  };
  out.addEventListener("mouseover", (e) => {
    if (!canHover() || state.pick || state.dragging) return;
    const el = (e.target as HTMLElement).closest<HTMLElement>(".pitch.edit .slot[data-pid] .token, .bench .bslot[data-pid] .token");
    if (!el) return hide();
    const pid = Number(el.closest<HTMLElement>("[data-pid]")!.dataset.pid);
    clearTimeout(hideT);
    if (state.inspectPreview === pid) return;
    clearTimeout(showT);
    showT = window.setTimeout(() => {
      if (state.pick || state.dragging) return;
      state.inspectPreview = pid;
      state.flowPid = pid;
      renderInspect();
      drawFlow();
    }, state.inspectPreview ? 60 : 320);
  });
  out.addEventListener("mouseleave", hide);
  $("#inspectOut").addEventListener("mouseleave", () => state.inspectPreview && hide());
  // Fokus mit der Tastatur zeigt dieselbe Vorschau nicht; Klick/Enter wählt den Spieler wie bisher
}

/** Pin lösen: Auswahl aufheben, Karte und Linien bleiben als Vorschau stehen (Klick darauf hält sie wieder fest) */
export function unpinInspect() {
  const t = inspectTarget();
  if (!t?.pinned || !t.pid) return clearFlow();
  state.pick = null;
  state.inspectPreview = t.pid;
  state.flowPid = t.pid;
  renderLineup();
}

export function menuClick(el: HTMLElement) {
  const b = el.closest<HTMLElement>("button");
  if (!b) return;
  const d = b.dataset;
  if (b.classList.contains("pm-close")) return clearFlow();
  if (b.classList.contains("pm-unpin")) return unpinInspect();
  if (d.remove) return removeRole(Number(d.remove));
  const bhRole = d.bhrole ? Number(d.bhrole) : state.pick?.kind === "slot" ? state.pick.role : undefined;
  if (d.bh !== undefined && bhRole !== undefined) {
    const pos = state.manual.find((x) => x.role === bhRole);
    if (pos) pos.behaviour = Number(d.bh) as never;
    state.manualEdited = true;
    renderLineup();
    renderWeakness();
    return;
  }
  const keep = () => {
    state.manualEdited = true;
    renderLineup();
  };
  if (d.cap) {
    state.choices = { ...state.choices, captainId: Number(d.cap) };
    return keep();
  }
  if (d.sp) {
    state.choices = { ...state.choices, setPiecesId: Number(d.sp) };
    return keep();
  }
  if (d.benchAuto) {
    const bench = { ...(state.choices.bench ?? {}) };
    delete bench[d.benchAuto as BenchSlot];
    state.choices = { ...state.choices, bench };
    return editorChanged();
  }
  if (d.benchEmpty) return setBenchEmpty(d.benchEmpty as BenchSlot);
}

export function initEditor() {
  initInspectHover();
  try {
    state.editMode = readText("tophatt.editMode") === "1";
  } catch {
    /* ohne Speicher: Ansehen */
  }
  renderModeBar();
  $("#modeSeg").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-setmode]");
    if (b) setEditMode(b.dataset.setmode === "edit");
  });
  const root = $("#aufstellung");
  const target = (e: Event) => (e.target as HTMLElement).closest<HTMLElement>(".pitch.edit .slot, .bench .bslot, .pool");
  root.addEventListener("dragstart", (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[draggable=true]");
    if (!el || !e.dataTransfer) return;
    if (!state.editMode) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", el.classList.contains("slot") ? `r:${el.dataset.role}` : el.classList.contains("bslot") ? `b:${el.dataset.bench}` : `p:${el.dataset.pid}`);
    requestAnimationFrame(() => el.classList.add("dragging"));
    state.flowPid = Number(el.dataset.pid) || null;
    // Beim Ziehen nur die Linien: Karte weg, Liste wieder sichtbar (Ablegen dort = vom Feld nehmen)
    state.dragging = true;
    state.inspectPreview = null;
    renderInspect();
    drawFlow();
  });
  root.addEventListener("dragover", (e) => {
    const t = target(e);
    if (!t) return;
    e.preventDefault();
    root.querySelectorAll(".over").forEach((x) => x !== t && x.classList.remove("over"));
    t.classList.add("over");
  });
  root.addEventListener("dragleave", (e) => target(e)?.classList.remove("over"));
  root.addEventListener("dragend", () => {
    root.querySelectorAll(".dragging, .over").forEach((x) => x.classList.remove("dragging", "over"));
    state.flowPid = null;
    if (state.dragging) {
      state.dragging = false;
      renderInspect();
    }
    drawFlow();
  });
  $("#poolOut").addEventListener("scroll", () => drawFlow(), { passive: true });
  window.addEventListener("resize", () => drawFlow());
  root.addEventListener("drop", (e) => {
    // dragend kommt nicht mehr an, wenn das gezogene Element beim Neuzeichnen ersetzt wird
    state.flowPid = null;
    state.dragging = false;
    renderInspect();
    root.querySelectorAll(".dragging, .over").forEach((x) => x.classList.remove("dragging", "over"));
    const t = target(e);
    if (!t) {
      drawFlow();
      return;
    }
    e.preventDefault();
    t.classList.remove("over");
    const [kind, v] = (e.dataTransfer?.getData("text/plain") ?? "").split(":");
    const n = Number(v);
    if (kind === "b") {
      const from = v as BenchSlot;
      if (t.classList.contains("pool")) return setBenchEmpty(from);
      if (t.classList.contains("bslot")) {
        const id = myLineup().bench[from];
        return id ? setBench(t.dataset.bench as BenchSlot, id) : undefined;
      }
      return benchToField(from, Number(t.dataset.role));
    }
    if (!n) return;
    if (t.classList.contains("pool")) {
      if (kind === "r") removeRole(n);
      return;
    }
    if (t.classList.contains("bslot")) {
      const pid = kind === "p" ? n : state.manual.find((x) => x.role === n)?.playerId;
      return pid ? setBench(t.dataset.bench as BenchSlot, pid) : undefined;
    }
    const role = Number(t.dataset.role);
    if (kind === "p") placePlayer(n, role);
    else {
      const pos = state.manual.find((x) => x.role === n);
      if (pos) placePlayer(pos.playerId, role);
    }
  });
  // Tippen statt Ziehen (Handy): erst Spieler, dann Ziel
  root.addEventListener("click", (e) => {
    const el = e.target as HTMLElement;
    if (el.closest("#modeSeg") || el.closest(".subpill")) return;
    if (el.closest("#choicesReset")) {
      state.choices = {};
      return editorChanged();
    }
    if (el.closest("#inspectOut")) return inspectClick(el);
    if (el.closest("select")) return;
    const chip = el.closest<HTMLElement>(".pchip");
    const slot = el.closest<HTMLElement>(".pitch.edit .slot");
    const bslot = el.closest<HTMLElement>(".bench .bslot");
    const pick = state.pick;
    state.flowPid = null;
    state.inspectPreview = null;
    if (!state.editMode && (bslot || chip || slot)) {
      // Ansehen: Klick wechselt nur die Karte, nichts wird gesetzt oder getauscht
      const next: typeof state.pick = bslot
        ? myLineup().bench[bslot.dataset.bench as BenchSlot]
          ? { kind: "bench", slot: bslot.dataset.bench as BenchSlot }
          : null
        : chip
          ? { kind: "pool", id: Number(chip.dataset.pid) }
          : slot!.dataset.pid
            ? { kind: "slot", role: Number(slot!.dataset.role) }
            : null;
      if (!next) {
        toast("Zum Aufstellen oben auf „Ändern“ umschalten.");
        return;
      }
      state.pick = JSON.stringify(next) === JSON.stringify(pick) ? null : next;
      return renderLineup();
    }
    if (bslot) {
      const b = bslot.dataset.bench as BenchSlot;
      if (pick?.kind === "pool") return setBench(b, pick.id);
      if (pick?.kind === "slot") {
        const pos = state.manual.find((x) => x.role === pick.role);
        if (pos) return setBench(b, pos.playerId);
      }
      if (pick?.kind === "bench" && pick.slot !== b) {
        const id = myLineup().bench[pick.slot];
        if (id) return setBench(b, id);
      }
      state.pick = pick?.kind === "bench" && pick.slot === b ? null : { kind: "bench", slot: b };
      return renderLineup();
    }
    if (chip) {
      const id = Number(chip.dataset.pid);
      if (chip.classList.contains("off")) return;
      if (pick?.kind === "slot") {
        const pos = state.manual.find((x) => x.role === pick.role);
        if (pos) return placePlayer(id, pick.role);
      }
      if (pick?.kind === "bench") return setBench(pick.slot, id);
      state.pick = pick?.kind === "pool" && pick.id === id ? null : { kind: "pool", id };
      return renderLineup();
    }
    if (slot) {
      const role = Number(slot.dataset.role);
      if (pick?.kind === "pool") return placePlayer(pick.id, role);
      if (pick?.kind === "bench") return benchToField(pick.slot, role);
      if (pick?.kind === "slot") {
        if (pick.role === role) {
          state.pick = null;
          return renderLineup();
        }
        const pos = state.manual.find((x) => x.role === pick.role);
        if (pos) return placePlayer(pos.playerId, role);
      }
      if (slot.dataset.pid) {
        state.pick = { kind: "slot", role };
        return renderLineup();
      }
      return;
    }
    if (!state.editMode && el.closest(".pool")) return;
    if (el.closest(".pool") && pick?.kind === "slot") return removeRole(pick.role);
    if (el.closest(".pool") && pick?.kind === "bench") return setBenchEmpty(pick.slot);
    // Klick daneben: Auswahl und Linien zurücksetzen
    clearFlow();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && (state.pick || state.flowPid)) clearFlow();
  });
  // Klick außerhalb des Editors setzt ebenfalls zurück
  document.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (!t.isConnected) return; // Element wurde beim Neuzeichnen ersetzt
    if ((state.pick || state.flowPid) && !(e.target as HTMLElement).closest("#aufstellung .editor, #aufstellung .editor-bar")) clearFlow();
  });
  $("#autoFill").addEventListener("click", () => {
    if (!state.league) return;
    // mit Gegnercheck: Formation, Spieler, Verhalten und Taktik gegen den nächsten Gegner, in allen Formationen
    if (state.opponent) {
      leaveTrainingMode();
      state.formation = "";
      return fillAgainstOpponent();
    }
    // aus einem Modus (B-Kader, Noch nicht gespielt, Stärkste Elf + Training) zurück zur besten Elf
    if (state.trainingMode || state.unplayed || state.oppMode || trainBestActive()) {
      leaveTrainingMode();
      state.formation = "";
    }
    state.manual = formationPositions();
    state.manualEdited = !!state.formation;
    state.pick = null;
    state.choices = {};
    renderLineup();
    toast(state.formation ? `Beste Elf für ${formationLabel(state.formation)} aufgestellt.` : "Feld automatisch aufgestellt.");
  });
  $("#formationPick").addEventListener("change", () => {
    state.formation = $<HTMLSelectElement>("#formationPick").value;
    if (state.trainingMode && state.week) return applyTrainingFormation(state.formation);
    if (state.unplayed) return applyUnplayed(state.formation || (unplayedVsOpponent() ? (state.league?.lineup.formation ?? "") : ""));
    if (state.oppMode) return fillAgainstOpponent(state.formation || state.league?.lineup.formation);
    state.manual = formationPositions();
    state.manualEdited = !!state.formation;
    state.pick = null;
    state.choices = {};
    renderLineup();
  });
  $("#trainingFill").addEventListener("click", () => {
    const hrf = state.hrf;
    const t = hrf && TRAININGS[hrf.team.trainingType];
    if (!hrf || !t || !state.week) return toast("Kein Training eingestellt.");
    leaveTrainingMode();
    state.trainingMode = true;
    applyTrainingFormation("");
  });
  $("#trainBestFill").addEventListener("click", () => {
    const lc = leagueChoice();
    if (!state.league || !lc) return toast(state.formations.length ? "Kein Training eingestellt." : "Formationen werden berechnet …");
    leaveTrainingMode();
    state.formation = lc.pick.formation === state.league.lineup.formation ? "" : lc.pick.formation;
    state.manual = formationPositions();
    state.manualEdited = !!state.formation;
    state.pick = null;
    state.choices = {};
    editorChanged();
    toast(lc.reason);
  });
  // Stärkste Elf nach HatStats, ohne Rücksicht auf den Gegner
  $("#oppFill").addEventListener("click", () => {
    if (!state.league) return;
    leaveTrainingMode();
    state.formation = "";
    state.manual = formationPositions();
    state.manualEdited = false;
    state.pick = null;
    state.choices = {};
    renderLineup();
    toast(`Stärkste Elf nach HatStats aufgestellt: ${formationLabel(state.league.lineup.formation)}.`);
  });
  $("#unplayedFill").addEventListener("click", () => {
    if (!state.hrf || !state.week) return toast("Keine Trainingswoche bekannt.");
    leaveTrainingMode();
    state.unplayed = true;
    applyUnplayed("");
  });
  $("#aufstellung").addEventListener("click", (e) => {
    const el = e.target as HTMLElement;
    const card = el.closest<HTMLElement>(".tf-card[data-tf]");
    if (card) return applyTrainingFormation(card.dataset.tf!);
    const fc = el.closest<HTMLElement>(".tf-card[data-fc]");
    if (fc) {
      const sel = $<HTMLSelectElement>("#formationPick");
      sel.value = fc.dataset.fc!;
      sel.dispatchEvent(new Event("change"));
      return;
    }
    const who = el.closest<HTMLElement>("[data-unplayed]");
    if (who) {
      state.unplayedOnly = who.dataset.unplayed === "only";
      state.unplayedNote = "";
      return applyUnplayed("");
    }
    if (el.closest("#trainingOff")) $<HTMLButtonElement>("#autoFill").click();
    if (el.closest("#fpToggle")) {
      try {
        writeText("tophatt.fpCollapsed", formationPanelCollapsed() ? "0" : "1");
      } catch {
        /* ohne Speicher bleibt es offen */
      }
      renderFormationPick();
    }
  });
  $("#pitchOut").addEventListener("change", (e) => {
    const el = e.target as HTMLSelectElement;
    if (el.id !== "capSel" && el.id !== "spSel") return;
    const id = Number(el.value) || undefined;
    state.choices = { ...state.choices, [el.id === "capSel" ? "captainId" : "setPiecesId"]: id };
    state.manualEdited = true;
    renderLineup();
  });
  $("#poolOut").addEventListener("change", (e) => {
    const el = e.target as HTMLInputElement;
    if (el.id !== "hideTrained" && el.id !== "hidePlayed") return;
    const key = el.id as "hideTrained" | "hidePlayed";
    state[key] = el.checked;
    try {
      writeText(`tophatt.${key}`, el.checked ? "1" : "");
    } catch {
      /* ohne Speicher geht es auch */
    }
    $("#poolOut").innerHTML = poolHtml();
    drawFlow();
  });
  try {
    state.hideTrained = readText("tophatt.hideTrained") === "1";
    state.hidePlayed = readText("tophatt.hidePlayed") === "1";
  } catch {
    /* ohne Speicher geht es auch */
  }
  $("#clearField").addEventListener("click", () => {
    leaveTrainingMode();
    state.manual = [];
    state.choices = {};
    editorChanged();
  });
}
