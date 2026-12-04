# Stadion-Rechner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eine neue Seite „Stadion“ beantwortet, ob sich ein Ausbau lohnt. Grundlage sind die echte Auslastung aus HO, das Fanwachstum und eine Amortisation von höchstens 2 Saisons.

**Architecture:** `TopHattSync` exportiert drei neue Abschnitte: Auslastung je Heimspiel, Kapazität je HRF und Fanclub je HRF. `core/hodata.ts` liest sie als `arena: HoArenaData | null` ein. Die reine Rechenlogik steckt in einem neuen Modul `core/arena.ts`: HRF-Parser, Hattrick-Kosten, Auslastungsanalyse, Fantrend, Bewertung eines Bauplans und Empfehlung. `ui/arena-view.ts` zeigt die Seite und nutzt `checkAffordability` aus `core/finance.ts`, ohne es zu ändern.

**Tech Stack:** TypeScript, vitest, esbuild (Ein-Datei-Build), Java 17 (Exporter, gebaut in GitHub Actions), HSQLDB (HO-Datenbank)

**Spec:** `docs/superpowers/specs/2026-12-04-stadion-rechner-design.md`

## Global Constraints

- Geld wird intern in der Hattrick-Basiseinheit gerechnet (HO-Werte, SEK) und für die Anzeige durch `CurrencyRate` geteilt (EUR: 10).
- Ticket je Heimspiel (Basiseinheit): Steh 70, Sitz 100, Dach 190, VIP 350. Unterhalt je Woche: 5 / 7 / 10 / 25. Bau je Platz: 450 / 750 / 900 / 3000. Rückbau je Platz 60. Grundkosten je Bauauftrag 100.000, nur wenn sich mindestens eine Kategorie ändert.
- HOs Schlüssel: 60 % / 23,5 % / 14 % / 2,5 %. Fans je Fanclub-Mitglied: 15 / 20 / 25 (vorsichtig / normal / optimistisch).
- Amortisationszeitraum standardmäßig 2 Saisons zu je 16 Wochen. 7 Liga-Heimspiele je Saison.
- Gilt eine Kategorie in mindestens der Hälfte der ausgewerteten Liga-Heimspiele als ausverkauft, ist ihre Nachfrage `max(beobachteter Median, Fanclub × 20 × Schlüssel)`. Diese Kategorie wird als geschätzt gekennzeichnet.
- In den Ertrag fließen nur Liga-Heimspiele (MATCHTYP 1), keine Pokal- und keine Freundschaftsspiele. Neutrale Spiele zählen nie.
- VIP kommt in Empfehlung und Urteil nur vor, wenn es VIP-Verkäufe gibt. Sonst erscheint VIP nur als Hinweis.
- Die Amortisation beginnt mit der Fertigstellung des Ausbaus.
- `core/finance.ts` bleibt unverändert.
- Der Exporter liest nur und bleibt abwärtskompatibel: Fehlen die Abschnitte, ist `arena` gleich `null`, und die Seite rechnet nur mit der HRF.
- Jeder neue deutsche UI-Text kommt als Schlüssel nach `src/i18n/translations.json`, mit vier nicht leeren Übersetzungen (en, es, it, pl).
- `npm test`, `npm run typecheck` und `npm run build` müssen grün bleiben.

## Review Focus

1. Der Rückfall bei fehlenden HO-Daten: ohne `tophatt-data.json` oder mit einer älteren Version ohne `arenaMatches`. Die Seite soll trotzdem eine als Schätzung gekennzeichnete Empfehlung zeigen und nicht abstürzen. Abgedeckt in Task 3: `analyzeAttendance(null, …)`.
2. Ein Ausbau läuft bereits (`isExpanding=1`). Der Bauplan soll vom Stand nach dem laufenden Ausbau ausgehen. Abgedeckt in Task 2: `parseArena` mit `expanding*`.
3. Die Kapazität hat sich über die Zeit geändert. Ein Spiel gilt nur dann als ausverkauft, wenn es die damalige Kapazität erreicht hat, nicht die heutige. Abgedeckt in Task 3.
4. Der Fanclub schrumpft, also ist der Trend negativ. Dann darf kein Ausbau empfohlen werden. Abgedeckt in Task 4: `recommend` gibt `null` zurück.
5. Ein Bauplan mit Rückbau, also negativen Werten. Dann kostet jeder abgerissene Platz 60, der Unterhalt sinkt und die Seite stürzt nicht ab. Abgedeckt in Task 2 (`buildCost`) und Task 4 (`evaluatePlan`).

