// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Seite „Jugend“: Nachwuchsspieler mit bekannten Fähigkeiten, Sternen und Hochstufung,
// dazu die Entlass-Kandidaten, wenn ein Platz für den Scout frei werden muss. Rechenlogik in core/youth.ts.
import { DEV_SKILL_DE } from "../core/development";
import { loc } from "../core/locale";
import { levelName } from "../core/staff";
import { assessYouth, KEEP_CEILING, NEW_DAYS, promotionPlan, RMA_GOOD, RMA_HIGH, RMA_TOP, rmaLabel, trainingAdvice, YOUTH_SKILL_DE, YOUTH_SKILLS, YOUTH_SQUAD_MAX, type Rma, type YouthAssessment, type YouthMatch, type YouthPlayer, type YouthSkill, type YouthTraining } from "../core/youth";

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

/** Name als Link, öffnet die Spielerkarte (wie auf „Trainingsfortschritt“) */
const nameLink = (p: YouthPlayer) => `<button type="button" class="linkbtn pname-link" data-ydetail="${p.id}">${esc(p.name)}</button>`;

export function renderYouth(
  el: HTMLElement,
  players: YouthPlayer[],
  hasDb: boolean,
  now: Date,
  hoTraining: (YouthTraining & { date: Date | null }) | null = null,
  openCard: (html: string) => void = () => {},
) {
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
        <td><b>${nameLink(p)}</b>${p.specialty > 0 ? ` <span class="tag">${esc(SPECIALTY_DE[p.specialty] ?? "")}</span>` : ""}${p.injury > 0 ? ` <span class="tag">verletzt</span>` : ""}</td>
        <td class="num">${p.age}.${p.ageDays}</td>
        <td>${esc(promo(p.promotableIn))}</td>
        <td class="num">${stars}</td>
        <td class="num">${rmaCell(a.rma)}</td>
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
    ${advice(list, training)}
    ${reco}
    <h3 class="pg-h">Alle Jugendspieler <span class="sub">Entlass-Kandidaten zuerst</span></h3>
    <div class="scroll"><table class="nowrap pg-table yo-table"><thead><tr><th class="num">#</th><th>Spieler</th><th class="num">Alter</th><th>Hochstufen</th><th class="num">Ø Sterne (Spiele)</th><th class="num" title="Rate-My-Academy-Wert wie im HO-Jugendmodul">RMA</th><th>Letztes Spiel</th><th>Bekannte Fähigkeiten (aktuell / max.)</th><th>Einschätzung</th><th>Warum</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${planner(players, now)}
    <details><summary>So entsteht die Einschätzung</summary>
      <p class="sub">Grundlage sind die Sterne in Jugendspielen (nach Minuten gewichtet und bei wenigen Spielen zum Mannschaftsschnitt hin gezogen) und das höchste bekannte Potenzial. Ein Potenzial ab ${KEEP_CEILING} (${esc(levelName(KEEP_CEILING))}) heißt „Behalten“. Abzüge gibt es, wenn eine Fähigkeit ihr Maximum schon bei höchstens 4 (${esc(levelName(4))}) erreicht hat. Das Alter zieht ab: Je älter ein Spieler ist, desto weniger Zeit bleibt ihm zum Trainieren, bevor er hochgestuft werden muss. Das Gesamturteil des Scouts und eine Spezialität zählen positiv, ebenso Stärken in den trainierten Fähigkeiten (Haupttraining voll, Nebentraining halb). Ist eine trainierte Fähigkeit schon bei höchstens 4 ausgereizt, gibt es einen Abzug. Spiele im Tor zählen nicht, wenn Torwart laut Scout nicht zu seinen Stärken gehört. Wer weniger als ${NEW_DAYS} Tage da ist, wird nicht vorgeschlagen.</p>
      <p class="sub">RMA (Rate My Academy) rechnet TopHatt wie HO im Jugendmodul: Jede Fähigkeit bringt Punkte bis zu ihrem Potenzial, höhere Stufen zählen mehr (Gewichte: Verteidigung 230, Torschuss 210, Spielaufbau 200, Passspiel 180, Flügelspiel 140, Torwart 130, Standards 40). Ist das Maximum unbekannt, zählt die aktuelle Stufe + 1; ist gar nichts bekannt, das Gesamturteil des Scouts − 1 (sonst 3). Es zählt der höhere von Feldspieler- und Torwartwert, eine Spezialität bringt 200 Punkte. Für jeden Tag, den ein Spieler bei der frühesten Beförderung älter als 17 ist, gehen 10 Punkte ab. Ab ${RMA_GOOD} ist der Wert überdurchschnittlich, ab ${RMA_HIGH} hoch (dann „Behalten“), ab ${RMA_TOP} sehr hoch. Der RMA fließt in die Einschätzung ein.</p>
      <p class="sub">★ = laut Scout eine der drei besten Fähigkeiten. ✓ = Maximum erreicht. Die Sterne hängen auch von der Position ab. Bei wenigen Spielen ist die Einschätzung unsicher. Entlassen ist endgültig, entscheide also selbst auf Hattrick.</p>
    </details>`;
  el.querySelectorAll<HTMLSelectElement>("[data-yotrain]").forEach((sel) =>
    sel.addEventListener("change", () => {
      const t = loadTraining();
      t[sel.dataset.yotrain as keyof YouthTraining] = (sel.value || null) as YouthSkill | null;
      saveTraining(t);
      renderYouth(el, players, hasDb, now, hoTraining, openCard);
    }),
  );
  el.querySelectorAll<HTMLElement>("[data-ydetail]").forEach((b) =>
    b.addEventListener("click", (e) => {
      e.preventDefault();
      const a = list.find((x) => x.player.id === Number(b.dataset.ydetail));
      if (a) openCard(youthCard(a, training));
    }),
  );
}

/** Spielerkarte eines Jugendspielers: Fähigkeiten mit Potenzial, Einschätzung, alle Jugendspiele */
function youthCard(a: YouthAssessment, training: YouthTraining): string {
  const p = a.player;
  const [cls, label] = VERDICT[a.verdict];
  const chipCls = cls === "critical" ? " bad" : cls === "good" ? " good" : cls === "warning" ? " warn" : "";
  const chips = [`<span class="pc-chip${chipCls}"><span>${esc(label)}</span>${a.releaseRank ? ` #${a.releaseRank}` : ""}</span>`];
  if (p.specialty > 0 && SPECIALTY_DE[p.specialty]) chips.push(`<span class="pc-chip"><span>Spezialität</span>: <span>${esc(SPECIALTY_DE[p.specialty])}</span></span>`);
  if (p.injury > 0) chips.push(`<span class="pc-chip bad">verletzt</span>`);
  if (p.scoutOverall !== null) chips.push(`<span class="pc-chip">${esc(`Scout: Gesamtniveau ${levelName(p.scoutOverall)}`)}</span>`);

  const ageTxt = `${p.age} Jahre, ${p.ageDays} Tage`;
  const head = p.arrival ? `${ageTxt} · in der Jugend seit ${p.arrival.toLocaleDateString(loc(), { day: "2-digit", month: "2-digit", year: "numeric" })}` : ageTxt;

  // Balken: aktueller Wert kräftig, das Potenzial bis zum Maximum hell dahinter
  const scale = Math.max(8, ...YOUTH_SKILLS.map((k) => p.skills[k].max ?? p.skills[k].value ?? 0));
  const pct = (v: number) => Math.min(100, (v / scale) * 100).toFixed(1);
  const rank = (k: YouthSkill) => (k === training.primary ? 2 : k === training.secondary ? 1 : 0);
  const best = (k: YouthSkill) => p.skills[k].max ?? p.skills[k].value ?? -1;
  const skillRows = [...YOUTH_SKILLS]
    .sort((x, y) => rank(y) - rank(x) || best(y) - best(x))
    .map((k) => {
      const s = p.skills[k];
      const known = s.value !== null || s.max !== null;
      const lvl = (v: number | null) => (v === null ? "?" : `<span>${esc(levelName(v))}</span>`);
      const val = !known
        ? `<span>unbekannt</span>`
        : s.maxReached && s.max !== null && (s.value === null || s.value === s.max)
          ? `${lvl(s.max)} ✓`
          : `${lvl(s.value)} / ${lvl(s.max)}`;
      const bar = `<span class="pc-bar yo-bar">${s.max !== null ? `<i class="pot" style="width:${pct(s.max)}%"></i>` : ""}${s.value !== null ? `<i style="width:${pct(s.value)}%"></i>` : ""}</span>`;
      const tr = rank(k) > 0;
      const name = `<span>${esc(DEV_SKILL_DE[k])}</span>`;
      return `<div class="pc-sk${tr ? " tr" : ""}${known ? "" : " yo-unk"}" title="${esc(`${s.value ?? "?"} / ${s.max ?? "?"}`)}"><span>${tr ? `<b>${name}</b>` : name}${s.top3 ? " ★" : ""}</span>${bar}<span class="v">${val}</span></div>`;
    })
    .join("");
  const trainParts = [
    training.primary ? `<span>Haupttraining</span>: <span>${esc(YOUTH_SKILL_DE[training.primary])}</span>` : "",
    training.secondary ? `<span>Nebentraining</span>: <span>${esc(YOUTH_SKILL_DE[training.secondary])}</span>` : "",
  ].filter(Boolean);

  // Jugendspiele: Verlauf der Sterne und Liste, neueste zuerst
  const games = p.matches.filter((m) => m.minutes > 0);
  const notCounted = (m: YouthMatch) => m.position === 100 && p.skills.keeper.top3 === false;
  let chart = "";
  if (games.length > 1) {
    const vals = [...games].reverse().map((m) => m.rating);
    const W = 360,
      H = 80;
    const hi = Math.max(5, Math.ceil(Math.max(...vals)));
    const x = (i: number) => ((i / (vals.length - 1)) * (W - 12) + 6).toFixed(1);
    const y = (v: number) => (H - 6 - (v / hi) * (H - 14)).toFixed(1);
    chart = `<svg class="pc-chart" viewBox="0 0 ${W} ${H + 14}" role="img" aria-label="Sterne">
      <polyline points="${vals.map((v, i) => `${x(i)},${y(v)}`).join(" ")}" fill="none" stroke="var(--brand)" stroke-width="2.5"/>
      ${vals.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="3" fill="var(--brand)"><title>${num(v)}★</title></circle>`).join("")}
      <text x="0" y="${H + 12}" font-size="11" fill="var(--muted)">${day(games[games.length - 1].date)}</text>
      <text x="${W}" y="${H + 12}" font-size="11" fill="var(--muted)" text-anchor="end">${day(games[0].date)}</text></svg>`;
  }
  const matchRows = games
    .map(
      (m) =>
        `<tr${notCounted(m) ? ' class="yo-nc"' : ""}><td>${day(m.date)}</td><td>${esc(POS_DE[m.position] ?? "–")}</td><td class="num">${m.minutes}</td><td class="num">${num(m.rating)}★</td><td class="sub">${notCounted(m) ? "im Tor, nicht gezählt" : ""}</td></tr>`,
    )
    .join("");
  const matches = games.length
    ? `${chart}<div class="scroll"><table class="pg-mini nowrap"><thead><tr><th>Datum</th><th>Position</th><th class="num">Minuten</th><th class="num">Sterne</th><th></th></tr></thead><tbody>${matchRows}</tbody></table></div>`
    : `<p class="sub">noch kein Jugendspiel</p>`;

  return `<div class="pc-head">
      <div><h2>${esc(p.name)}</h2><div class="sub">${esc(head)}</div>
      <div class="sub"><span>Hochstufen</span>: <span>${esc(promo(p.promotableIn))}</span></div></div>
      <button class="pc-close" aria-label="Schließen">×</button></div>
    <div class="pc-chips">${chips.join("")}</div>
    <h3>Bekannte Fähigkeiten (aktuell / max.)</h3>${skillRows}
    ${trainParts.length ? `<p class="sub">${trainParts.join(" · ")}</p>` : ""}
    <p class="sub">★ = laut Scout eine der drei besten Fähigkeiten. ✓ = Maximum erreicht.</p>
    <h3>Einschätzung</h3><div class="pc-train">${why(a.reasons) || "–"}</div>
    <h3>RMA ${rmaCell(a.rma)}</h3>${rmaBreakdown(a.rma)}
    <h3>Jugendspiele</h3>${matches}`;
}

