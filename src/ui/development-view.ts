// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Seite Entwicklung: Ausblick je Spieler und Entwicklungs-Graph (aus main.ts).

import { ratingLabel } from "../core/rating";
import { TRAININGS } from "../core/training";
import { DEV_SKILL_DE, type DevSkill, mainSkills, project } from "../core/development";
import { fixed, loc } from "../core/locale";
import { setBoard } from "./boards";
import { esc, statusChip } from "./html";
import { $, state, trainingShare, startSkills } from "./app-state";

// --- Entwicklung ------------------------------------------------------------------

export const OUTLOOK_STATUS: Record<string, ["good" | "warning" | "serious" | "critical", string, number]> = {
  "Ersatz planen": ["critical", "!", 0],
  Abbau: ["serious", "↓", 1],
  Höhepunkt: ["warning", "★", 2],
  stabil: ["good", "=", 3],
  wächst: ["good", "↑", 4],
};

export function renderDevelopment() {
  const hrf = state.hrf!;
  const setup = state.setup;
  if (!setup) return;
  const t = TRAININGS[setup.type];
  $("#devSub").textContent = `Training: ${t?.name ?? "unbekannt"}, Intensität ${setup.intensity} %, Kondition ${setup.staminaShare} %, Trainer Stufe ${setup.coachLevel}, Assistenten ${setup.assistantsLevel}${state.ho ? "" : " (Trainer und Assistenten geschätzt, TopHatt.bat liefert die echten Werte)"}`;

  const sorted = [...hrf.players].sort((a, b) => {
    const oa = OUTLOOK_STATUS[state.outlooks.get(a.id)!.outlook][2];
    const ob = OUTLOOK_STATUS[state.outlooks.get(b.id)!.outlook][2];
    return oa - ob || b.age - a.age;
  });
  const sel = $<HTMLSelectElement>("#devPlayer");
  if (!hrf.players.some((p) => p.id === state.devPlayer)) state.devPlayer = sorted[0]?.id ?? 0;
  sel.innerHTML = [...hrf.players]
    .sort((a, b) => a.name.localeCompare(b.name, "de"))
    .map((p) => `<option value="${p.id}" ${p.id === state.devPlayer ? "selected" : ""}>${esc(p.name)} (${p.age})</option>`)
    .join("");
  renderDevChart();

  const rows = sorted
    .map((p) => {
      const o = state.outlooks.get(p.id)!;
      const [cls, icon] = OUTLOOK_STATUS[o.outlook];
      const f = (v: number) => fixed(v, 1);
      return `<tr data-player="${p.id}" style="cursor:pointer">
        <td>${nameLink(p.id, p.name)}</td><td class="num">${p.age}</td><td>${DEV_SKILL_DE[o.mainSkill]}</td>
        <td class="num">${f(o.now)}</td><td class="num">${f(o.inOneSeason)}</td><td class="num">${f(o.inTwoSeasons)}</td>
        <td class="num">${o.dropAge}</td>
        <td>${statusChip(cls, o.outlook, icon)}</td>
        <td class="sub" style="white-space:normal;min-width:240px">${esc(o.text)}</td></tr>`;
    })
    .join("");
  $("#outlookOut").innerHTML = `<table class="nowrap"><thead><tr><th>Spieler</th><th class="num">Alter</th><th>Hauptfertigkeit</th><th class="num">Jetzt</th>
    <th class="num">+1 Saison</th><th class="num">+2 Saisons</th><th class="num">Abbau ab</th><th>Ausblick</th><th>Hinweis</th></tr></thead><tbody>${rows}</tbody></table>`;
  $("#outlookOut")
    .querySelectorAll<HTMLTableRowElement>("tr[data-player]")
    .forEach((tr) =>
      tr.addEventListener("click", () => {
        state.devPlayer = Number(tr.dataset.player);
        $<HTMLSelectElement>("#devPlayer").value = String(state.devPlayer);
        renderDevChart();
        $("#entwicklung").scrollIntoView({ behavior: "smooth" });
      }),
    );
}