---

### Task 1: Exporter liefert die Stadiondaten, GitHub baut die jar

**Files:**
- Modify: `sync/src/TopHattSync.java` (nach dem Abschnitt `transfers`)
- Create: `.github/workflows/sync-jar.yml`

**Interfaces:**
- Produces: drei JSON-Abschnitte. Spaltennamen in Kleinbuchstaben, wie `section()` sie schreibt.
  - `arenaMatches`: `matchid, matchtyp, spieldatum, gastname, zuschauer, soldterraces, soldbasic, soldroof, soldvip, isneutral, fanclubsize`
  - `arenaHistory`: `datum, anzsteh, anzsitz, anzdach, anzlogen`
  - `fanHistory`: `datum, fans`

- [ ] **Step 1: Abschnitte ergänzen**

```java
String own = "(SELECT TEAMID FROM BASICS WHERE HRF_ID=(SELECT MAX(HRF_ID) FROM BASICS))";
section(w, c, "arenaMatches", "SELECT d.MATCHID,d.MATCHTYP,d.SPIELDATUM,d.GASTNAME,d.ZUSCHAUER,d.SOLDTERRACES,d.SOLDBASIC,d.SOLDROOF,d.SOLDVIP,k.ISNEUTRAL,r.FANCLUBSIZE "
    + "FROM MATCHDETAILS d LEFT JOIN MATCHESKURZINFO k ON k.MATCHID=d.MATCHID AND k.MATCHTYP=d.MATCHTYP AND k.ISOBSOLETE=FALSE "
    + "LEFT JOIN MATCHTEAMRATING r ON r.MATCHID=d.MATCHID AND r.MATCHTYP=d.MATCHTYP AND r.TEAMID=d.HEIMID "
    + "WHERE d.HEIMID=" + own + " ORDER BY d.SPIELDATUM");
section(w, c, "arenaHistory", "SELECT h.DATUM,s.ANZSTEH,s.ANZSITZ,s.ANZDACH,s.ANZLOGEN FROM STADION s JOIN HRF h ON h.HRF_ID=s.HRF_ID ORDER BY h.DATUM");
section(w, c, "fanHistory", "SELECT h.DATUM,v.FANS FROM VEREIN v JOIN HRF h ON h.HRF_ID=v.HRF_ID ORDER BY h.DATUM");
```

- [ ] **Step 2: Workflow `sync-jar.yml` anlegen**

Auslöser: `pull_request` mit `paths: ["sync/src/**"]` sowie `workflow_dispatch`. Rechte: `contents: write`.

Ablauf:
1. `actions/checkout@v4` mit `ref: ${{ github.head_ref || github.ref_name }}`.
2. `actions/setup-java@v4` (temurin, 17).
3. `npm run build:sync` ausführen. Zum Kompilieren reicht das JDK; hsqldb ist nicht nötig, weil der Treiber per `Class.forName` geladen wird.
4. Nur wenn sich `sync/TopHattSync.jar` geändert hat: die jar committen und in denselben Branch pushen. Commit-Nachricht: `TopHattSync.jar neu gebaut`.
5. Der Workflow pusht nie auf `main`. Als Bedingung dient `if: github.ref_name != 'main' || github.event_name == 'pull_request'`.

- [ ] **Step 3: Commit**

```bash
git add sync/src/TopHattSync.java .github/workflows/sync-jar.yml
git commit -m "Sync: Auslastung je Heimspiel, Stadion- und Fanclub-Historie exportieren"
```

Ob das funktioniert, zeigt sich erst nach dem Push. Dann muss die CI die jar in den PR-Branch committen. Danach den Branch pullen, `TopHatt.bat` starten und prüfen, ob `tophatt-data.json` den Abschnitt `arenaMatches` mit Einträgen enthält. Diesen Schritt macht der Nutzer bzw. der Abschluss des Branches.

