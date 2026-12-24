# Live scores to the site tests

Runs the live function (site/netlify/functions/live.mjs) against an in memory store with GitHub
stubbed, and the rules that write app scores into Games Schedule (automation/mapper.mjs,
planAppScores). Nothing here is deployed.

Covers the Full time dispatch (one per final score, a new one when the score changes after Full
time, none for practice games or during play), pushes still accepted when GitHub is down, refuses
the token or no token is set, the finals and ledger routes for the GitHub Action (sync token
required), and the workbook rules: empty cells take the app score, an app correction replaces what
the app wrote, a score typed by hand wins, teams must match the game number (swapped sides turned
around), unknown teams wait, invalid scores and unknown games are reported, a second run writes
nothing.

From this folder:

    npm i --no-save esbuild
    npx esbuild entry.mjs --bundle --format=esm --platform=node --alias:@netlify/blobs=./blobs-mock.mjs --outfile=bundle.mjs
    node test.mjs ./bundle.mjs

Also covers the one game test switch, scores taken out after Clear a game, and the leaderboards (goals per
player, save % per goalkeeper, Full time only).

Expected last line: `106 passed, 0 failed`.

End to end on a copy of the master file, from automation/ (the workbook is only read, scores are
applied in memory):

    LIVE_FINALS_FILE=finals.json DATA_JS=/tmp/data.js CHANGED_FLAG=/tmp/changed node generate.mjs --local "../2027_Calcup Master File.xlsx"

with finals.json shaped like {"games":{"1":{"a":14,"b":11,"phase":"end","teamA":"ch-w","teamB":"sd-w"}},"written":{}}
and /tmp/data.js a copy of site/data/data.js.
