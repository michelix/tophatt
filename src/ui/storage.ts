// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Browser-Speicher (localStorage) mit Fehlerbehandlung. Im privaten Fenster, bei gesperrten Website-Daten
// oder vollem Speicher wirft der Browser; TopHatt läuft dann weiter und meldet das einmal.

let onError: ((message: string) => void) | null = null;
let reported = false;

/** Meldung bei der ersten fehlgeschlagenen Speicherung (z. B. als Toast) */
export function onStorageError(cb: (message: string) => void) {
  onError = cb;
}

function report() {
  if (reported) return;
  reported = true;
  onError?.("Einstellungen konnten nicht im Browser gespeichert werden (Speicher voll oder gesperrt). Sie gelten nur bis zum Schließen der Seite.");
}

/** Gespeicherter Text oder null (auch wenn der Speicher nicht lesbar ist) */
export function readText(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Text speichern; false, wenn der Browser es nicht zulässt (quiet: ohne Meldung, z. B. vor einem zweiten Versuch) */
export function writeText(key: string, value: string, quiet = false): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    if (!quiet) report();
    return false;
  }
}

/** Gespeichertes JSON oder fallback (fehlt oder kaputt) */
export function readJson<T>(key: string, fallback: T): T {
  const raw = readText(key);
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown): boolean {
  return writeText(key, JSON.stringify(value));
}

/** nur für Tests */
export function resetStorageReport() {
  reported = false;
}
