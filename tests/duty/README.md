# Table duty tests

Runs the table duty function (site/netlify/functions/duty.mjs) against an in memory store with the
clock and the email sender stubbed. Covers Wei's pattern and the finals, sign in, taking and
releasing spots, game schedule rules, two people tapping the same spot, the release lock, organizer
changes, mobile numbers, the change history, the club list, the reminder emails, and the names copied to
Games Schedule and data.js. Nothing here is deployed.

The seat counts and conflict checks use the schedule published in site/data/data.js (8 men, 4 women).

    npm i --no-save esbuild
    npx esbuild entry.mjs --bundle --format=esm --platform=node --alias:@netlify/blobs=./blobs-mock.mjs --outfile=bundle.mjs
    node test.mjs ./bundle.mjs