---

### Task 2: `core/arena.ts` – Stadion aus der HRF, Hattrick-Kosten

**Files:**
- Create: `src/core/arena.ts`
- Create: `test/arena.test.ts`
- Modify: `test/fixtures/team.hrf`, aber nur falls `[arena]` oder `CostsArena` fehlen. `[arena]` ist schon da.

**Interfaces:**
- Produces:

```ts
export type Cat = "terraces" | "basic" | "roof" | "vip";
export type Seats = Record<Cat, number>;
export const CATS: readonly Cat[]; // ["terraces","basic","roof","vip"]
export const ARENA_RULES: {
  ticket: Seats; upkeep: Seats; build: Seats; demolition: number; fixed: number;
  hoShare: Seats; fansPerMember: { low: number; normal: number; high: number };
  soldOutShare: number; weeksPerSeason: number; leagueHomeGames: number;
};
export interface ArenaSnapshot {
  name: string;
  seats: Seats;            // heute nutzbar
  expanding: Seats | null; // Änderung im laufenden Ausbau (null = keiner)
  expansionDate: string;
  fanclub: number;
  supportersPopularity: number;
  currencyRate: number;
  costsArena: number;      // Basiseinheit, aus [economy] CostsArena
}
export function parseArena(text: string): ArenaSnapshot | null; // null ohne [arena]
export function seatsAfterExpansion(a: ArenaSnapshot): Seats;
export function buildCost(delta: Seats): number;     // Basiseinheit
export function weeklyUpkeep(seats: Seats): number;  // Basiseinheit
export function gameIncome(sold: Seats): number;     // Basiseinheit
```

- [ ] **Step 1: Failing tests schreiben**

```ts
it("liest [arena] und Fanclub aus der HRF", () => {
  const a = parseArena(readFileSync("test/fixtures/team.hrf", "utf8"))!;
  expect(a.seats).toEqual({ terraces: 8000, basic: 3000, roof: 1000, vip: 0 });
  expect(a.expanding).toBeNull();
});
it("Unterhalt passt zu CostsArena der HRF", () => {
  // Werte wie in der echten HRF: 8000/3000/1000/0 → 71000 Basiseinheit = 7100 €
  expect(weeklyUpkeep({ terraces: 8000, basic: 3000, roof: 1000, vip: 0 })).toBe(71000);
});
it("Baukosten mit Grundkosten, Rückbau und ohne Änderung", () => {
  expect(buildCost({ terraces: 0, basic: 0, roof: 0, vip: 0 })).toBe(0);
  expect(buildCost({ terraces: 1000, basic: 0, roof: 0, vip: 0 })).toBe(100000 + 450000);
  expect(buildCost({ terraces: -500, basic: 200, roof: 0, vip: 0 })).toBe(100000 + 30000 + 150000);
});
it("laufender Ausbau wird zum Stand danach addiert", () => {
  const text = readFileSync("test/fixtures/team.hrf", "utf8")
    .replace("expandingStaplats=0", "expandingStaplats=500").replace("isExpanding=0", "isExpanding=1");
  const a = parseArena(text)!;
  expect(a.expanding?.terraces).toBe(500);
  expect(seatsAfterExpansion(a).terraces).toBe(8500);
});
it("Einnahmen eines vollen Hauses", () => {
  expect(gameIncome({ terraces: 8000, basic: 3000, roof: 1000, vip: 0 }) / 10).toBe(105000);
});
```

Prüfe, ob die Fixture dieselben `expanding*`- und `isExpanding`-Zeilen hat wie die echte HRF. Falls nicht, passe den Ersetzungstext an.

- [ ] **Step 2: `npx vitest run test/arena.test.ts` ausführen**

Erwartet: FAIL, weil das Modul fehlt.

- [ ] **Step 3: `src/core/arena.ts` implementieren**

Benutze `parseSections` aus `./hrf`, die Schlüssel in Kleinbuchstaben wie in `finance.ts`.

Feldzuordnung:

