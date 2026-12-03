// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Prüft, dass die festen Oberflächentexte im Quelltext eine Übersetzung haben.
// Der deutsche Text ist der Schlüssel: Wer einen Text ändert, ohne translations.json
// nachzuziehen, sieht hier, welcher Text in den anderen Sprachen deutsch bliebe.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import DATA from "../src/i18n/translations.json";
import { createTranslator, type Table } from "../src/ui/i18n-core";

const table = (DATA as { strings: Table }).strings;
const en = createTranslator(table, 0);
const read = (folder: string) => {
  const dir = new URL(`../src/${folder}/`, import.meta.url);
  return readdirSync(dir)
    .filter((f) => f.endsWith(".ts") || f.endsWith(".html"))
    .map((f) => ({ file: `${folder}/${f}`, text: readFileSync(new URL(f, dir), "utf8") }));
};
const sources = [...read("ui"), ...read("core")];

/** `${…}` (auch verschachtelt) durch einen Platzhalterwert ersetzen. */
function stripExpressions(s: string): string {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "$" && s[i + 1] === "{") {
      let depth = 1;
      i += 2;
      while (i < s.length && depth > 0) {
        if (s[i] === "{") depth++;
        else if (s[i] === "}") depth--;
        i++;
      }
      i--;
      out += "\u0001";
    } else out += s[i];
  }
  return out;
}

/** Sieht nach deutschem Satz oder Wort aus (Fachwörter wie "HatStats", "Formation" oder "TSI" lauten englisch gleich). */
const GERMAN =
  /[äöüßÄÖÜ]|\b(?:der|die|das|den|dem|des|und|ist|nicht|mit|von|für|auf|bei|noch|diese[mnrs]?|ein|eine[mnrs]?|kein|keine[mnrs]?|wird|werden|sind|hat|haben|oder|nach|vor|zum|zur|aus|ohne|nur|alle|schon|wenn|als|Ihre|meist|Woche|Wochen|Spieler|Spiel|Spiele|Jahre|Tage|Sieg|Tore|Gegner|Mannschaft|Aufstellung|Trainer|Alter|Spielaufbau|Torschuss|Verteidigung|Passspiel|Standards|Torwart|Kader|Stufe|Sterne|Spieltag|Taktik|Ausrichtung|Einstellung|Gehalt|Datei|Ordner|Jugend|Verlauf|Finanzen|Hinweis|Ersatz|Bank|Liga|Saison|Runde|behalten|trainiert|Haupttraining|Nebentraining)\b/;

const hasLetters = (s: string) => /[A-Za-zÄÖÜäöüß]{3}/.test(s);
/** Beispielwerte für `${…}`: eine Zahl, ein Name, nichts (z. B. eine leere Pluralendung). */
const SAMPLES = ["3", "Max Muster", ""];
/** Übersetzt, wenn der Text als Ganzes (mit einem der Beispielwerte) oder jedes Stück zwischen eingesetzten Werten eine Übersetzung findet. */
function translated(text: string): boolean {
  for (const v of SAMPLES) {
    // Ein Wert ganz am Ende ist oft ein optionaler Zusatz (" · 12 € je Punkt") und darf fehlen.
    for (const whole of [text.replace(/\u0001/g, v), text.replace(/\u0001$/, "").replace(/\u0001/g, v)]) {
      if (!GERMAN.test(whole) || en(whole) !== whole) return true;
    }
  }
  return text
    .split("\u0001")
    .map((s) => s.trim())
    .every((s) => !hasLetters(s) || !GERMAN.test(s) || en(s) !== s);
}

/**
 * Texte mit verschachtelten Bedingungen, die sich nicht aus dem Quelltext zusammensetzen lassen.
 * Statt sie zu überspringen, steht hier ein echtes Beispiel, das übersetzt werden muss.
 */
const EXAMPLES: Record<string, string> = {
  "core/squadplan.ts: ${…} (${…}) käme dort auf ${…} des schwächsten Stammspielers und könnte aushelfen.":
    "Für 2 Plätze gibt es nur 1 brauchbaren Ersatz. Max Muster (19) käme dort auf 85 % des schwächsten Stammspielers und könnte aushelfen. Sonst kaufen (Suchprofil unter Transfers).",
  "core/squadplan.ts: Für ${…} ${…} gibt es ${…}.${…} Sonst kaufen (Suchprofil unter Transfers).":
    "Für 1 Platz gibt es keinen brauchbaren Ersatz. Sonst kaufen (Suchprofil unter Transfers).",
  "core/squadplan.ts: ${…} ${…} halten und trainieren": "2 Talente halten und trainieren",
};

function candidates(): { file: string; text: string }[] {
  const found: { file: string; text: string }[] = [];
  for (const { file, text } of sources) {
    const src = stripExpressions(text.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, ""));
    const add = (raw: string) => {
      const s = raw.replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
      if (!/[A-Za-zÄÖÜäöüß]{3}/.test(s) || /[`;=]|\(\)|=>/.test(s)) return;
      found.push({ file, text: s });
    };
    for (const m of src.matchAll(/>([^<>`"]+)</g)) add(m[1]);
    for (const m of src.matchAll(/\b(?:title|aria-label|placeholder|alt)="([^"]+)"/g)) add(m[1]);
    for (const m of src.matchAll(/\bt\("((?:[^"\\]|\\.)+)"/g)) add(m[1]);
    // Rechenmodule geben Hinweise und Begründungen als deutsche Texte zurück.
    if (file.startsWith("core/")) {
      const code = src.replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, "");
      for (const m of code.matchAll(/"((?:[^"\\\n]|\\.){3,})"|`([^`]{3,})`/g)) {
        const lit = m[1] ?? m[2];
        if (/[a-zäöü]{3}/.test(lit) && !/[<>]/.test(lit)) add(lit);
      }
    }
  }
  return found;
}

describe("Übersetzung der Oberfläche", () => {
  it("jeder feste deutsche Text hat eine englische Übersetzung", () => {
    const missing = new Set<string>();
    for (const c of candidates()) {
      const label = `${c.file}: ${c.text.replace(/\u0001/g, "${…}")}`;
      const example = EXAMPLES[label];
      if (example ? en(example) === example || GERMAN.test(en(example)) : !translated(c.text)) missing.add(label);
    }
    expect([...missing]).toEqual([]);
  });
  it("hat keine veralteten Beispiele", () => {
    const labels = new Set(candidates().map((c) => `${c.file}: ${c.text.replace(/\u0001/g, "${…}")}`));
    expect(Object.keys(EXAMPLES).filter((k) => !labels.has(k))).toEqual([]);
  });
  it("findet die Texte überhaupt (Prüfung läuft nicht ins Leere)", () => {
    const german = candidates().filter((c) => GERMAN.test(c.text));
    expect(german.length).toBeGreaterThan(300);
  });
});
