# CalCup game sheet: reads the Game Sheet tab (Match Report) of a COPY of the master workbook and writes
# site/assets/gamesheet-template.js, the cell map that gamesheet-view.js draws: column widths and row
# heights in px, every cell edge that carries a border (Excel draws borders cell by cell; edges inside a
# merged range are not drawn), fills, merged ranges, static text with its font (rich text runs win over the
# cell font, as in Excel), alignment, and the two logos and the rule under them.
# Usage: python3 extract_template.py "<copy of 2027_Calcup Master File.xlsx>" site/assets/gamesheet-template.js
# Read only: nothing is saved to the workbook. Run it again whenever the template changes in Excel.
import re, json, sys, math, zipfile, openpyxl
from openpyxl.utils import get_column_letter as CL
from openpyxl.cell.rich_text import CellRichText
src, out = sys.argv[1], sys.argv[2]
NC, NR = 29, 37   # print area A1:AC37
Z = zipfile.ZipFile(src)
zr = lambda p: Z.read(p).decode("utf8")
wbx, rels = zr("xl/workbook.xml"), zr("xl/_rels/workbook.xml.rels")
rid = re.search(r'<sheet [^>]*name="Game Sheet"[^>]*r:id="([^"]+)"', wbx).group(1)
sheet_path = "xl/" + re.search(r'Id="%s"[^>]*Target="([^"]+)"' % rid, rels).group(1)
xml = zr(sheet_path)
ws = openpyxl.load_workbook(src, rich_text=True)["Game Sheet"]
widths = {}
for m in re.finditer(r'<col min="(\d+)" max="(\d+)" width="([\d.]+)"', xml):
    for c in range(int(m.group(1)), int(m.group(2)) + 1): widths[c] = float(m.group(3))
dflt = float(re.search(r'defaultColWidth="([\d.]+)"', xml).group(1))
MDW = 7  # Calibri 11, the workbook's default font
cols = [math.floor(((256 * widths.get(c, dflt) + math.floor(128 / MDW)) / 256) * MDW) for c in range(1, NC + 1)]
rows = [round((ws.row_dimensions[r].height or 15) * 96 / 72, 2) for r in range(1, NR + 1)]
# theme colours from the workbook's own theme (Excel index 0 = lt1, 1 = dk1, 2 = lt2, 3 = dk2, then accents)
_cs = re.search(r'<a:clrScheme.*?</a:clrScheme>', zr("xl/theme/theme1.xml"), re.S).group(0)
def _tc(n):
    m = re.search(r'<a:%s>(.*?)</a:%s>' % (n, n), _cs, re.S)
    v = re.findall(r'(?:val|lastClr)="([0-9A-Fa-f]{6})"', m.group(1)) if m else []
    return (v[-1] if v else "000000").upper()
THEME = {i: _tc(n) for i, n in enumerate(["lt1", "dk1", "lt2", "dk2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6"])}
def color(c):
    if c is None: return None
    if c.type == "rgb" and isinstance(c.rgb, str) and len(c.rgb) >= 6 and c.rgb != "00000000": return "#" + c.rgb[-6:].upper()
    if c.type == "theme" and c.theme is not None: return "#" + THEME.get(c.theme, "000000")
    return None
W = {"hair": 0.5, "thin": 1, "dotted": 1, "dashed": 1, "medium": 2, "mediumDashed": 2, "dashDot": 1, "thick": 3, "double": 3}
def edge(s):
    if s is None or s.style is None: return None
    return [W.get(s.style, 1), {"dotted": "dotted", "dashed": "dashed", "mediumDashed": "dashed", "double": "double"}.get(s.style, "solid"), color(s.color) or "#000000"]
def stronger(a, b):
    if not a: return b
    if not b: return a
    return a if a[0] >= b[0] else b
merged, inside = {}, {}
for m in ws.merged_cells.ranges:
    if m.min_row > NR or m.min_col > NC: continue
    r2, c2 = min(m.max_row, NR), min(m.max_col, NC)
    merged[(m.min_row, m.min_col)] = (r2, c2)
    for r in range(m.min_row, r2 + 1):
        for c in range(m.min_col, c2 + 1): inside[(r, c)] = (m.min_row, m.min_col)
# centerContinuous: Excel centres the text across the following empty cells of the row
for r in range(1, NR + 1):
    c = 1
    while c <= NC:
        x = ws.cell(r, c)
        if (r, c) not in inside and x.alignment.horizontal == "centerContinuous" and x.value is not None:
            c2 = c
            while c2 + 1 <= NC and (r, c2 + 1) not in inside and ws.cell(r, c2 + 1).alignment.horizontal == "centerContinuous" and ws.cell(r, c2 + 1).value is None: c2 += 1
            if c2 > c:
                merged[(r, c)] = (r, c2)
                for k in range(c, c2 + 1): inside[(r, k)] = (r, c)
            c = c2 + 1
        else: c += 1
