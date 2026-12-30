# CalCup 2027 — live update guide

The entire site is driven by one file: **`site/data/data.js`**. You never edit HTML.
Schedule, standings, and top scorers all recompute themselves from it.

## During the tournament — recording a result

You don't touch code. In a Claude session pointed at this project, just say it in plain English:

> "Game 12 final — LATHC 29, CalHeat Orange 26. Scorers: Grifol 9 for LATHC, Paulus 8 for Orange."

Claude finds game 12 in `data.js`, sets the score, flips status to `final`, adds the scorers, saves, and (once hosting is connected in Phase 5) publishes. Live in under a minute. Standings and the Top-scorers page update automatically — nothing else to edit.

Other things you can just say:
- "Mark game 13 as live, CalHeat 14–12." → sets `status:"live"` with a running score.
- "Game 23 is Boston vs Denver." → fills a placement/final matchup once teams are known.
- "Fix game 8 — Boston 27 not 26." → corrects a typo.

## What each game field means

| Field | Meaning |
|---|---|
| `status` | `upcoming` → `live` → `final` |
| `scoreA` / `scoreB` | team A / team B score (use `null` before the game) |
| `goals` | `[{team, player, goals}]` — feeds Top scorers. Enter from the game sheet. |
| `refs` | referee pair id (`r1`–`r3`) |
| `table` | table-crew volunteer ids (`v1`–`v4`) |

## Table duty

- `duty.html`: CalHeat players and members sign in with an email code and take a timekeeper or scorekeeper spot. Linked from The Officials page.
- `duty-admin.html` (organizer token): assign or move people, open a seat, see warnings when someone is on duty while their team plays, print the check in sheet, CSV.
- Wei Wang holds the scorekeeper seat by default: three games on, one off, restarted every day, both finals covered. The rule is in `netlify/duty-core.mjs` and follows the schedule.
- The daily GitHub Action copies the names into `data.js` (schedule and game sheets) and into empty Time Keeper and Score Keeper cells of Games Schedule. A name typed by hand in the workbook is kept there and listed in the Action log.
- Own team: a volunteer cannot take a game their team plays, or the game just before one. The game just after, and Sunday games that depend on the results, are flagged only. Organizers can still assign anyone; a conflict shows in red on duty-admin.html. Rule: `conflict` and `BLOCKED` in `netlify/duty-core.mjs`. The team (or "I do not play for or coach a CalHeat team") must be ticked, and confirmed on a second step, before taking a spot, and each name is also compared with the rosters the teams submit: a match counts like a ticked team, also for spots taken earlier (`rosterTeams`).
- Early games (first two of Saturday and of Sunday): one CalCup T-shirt and one drink voucher per person and per game. Shown on the page and in the confirmation email, marked on the printed check in sheet and in the CSV. Rule: `THANKS` in `netlify/duty-core.mjs`; it follows the schedule.
- Spots can be released on the page until Wednesday, January 27, 6 PM Pacific (Netlify variable `DUTY_LOCK`).
- Course length and video link: `COURSE_TIME` and `VIDEO_URL` at the top of `duty.js`.

## Scoring app before the tournament

- Tournament games take no entry before Friday, January 29, noon Pacific, not even from an organizer. Practice games P1 to P3 always work and never count.
- To open earlier, set the Netlify variable `LIVE_OPEN` (a date, or `now`) and redeploy.
- The app opens without internet once it has been opened online on that device (line "This device can open the app without internet" at the bottom of the game list). Games can be started, scored and closed offline; everything is sent when the connection returns.
- At Full time the score goes to Games Schedule and the standings, the goals to Top scorers and the saves to Top goalkeepers. Nothing goes to these lists during a game. A correction after Full time updates them again.
- Top goalkeepers rank on save % (saves divided by shots on target, empty net goals left out), then on saves. The list shows save %, saves and shots on target faced. A goalkeeper needs a quarter of the shots on target against the team to be ranked (KEEPER_MIN_SHARE in automation/mapper.mjs).
- A goal entered with Unknown counts in the score but for no player. The Action log lists these goals under LEADERBOARD.
- Game kept on paper: type the score in Games Schedule and the goals in the Game 1 to Game 5 columns of Individuals Stats Men or Women. A game already in the app is not counted twice. Goalkeeper figures only come from the app.
- Clear a game (organizers) also takes the score it wrote out of Games Schedule. A score typed by hand stays.
- Test of the full path before the tournament: Netlify variable LIVE_TEST_GAME = one game number opens that game for an organizer only. Remove it after the test.
- Backup paper sheets: gamesheet.html, buttons Print Fri, Print Sat, Print Sun, then Print at the top right (Letter, portrait, one page per game).
- Shots: tap the place on the half court (goal at the top, left and right as the attackers see it), then the shooter. Cards are shown in their full color. Timeout is green like the team's green card, and turns plain once the three are used.
- Clock display: up to 50:00, up per half, or down per half, chosen on each device when opening a game or with the ± button. Entries, game sheet and match center always keep the match time.
- Edit an entry: Edit on its line in the log changes the player, the place, the result or the card; time and order stay. The "No number" button lists entries without a jersey number. A change of a goal or a card after signing asks for new signatures.
- Fast break is a quick attack after winning the ball. A goal from a quick throw off is entered like any goal, with the place of the shot.
- On the game sheet the timekeeper signs on the left and the scorekeeper on the right, each under their own name in the signature list.
- On screen reminders, without sound: one minute count of a team timeout (marked at 50 seconds) and the end of a 2 minute suspension.
- Cards and 2 min: the button under the clock lists every player and official with a card or a suspension, for both teams, in one tap. It turns white when the clock is stopped, for the referees. A player with two suspensions is marked, because the third means a red card. The player tiles of the card buttons show the same marks. The app never enters the red card by itself.
- Tutorial for the table crews: https://youtu.be/CsHMnPkzSvs (unlisted, SF CalHeat Team Handball channel, chapters in its description). Film it again when the app screens change; a new upload gets a new link, so change `VIDEO_URL`. The first video, `assets/video/CalCup_2027_Live_scoring.mp4`, is no longer linked.

## Before the event — locking 2027 data

The current data is **2026 as a sample**. Before go-live, replace: `teams` (once the 2027 format/entries lock), `referees`, `volunteers`, and the `games` list (matchups, days, times). Just tell Claude the final schedule and it updates the file.

## Golden rules

1. **One source of truth.** Only `data.js` changes during the event. Never hand-edit standings or scorer numbers — they're computed.
2. **One scorekeeper at a time** to avoid conflicting edits. A backup person should know the workflow.
3. **Goals are optional but additive** — if you skip scorers for a game, standings still work; the Top-scorer race just won't reflect that game.
