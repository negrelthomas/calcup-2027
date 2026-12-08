# Referee quiz sign in tests

Runs the quiz function (site/netlify/functions/refquiz.mjs) against an in memory store, with the email
sender stubbed. Covers codes, the 30 minute validity, wrong codes and the lock, organizer codes, guest
rounds added on joining, both boards, removals, counters and resets. Nothing here is deployed (Netlify
publishes the site folder only).

From this folder:

    npm i --no-save esbuild
    npx esbuild ../../site/netlify/functions/refquiz.mjs --bundle --format=esm --platform=node --alias:@netlify/blobs=./blobs-mock.mjs --outfile=bundle.mjs
    node test.mjs ./bundle.mjs
    node google.test.mjs ./bundle.mjs

Expected last lines: `42 passed, 0 failed` and `26 passed, 0 failed`.

google.test.mjs covers Continue with Google: tokens are signed with a local key and Google's key
endpoint is stubbed, so it checks our verification (audience, issuer, expiry, signature, verified email),
not Google itself.
