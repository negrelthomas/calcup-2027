"""Final score cards for the site pipeline (o53).

Runs in the deploy Action after generate.mjs. Reads site/data/data.js, finds every game
whose status is final with both scores, and renders a feed card, a story card and a
caption for each game that has no card yet. If a game already has a card but its score
changed in the workbook, a new version is rendered and flagged CORRECTED; the old card
stays on the page marked as replaced.

Output, all under site/cards/:
  manifest.json   list of cards, newest first, read by site/cards/index.html
  img/            G05_v1_feed.png, G05_v1_story.png, ...

Switch: does nothing unless CARDS_ON=on (set as a repository variable in GitHub).
Alert: one email per run listing the new cards, sent through Resend when RESEND_API_KEY
is set (same provider as the site emails). Without the key the alert is skipped and logged.

Usage: python build_cards.py [--data ../../site/data/data.js] [--out ../../site/cards]
       [--logos ../../site/assets/logos] [--changed-flag path] [--force]
"""
import argparse, datetime, json, os, sys, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import final_cards as fc  # noqa: E402

SITE_URL = "https://calcup-2027.netlify.app"


def load_data(path):
    src = open(path, encoding="utf-8").read()
    start = src.index("window.CALCUP")
    body = src[src.index("=", start) + 1:].strip()
    if body.endswith(";"):
        body = body[:-1]
    return json.loads(body)


def load_manifest(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {"cards": []}


def score_of(g):
    a, b = g.get("scoreA"), g.get("scoreB")
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return int(a), int(b)
    return None


def send_alert(cards, base_url):
    key = os.environ.get("RESEND_API_KEY", "").strip()
    to = [x.strip() for x in (os.environ.get("CARDS_NOTIFY") or "thomas@calheat.com").split(",") if x.strip()]
    sender = os.environ.get("CARDS_FROM") or "Calcup 2027 <calcup@handballspace.app>"
    if not key:
        print("Card alert skipped (no RESEND_API_KEY).")
        return
    lines = []
    for c in cards:
        flag = " (CORRECTED)" if c["corrected"] else ""
        lines.append("Game %d%s: %s" % (c["game"], flag, c["caption"].splitlines()[0]))
    text = ("New final score cards are ready to post:\n\n" + "\n".join(lines) +
            "\n\nOpen the cards page to download them and copy the captions:\n" + base_url +
            "\n\nCards go live on the page about a minute after this email, once Netlify has deployed.")
    subject = "CalCup score card ready: " + ", ".join(
        "game %d%s" % (c["game"], " corrected" if c["corrected"] else "") for c in cards)
    req = urllib.request.Request(
        "https://api.resend.com/emails",
        data=json.dumps({"from": sender, "to": to, "subject": subject, "text": text}).encode(),
        headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            print("Card alert sent:", r.status)
    except Exception as e:  # never block the deploy over an alert
        print("Card alert failed:", e)


def build(data_path, out_dir, logos_dir, force=False, now=None):
    data = load_data(data_path)
    teams = {t["id"]: t for t in data.get("teams", [])}
    manifest_path = os.path.join(out_dir, "manifest.json")
    manifest = load_manifest(manifest_path)
    cards = manifest.setdefault("cards", [])
    assets = fc.Assets(os.path.join(HERE, "assets", "fonts"), os.path.join(HERE, "assets", "brand"))
    photo = os.path.join(HERE, "assets", "brand", "photo.jpg")
    img_dir = os.path.join(out_dir, "img")
    now = now or datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    new = []
    for g in data.get("games", []):
        if g.get("status") != "final":
            continue
        sc = score_of(g)
        if not sc:
            continue
        mine = [c for c in cards if c["game"] == g["no"]]
        current = max(mine, key=lambda c: c["version"]) if mine else None
        if current and (current["scoreA"], current["scoreB"]) == sc and not force:
            continue
        version = (current["version"] + 1) if current else 1
        corrected = current is not None
        ta, tb = teams.get(g["teamA"], {}), teams.get(g["teamB"], {})
        game = {
            "game_no": g["no"],
            "team_a": fc.display_name(ta.get("name", g["teamA"])),
            "team_b": fc.display_name(tb.get("name", g["teamB"])),
            "logo_a": os.path.join(logos_dir, g["teamA"] + ".png"),
            "logo_b": os.path.join(logos_dir, g["teamB"] + ".png"),
            "score_a": sc[0], "score_b": sc[1],
            "division": g.get("division", ""), "group": g.get("group", ""),
            "day": g.get("day", ""), "time": g.get("time", ""), "corrected": corrected,
        }
        stem = "G%02d_v%d" % (g["no"], version)
        files = fc.render_game(game, img_dir, assets, photo, stem)
        cap_path = [p for p in files if p.endswith("_caption.txt")][0]
        caption = open(cap_path, encoding="utf-8").read().strip()
        os.remove(cap_path)  # the caption lives in the manifest
        if current:
            current["replacedBy"] = version
        entry = {
            "game": g["no"], "version": version, "corrected": corrected,
            "scoreA": sc[0], "scoreB": sc[1], "teamA": game["team_a"], "teamB": game["team_b"],
            "division": game["division"], "group": game["group"], "day": game["day"], "time": game["time"],
            "feed": "img/%s_feed.png" % stem, "story": "img/%s_story.png" % stem,
            "caption": caption, "createdAt": now,
        }
        cards.append(entry)
        new.append(entry)
        print("card", stem, "corrected" if corrected else "new", "%s %d %s %d" % (game["team_a"], sc[0], game["team_b"], sc[1]))
    if new:
        cards.sort(key=lambda c: (c["createdAt"], c["game"], c["version"]), reverse=True)
        os.makedirs(out_dir, exist_ok=True)
        with open(manifest_path, "w", encoding="utf-8") as f:
            json.dump(manifest, f, indent=2, ensure_ascii=False)
    return new


def main():
    ap = argparse.ArgumentParser()
    root = os.path.normpath(os.path.join(HERE, "..", ".."))
    ap.add_argument("--data", default=os.path.join(root, "site", "data", "data.js"))
    ap.add_argument("--out", default=os.path.join(root, "site", "cards"))
    ap.add_argument("--logos", default=os.path.join(root, "site", "assets", "logos"))
    ap.add_argument("--changed-flag", default=os.environ.get("CHANGED_FLAG", ""))
    ap.add_argument("--force", action="store_true", help="re-render every final game (new version each)")
    ap.add_argument("--no-alert", action="store_true")
    a = ap.parse_args()
    if os.environ.get("CARDS_ON", "off").strip().lower() != "on":
        print("Score cards off (CARDS_ON is not 'on'). Nothing done.")
        return
    new = build(a.data, a.out, a.logos, a.force)
    if not new:
        print("No new final scores, no card.")
        return
    if a.changed_flag:
        with open(a.changed_flag, "w") as f:
            f.write("1")
    if not a.no_alert:
        send_alert(new, os.environ.get("CARDS_PAGE_URL") or SITE_URL + "/cards/")


if __name__ == "__main__":
    main()