const RMA_SOURCE: Record<Rma["parts"][number]["source"], string> = { max: "Maximum", current: "aktuell + 1", assumed: "geschätzt" };
const int = (v: number) => Math.round(v).toLocaleString(loc());

/** RMA-Wert mit HOs Farbstufe */
function rmaCell(r: Rma): string {
  const cls = r.score >= RMA_TOP ? " top" : r.score >= RMA_HIGH ? " high" : r.score >= RMA_GOOD ? " good" : "";
  const label = rmaLabel(r.score);
  return `<span class="yo-rma${cls}"${label ? ` title="${esc(label)}"` : ""}>${int(r.score)}</span>`;
}

/** Aufschlüsselung des RMA auf der Spielerkarte */
function rmaBreakdown(r: Rma): string {
  const isKeeper = r.keeper > r.field;
  const rows = r.parts
    .map((x) => {
      const counted = isKeeper ? x.skill === "keeper" || x.skill === "defending" || x.skill === "setPieces" : x.skill !== "keeper";
      return `<tr${counted ? "" : ' class="yo-nc"'}><td>${esc(DEV_SKILL_DE[x.skill])}</td><td><span>${esc(levelName(x.potential))}</span></td><td><span>${esc(RMA_SOURCE[x.source])}</span></td><td class="num">${int(x.points)}</td></tr>`;
    })
    .join("");
  const lines = [
    `<span>${isKeeper ? "Torwartwert" : "Feldspielerwert"}</span> ${int(Math.max(r.field, r.keeper))}${r.specialtyBonus ? ` <span>(mit Spezialität)</span>` : ""}`,
    r.penalty ? `<span>Alter bei Beförderung</span> −${int(r.penalty)} <span>(${r.daysOver17} Tage über 17)</span>` : "",
    `<b>= ${int(r.score)}</b>`,
  ].filter(Boolean);
  return `<div class="scroll"><table class="pg-mini nowrap"><thead><tr><th>Fähigkeit</th><th>Potenzial</th><th>Quelle</th><th class="num">Punkte</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="sub">${lines.join(" · ")}</p>`;
}

