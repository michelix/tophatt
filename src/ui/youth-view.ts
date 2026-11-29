// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Seite „Jugend“: Nachwuchsspieler mit bekannten Fähigkeiten, Sternen und Hochstufung,
// dazu die Entlass-Kandidaten, wenn ein Platz für den Scout frei werden muss. Rechenlogik in core/youth.ts.
import { DEV_SKILL_DE } from "../core/development";
import { loc } from "../core/locale";
import { levelName } from "../core/staff";
import { assessYouth, KEEP_CEILING, NEW_DAYS, YOUTH_SKILL_DE, YOUTH_SKILLS, YOUTH_SQUAD_MAX, type YouthAssessment, type YouthPlayer, type YouthSkill, type YouthTraining } from "../core/youth";

const TRAINING_KEY = "tophatt.youthTraining";
function loadTraining(): YouthTraining {
  try {
    const t = JSON.parse(localStorage.getItem(TRAINING_KEY) ?? "null") as YouthTraining | null;
    const ok = (k: unknown) => (YOUTH_SKILLS as unknown[]).includes(k) ? (k as YouthSkill) : null;
    if (t) return { primary: ok(t.primary), secondary: ok(t.secondary) };
  } catch {
    /* ohne Speicher */
  }
  return { primary: null, secondary: null };
}
function saveTraining(t: YouthTraining) {
  try {
    localStorage.setItem(TRAINING_KEY, JSON.stringify(t));
  } catch {
    /* ohne Speicher */
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const num = (v: number) => v.toLocaleString(loc(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const day = (d: Date) => d.toLocaleDateString(loc(), { day: "2-digit", month: "2-digit" });
const SPECIALTY_DE = ["", "Ballzauberer", "schnell", "durchsetzungsstark", "unberechenbar", "Kopfballstark", "Balleroberer", "", "Teamplayer"];
const POS_DE: Record<number, string> = {
  100: "TW", 101: "RV", 102: "IV", 103: "IV", 104: "IV", 105: "LV", 106: "RF", 107: "ZM", 108: "ZM", 109: "ZM", 110: "LF", 111: "ST", 112: "ST", 113: "ST",
};

const VERDICT: Record<YouthAssessment["verdict"], [string, string]> = {
  release: ["critical", "Entlass-Kandidat"],
  keep: ["good", "Behalten"],
  new: ["warning", "Neu, abwarten"],
  neutral: ["", "Unauffällig"],
};

export function renderYouth(el: HTMLElement, players: YouthPlayer[], hasDb: boolean, now: Date, hoTraining: (YouthTraining & { date: Date | null }) | null = null) {
  // In HO eingetragenes Training gilt; sonst die Auswahl auf dieser Seite
  const fromHo = !!hoTraining && !!(hoTraining.primary || hoTraining.secondary);
  const training: YouthTraining = fromHo ? { primary: hoTraining!.primary, secondary: hoTraining!.secondary } : loadTraining();
  const list = assessYouth(players, now, 3, training);
  if (!list.length) {
    el.innerHTML = `<p class="sub">In der HRF-Datei stehen keine Jugendspieler. Hat der Verein eine Jugendakademie? In HO „Daten herunterladen“ und die neue HRF-Datei laden.</p>`;
    return;
  }
  const first = list.find((a) => a.releaseRank === 1);
  const keep = list.filter((a) => a.verdict === "keep");
  const soon = [...list].sort((a, z) => a.player.promotableIn - z.player.promotableIn)[0];
  const full = list.length >= YOUTH_SQUAD_MAX;

  const kpis = `<div class="hkpis pg-kpis">
    <div class="hkpi"><span class="sub">Plätze belegt</span><b>${list.length} von ${YOUTH_SQUAD_MAX}</b><span class="sub">${full ? "voll: für den Scout muss einer gehen" : "Platz für den Scout frei"}</span></div>
    <div class="hkpi"><span class="sub">Zuerst entlassen</span><b>${first ? esc(first.player.name) : "–"}</b><span class="sub">${first ? esc(first.reasons[0]) : "kein Kandidat"}</span></div>
    <div class="hkpi"><span class="sub">Talente</span><b>${keep.length}</b><span class="sub">${esc(keep.map((a) => a.player.name.split(" ").pop()).join(", ") || "noch keins erkennbar")}</span></div>
    <div class="hkpi"><span class="sub">Als Nächster hochstufbar</span><b>${esc(soon.player.name)}</b><span class="sub">${esc(promo(soon.player.promotableIn))}</span></div>
  </div>`;

  const candidates = list.filter((a) => a.releaseRank > 0);
  const reco = first
    ? `<div class="yo-reco"><b>${full ? "Für den Scout Platz machen:" : "Wenn du Platz brauchst:"} ${esc(first.player.name)} entlassen</b>
      <p class="sub">${why(first.reasons)}</p>
      ${candidates.length > 1 ? `<p class="sub">Danach: ${candidates.slice(1).map((a) => esc(a.player.name)).join(", ")}.</p>` : ""}</div>`
    : "";

  const rows = list
    .map((a) => {
      const p = a.player;
      const [cls, label] = VERDICT[a.verdict];
      const stars = a.avgStars === null ? "–" : `${num(a.avgStars)} <span class="sub">(${a.games})</span>`;
      const last = p.matches[0];
      const lastTxt = last ? `${day(last.date)} <span>${esc(POS_DE[last.position] ?? "")}</span> ${num(last.rating)}★` : "–";
      return `<tr class="${a.verdict === "release" ? "yo-rel" : ""}">
        <td class="num">${a.releaseRank || ""}</td>
        <td><b>${esc(p.name)}</b>${p.specialty > 0 ? ` <span class="tag">${esc(SPECIALTY_DE[p.specialty] ?? "")}</span>` : ""}${p.injury > 0 ? ` <span class="tag">verletzt</span>` : ""}</td>
        <td class="num">${p.age}.${p.ageDays}</td>
        <td>${esc(promo(p.promotableIn))}</td>
        <td class="num">${stars}</td>
        <td>${lastTxt}</td>
        <td class="yo-skills">${skills(a)}</td>
        <td><span class="status ${cls}">${cls ? "<i></i>" : ""}${esc(label)}</span></td>
        <td class="sub yo-why">${why(a.reasons.filter((r, i) => !(i === 0 && a.avgStars !== null))) || "–"}</td>
      </tr>`;
    })
    .join("");

  el.innerHTML = `<p class="sub">Stand der HRF-Datei${hasDb ? " und aller Jugendspiele aus HO" : ", nur das letzte Jugendspiel (für alle Spiele TopHatt.bat starten)"} · ${day(now)}</p>
    ${kpis}
    <div class="controls yo-train">
      <label>Jugendtraining: Haupttraining${trainingSelect("primary", training.primary, fromHo)}</label>
      <label>Nebentraining${trainingSelect("secondary", training.secondary, fromHo)}</label>
      <span class="sub">${
        fromHo
          ? `<span>Aus HO</span>${hoTraining!.date ? ` (${day(hoTraining!.date)})` : ""} · <span>ändern im HO-Jugendmodul, Reiter Training.</span> <span>Wer seine Stärken im Training hat, bekommt einen Bonus.</span>`
          : training.primary || training.secondary
            ? "Wer seine Stärken im Training hat, bekommt einen Bonus."
            : "Wähle das Training deiner Jugend oder trage es in HO im Jugendmodul ein, dann zählt es mit."
      }</span>
    </div>
    ${reco}
    <h3 class="pg-h">Alle Jugendspieler <span class="sub">Entlass-Kandidaten zuerst</span></h3>
    <div class="scroll"><table class="nowrap pg-table yo-table"><thead><tr><th class="num">#</th><th>Spieler</th><th class="num">Alter</th><th>Hochstufen</th><th class="num">Ø Sterne (Spiele)</th><th>Letztes Spiel</th><th>Bekannte Fähigkeiten (aktuell / max.)</th><th>Einschätzung</th><th>Warum</th></tr></thead><tbody>${rows}</tbody></table></div>
    <details><summary>So entsteht die Einschätzung</summary>
      <p class="sub">Grundlage sind die Sterne in Jugendspielen (nach Minuten gewichtet und bei wenigen Spielen zum Mannschaftsschnitt hin gezogen) und das höchste bekannte Potenzial. Ein Potenzial ab ${KEEP_CEILING} (${esc(levelName(KEEP_CEILING))}) heißt „Behalten“. Abzüge gibt es, wenn eine Fähigkeit ihr Maximum schon bei höchstens 4 (${esc(levelName(4))}) erreicht hat. Das Alter zieht ab: Je älter ein Spieler ist, desto weniger Zeit bleibt ihm zum Trainieren, bevor er hochgestuft werden muss. Das Gesamturteil des Scouts und eine Spezialität zählen positiv, ebenso Stärken in den trainierten Fähigkeiten (Haupttraining voll, Nebentraining halb). Ist eine trainierte Fähigkeit schon bei höchstens 4 ausgereizt, gibt es einen Abzug. Spiele im Tor zählen nicht, wenn Torwart laut Scout nicht zu seinen Stärken gehört. Wer weniger als ${NEW_DAYS} Tage da ist, wird nicht vorgeschlagen.</p>
      <p class="sub">★ = laut Scout eine der drei besten Fähigkeiten. ✓ = Maximum erreicht. Die Sterne hängen auch von der Position ab. Bei wenigen Spielen ist die Einschätzung unsicher. Entlassen ist endgültig, entscheide also selbst auf Hattrick.</p>
    </details>`;
  el.querySelectorAll<HTMLSelectElement>("[data-yotrain]").forEach((sel) =>
    sel.addEventListener("change", () => {
      const t = loadTraining();
      t[sel.dataset.yotrain as keyof YouthTraining] = (sel.value || null) as YouthSkill | null;
      saveTraining(t);
      renderYouth(el, players, hasDb, now, hoTraining);
    }),
  );
}

function trainingSelect(slot: keyof YouthTraining, value: YouthSkill | null, locked: boolean): string {
  const opts = YOUTH_SKILLS.map((k) => `<option value="${k}"${k === value ? " selected" : ""}>${esc(YOUTH_SKILL_DE[k])}</option>`).join("");
  return `<select data-yotrain="${slot}"${locked ? " disabled" : ""}><option value="">– keins –</option>${opts}</select>`;
}

/** Jeder Grund in eigenem Element, damit die Übersetzung ihn einzeln findet */
const why = (reasons: string[]) => reasons.map((r) => `<span>${esc(r)}</span>`).join(" · ");

function promo(days: number): string {
  if (days <= 0) return "jetzt möglich";
  return days === 1 ? "in 1 Tag" : `in ${days} Tagen`;
}

function skills(a: YouthAssessment): string {
  const parts = YOUTH_SKILLS.filter((k) => {
    const s = a.player.skills[k];
    return s.value !== null || s.max !== null || s.top3 === true;
  }).map((k) => {
    const s = a.player.skills[k];
    const lvl = (v: number | null) => (v === null ? "?" : `<span>${esc(levelName(v))}</span>`);
    // Maximum erreicht: nur eine Stufe zeigen ("Spielaufbau erbärmlich ✓")
    const levels = s.maxReached && s.max !== null && (s.value === null || s.value === s.max) ? lvl(s.max) : `${lvl(s.value)} / ${lvl(s.max)}`;
    const txt = `<span>${esc(DEV_SKILL_DE[k])}</span> ${levels}${s.maxReached ? " ✓" : ""}${s.top3 ? " ★" : ""}`;
    const cls = s.max !== null && s.max >= KEEP_CEILING ? " good" : s.maxReached && (s.max ?? 0) <= 4 ? " low" : "";
    return `<span class="chip yo-sk${cls}" title="${esc(`${s.value ?? "?"} / ${s.max ?? "?"}`)}">${txt}</span>`;
  });
  return parts.join(" ") || `<span class="sub">noch nichts aufgedeckt</span>`;
}