| Feld | Quelle |
|---|---|
| Steh / Sitz / Dach / VIP | `antalStaplats` / `antalSitt` / `antalTak` / `antalVIP` |
| `expanding` | die vier `expanding*`-Werte, aber nur wenn `isExpanding=1` |
| `fanclub` | `[club]` |
| `supportersPopularity`, `costsArena` | `[economy]` |
| `currencyRate` | `[xtra]`, Standard 1 |

Lizenzkopf wie in den anderen Dateien.

- [ ] **Step 4: `npx vitest run test/arena.test.ts` ausführen**

Erwartet: PASS.

- [ ] **Step 5: Commit**

Commit-Nachricht: `Stadion: HRF-Arena lesen, Hattrick-Bau-, Unterhalts- und Ticketwerte`

---

### Task 3: HO-Daten einlesen und Auslastung auswerten

**Files:**
- Modify: `src/core/hodata.ts`: neues Feld `arena` in `HoData`, Parser nach dem Muster von `transfers` (`Array.isArray(raw.arenaMatches) ? … : null`)
- Modify: `src/core/arena.ts`
- Modify: `test/fixtures/tophatt-data.json`: kleine Abschnitte `arenaMatches`, `arenaHistory` und `fanHistory` ergänzen
- Test: `test/arena.test.ts`

**Interfaces:**
- Consumes: `Seats`, `Cat`, `ArenaSnapshot`, `ARENA_RULES` (Task 2)
- Produces in `hodata.ts`. `Seats` wird mit `import type` aus `./arena` geholt.

```ts
export interface HoArenaMatch { id: number; type: number; date: Date; opponent: string; spectators: number; sold: Seats; neutral: boolean; fanclub: number /* 0 = unbekannt */ }
export interface HoArenaData { matches: HoArenaMatch[]; capacity: { date: Date; seats: Seats }[]; fans: { date: Date; fanclub: number }[] }
// HoData: arena: HoArenaData | null;  // null = ältere tophatt-data.json
```

- Produces in `arena.ts`:

```ts
export interface MatchUse { id: number; date: Date; type: number; opponent: string; sold: Seats; capacity: Seats; full: Record<Cat, boolean>; fanclub: number }
export interface Attendance {
  source: "ho" | "fallback";
  matches: MatchUse[];          // alle Heimspiele im eigenen Stadion, neueste zuerst (für die Tabelle)
  league: MatchUse[];           // ausgewertete Liga-Heimspiele (die letzten 16)
  fullCount: Record<Cat, number>;
  quota: Seats;                 // Zuschauer je Fanclub-Mitglied
  estimated: Record<Cat, boolean>;
  vipHasSales: boolean;
}
export function analyzeAttendance(ho: HoArenaData | null, now: ArenaSnapshot): Attendance;
```

Regeln, die das Verhalten nicht von selbst vorgibt:

- **Kapazität zum Spiel:** der letzte Eintrag in `capacity` mit Datum ≤ Spieldatum. Gibt es keinen, gilt `now.seats`.
- **Fanclub zum Spiel:** `match.fanclub`, falls > 0. Sonst der letzte Eintrag in `fans` mit Datum ≤ Spieldatum, sonst `now.fanclub`.
- **Ausverkauft:** `full[k] = capacity[k] > 0 && sold[k] >= capacity[k]`.
- **Ausgewertete Spiele:** `league` = die letzten 16 Spiele mit `type === 1` und `!neutral`, also etwa 2 Saisons.
- **Quote:** `quota[k]` = Median von `sold[k] / fanclub` über `league`.
  - Ist `fullCount[k] >= ARENA_RULES.soldOutShare * league.length` (und `league.length > 0`), gilt `quota[k] = max(Median, fansPerMember.normal * hoShare[k])` und `estimated[k] = true`.
- **Rückfall:** Ist `ho` null oder `league` leer, wird `source = "fallback"`. Dann gilt für jede Kategorie `quota[k] = 20 * hoShare[k]` und `estimated[k] = true`.
- **VIP:** `vipHasSales` = es gibt ein Spiel in `league` mit `sold.vip > 0`. Ohne VIP-Verkäufe gilt `quota.vip = 0`.

- [ ] **Step 1: Failing tests schreiben**

Baue `HoArenaData` direkt im Test. Diese Fälle müssen abgedeckt sein:

