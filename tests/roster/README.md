# Team roster tests

Runs the roster function (site/netlify/functions/roster.mjs) against an in memory store, with the
clock, the email sender and the Anthropic API stubbed. Nothing here is deployed.

Covers validation (16 players at most, 7 at least, jersey numbers 1 to 99 and unique, positions,
one goalkeeper, head coach with email, two different jersey colors from the workbook list), the team sync and jersey colors on file, sign in codes, who may sign in (Teams
Master contacts, emails added by the organizers, officials on the accepted roster), saving before
the deadline, late changes waiting for approval with the organizer email, withdraw, approve,
decline with a note, organizer edits, the export and workbook confirmation used by the GitHub
Action, the AI prefill (text, photo, PDF, limits, failures) test team deletion and the Test Team used for checks on the live site.

From this folder:

    npm i --no-save esbuild
    npx esbuild entry.mjs --bundle --format=esm --platform=node --alias:@netlify/blobs=./blobs-mock.mjs --outfile=bundle.mjs
    node test.mjs ./bundle.mjs

Expected last line: `88 passed, 0 failed`.