same = lambda a, b: a in inside and b in inside and inside[a] == inside[b]
# horizontal edges: top of row r (r = 1..NR+1), vertical edges: left of column c (c = 1..NC+1)
h, v = [], []
for r in range(1, NR + 2):
    for c in range(1, NC + 1):
        above = ws.cell(r - 1, c).border.bottom if r > 1 else None
        below = ws.cell(r, c).border.top if r <= NR else None
        if r > 1 and r <= NR and same((r - 1, c), (r, c)): continue
        e = stronger(edge(above), edge(below))
        if e: h.append([r, c] + e)
for c in range(1, NC + 2):
    for r in range(1, NR + 1):
        left = ws.cell(r, c - 1).border.right if c > 1 else None
        right = ws.cell(r, c).border.left if c <= NC else None
        if c > 1 and c <= NC and same((r, c - 1), (r, c)): continue
        e = stronger(edge(left), edge(right))
        if e: v.append([r, c] + e)
cells = []
for r in range(1, NR + 1):
    for c in range(1, NC + 1):
        if (r, c) in inside and inside[(r, c)] != (r, c): continue
        x = ws.cell(r, c); r2, c2 = merged.get((r, c), (r, c))
        val = x.value; text, run, dyn = None, None, False
        if isinstance(val, CellRichText):
            text = "".join(getattr(p, "text", p) for p in val)
            run = next((p.font for p in val if hasattr(p, "font") and p.font is not None), None)
        elif isinstance(val, str) and val.startswith("="): dyn = True
        elif val is not None and not hasattr(val, "text"): text = str(val)
        elif val is not None: dyn = True
        f, al, fl = x.font, x.alignment, x.fill
        bg = color(fl.fgColor) if fl is not None and fl.fill_type == "solid" else None
        bd = x.border
        has_edge = any(getattr(bd, k).style for k in ("top", "left", "bottom", "right"))
        if text is None and not dyn and not bg and not has_edge and (r, c) not in merged: continue
        st = {"ff": (run.rFont if run is not None and run.rFont else f.name), "fs": (run.sz if run is not None and run.sz else f.sz),
              "b": bool(run.b) if run is not None and run.b is not None else bool(f.b), "i": bool(f.i)}
        fc = color(run.color) if run is not None and run.color is not None else (None if run is not None else color(f.color))
        if fc and fc != "#000000": st["fc"] = fc
        if bg: st["bg"] = bg
        st["ha"] = {"centerContinuous": "center", "general": None}.get(al.horizontal, al.horizontal)
        st["va"] = al.vertical; st["wrap"] = bool(al.wrap_text)
        cell = {"a": CL(c) + str(r), "r": r, "c": c, "rs": r2 - r + 1, "cs": c2 - c + 1, "s": st}
        if text is not None: cell["t"] = text
        if dyn: cell["f"] = 1
        cells.append(cell)
        # fills of the other cells of the row when not merged are drawn by their own entries
emu = 9525
data = {"cols": cols, "rows": rows, "h": h, "v": v, "cells": cells,
  "images": [{"src": "assets/gamesheet/calcup.jpg", "x": round(249711 / emu, 1), "y": round(157283 / emu, 1), "w": round(1601949 / emu, 1), "h": round(992633 / emu, 1)},
             {"src": "assets/gamesheet/calheat.png", "x": round(sum(cols[:21]) + 152400 / emu, 1), "y": 0, "w": round(1171575 / emu, 1), "h": round(1133475 / emu, 1)}],
  "line": {"x": round(171450 / emu, 1), "y": round(1219200 / emu, 1), "w": round(8067675 / emu, 1), "px": 1.5},
  "page": {"orientation": "portrait", "scale": 0.8, "margins": [0.25, 0.2, 0.25, 0.2]}}
open(out, "w").write("/* AUTO-GENERATED by automation/gamesheet/extract_template.py from the Game Sheet tab (Match Report) of the\n   master workbook. Do not edit by hand: change the template in Excel and run the script again. */\nwindow.GS_TEMPLATE = " + json.dumps(data, separators=(",", ":")) + ";\n")
print("width", sum(cols), "height", round(sum(rows)), "cells", len(cells), "h edges", len(h), "v edges", len(v))