```ts
it("ausverkauft gegen die damalige Kapazität", ...)
// Kapazität am 01.09. 7000 Steh, ab 01.11. 8000. Ein Spiel am 15.10. mit 7000 verkauften Steh ist voll,
// eines am 15.11. mit 7000 nicht.
it("in mindestens der Hälfte der Spiele voll: Schätzung nach HO", ...)
// 4 Ligaspiele, Fanclub 600, Steh 3x voll mit 8000 → quota.terraces = max(8000/600, 20*0.6) = 13.33…,
// estimated.terraces = true
it("in weniger als der Hälfte voll: nur der Median", ...)
// Steh 1 von 4 voll → estimated.terraces = false, quota = Median der Quoten
it("Pokal, Freundschaftsspiele und neutrale Spiele zählen nicht zur Quote", ...)
it("ohne HO-Daten: Rückfall auf HOs Schlüssel", ...)
// analyzeAttendance(null, snap) → source "fallback", quota.basic = 20*0.235
it("ohne VIP-Verkäufe ist die VIP-Quote 0", ...)
it("parseHoData liest arenaMatches; alte Datei ohne Abschnitt ergibt arena null", ...)
```

- [ ] **Step 2: Tests ausführen**

Erwartet: FAIL.

- [ ] **Step 3: Parser in `hodata.ts` und `analyzeAttendance` in `arena.ts` implementieren**

- [ ] **Step 4: `npx vitest run` und `npm run typecheck` ausführen**

Erwartet: alles grün, auch die bestehenden hodata- und tophatt-Tests.

- [ ] **Step 5: Commit**

Commit-Nachricht: `Stadion: Auslastung je Heimspiel aus HO auswerten`

---

### Task 4: Fantrend, Bauplan bewerten, Empfehlung

**Files:**
- Modify: `src/core/arena.ts`
- Test: `test/arena.test.ts`

**Interfaces:**
- Consumes: `Attendance`, `ArenaSnapshot`, `HoArenaData`, `buildCost`, `weeklyUpkeep`, `gameIncome`, `seatsAfterExpansion`
- Produces:

```ts
export function fanTrend(fans: { date: Date; fanclub: number }[], now: Date): number; // relatives Wachstum je Saison, z. B. 0.04
export interface PlanInput { add: Seats; growthPerSeason: number; seasons: number /* Standard 2 */ }
export interface PlanResult {
  seatsBefore: Seats; seatsAfter: Seats;
  buildCost: number;                         // Basiseinheit
  upkeepBefore: number; upkeepAfter: number; // je Woche
  maxIncomeBefore: number; maxIncomeAfter: number; // volles Haus je Heimspiel
  extraPerSeason: number[];                  // Länge = seasons
  gain: number;                              // Summe extraPerSeason
  worthIt: boolean;
  paybackSeasons: number | null;             // null = nicht binnen 10 Saisons
  weeklyExtra: number;                       // gain / (seasons * 16), für die Kontoprognose
}
export function evaluatePlan(a: ArenaSnapshot, att: Attendance, input: PlanInput): PlanResult;
export function recommend(a: ArenaSnapshot, att: Attendance, growthPerSeason: number, seasons: number): { add: Seats; result: PlanResult } | null;
export function vipHint(totalSeats: number): number; // Math.round(0.025 * totalSeats)
```

Regeln:

- **`fanTrend`:** lineare Regression von `fanclub` über die Tage. Es zählen nur Punkte der letzten 112 Tage vor `now`. Ergebnis: Steigung × 112 ÷ der zuletzt bekannte Fanclub. Bei weniger als 2 Punkten oder weniger als 28 Tagen Spanne ist das Ergebnis 0.
- **Ausgangsstand:** `seatsBefore = seatsAfterExpansion(a)`.
- **Fanclub in Saison s** (s = 1 … seasons): `a.fanclub * (1 + g) ** (s - 0.5)`, also die Saisonmitte.
- **Erwartete Einnahmen je Ligaspiel:** `Σ_k min(quota[k] * F_s, cap[k]) * ticket[k]`.
- **Mehrertrag je Saison:** `7 * (Einnahmen neu − Einnahmen alt) − 16 * (upkeepAfter − upkeepBefore)`.
- **`worthIt`:** `buildCost > 0 && gain >= buildCost`.
- **`paybackSeasons`:** Saison für Saison (bis 10) kumulieren, Bruchteil linear interpolieren.
- **`recommend`:** gierig in 100er-Schritten über Steh, Sitz und Dach; VIP nur bei `att.vipHasSales`. Pro Runde kommt der Schritt mit dem größten Grenzwert hinzu. Grenzwert = Mehrertrag des Schritts über `seasons` minus seine Baukosten (ohne Grundkosten). Abbruch, sobald kein Schritt mehr > 0 ist. Danach das Paket mit Grundkosten über `evaluatePlan` prüfen. Ist es nicht `worthIt` oder ist `add` leer, gilt `null`.