/** Beförderungsplaner: wer wann frühestens hoch darf und wie alt er dann ist */
function planner(players: YouthPlayer[], now: Date): string {
  const plan = promotionPlan(players, now);
  if (!plan.length) return "";
  const rows = plan
    .map((e) => {
      const p = e.player;
      const when = p.promotableIn <= 0 ? "jetzt möglich" : e.date.toLocaleDateString(loc(), { day: "2-digit", month: "2-digit", year: "numeric" });
      const note = e.daysOver17 > 0 ? `<span class="status warning"><i>!</i><span>schon ${e.daysOver17} Tage über 17</span></span>` : `<span class="sub">mit 17</span>`;
      return `<tr><td>${esc(when)}</td><td>${nameLink(p)}</td><td class="num">${e.age}.${e.ageDays}</td><td>${note}</td></tr>`;
    })
    .join("");
  const late = plan.filter((e) => e.daysOver17 > 0).length;
  return `<h3 class="pg-h">Beförderungsplaner <span class="sub">früheste Beförderung</span></h3>
    ${late ? `<p class="sub">${late} ${late === 1 ? "Spieler ist" : "Spieler sind"} bei der frühesten Beförderung schon älter als 17. Wer älter hochkommt, hat weniger Zeit zum Trainieren; HO zieht dafür 10 RMA-Punkte je Tag ab. Rechtzeitig entscheiden: befördern oder entlassen.</p>` : ""}
    <div class="scroll"><table class="nowrap pg-table"><thead><tr><th>Ab</th><th>Spieler</th><th class="num">Alter dann</th><th>Hinweis</th></tr></thead><tbody>${rows}</tbody></table></div>`;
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

/** Trainingsempfehlung: welches Haupt- und Nebentraining den Spielern am meisten bringt, die bleiben */
function advice(list: YouthAssessment[], training: YouthTraining): string {
  const adv = trainingAdvice(list, training);
  if (!adv.best.primary) return "";
  const top = adv.options[0].total || 1;
  const pairTxt = (t: YouthTraining) => [t.primary, t.secondary].filter(Boolean).map((k) => YOUTH_SKILL_DE[k!]).join(" + ");
  const same = adv.best.primary === training.primary && adv.best.secondary === training.secondary;
  const share = adv.bestValue > 0 ? Math.round((100 * adv.currentValue) / adv.bestValue) : 0;
  const head = !training.primary
    ? `<b><span>Am meisten bringt</span>: ${esc(pairTxt(adv.best))}</b>`
    : same
      ? `<b><span>Dein Jugendtraining ist das lohnendste</span>: ${esc(pairTxt(adv.best))}</b>`
      : `<b><span>Am meisten bringt</span>: ${esc(pairTxt(adv.best))}</b> <span class="sub"><span>Dein Training erreicht ${share} % davon.</span></span>`;
  const rows = adv.options
    .map((o) => {
      const mark = o.skill === training.primary ? ` <span class="tag train">Haupt</span>` : o.skill === training.secondary ? ` <span class="tag train">Neben</span>` : "";
      const who = o.players.slice(0, 3).map((b) => esc(b.player.name.split(" ").pop()!)).join(", ");
      return `<tr><td><span>${esc(YOUTH_SKILL_DE[o.skill])}</span>${mark}</td><td class="yo-adv"><span class="pc-bar"><i style="width:${((100 * o.total) / top).toFixed(1)}%"></i></span></td><td class="num">${o.total.toLocaleString(loc())}</td><td class="num">${o.players.length}</td><td>${who || "–"}</td></tr>`;
    })
    .join("");
  return `<details class="yo-advice"${same ? "" : " open"}><summary>Trainingsempfehlung</summary>
    <p>${head}</p>
    <div class="scroll"><table class="nowrap pg-table"><thead><tr><th>Training</th><th>Nutzen</th><th class="num">Punkte</th><th class="num">Spieler</th><th>Profitieren am meisten</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="sub">Trainingsnutzen wie in HO: Bei einem 15-Jährigen zählt, wie hoch er in der Fähigkeit noch kommen kann, kurz vor 17 zählt der aktuelle Wert doppelt. Fähigkeiten, deren Maximum erreicht ist oder unter 4 (${esc(levelName(4))}) liegt, bringen nichts, ebenso Spieler ab 17. Ein unbekanntes Maximum schätzt TopHatt wie beim RMA. Entlass-Kandidaten zählen nicht. Nebentraining zählt halb. Ob die A-Mannschaft dasselbe trainiert, entscheidest du.</p>
  </details>`;
}
