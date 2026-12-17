// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Form, Kondition, Erfahrung und Führung in Worten: Hattrick-Stufe, Einordnung und was sie für den Spieler bedeutet.

import type { Player } from "./model";
import { levelName } from "./staff";

export type TraitTone = "good" | "mid" | "low";

export interface PlayerTrait {
  key: "form" | "stamina" | "experience" | "leadership";
  label: string;
  value: number;
  /** Höchstwert für den Balken */
  max: number;
  /** Hattrick-Wort der Stufe */
  word: string;
  tone: TraitTone;
  note: string;
}

/** ab `good` gut, ab `mid` mittel, darunter schwach */
const SCALE = {
  form: { label: "Form", max: 8, good: 7, mid: 5, notes: { good: "Ruft fast seine volle Stärke ab.", mid: "Spielt etwas unter seinen Möglichkeiten.", low: "Spielt deutlich unter seinen Möglichkeiten." } },
  stamina: { label: "Kondition", max: 9, good: 8, mid: 6, notes: { good: "Hält 90 Minuten gut durch.", mid: "Wird gegen Spielende müde.", low: "Baut in der zweiten Halbzeit stark ab." } },
  experience: { label: "Erfahrung", max: 20, good: 7, mid: 4, notes: { good: "Sehr routiniert, hilft in engen Spielen.", mid: "Hat schon einige Spiele hinter sich.", low: "Noch unerfahren, sammelt sie mit jedem Spiel." } },
  leadership: { label: "Führung", max: 8, good: 6, mid: 5, notes: { good: "Guter Kapitän.", mid: "Als Kapitän brauchbar.", low: "Nicht als Kapitän geeignet." } },
} as const;

export function playerTraits(p: Pick<Player, "form" | "stamina" | "experience" | "leadership">): PlayerTrait[] {
  return (Object.keys(SCALE) as (keyof typeof SCALE)[]).map((key) => {
    const s = SCALE[key];
    const value = p[key];
    const tone: TraitTone = value >= s.good ? "good" : value >= s.mid ? "mid" : "low";
    return { key, label: s.label, value, max: s.max, word: levelName(value), tone, note: s.notes[tone] };
  });
}