- [ ] **Step 1: Failing tests schreiben**

```ts
it("fanTrend: +10 Mitglieder pro 16 Wochen bei 500 Fans → etwa 0,02", ...)
it("fanTrend: zu wenige Punkte → 0", ...)
it("evaluatePlan: kein Ausbau ergibt keine Kosten und keinen Mehrertrag", ...) // worthIt false, gain 0
it("evaluatePlan: Ausbau über die Nachfrage hinaus bringt nichts, kostet aber Unterhalt", ...)
// quota so wählen, dass die Nachfrage schon unter der Kapazität liegt → extraPerSeason < 0
it("evaluatePlan: Rückbau senkt den Unterhalt, kostet 60 je Platz", ...)
it("recommend: Steh regelmäßig voll, Fans wachsen → Ausbau Steh, amortisiert ≤ 2 Saisons", ...)
// Ergebnis: add.terraces > 0, add.vip === 0, result.worthIt, result.paybackSeasons <= 2
it("recommend: schrumpfender Fanclub ohne Engpass → null", ...)
it("recommend: ohne VIP-Verkäufe nie VIP", ...)
```

- [ ] **Step 2: Tests ausführen**

Erwartet: FAIL.

- [ ] **Step 3: Implementieren**

- [ ] **Step 4: `npx vitest run test/arena.test.ts` ausführen**

Erwartet: PASS.

- [ ] **Step 5: Commit**

Commit-Nachricht: `Stadion: Bauplan bewerten und Ausbau empfehlen`

---

### Task 5: Seite „Stadion“

**Files:**
- Create: `src/ui/arena-view.ts`
- Modify: `src/ui/index.html`
  - Menülink `<a href="#stadion" data-view="stadion">…Stadion</a>` direkt nach „Finanzen“, Icon im Stil der anderen.
  - Abschnitt `<section class="card" id="stadion" data-view="stadion"><header><h2>Stadion</h2><span class="sub">Lohnt sich ein Ausbau?</span></header><div id="arenaOut"></div></section>` nach `#finanzen`.
- Modify: `src/ui/main.ts`
  - `parseArena(text)` dort, wo `parseFinance(text)` steht.
  - `state.arena`.
  - `"stadion"` in `VIEWS` nach `"finanzen"`.
  - `renderArena(...)` direkt nach `renderFinance(...)`.
- Modify: `src/i18n/translations.json`: alle neuen Texte
- Modify: `README.md`, `README.de.md`: in der Seitenliste eine Zeile zu „Stadion“

**Interfaces:**
- Consumes: alles aus Task 2 bis 4. Dazu `checkAffordability` und `type FinanceSnapshot` aus `core/finance` sowie `financeAssumptions` aus `ui/finance-view`.
- Produces:

```ts
export function renderArena(el: HTMLElement, arena: ArenaSnapshot | null, ho: HoArenaData | null, fin: FinanceSnapshot | null, finWeeks: PastWeek[]): void;
```

Inhalt der Seite, wie in der Skizze der Spec:

1. **Urteil oben.**
   - Mit Empfehlung: `Ausbau um +{Steh} Steh, +{Sitz} Sitz … lohnt sich: amortisiert in ~{x} Saisons. Kosten {€}.`
   - Ohne Empfehlung: `Ein Ausbau lohnt sich derzeit nicht.` und darunter der Grund, also kein Engpass oder ein zu teurer Unterhalt.
   - Bei `source === "fallback"`: Hinweis `Schätzung ohne Auslastungsdaten aus HO – in HO „Daten herunterladen“ und TopHatt neu laden.`
   - Läuft ein Ausbau: `Ausbau läuft bis {Datum}; gerechnet wird mit dem Stand danach.`
