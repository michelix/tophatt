// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Einen Datenstand (HRF, Finanzverlauf, tophatt-data.json) vollständig einlesen, bevor die App ihn übernimmt.
// Ist eine Datei kaputt oder halb geschrieben, wirft readDataset, und der bisherige Stand bleibt unberührt.

import { parseFinance, pastWeeks, type FinanceSnapshot, type PastWeek } from "../core/finance";
import { parseHoData, type HoData } from "../core/hodata";
import { parseHrf } from "../core/hrf";
import type { FieldPosition, Hrf } from "../core/model";

export interface Dataset {
  hrf: Hrf;
  /** Text der HRF (für den Verlauf) */
  text: string;
  name: string;
  time: number;
  finance: FinanceSnapshot | null;
  financeWeeks: PastWeek[];
  ho: HoData | null;
}

/**
 * Liest die neueste HRF, alle HO-Exporte (Finanzverlauf) und optional tophatt-data.json.
 * Ändert nichts am App-Zustand; bei kaputten Hauptdateien gibt es eine verständliche Fehlermeldung.
 */
export async function readDataset(hrfFile: File, exports: File[], dataFile: File | null): Promise<Dataset> {
  const text = await hrfFile.text();
  const hrf = parseHrf(text);
  if (!hrf.players.length) throw new Error(`In ${hrfFile.name} wurden keine Spieler gefunden. Ist es eine HRF-Datei aus HO?`);
  const finance = parseFinance(text);
  const snaps: FinanceSnapshot[] = [];
  for (const f of exports) {
    try {
      const s = parseFinance(await f.text());
      if (s) snaps.push(s);
    } catch {
      /* kaputte ältere Datei überspringen */
    }
  }
  if (finance) snaps.push(finance);
  let ho: HoData | null = null;
  if (dataFile) {
    try {
      ho = parseHoData(await dataFile.text());
    } catch (e) {
      throw new Error(`${dataFile.name} ist unvollständig oder beschädigt (${(e as Error).message}). TopHatt.bat noch einmal starten.`);
    }
  }
  return { hrf, text, name: hrfFile.name, time: hrfFile.lastModified, finance, financeWeeks: pastWeeks(snaps), ho };
}

export interface MatchKey {
  teamId: number;
  /** nächstes Pflichtspiel, 0 = unbekannt */
  matchId: number;
}

/** Eigene Aufstellung beim Neuladen behalten, solange Team und nächstes Spiel dieselben sind. */
export function keepEditsOnReload(prev: MatchKey | null, next: MatchKey): boolean {
  return !!prev && prev.teamId === next.teamId && prev.matchId === next.matchId;
}

/** Spieler, die nicht mehr im Kader sind (verkauft, entlassen), vom Feld nehmen. */
export function retainPositions(positions: FieldPosition[], ids: Set<number>): FieldPosition[] {
  return positions.filter((p) => ids.has(p.playerId));
}
