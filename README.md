# TopHatt

🇬🇧 **English** | [🇩🇪 Deutsch](README.de.md)

TopHatt is a match-day cockpit for [Hattrick](https://www.hattrick.org). It reads your data from
Hattrick Organizer (HO), suggests the lineup, tactics and substitutions for the next match, and writes the result
back as an HRF file that HO uploads to Hattrick. Everything runs locally in the browser, in light or dark mode, in German, English, Spanish, Italian or Polish.

![Lineup page with pitch, formation suggestion, player list and bench](docs/img/en/aufstellung.png)

<sub>All screenshots show a made-up club with made-up players and values; the player pictures are Hattrick avatars from HO.</sub>

**Contents:** [Pages](#pages) · [Install](#install) · [Usage](#usage) · [Structure](#structure) · [Development](#development) · [License](#license)

## Pages

The pages follow the menu on the left of the app. Every section can be expanded.

At the top of every page an LED scoreboard shows what matters most: the next opponent with a countdown, the biggest weak
spot, your cash. Key figures and bars glow in the same style.

### Match day

<details open>
<summary><b>Overview</b>: the next match at a glance</summary>
<br>

Opponent, kick-off, expected HatStats, formation, biggest weak spot and the upcoming matches. Below that, tiles that
lead straight to the matching page.

The **league check** compares the strength of all teams in your league (HatStats from the latest league matches),
projects the rest of the season and recommends whether to go for promotion, fight to stay up or put training and finances
first. If you are still in the cup, the recommendation takes that into account.

![Overview](docs/img/en/spieltag.png)
</details>

<details open>
<summary><b>Game mode</b>: the same app with a view into your stadium</summary>
<br>

The gamepad button in the header (in the menu on phones) switches between the classic view and game mode; TopHatt
remembers your choice. The start page then is the view from the stand into your stadium:

- **Your chosen eleven** is on the pitch. Click a player to open their player card.
- **Seven advertising boards** lead to all pages and show what is going on there. Red means there is still something to
  do this week. The stadium grows with your number of seats, the stands fill up as at your last home match, and it rains
  when rain is forecast.
- **Club grounds** (“Arena” board, “Club grounds” tab): your club from above, with the same seven destinations.
- **Weekly goals** are the steps from “This week”, next to the duels from the opponent check.
- **Player cards** on the squad page: gold, silver or bronze compared with your own squad. Players who are new or have
  improved since you last looked lie face down and turn over.
- **Go to matchday** shows both clubs, your chosen eleven walking out and the duels from the opponent check.
- **Trophies**: ten achievements, from a hat-trick to a sold-out arena. Only what is in your data counts;
  friendlies do not.
- **Light and dark** still work: afternoon or floodlights. Animations can be switched off.

Calculations and suggestions are the same in both views.

![Start page in game mode](docs/img/en/spielmodus.png)

![Club grounds under floodlights](docs/img/en/spielmodus-gelaende.png)

![Player cards of the squad](docs/img/en/sammelkarten.png)

![Matchday with the eleven and the duels](docs/img/en/spielmodus-spieltag.png)
</details>

<details open>
<summary><b>Lineup</b>: six steps to a finished HRF file</summary>
<br>

Pitch laid out as in HO (goalkeeper at the top). The numbered buttons at the top jump to each section.

<details open>
<summary>1 · Pitch and bench</summary>
<br>

- **Formation tiles** with HatStats, win chance against the next opponent, experience and training slots: practised
  formations (experience 6 and up) first, then one **training formation** each against stronger, even and weaker
  teams, “Stronger, but hardly practised” with a disorganisation warning, and the rest collapsed.
- **Formation first, options on top:** formation automatic or fixed by tapping a tile (it then stays, whichever
  option you switch). Then the players (all, “Not played yet” in this training week, “Not in last match”, e.g. without
  the cup XI, or the B squad), **“Against opponent”** (with the opponent check: players, behaviour and tactic with the
  most expected points, otherwise the strongest XI by HatStats) and **“Training”** (training slots for players still
  missing training this week). Every change sets the lineup again right away; “Set up again” repeats it after changes
  by hand. After new data the lineup is set against the opponent straight away.
- **Opponent analysis** below the pitch: how the opponent plays (formation, tactic, attack distribution, weakest
  spot), where they are dangerous against your XI and where you have chances, remedies (behaviour, man marking), what
  the automatic lineup chose and the tactic from the match prediction.
- **Captain and set pieces** as a selection row above the pitch, automatic or chosen by you.
- Player list with “Hide already trained” and “Hide already played”. After the second match of the week, TopHatt
  already plans the next training week.
- **View/Edit**: in view mode, hovering over a player shows their card and a click pins it, so nothing
  moves by accident. In edit mode, drag or tap players; lines show where a player fits best.
- Frame colour = suitability for the position, circle colour = squad group (A purple, B blue, rest grey),
  arrows = planned substitutions with minute.

**Player clicked:** the player card shows age, TSI, wage, form, stamina, all skills, the best positions (in the same
colours as the lines on the pitch) and the latest match rating.

![Player card after clicking a player, with lines to the positions that fit](docs/img/en/spielerkarte.png)
</details>

<details>
<summary>2 · Tactics</summary>
<br>

Recommended tactic, team attitude and style of play from HO's match prediction against the opponent's strength, with
win, draw and loss chances. Styles of play are only offered as far as coach type and tactical assistants allow.
Pressing is calculated as in HO from the team's pressing strength and included in the match prediction.

![Tactics recommendation](docs/img/en/taktik.png)
</details>

<details>
<summary>3 · Substitutions and orders</summary>
<br>

Suggestions based on stamina, training and playing time, with the goals **Win**, **Balanced** or **Training**.
**Automatic** adapts the substitutions to every change of the lineup, **Manual** leaves them as they are. Below them
the match orders as in HO; anything that no longer fits the lineup is flagged.

![Substitution suggestions and match orders](docs/img/en/auswechslungen.png)
</details>

<details>
<summary>4 · Penalty takers</summary>
<br>

Order as in HO, from experience, set pieces and scoring; automatic or sorted by hand.

![Penalty takers](docs/img/en/elfmeter.png)
</details>

<details>
<summary>5 · Reserves and 6 · Save</summary>
<br>

The reserves are the second row of the bench: automatically the strongest other bench player per position.
“Save for HO” writes an HRF file with lineup, tactics, captain, set pieces taker, bench, reserves, penalty takers and orders.

![Bench reserves and saving](docs/img/en/reserve-speichern.png)
</details>
</details>

<details>
<summary><b>Opponent check</b>: how strong is the next opponent?</summary>
<br>

A stadium-style scoreboard shows who you are up against: opponent, countdown, league position, latest results, style of play.
Below it runs the match simulation with HO's match model: 10,000 matches give win, draw and defeat, the most common results,
goals per team and goal difference. Sample matches play out live, with the win chance minute by minute. You can change both
sides' tactics and the ratings (“What if”). The opponent's strength comes from their latest competitive matches (HO's opponent
check). HO does not store the manager, so you can enter it per club. By default it compares the lineup
currently on the lineup page; under “Our side” you can pick the best XI of any formation instead (with HatStats, win
chance and experience).

![Opponent check](docs/img/en/gegner.png)
</details>

### Team

<details>
<summary><b>Squad</b>: who is available, and where?</summary>
<br>

Squad by team section, with a match value from position strength, stamina and injury; every player once, either
balanced, by best position or as lined up.

![Squad](docs/img/en/kader.png)
</details>

<details>
<summary><b>Weak spots</b>: where does the team lose the most?</summary>
<br>

Rating per team section for your own lineup, the biggest lever, and a comparison of all formations.
If the XI on the lineup page differs from the best XI of its formation (for example after “Field automatically” against the opponent), it gets its
own row “Your lineup” in the table. Every change to the lineup shows up immediately.

![Weak spots](docs/img/en/schwachstellen.png)
</details>

<details>
<summary><b>Player development</b>: where is a player heading?</summary>
<br>

Chart with a forecast from HO's training model, age decline, and a hint when it is time to sell or find a replacement.

![Player development](docs/img/en/entwicklung.png)
</details>

### Planning

<details>
<summary><b>Squad planning</b>: where will a gap open in one or two seasons?</summary>
<br>

The whole squad against what you need (places plus one backup per place): surplus players with wages, gaps and average
age at a glance. “What to do” lists the steps: close a gap (with a stand-in from the squad or a search profile), find
successors for declining starters, sell surplus players. Per team section every player appears exactly once, with a role
(starter, backup, B squad, surplus) and strength today and in two seasons; talents are marked in addition. TopHatt sorts
everyone into A squad (league eleven), B squad (second match of the week: backups, trainees, talents), waiting list and
release, and says what comes next for each player. The whole app uses this division. Trainee stars are assigned
automatically too, one click changes either.

![Squad planning](docs/img/en/kaderplanung.png)
</details>

<details>
<summary><b>Transfers</b>: which signing helps the most?</summary>
<br>

Search profiles for the transfer market in buying order, in line with squad planning (gaps first, surplus players as
sale candidates), with one shared budget: the maximum bid keeps your balance above the minimum buffer for a whole season (wage and typical weekly income included). Enter the price of a real candidate to check it, tick unused players to sell, and see your past transfers from HO.

![Transfers](docs/img/en/transfers.png)
</details>

<details>
<summary><b>Training week</b>: who plays where so that as many as possible train?</summary>
<br>

A squad and B squad, and a plan for league, cup and friendly matches by training benefit. A “Do not train” list keeps players you will sell or release off the training places. Players on the transfer list are never lined up or substituted on automatically; you can still place them by hand, with a warning. On the lineup page, “Against opponent” plus “Training” combine winning and training: the training places go to players who still lack training this week (even after a short appearance in another position), otherwise the best XI against the opponent plays; training may cost at most 8 points of win chance. With “Not played yet” or “Not in last match” only those players play, the rest of them sit on the bench and up to 3 are brought on.

Once both matches of the week are played, a card shows the completed week until the training update: who trained fully,
half or not at all. Everything below it already plans the next week.

![Training week](docs/img/en/training.png)
</details>

<details>
<summary><b>Training progress</b>: what has training achieved this season?</summary>
<br>

All 16 training updates of the season, who played in a training position each week (full or half), every level-up and drop
since the first HO download of the season, the estimated progress within the current level and when the next level-up
is due. A line compares actual level-ups with what the training formula expected. Needs the HO player history (TopHatt.bat).
</details>

<details>
<summary><b>Youth</b>: who shows promise, who can go?</summary>
<br>

All youth players with known skills (current/maximum, top 3 according to the scout), stars in youth matches and days
until promotion. When the youth squad is full and the scout should call, TopHatt suggests whom to release and explains
why. Analysis only: HO uploads lineups for the senior team only, so releasing and lineups are done on Hattrick. All youth
matches, top 3 and the scout's verdict come from HO (TopHatt.bat), otherwise only the last match from the HRF.
Enter the youth training in HO's youth module (Training tab) and TopHatt picks it up; otherwise choose it on the page.
</details>

<details>
<summary><b>Coach & efficiency</b>: is a better coach worth it?</summary>
<br>

Training efficiency as in Hattrick's sandbox, cost per efficiency point, the cheapest ways to more efficiency, and coach prices.

![Coach and efficiency](docs/img/en/trainer.png)
</details>

### Season and club

<details>
<summary><b>Fixtures & table</b></summary>
<br>

![Fixtures and table](docs/img/en/spielplan.png)
</details>

<details>
<summary><b>Finances</b>: can the club afford it?</summary>
<br>

Cash, weekly balance, staff, and a traffic light with a forecast of whether planned spending leads into debt.

![Finances](docs/img/en/finanzen.png)
</details>

<details>
<summary><b>Arena</b>: is an expansion worth it?</summary>
<br>

Attendance per seat category from HO, expected demand with fan growth, a recommended construction plan that pays back within 2 seasons at most, and the cash forecast including the construction cost.
</details>

<details>
<summary><b>History</b>: is the plan working out over the weeks?</summary>
<br>

One snapshot per training week of training, staff, finances, team and squad; export and import as JSON.

![History](docs/img/en/verlauf.png)
</details>

## Install

No build needed: download `TopHatt-<version>.zip` from [Releases](https://github.com/michelix/tophatt/releases/latest)
and unzip it. It contains `TopHatt.bat`, `server.mjs`, `dist/tophatt.html` and `sync/TopHattSync.jar`.
The only requirement is an installation of [Hattrick Organizer](https://github.com/ho-dev/HattrickOrganizer);
its Java runtime is reused for the sync. For the app alone, without the HO database, `tophatt.html` from the release is enough.

## Usage

1. Download your data in HO as usual (ideally with the opponent check). The `.hrf` file ends up in HO's data folder
   (the folder you chose in HO for saving HRF files).
2. Start **`TopHatt.bat`**. It reads the HO database (read-only, from a copy), writes `tophatt-data.json` into the
   data folder and opens the app.
   If [Node.js](https://nodejs.org) is installed, TopHatt runs through a small local server (`server.mjs`, only on
   `http://127.0.0.1:8517`): it serves the data folder and loads new data into the open page by itself as soon as HO
   saves a new `.hrf` file or changes its database. The `TopHatt.bat` window then stays open; closing it stops the
   server. On the first start TopHatt takes over the settings of the previous file version. Without Node,
   `TopHatt.bat` opens `dist/tophatt.html` as before.
3. Without the server: the first time, connect the folder in the app under “Data” (works in Chrome and Edge). From then on TopHatt always
   loads the latest data when opened; “Refresh” reads them again. It also works without a folder: drag
   the HRF file and `tophatt-data.json` into the window.
4. Check the lineup and click “Save for HO”. In HO, use File → Import → read HRF, then “send lineup”.

The paths to HO (program folder and data folder) are at the top of `TopHatt.bat`. Ideally, put your own paths into a
file `TopHatt.local.bat` next to `TopHatt.bat` (two lines `set "HO=…"` and `set "DATEN=…"`, optionally `set "PORT=…"`); it is not overwritten
by updates and does not belong in the repository. The sync reads player pictures from
`img/playersAvatar` of the local HO installation; they stay on your own computer and do not belong in the repository.

## Structure

| Part | Contents |
| --- | --- |
| `sync/` | TopHatt sync (Java 17): reads the HO database (HSQLDB) and exports fixtures, table, player history, training, opponent ratings, match reports of your own players (stars, goals, events) and player pictures |
| `src/core/hrf.ts` | Read and write HRF files |
| `src/core/hodata.ts` | Read `tophatt-data.json`, next match, table |
| `src/core/rating.ts`, `optimizer.ts` | Rating formula from HO and lineup optimisation |
| `src/core/editor.ts` | Rate, complete and compare a manual lineup with the suggestion |
| `src/core/tactics.ts`, `matchplan.ts` | Tactic effects, match prediction and recommendation for tactic, attitude and style of play |
| `src/core/substitutions.ts` | Substitution suggestions by stamina, training and playing time |
| `src/core/orders.ts` | Match orders, penalty takers and bench reserves in HO's HRF format |
| `src/core/portfolio.ts` | Training formations against stronger, even and weaker opponents |
| `src/core/opponent.ts` | Opponent strength from their match ratings, direct duels |
| `src/core/opponentfit.ts` | Lineup with the most expected points against the next opponent (“Field automatically”) |
| `src/core/opponentreport.ts` | Opponent analysis: style of play, dangers, chances, remedies, tactic |
| `src/core/weakness.ts` | Weak spots per team section and biggest lever |
| `src/core/squad.ts`, `squadplan.ts` | Squad by team section; squad planning with roles, needs and gaps |
| `src/core/development.ts` | Training gains and age decline (formulas from HO) |
| `src/core/training.ts`, `trainingweek.ts` | Training slots, A/B squad and weekly plan |
| `src/core/staff.ts` | Coach, assistants, specialists: costs and training efficiency |
| `src/core/finance.ts` | Cash, weekly balance and forecast |
| `src/core/history.ts` | Weekly snapshots for the history page |
| `src/core/scouting.ts`, `advisor.ts`, `transferplan.ts` | Search profiles, transfer budget and buying order, training hints |
| `src/i18n/translations.json` | Translations (English, Spanish, Italian, Polish) |
| `src/ui/` | User interface; `build.mjs` bundles everything into one HTML file |

## Development

```
npm install
npm test          # tests with test/fixtures (anonymised test club)
npm run typecheck
npm run build     # creates dist/tophatt.html (not in the repository, prebuilt in each release)

# Build the TopHatt sync (JDK 17+; releases do this automatically)
npm run build:sync
```

To try it without your own HO data, open `tophatt.html` from the release (or `dist/tophatt.html` after a build) and
drag `test/fixtures/team.hrf` together with `test/fixtures/tophatt-data.json` into the window. The screenshots in
`docs/img` are based on this data (names and some values changed, player pictures added).

## License

Copyright © 2026 [michelix](https://github.com/michelix).

TopHatt is licensed under the GNU Lesser General Public License, version 3 or later (LGPL-3.0-or-later);
see [`COPYING`](COPYING) and [`COPYING.LESSER`](COPYING.LESSER).

The rating model, match prediction, training positions, training and decline formulas, stamina curve, and the choice
of captain, set pieces taker and penalty takers are ported from Hattrick Organizer
(https://github.com/ho-dev/HattrickOrganizer, LGPL-3.0, © the HO developers). Formulas: Schum.
That is why TopHatt is licensed under the LGPL as well.

TopHatt is a private helper tool and is not affiliated with Hattrick.
