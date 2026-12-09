# MVP and MVG voting tests

Runs the voting function (site/netlify/functions/vote.mjs), the reminder runs
(vote-reminders.mjs) and the shared logic (voting-core.mjs) against an in memory store, with
the clock and the email sender stubbed. Nothing here is deployed (Netlify publishes the site
folder only).

Covers the workbook sync, sign in codes (expiry, single use, lock, rate limits), eligibility
(field players and goalkeepers, own team, coach of two teams, referee who coaches), opening
and closing times, ballot checks, scoring and both tie rules, the organizer page, the
technical document confirmation, every reminder stage, the rehearsal and the reset.

From this folder:

    npm i --no-save esbuild
    npx esbuild entry.mjs --bundle --format=esm --platform=node --alias:@netlify/blobs=./blobs-mock.mjs --outfile=bundle.mjs
    node test.mjs ./bundle.mjs

Expected last line: `123 passed, 0 failed`.

## Rehearsal on the live site

vote-admin.html, section "Rehearsal and reset":

1. Start a rehearsal: one tester per line (name, email, then `referee` and or team names), an
   opening time standing in for the first game and a closing time standing in for the first
   final. Testers replace the voter list; teams without a roster in the workbook get invented
   players (12 field players, 2 goalkeepers). Emails go to testers only, subject starting
   with "TEST:", without the VOTE_EMAILS_ON and ACK_EMAILS_ON switches.
2. Testers open calcup-2027.netlify.app/vote.html?preview=vote (the page stays behind the
   preview gate for everyone else).
3. Reset: type RESET. Deletes ballots, notes, confirmations, reminder records, codes and
   sessions, ends the rehearsal and puts back the workbook voter list, including any refresh
   received meanwhile. Blocked once the real vote has opened (override: VOTE_ALLOW_RESET=1).