/** Name als Link: öffnet die Spielerkarte (globaler Klick auf `data-detail`, fängt den Zeilen-Klick ab) */
const nameLink = (id: number, name: string) => `<button type="button" class="linkbtn pname-link" data-detail="${id}">${esc(name)}</button>`;

export const SERIES_VARS = ["var(--s1)", "var(--s2)", "var(--s3)"];

export function renderDevChart() {
  const hrf = state.hrf!;
  const p = hrf.players.find((x) => x.id === state.devPlayer);
  const setup = state.setup;
  if (!p || !setup) return;
  const look = state.outlooks.get(p.id);
  setBoard("entwicklung", {
    head: [{ text: p.name, raw: true }],
    ticker: [`Alter ${p.age}`, look ? DEV_SKILL_DE[look.mainSkill] : "", look ? ratingLabel(look.now) : "", look?.outlook ?? ""],
  });
  const skills = mainSkills(p, 3) as DevSkill[];
  const hist = (state.ho?.history.get(p.id) ?? []).filter((h) => !isNaN(h.date.getTime()));
  const start = startSkills(p);
  const base = new Date(hrf.team.hrfDate.replace(" ", "T"));
  const baseTime = isNaN(base.getTime()) ? Date.now() : base.getTime();
  const weeks = 48;
  const proj = project(start, p.age, p.ageDays, setup, trainingShare(p.id), weeks);
  const week = 7 * 864e5;

  type Pt = { t: number; v: Record<string, number>; age: number; ageDays: number; kind: "Historie" | "Prognose" };
  const histPts: Pt[] = hist.map((h) => ({ t: h.date.getTime(), v: h as unknown as Record<string, number>, age: h.age, ageDays: h.ageDays, kind: "Historie" }));
  const projPts: Pt[] = proj.map((pt) => ({ t: baseTime + pt.week * week, v: pt.values, age: pt.age, ageDays: pt.ageDays, kind: "Prognose" }));
  const all = [...histPts, ...projPts];
  const t0 = Math.min(...all.map((x) => x.t));
  const t1 = Math.max(...all.map((x) => x.t));
  const vals = all.flatMap((x) => skills.map((s) => x.v[s]));
  const yMin = Math.max(0, Math.floor(Math.min(...vals)) - 1);
  const yMax = Math.ceil(Math.max(...vals)) + 1;

  const W = 820,
    H = 300,
    ml = 34,
    mr = 120,
    mt = 14,
    mb = 40;
  const X = (t: number) => ml + ((t - t0) / Math.max(1, t1 - t0)) * (W - ml - mr);
  const Y = (v: number) => mt + (1 - (v - yMin) / (yMax - yMin)) * (H - mt - mb);
  const path = (pts: Pt[], s: string) => pts.map((x, i) => `${i ? "L" : "M"}${X(x.t).toFixed(1)},${Y(x.v[s]).toFixed(1)}`).join("");

  let grid = "";
  for (let v = yMin; v <= yMax; v++) grid += `<line x1="${ml}" x2="${W - mr}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--grid)"/><text x="${ml - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${v}</text>`;
  // Saison-Markierungen mit Alter
  let ticks = "";
  for (let k = 0; k <= weeks; k += 16) {
    const pt = projPts[k];
    const x = X(pt.t);
    ticks += `<line x1="${x}" x2="${x}" y1="${mt}" y2="${H - mb}" stroke="var(--grid)" ${k ? 'stroke-dasharray="3 3"' : ""}/>
      <text x="${x}" y="${H - mb + 16}" text-anchor="middle" font-size="11" fill="var(--ink-2)">${k === 0 ? "heute" : `+${k / 16} Saison${k > 16 ? "s" : ""}`}</text>
      <text x="${x}" y="${H - mb + 30}" text-anchor="middle" font-size="11" fill="var(--muted)">${pt.age} J.</text>`;
  }
  // Endbeschriftungen ohne Überlappung: von oben nach unten mit Mindestabstand
  const labelY = new Map<string, number>();
  {
    const lastPt = projPts[projPts.length - 1];
    const order = [...skills].sort((a, b) => Y(lastPt.v[a]) - Y(lastPt.v[b]));
    let prev = -Infinity;
    for (const s of order) {
      const y = Math.max(Y(lastPt.v[s]), prev + 15);
      labelY.set(s, y);
      prev = y;
    }
  }
  const lines = skills
    .map((s, i) => {
      const col = SERIES_VARS[i];
      const last = projPts[projPts.length - 1];
      const hp = histPts.length ? `<path d="${path([...histPts, projPts[0]], s)}" fill="none" stroke="${col}" stroke-width="2"/>` : "";
      return `${hp}<path d="${path(projPts, s)}" fill="none" stroke="${col}" stroke-width="2" stroke-dasharray="6 4"/>
        ${histPts.map((h) => `<circle cx="${X(h.t)}" cy="${Y(h.v[s])}" r="4" fill="${col}" stroke="var(--surface)" stroke-width="2"/>`).join("")}
        <text x="${X(last.t) + 8}" y="${labelY.get(s)! + 4}" font-size="12" fill="var(--ink)">${DEV_SKILL_DE[s]} ${fixed(last.v[s], 1)}</text>`;
    })
    .join("");
  const o = state.outlooks.get(p.id)!;
  $("#devChart").innerHTML = `
    <div class="legend">${skills.map((s, i) => `<span><i style="background:${SERIES_VARS[i]}"></i>${DEV_SKILL_DE[s]}</span>`).join("")}
      <span><i class="dash"></i>Prognose</span>${histPts.length ? `<span><i style="background:var(--muted)"></i>gemessen (HO)</span>` : ""}</div>
    <div class="chart">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Fertigkeiten von ${esc(p.name)} über die Zeit">${grid}${ticks}${lines}
        <line class="cross" x1="0" x2="0" y1="${mt}" y2="${H - mb}" stroke="var(--ink-2)" stroke-width="1" visibility="hidden"/>
        <rect x="${ml}" y="${mt}" width="${W - ml - mr}" height="${H - mt - mb}" fill="transparent" class="hit"/></svg>
      <div class="tip" hidden></div>
    </div>
    <p class="sub">${nameLink(p.id, p.name)}, ${p.age} Jahre: ${esc(o.text)} ${trainingShare(p.id) === 1 ? "Bekommt diese Woche volles Training." : trainingShare(p.id) > 0 ? "Bekommt Teiltraining." : "Bekommt mit dem aktuellen Plan kein Training seiner Trainingsfertigkeit."}
    ${histPts.length < 3 ? " Gemessene Werte kommen mit jedem wöchentlichen HO-Download dazu." : ""}</p>`;

  const svg = $("#devChart").querySelector("svg")!;
  const tip = $("#devChart").querySelector<HTMLElement>(".tip")!;
  const cross = svg.querySelector<SVGLineElement>(".cross")!;
  svg.querySelector(".hit")!.addEventListener("mousemove", (ev) => {
    const e = ev as MouseEvent;
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    let best = all[0];
    for (const pt of all) if (Math.abs(X(pt.t) - x) < Math.abs(X(best.t) - x)) best = pt;
    const cx = X(best.t);
    cross.setAttribute("x1", String(cx));
    cross.setAttribute("x2", String(cx));
    cross.setAttribute("visibility", "visible");
    tip.hidden = false;
    tip.innerHTML = `<b>${new Date(best.t).toLocaleDateString(loc())}</b> · ${best.age} J. ${best.ageDays} T.<br><span class="muted">${best.kind}</span><br>${skills
      .map((s, i) => `<span style="color:${SERIES_VARS[i]}">●</span> ${DEV_SKILL_DE[s]}: ${fixed(best.v[s], 2)} <span class="muted">(${ratingLabel(best.v[s]).split(" (")[0]})</span>`)
      .join("<br>")}`;
    const px = (cx / W) * r.width;
    tip.style.left = `${Math.min(r.width - 190, Math.max(0, px + 12))}px`;
    tip.style.top = "8px";
  });
  svg.querySelector(".hit")!.addEventListener("mouseleave", () => {
    tip.hidden = true;
    cross.setAttribute("visibility", "hidden");
  });
}