2. **Heute:** Plätze je Kategorie und Summe, Fanclub und Trend (z. B. „+4 %/Saison“).
3. **Auslastung:**
   - Zusammenfassung je Kategorie „x von n ausverkauft“, geschätzte Kategorien markiert mit `geschätzt, Nachfrage über Kapazität`.
   - Tabelle je Heimspiel: Datum, Gegner, Typ (`MATCH_TYPE_DE`), verkauft/Kapazität je Kategorie, volle Zellen hervorgehoben.
4. **Bauplan:**
   - Zahlenfelder je Kategorie, vorbelegt mit der Empfehlung, Knopf „Empfehlung übernehmen“.
   - Wachstum: Auswahl „Trend“ oder eigener Prozentwert.
   - Zeitraum in Saisons, Standard 2.
   - Bauzeit in Wochen, Standard 2, mit dem Hinweis `Bauzeit nach Hattrick-Regel ungeprüft`.
   - VIP-Feld nur bei `vipHasSales`. Sonst steht dort der Hinweis `HOs Schlüssel sähe {n} VIP-Plätze vor – ohne VIP-Verkäufe nicht in der Empfehlung.`
5. **Ergebnis:** Baukosten, Max-Einnahmen je Heimspiel alt → neu, Unterhalt je Woche alt → neu, Mehrertrag je Saison, Amortisation. Alle Beträge geteilt durch `currencyRate`, formatiert mit `loc()` wie in `finance-view.ts`.
6. **Kontostand:** nur wenn `fin` vorhanden ist. Aufruf:

```ts
checkAffordability(fin, { oneTimeCost: cost, extraWeeklyCost: -weeklyExtraEur * (weeks - buildWeeks) / weeks }, { normal, buffer, weeks: seasons * 16 })
```

   `normal` und `buffer` kommen aus `financeAssumptions`. Angezeigt werden `text` und das Urteil (ok / knapp / gefahr) mit denselben CSS-Klassen wie auf der Finanzen-Seite.

Ohne `arena`, also ohne `[arena]` in der HRF, zeigt die Seite: `Die geladene HRF-Datei enthält keine Stadiondaten. In HO einmal „Daten herunterladen“ und neu laden.`

Der Zustand der Eingaben bleibt modul-lokal, wie bei `inputs` in `finance-view.ts`. Wenn sich die Empfehlung ändert, weil eine neue Datei geladen wurde, werden die Felder neu vorbelegt.

- [ ] **Step 1: Seite, Menü und Verdrahtung umsetzen**

- [ ] **Step 2: Übersetzungen ergänzen und Tests ausführen**

Alle neuen deutschen Texte und Muster (mit `{0}`, `{1}` …) als Schlüssel mit en, es, it und pl eintragen.

Run: `npx vitest run test/i18n.test.ts`
Erwartet: PASS.

- [ ] **Step 3: Gesamtcheck**

Run: `npm test && npm run typecheck && npm run build`
Erwartet: alles grün, `dist/tophatt.html` wird gebaut.

- [ ] **Step 4: Sichtprüfung im Browser**

`dist/tophatt.html` und `test/fixtures` über einen kleinen lokalen Node-Server ausliefern und im Browser-Pane öffnen. Die Fixture `team.hrf` und die `tophatt-data.json` mit `arenaMatches` laden, die Seite „Stadion“ öffnen und prüfen:

- Urteil, Tabelle und Bauplan erscheinen.
- „Empfehlung übernehmen“ funktioniert.
- Eine Änderung im Bauplan aktualisiert das Ergebnis.
- Auf Englisch umschalten: keine deutschen Reste.

Danach dasselbe nur mit `team.hrf` ohne `tophatt-data.json`: Der Rückfall-Hinweis muss erscheinen.

- [ ] **Step 5: Commit**

Commit-Nachricht: `Stadion: neue Seite „Lohnt sich ein Ausbau?“`
