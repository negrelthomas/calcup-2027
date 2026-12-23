# Final score cards, dry run

From the repo root, with Python 3 and Pillow:

    python tests/cards/test.py

It copies site/data/data.js to a temp folder, marks games 1 and 3 final with mock scores and checks that two cards are made, that a rerun makes nothing, that a changed score makes a version 2 flagged CORRECTED, and that nothing happens with the switch off. Set KEEP=1 to keep the output folder and look at the cards and the page.
