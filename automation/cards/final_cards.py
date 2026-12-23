"""CalCup 2027 final score cards (o52).

Renders an Instagram feed card (1080x1350, 4:5) and a story card (1080x1920, 9:16)
for a finished game, plus a ready to paste caption. Same brand system as the live
match cards: navy, CalCup orange, Anton and Oswald, CalCup XX wordmark, USATH and
CalHeat marks.

Usage from the command line (paths relative to this file):
    python final_cards.py games_final.csv out
CSV columns: game_no, team_a, team_b, team_a_logo, team_b_logo, score_a, score_b,
division (M or W), group, day, time, corrected (1 for a corrected score), photo
(optional background photo), out_name (optional file stem).

The repo pipeline (automation/cards/build_cards.py) imports render_game() directly.
Requires Python 3 and Pillow.
"""
import csv, os, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
NAVY = (12, 33, 56)
NAVY_DEEP = (7, 20, 35)
ORANGE = (244, 121, 32)
WHITE = (255, 255, 255)
RED = (214, 40, 40)
W = 1080
FORMATS = {
    # y positions of each block; the story adds top and bottom room for the Instagram UI
    "feed":  {"H": 1350, "photo_h": 860,  "badge": 56,  "final": 196, "logos": 530, "names": 856, "score": 904,  "info": 1160, "chip": 1228},
    "story": {"H": 1920, "photo_h": 1220, "badge": 250, "final": 390, "logos": 750, "names": 1076, "score": 1130, "info": 1380, "chip": 1470},
}
DIVISION = {"M": "MEN", "W": "WOMEN"}
DAY = {"Fri": "FRI JAN 29", "Sat": "SAT JAN 30", "Sun": "SUN JAN 31"}
# Display names on the card when the workbook short name is not the public name
DISPLAY = {
    "Calheat": "CalHeat", "Calheat U21": "CalHeat U21", "Calheat W": "CalHeat",
    "San Diego M": "San Diego", "San Diego W": "San Diego", "SoCal W": "SoCal",
    "West Point - Army M": "Army West Point", "West Point - Army W": "Army West Point",
}


def display_name(name):
    return DISPLAY.get(name, name)


class Assets:
    """Where the fonts and brand marks live. The kit uses fonts/ next to this file and 01_Brand;
    the repo pipeline keeps its own copies in automation/cards/assets."""
    def __init__(self, fonts_dir, brand_dir):
        self.fonts_dir, self.brand_dir = fonts_dir, brand_dir

    def font(self, name, size):
        return ImageFont.truetype(os.path.join(self.fonts_dir, name), size)

    def brand(self, name):
        return os.path.join(self.brand_dir, name)


def cover(img, w, h, focus_x=0.5):
    s = max(w / img.width, h / img.height)
    img = img.resize((round(img.width * s), round(img.height * s)), Image.LANCZOS)
    x = int((img.width - w) * focus_x)
    y = (img.height - h) // 2
    return img.crop((x, y, x + w, y + h))


def bezier(p0, p1, p2, n=60):
    return [((1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0],
             (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1])
            for t in [i / n for i in range(n + 1)]]


def load_logo(path):
    logo = Image.open(path).convert("RGBA")
    box = logo.split()[-1].point(lambda v: 255 if v > 20 else 0).getbbox()
    return logo.crop(box) if box else logo


def is_light(logo):
    small = logo.resize((64, 64))
    raw = small.tobytes()
    px = [tuple(raw[i:i + 4]) for i in range(0, len(raw), 4) if raw[i + 3] > 128]
    if not px:
        return False
    return sum(0.299 * r + 0.587 * g + 0.114 * b for r, g, b, a in px) / len(px) > 215


