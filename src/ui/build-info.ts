// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Build-Stempel: Welcher Stand steckt in dieser tophatt.html? build.mjs setzt __BUILD__ beim Bauen
// (Version aus package.json, Git-Commit, Branch, ob es lokale Änderungen gab, Bauzeit).

export interface BuildInfo {
  version: string;
  /** Kurzer Commit-Hash, leer ohne Git. */
  commit: string;
  branch: string;
  /** ISO-Zeit des Commits. */
  commitDate: string;
  /** Es gab beim Bauen nicht eingecheckte Änderungen. */
  dirty: boolean;
  /** ISO-Zeit des Bauens. */
  builtAt: string;
}

declare const __BUILD__: BuildInfo | undefined;

/** Der beim Bauen eingesetzte Stempel; in Tests (ohne esbuild) null. */
export const BUILD: BuildInfo | null = typeof __BUILD__ === "undefined" ? null : __BUILD__;

export interface BuildLabel {
  /** Kurz für die Kopfzeile, z. B. "v1.1.0 · 9a3b021". */
  text: string;
  /** Zeilen für den Tooltip (deutsch, jede Zeile wird einzeln übersetzt). */
  title: string[];
  /** Nicht vom Hauptzweig oder mit lokalen Änderungen gebaut. */
  warn: boolean;
}

/** Text und Tooltip des Stempels; `fmt` formatiert Zeitpunkte in der gewählten Sprache. */
export function buildLabel(b: BuildInfo, fmt: (d: Date) => string): BuildLabel {
  const main = b.branch === "main" || b.branch === "master";
  const warn = !main || b.dirty;
  const commit = b.commit ? `${b.commit}${b.dirty ? "*" : ""}` : "";
  const text = [`v${b.version}`, !main && b.branch ? b.branch : "", commit].filter(Boolean).join(" · ");
  const when = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "" : fmt(d);
  };
  const lines = [`TopHatt ${b.version}`];
  if (b.commit) lines.push(`Commit ${b.commit} vom ${when(b.commitDate)}`);
  if (b.branch) lines.push(main ? `Branch ${b.branch}` : `Branch ${b.branch} (nicht main)`);
  if (b.dirty) lines.push("Mit nicht eingecheckten Änderungen gebaut");
  lines.push(`Gebaut am ${when(b.builtAt)}`);
  return { text, title: lines, warn };
}
