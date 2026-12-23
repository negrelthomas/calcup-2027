# Final score cards (o52, o53)

final_cards.py draws the cards (same file as 08_Media_AV/Live_Match_Cards/final_cards.py in the CalCup folder).
build_cards.py runs in the deploy Action after generate.mjs and writes site/cards/manifest.json and site/cards/img/.
The private page is site/cards/index.html, served at /cards/ with noindex. It is not linked from the site.

## Turn it on (tournament week)
1. GitHub repo, Settings, Secrets and variables, Actions, Variables: add CARDS_ON = on.
2. Optional: CARDS_NOTIFY = comma separated emails for the alert (default thomas@calheat.com).
3. Secrets: add RESEND_API_KEY (the same key as in Netlify) for the alert email. Without it the cards are still made, only the email is skipped.
To turn it off, set CARDS_ON to off or delete the variable.

## What happens
Every deploy run, each game with status final and both scores gets a version 1 card if it has none.
If the score of a game with a card changes, a new version is made with a CORRECTED flag and the old one is shown as replaced.
Card files live in assets: fonts (Anton, Oswald, open licence), the CalCup wordmark, USATH and CalHeat marks, one event photo. Team logos come from site/assets/logos/<team id>.png.

## Run by hand
    CARDS_ON=on python automation/cards/build_cards.py --no-alert
Add --force to make a new version of every final game.
