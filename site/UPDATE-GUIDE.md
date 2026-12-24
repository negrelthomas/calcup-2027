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
- Spots can be released on the page until Wednesday, January 27, 6 PM Pacific (Netlify variable `DUTY_LOCK`).
- Course length and video link: `COURSE_TIME` and `VIDEO_URL` at the top of `duty.js`.

## Scoring app before the tournament

- Tournament games take no entry before Friday, January 29, noon Pacific, not even from an organizer. Practice games P1 to P3 always work and never count.
- To open earlier, set the Netlify variable `LIVE_OPEN` (a date, or `now`) and redeploy.
- Shots: tap the place on the half court (goal at the top, left and right as the attackers see it), then the shooter. Cards are shown in their full color.
- Video for the table crews: `assets/video/CalCup_2027_Live_scoring.mp4`. Film it again when the app screens change.

## Before the event — locking 2027 data

The current data is **2026 as a sample**. Before go-live, replace: `teams` (once the 2027 format/entries lock), `referees`, `volunteers`, and the `games` list (matchups, days, times). Just tell Claude the final schedule and it updates the file.

## Golden rules

1. **One source of truth.** Only `data.js` changes during the event. Never hand-edit standings or scorer numbers — they're computed.
2. **One scorekeeper at a time** to avoid conflicting edits. A backup person should know the workflow.
3. **Goals are optional but additive** — if you skip scorers for a game, standings still work; the Top-scorer race just won't reflect that game.