def logo_card(path, size):
    card = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    cd = ImageDraw.Draw(card)
    logo = load_logo(path) if path and os.path.exists(path) else None
    light = logo is not None and is_light(logo)
    cd.rounded_rectangle([0, 0, size - 1, size - 1], radius=int(size * 0.11), fill=NAVY if light else WHITE)
    if logo is not None:
        pad = int(size * 0.12)
        logo.thumbnail((size - 2 * pad, size - 2 * pad), Image.LANCZOS)
        card.alpha_composite(logo, ((size - logo.width) // 2, (size - logo.height) // 2))
    return card


def shadow(img, offset=(0, 14), blur=22, alpha=110):
    sh = Image.new("RGBA", (img.width + 80, img.height + 80), (0, 0, 0, 0))
    a = img.split()[-1].point(lambda v: alpha if v else 0)
    sh.paste((0, 0, 0, 255), (40 + offset[0], 40 + offset[1]), a)
    return sh.filter(ImageFilter.GaussianBlur(blur))


def textured_text(canvas, xy, text, fnt, color, anchor="la"):
    m = Image.new("L", canvas.size, 0)
    ImageDraw.Draw(m).text(xy, text, font=fnt, fill=255, anchor=anchor)
    fill = Image.new("RGB", canvas.size, color)
    hd = ImageDraw.Draw(fill)
    darker = tuple(int(c * 0.9) for c in color)
    h = canvas.size[1]
    for x in range(-h, canvas.size[0], 9):
        hd.line([(x, h), (x + h, 0)], fill=darker, width=2)
    canvas.paste(fill, (0, 0), m)


def background(fmt, photo_path):
    H, ph = fmt["H"], fmt["photo_h"]
    base = Image.new("RGB", (W, H), NAVY)
    if photo_path and os.path.exists(photo_path):
        photo = cover(Image.open(photo_path).convert("RGB"), W, ph, 0.55)
        mask = Image.new("L", (W, ph), 255)
        md = ImageDraw.Draw(mask)
        fade = int(ph * 0.55)
        for y in range(ph - fade, ph):
            md.line([(0, y), (W, y)], fill=int(255 * (1 - (y - (ph - fade)) / fade) ** 1.4))
        base.paste(photo, (0, 0), mask)
    wash = Image.new("RGB", (W, H), NAVY_DEEP)
    wm = Image.new("L", (W, H), 0)
    wd = ImageDraw.Draw(wm)
    for y in range(H):
        wd.line([(0, y), (W, y)], fill=int(95 + 70 * (y / H) ** 2))
    base = Image.composite(wash, base, wm)
    d = ImageDraw.Draw(base, "RGBA")
    # Orange band ends just above the FINAL letters so they stay on navy and photo, as on the live card
    top = fmt["final"]
    curve = bezier((0, top - 10), (380, top - 70), (720, 0))
    d.polygon([(0, 0), (720, 0)] + curve[::-1], fill=ORANGE)
    d.line(bezier((0, top + 22), (420, top - 50), (790, 0)), fill=(255, 255, 255, 170), width=4)
    for i, a in enumerate([120, 80, 50]):
        y0 = H - 360 + i * 60
        d.line([(0, y0 + 200), (W, y0 - 260)], fill=(255, 255, 255, a // 3), width=2)
    return base


def partner_chip(assets, lh=66):
    marks = [load_logo(assets.brand(f)) for f in ("NEW-USATH-LOGO-2020.png", "Calheat_logo-new-color-sharp-edge.png")]
    marks = [m.resize((round(m.width * lh / m.height), lh), Image.LANCZOS) for m in marks]
    gap, padx = 30, 28
    cw = sum(m.width for m in marks) + gap * (len(marks) - 1) + 2 * padx
    ch = lh + 32
    chip = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    cd = ImageDraw.Draw(chip)
    cd.rounded_rectangle([0, 0, cw - 1, ch - 1], radius=18, fill=WHITE)
    x = padx
    for i, m in enumerate(marks):
        chip.alpha_composite(m, (x, (ch - lh) // 2))
        x += m.width
        if i < len(marks) - 1:
            cd.line([(x + gap // 2, 20), (x + gap // 2, ch - 20)], fill=(205, 210, 220), width=2)
            x += gap
    return chip


def fit_font(assets, name, text, max_w, start, minimum):
    size = start
    probe = ImageDraw.Draw(Image.new("RGB", (10, 10)))
    while size > minimum and probe.textlength(text, font=assets.font(name, size)) > max_w:
        size -= 2
    return assets.font(name, size)


def render_card(game, fmt_name, out_path, assets, photo_path=None):
    fmt = FORMATS[fmt_name]
    H = fmt["H"]
    img = background(fmt, photo_path).convert("RGBA")
    d = ImageDraw.Draw(img)

    # Wordmark badge and game pill
    bx, by, bw, bh = 70, fmt["badge"], 430, 104
    d.rounded_rectangle([bx, by, bx + bw, by + bh], radius=18, fill=NAVY_DEEP, outline=(255, 255, 255, 160), width=3)
    wm = Image.open(assets.brand("calcup_xx_wordmark_transparent.png")).convert("RGBA")
    wm.thumbnail((bw - 50, bh - 26), Image.LANCZOS)
    img.alpha_composite(wm, (bx + (bw - wm.width) // 2, by + (bh - wm.height) // 2))
    label = "GAME %02d" % int(game["game_no"])
    pf = assets.font("anton-400.ttf", 64)
    tw = d.textlength(label, font=pf)
    px = bx + bw - 14
    d.rounded_rectangle([px, by + 12, px + tw + 64, by + bh - 12], radius=16, fill=ORANGE)
    d.text((px + 32 + tw / 2, by + bh / 2), label, font=pf, fill=NAVY, anchor="mm")

    # FINAL block letters, with a CORRECTED flag when the score was fixed after publication
    textured_text(img, (64, fmt["final"]), "FINAL", assets.font("anton-400.ttf", 250), ORANGE)
    d = ImageDraw.Draw(img)
    if game.get("corrected"):
        cf = assets.font("oswald-700.ttf", 40)
        ct = "CORRECTED SCORE"
        cw = d.textlength(ct, font=cf)
        cx1, cy0 = W - 70, fmt["final"] + 238
        cx0 = cx1 - cw - 50
        d.rounded_rectangle([cx0, cy0, cx1, cy0 + 70], radius=14, fill=RED, outline=WHITE, width=3)
        d.text((cx0 + 25 + cw / 2, cy0 + 33), ct, font=cf, fill=WHITE, anchor="mm")

    # Logos, names, scores
    size, y = 300, fmt["logos"]
    xs = (95, W - 95 - size)
    a, b = int(game["score_a"]), int(game["score_b"])
    for x, key in zip(xs, ("logo_a", "logo_b")):
        card = logo_card(game.get(key), size)
        img.alpha_composite(shadow(card), (x - 40, y - 40))
        img.alpha_composite(card, (x, y))
    d = ImageDraw.Draw(img)
    for x, name in zip(xs, (game["team_a"], game["team_b"])):
        nf = fit_font(assets, "oswald-700.ttf", name.upper(), 420, 46, 28)
        d.text((x + size / 2, fmt["names"]), name.upper(), font=nf, fill=WHITE, anchor="mt")
    sf = assets.font("anton-400.ttf", 230)
    col_a = ORANGE if a > b else WHITE
    col_b = ORANGE if b > a else WHITE
    sy = fmt["score"]
    d.text((xs[0] + size / 2, sy), str(a), font=sf, fill=col_a, anchor="mt")
    d.text((xs[1] + size / 2, sy), str(b), font=sf, fill=col_b, anchor="mt")
    # Separator between the scores
    cx = W / 2
    for dy in (95, 175):
        d.ellipse([cx - 14, sy + dy - 14, cx + 14, sy + dy + 14], fill=WHITE)

    # Info line
    parts = [DIVISION.get(game.get("division", ""), game.get("division", ""))]
    grp = (game.get("group") or "").strip()
    if grp and grp != game.get("division"):
        parts.append("GROUP " + grp)
    if game.get("day"):
        parts.append(DAY.get(game["day"], game["day"].upper()))
    if game.get("time"):
        parts.append(game["time"].upper())
    info = "  \u00b7  ".join(p for p in parts if p)
    inf = fit_font(assets, "oswald-700.ttf", info, W - 140, 40, 26)
    d.text((W / 2, fmt["info"]), info, font=inf, fill=(225, 230, 240), anchor="mt")

    # Partner marks
    chip = partner_chip(assets)
    cx0 = (W - chip.width) // 2
    img.alpha_composite(shadow(chip, blur=16, alpha=90), (cx0 - 40, fmt["chip"] - 40))
    img.alpha_composite(chip, (cx0, fmt["chip"]))

    img.convert("RGB").save(out_path, quality=92) if out_path.lower().endswith((".jpg", ".jpeg")) else img.convert("RGB").save(out_path)


def caption(game):
    a, b = int(game["score_a"]), int(game["score_b"])
    div = {"M": "Men", "W": "Women"}.get(game.get("division"), game.get("division", ""))
    grp = (game.get("group") or "").strip()
    where = div + (", group " + grp if grp and grp != game.get("division") else "")
    lead = "Corrected score. " if game.get("corrected") else ""
    return (lead + "Final: %s %d, %s %d (game %d, %s).\n"
            "California Cup XX, Centerville Middle School, Fremont. Live scores and standings: calcup-2027.netlify.app\n"
            "#CalCup2027 #CaliforniaCup #handball #teamhandball #CalHeat"
            % (game["team_a"], a, game["team_b"], b, int(game["game_no"]), where))


def render_game(game, out_dir, assets, photo_path=None, stem=None, ext="png"):
    """Render feed and story cards and the caption. Returns the list of files written."""
    os.makedirs(out_dir, exist_ok=True)
    stem = stem or "G%02d_final%s" % (int(game["game_no"]), "_corrected" if game.get("corrected") else "")
    files = []
    for fmt in ("feed", "story"):
        p = os.path.join(out_dir, "%s_%s.%s" % (stem, fmt, ext))
        render_card(game, fmt, p, assets, photo_path)
        files.append(p)
    cp = os.path.join(out_dir, stem + "_caption.txt")
    with open(cp, "w", encoding="utf-8") as f:
        f.write(caption(game) + "\n")
    files.append(cp)
    return files


if __name__ == "__main__":
    src, out = sys.argv[1], sys.argv[2]
    assets = Assets(os.path.join(HERE, "fonts"), os.path.join(HERE, "..", "..", "01_Brand"))
    with open(src, newline="", encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            if not (row.get("score_a") and row.get("score_b")):
                print("skipped game", row.get("game_no"), "(no score)")
                continue
            game = {
                "game_no": row["game_no"], "team_a": display_name(row["team_a"]), "team_b": display_name(row["team_b"]),
                "logo_a": os.path.join(HERE, row["team_a_logo"]) if row.get("team_a_logo") else None,
                "logo_b": os.path.join(HERE, row["team_b_logo"]) if row.get("team_b_logo") else None,
                "score_a": row["score_a"], "score_b": row["score_b"], "division": row.get("division", ""),
                "group": row.get("group", ""), "day": row.get("day", ""), "time": row.get("time", ""),
                "corrected": str(row.get("corrected", "")).strip() in ("1", "yes", "true", "Y"),
            }
            photo = os.path.join(HERE, row["photo"]) if row.get("photo") else None
            for p in render_game(game, out, assets, photo, row.get("out_name") or None):
                print("wrote", os.path.basename(p))
