"""Dry run of the final score card pipeline with mock scores (o53).

Copies site/data/data.js to a temp folder, marks games final with mock scores, and checks:
 1. two finals give two version 1 cards and a manifest
 2. a second run with the same scores makes nothing
 3. a changed score makes version 2 flagged corrected, version 1 marked replaced
 4. with CARDS_ON off the command line does nothing
Run from the repo root: python tests/cards/test.py   (needs Pillow)
"""
import json, os, re, shutil, subprocess, sys, tempfile

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "automation", "cards"))
import build_cards as bc  # noqa: E402


def set_scores(path, scores):
    data = bc.load_data(path)
    for g in data["games"]:
        if g["no"] in scores:
            g["scoreA"], g["scoreB"] = scores[g["no"]]
            g["status"] = "final"
    with open(path, "w", encoding="utf-8") as f:
        f.write("/* test */\nwindow.CALCUP = " + json.dumps(data, indent=2) + ";\n")


def main():
    tmp = tempfile.mkdtemp(prefix="cards_test_")
    ok = True
    try:
        data = os.path.join(tmp, "data.js")
        out = os.path.join(tmp, "cards")
        shutil.copy(os.path.join(ROOT, "site", "data", "data.js"), data)
        logos = os.path.join(ROOT, "site", "assets", "logos")
        set_scores(data, {1: (19, 22), 3: (28, 24)})
        new = bc.build(data, out, logos, now="2027-01-29T23:50:00Z")
        m = json.load(open(os.path.join(out, "manifest.json")))
        c1 = len(new) == 2 and all(c["version"] == 1 and not c["corrected"] for c in new)
        c1 = c1 and all(os.path.exists(os.path.join(out, c["feed"])) and os.path.exists(os.path.join(out, c["story"])) for c in m["cards"])
        print("1 two finals, two cards:", "PASS" if c1 else "FAIL"); ok &= c1
        new = bc.build(data, out, logos, now="2027-01-29T23:55:00Z")
        c2 = new == []
        print("2 same scores, no new card:", "PASS" if c2 else "FAIL"); ok &= c2
        set_scores(data, {1: (20, 22)})
        new = bc.build(data, out, logos, now="2027-01-30T00:05:00Z")
        m = json.load(open(os.path.join(out, "manifest.json")))
        g1 = sorted([c for c in m["cards"] if c["game"] == 1], key=lambda c: c["version"])
        c3 = (len(new) == 1 and new[0]["corrected"] and new[0]["version"] == 2 and len(g1) == 2
              and g1[0].get("replacedBy") == 2 and new[0]["caption"].startswith("Corrected score.")
              and m["cards"][0]["game"] == 1 and m["cards"][0]["version"] == 2)
        print("3 changed score, corrected version 2:", "PASS" if c3 else "FAIL"); ok &= c3
        env = dict(os.environ, CARDS_ON="off")
        r = subprocess.run([sys.executable, os.path.join(ROOT, "automation", "cards", "build_cards.py"),
                            "--data", data, "--out", os.path.join(tmp, "off"), "--logos", logos],
                           env=env, capture_output=True, text=True)
        c4 = r.returncode == 0 and not os.path.exists(os.path.join(tmp, "off")) and "off" in r.stdout
        print("4 switch off, nothing done:", "PASS" if c4 else "FAIL"); ok &= c4
        caps = [c["caption"] for c in m["cards"]]
        c5 = all(not re.search(r" [\u2013\u2014-] ", c) for c in caps)
        print("5 captions without dashes:", "PASS" if c5 else "FAIL"); ok &= c5
        if os.environ.get("KEEP"):
            print("output kept in", tmp)
    finally:
        if not os.environ.get("KEEP"):
            shutil.rmtree(tmp, ignore_errors=True)
    print("ALL PASS" if ok else "SOME TESTS FAILED")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
