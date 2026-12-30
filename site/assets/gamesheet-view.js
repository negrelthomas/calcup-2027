/* CalCup game sheet: the official Match Report template of the master workbook (Game Sheet tab), drawn
   cell for cell from window.GS_TEMPLATE (assets/gamesheet-template.js, generated from the workbook by
   automation/gamesheet/extract_template.py) and filled from LiveCore.sheet(). The same drawing is the
   digital sheet signed at the table, the desk view, and the printed backup. Nothing is added inside the
   sheet: status, buttons and help sit outside it and never print.
   ctx: {no, day, time, date, division, group, nameA, nameB, refs:[r1,r2], table:[tk,sk], td,
         officials:{A:{A:"name",B:..},B:{...}}, roster:{A:[{n,name,gk}],B:[...]}, practice}
   opts: {mode: "live" | "sign" | "blank", pageBreak} */
(function (root) {
  var L = root.LiveCore;
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function t(sec) { if (sec == null || sec === "") return ""; sec = Math.max(0, Math.floor(sec)); var s = sec % 60; return Math.floor(sec / 60) + ":" + (s < 10 ? "0" : "") + s; }
  function clockTime(w) { if (!w) return ""; return new Date(w).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }); }
  var STATUS = { not_started: ["muted", "Not started"], in_play: ["warn", "In play"], to_sign: ["warn", "Waiting for signatures"],
    resign: ["bad", "Changed after signing: sign again"], signed: ["ok", "Signed"], blank: ["muted", "Backup paper sheet"] };
  var ROLE_ORDER = ["R1", "R2", "OA", "OB", "TK", "SK", "TD"];
  // where each signature goes in the template
  var SIG_CELL = { OA: "B30", OB: "T30", R1: "J33", R2: "W33", TK: "J35", SK: "W35", TD: "J37" };
  var NAME_CELL = { R1: "D33", R2: "Q33", TK: "D35", SK: "Q35", TD: "D37" };
  var COLS = { A: { no: "A", name: "B", g: "H", yc: "I", s2: "L", rc: "M", bc: "N", off: "B", oyc: "I", os2: "L", orc: "M", obc: "N" },
               B: { no: "O", name: "P", g: "W", yc: "Y", s2: "Z", rc: "AA", bc: "AB", off: "P", oyc: "Y", os2: "Z", orc: "AA", obc: "AB" } };

  function playedLine(ctx) {
    var d = ctx.date ? new Date(ctx.date + "T12:00:00") : null;
    var ds = d ? d.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", year: "numeric" }) : "";
    return "Played in Centerville Middle School, Fremont, CA on " + ds + " at " + (ctx.time || "") + "        Spectators";
  }

  /* Values to place in the template, by cell address: {t: text} or {img: dataURL}. */
  function values(m, ctx, blank) {
    var v = {};
    function put(a, x) { if (x != null && x !== "") v[a] = typeof x === "object" ? x : { t: String(x) }; }
    put("A2", ctx.nameA); put("O2", ctx.nameB); put("A3", playedLine(ctx)); put("AB3", ctx.no);
    ["A", "B"].forEach(function (s) {
      var C = COLS[s], rows = blank ? (ctx.roster[s] || []).map(function (p) { return { n: p.n, name: p.name }; }) : m.players[s];
      rows.slice(0, 16).forEach(function (p, i) {
        var r = 8 + i;
        put(C.no + r, p.n); put(C.name + r, p.name || (blank ? "" : "Not on roster"));
        if (blank) return;
        put(C.g + r, p.g || ""); put(C.yc + r, (p.y || []).map(t).join(" "));
        put(C.s2 + r, (p.s2 || []).length ? { t: p.s2.map(t).join(" "), small: p.s2.length > 1 } : "");
        put(C.rc + r, t(p.red)); put(C.bc + r, t(p.blue));
      });
      ["A", "B", "C", "D"].forEach(function (k, i) {
        var r = 25 + i, o = (m && m.officials[s][k]) || {};
        put(C.off + r, (ctx.officials[s] || {})[k] || "");
        if (blank) return;
        put(C.oyc + r, (o.y || []).map(t).join(" ")); put(C.os2 + r, (o.s2 || []).map(t).join(" ")); put(C.orc + r, t(o.red)); put(C.obc + r, t(o.blue));
      });
    });
    put("D33", ctx.refs[0]); put("Q33", ctx.refs[1]); put("A34", { t: "Technical Officials: timekeeper (left) and scorekeeper (right)" }); // the workbook only says Technical Officials (Thomas, Dec 29)
    put("D35", ctx.table[0]); put("Q35", ctx.table[1]); put("D37", ctx.td);
    if (!blank && m) {
      var played = m.phase !== "pre";
      if (m.phase !== "pre" && m.phase !== "h1") { put("C4", { t: "A\n" + m.half.A, label: true }); put("E4", { t: "B\n" + m.half.B, label: true }); }
      if (m.end) { put("I4", { t: "A\n" + m.score.A, label: true }); put("L4", { t: "B\n" + m.score.B, label: true }); }
      if (played) {
        var m7 = { A: 0, B: 0 }; ["A", "B"].forEach(function (s) { m.players[s].forEach(function (p) { m7[s] += p.m7 || 0; }); });
        put("C5", { t: "A\n" + m7.A, label: true }); put("Z5", { t: "B\n" + m7.B, label: true });
        [["E6", "A", 0, "1\n"], ["F6", "A", 1, "2 "], ["G6", "A", 2, "3\n"], ["U6", "B", 0, "1\n"], ["V6", "B", 1, "2 "], ["X6", "B", 2, "3 "]].forEach(function (x) {
          var tt = m.timeouts[x[1]][x[2]]; if (tt != null) put(x[0], { t: x[3] + t(tt), label: true });
        });
      }
      Object.keys(m.signs).forEach(function (r) { var s = m.signs[r]; if (SIG_CELL[r] && s.sig && s.valid) put(SIG_CELL[r], { img: s.sig }); if (NAME_CELL[r] && s.name) put(NAME_CELL[r], s.name); });
      if (m.notes.length) put("A31", { t: "Remarks of referees / Official:\n" + m.notes.map(function (n) { return n.text; }).join("\n"), keep: true });
    }
    return v;
  }

  // Fonts named in the template, with metric compatible stand ins where Windows fonts are missing
  var FONT = { "Calibri": "Calibri,Carlito,'Segoe UI',Arial,sans-serif", "Arial": "Arial,'Liberation Sans',Helvetica,sans-serif", "Times New Roman": "'Times New Roman','Liberation Serif',Times,serif" };
  var _cv = null;
  function textWidth(t, font) { try { _cv = _cv || document.createElement("canvas").getContext("2d"); _cv.font = font; return _cv.measureText(t).width; } catch (e) { return 0; } }
  /* Absolute layout, as Excel draws it: fills, then text, then every bordered cell edge. */
  function drawTemplate(vals) {
    var T = root.GS_TEMPLATE; if (!T) return '<p>Game sheet template missing.</p>';
    var X = [0], Y = [0];
    T.cols.forEach(function (w, i) { X.push(X[i] + w); }); T.rows.forEach(function (hh, i) { Y.push(Y[i] + hh); });
    var out = [];
    T.cells.forEach(function (c) {
      var s = c.s, x = X[c.c - 1], y = Y[c.r - 1], w = X[c.c - 1 + c.cs] - x, hh = Y[c.r - 1 + c.rs] - y;
      var val = vals[c.a], txt = val && val.t != null ? val.t : (c.t != null ? c.t : "");
      var st = ["left:" + x + "px", "top:" + y + "px", "width:" + w + "px", "height:" + hh + "px"];
      if (s.bg) st.push("background:" + s.bg);
      st.push("font-family:" + (FONT[s.ff] || ("'" + s.ff + "',Arial,sans-serif")));
      var fs = s.fs || 11; if (val && val.small) fs = Math.max(5, fs - 2);
      st.push("font-size:" + fs + "pt");
      if (s.b) st.push("font-weight:700"); if (s.i) st.push("font-style:italic"); if (s.fc) st.push("color:" + s.fc);
      st.push("justify-content:" + ({ top: "flex-start", center: "center" }[s.va] || "flex-end"));
      var ha = s.ha || (/^[0-9:. ]+$/.test(String(txt)) && txt !== "" ? "right" : "left");
      // Short printed labels stay on one line, as in the workbook: when a label is a hair wider than its cell
      // (font metrics differ slightly between Excel and browsers) it is condensed to fit instead of wrapping.
      var cls = "", sp = "text-align:" + ha;
      if (!val && c.t && s.wrap && c.t.indexOf("\n") < 0 && c.t.length < 30) {
        var tw = textWidth(c.t, (s.b ? "700 " : "") + fs + "pt " + (FONT[s.ff] || "Arial")), room = w - 2;
        if (tw > room && tw <= room * 1.05) { cls = " fitx"; sp += ";transform:scaleX(" + (room / tw).toFixed(3) + ");transform-origin:" + (ha === "center" ? "center" : ha === "right" ? "right" : "left"); }
        else if (tw <= room) cls = " fitx";
      }
      var inner = val && val.img ? '<img class="sig" alt="Signature" src="' + val.img + '">' : '<span style="' + sp + '">' + esc(txt) + '</span>';
      out.push('<div class="gc' + (s.wrap ? ' w' : '') + cls + (val && val.img ? ' im' : '') + '" data-a="' + c.a + '" style="' + st.join(";") + '">' + inner + '</div>');
    });
    T.h.forEach(function (e) { var w = e[2]; out.push('<i class="ge" style="left:' + X[e[1] - 1] + 'px;top:' + (Y[e[0] - 1] - w / 2) + 'px;width:' + T.cols[e[1] - 1] + 'px;border-top:' + w + 'px ' + e[3] + ' ' + e[4] + '"></i>'); });
    T.v.forEach(function (e) { var w = e[2]; out.push('<i class="ge" style="left:' + (X[e[1] - 1] - w / 2) + 'px;top:' + Y[e[0] - 1] + 'px;height:' + T.rows[e[0] - 1] + 'px;border-left:' + w + 'px ' + e[3] + ' ' + e[4] + '"></i>'); });
    (T.images || []).forEach(function (im) { out.push('<img class="logo" alt="" src="' + im.src + '" style="left:' + im.x + 'px;top:' + im.y + 'px;width:' + im.w + 'px;height:' + im.h + 'px">'); });
    if (T.line) out.push('<i class="ge" style="left:' + T.line.x + 'px;top:' + T.line.y + 'px;width:' + T.line.w + 'px;border-top:' + T.line.px + 'px solid #000"></i>');
    return '<div class="gsx" style="width:' + X[X.length - 1] + 'px;height:' + Y[Y.length - 1] + 'px">' + out.join("") + '</div>';
  }

  function signPanel(m, ctx) {
    var names = { R1: ctx.refs[0], R2: ctx.refs[1], OA: (ctx.officials.A || {}).A, OB: (ctx.officials.B || {}).A, TK: ctx.table[0], SK: ctx.table[1], TD: ctx.td };
    var lab = { R1: "Referee", R2: "Referee", OA: "Off.A " + ctx.nameA, OB: "Off.A " + ctx.nameB, TK: "Timekeeper", SK: "Scorekeeper", TD: "USATH Technical Delegate/Official" };
    return '<div class="signs noprint">' + ROLE_ORDER.map(function (r) {
      var s = m.signs[r], req = L.SIGN_REQUIRED.indexOf(r) >= 0;
      var state = !s ? (req ? '<span class="badge warn">Required</span>' : '<span class="badge muted">If present</span>') : s.valid ? '<span class="badge ok">Signed ' + esc(clockTime(s.w)) + '</span>' : '<span class="badge bad">Sign again</span>';
      var act = s ? '<button class="btn-link" data-unsign="' + r + '">Remove signature</button>' + (s.valid ? '' : ' <button class="btn pos" data-sign="' + r + '">Sign again</button>') : '<button class="btn pos block" data-sign="' + r + '">Sign</button>';
      return '<div class="slot' + (s && !s.valid ? ' bad' : '') + '"><span class="role">' + esc(lab[r]) + '</span><span class="who">' + esc(s ? s.name : (names[r] || "")) + '</span>' + state + '<div>' + act + '</div></div>';
    }).join("") + '</div>';
  }

  function html(m, ctx, opts) {
    opts = opts || {}; var blank = opts.mode === "blank";
    var st = STATUS[blank ? "blank" : m.status];
    var top = '<div class="gs-head noprint"><span class="badge ' + st[0] + '">' + st[1] + '</span>' +
      (!blank && m.status === "in_play" ? ' <span class="small">Interim sheet at game time ' + t(m.clock) + '. If the scoring phone stops, print this page and continue on paper.</span>' : '') +
      (!blank && m.players && (m.unknown.A || m.unknown.B) ? ' <span class="small">Goals with no shooter entered: ' + ctx.nameA + ' ' + m.unknown.A + ', ' + ctx.nameB + ' ' + m.unknown.B + '.</span>' : '') + '</div>';
    return '<div class="gsheet' + (opts.pageBreak ? ' pb' : '') + '">' + top + '<div class="gsx-fit">' + drawTemplate(values(blank ? null : m, ctx, blank)) + '</div>' +
      (opts.mode === "sign" ? signPanel(m, ctx) : '') + '</div>';
  }

  /* Scale the sheet to the width available on screen; print uses the template's 80 % (gamesheet.css). */
  function fit(rootEl) {
    var T = root.GS_TEMPLATE; if (!T) return; var W = T.cols.reduce(function (a, b) { return a + b; }, 0);
    Array.prototype.forEach.call((rootEl || document).querySelectorAll(".gsx-fit"), function (f) {
      var z = Math.min(1, (f.clientWidth || W) / W); f.style.setProperty("--gsz", z.toFixed(4));
    });
  }
  if (typeof window !== "undefined") window.addEventListener("resize", function () { fit(); });

  /* Context for one game from data.js (window.CALCUP) */
  var DATES = { Fri: "2027-01-29", Sat: "2027-01-30", Sun: "2027-01-31" };
  function context(D, no, meta) {
    var g = (D.games || []).filter(function (x) { return String(x.no) === String(no); })[0] || {};
    var byTeam = {}; (D.teams || []).concat(D.teamStyles || []).forEach(function (x) { if (!byTeam[x.id]) byTeam[x.id] = x; });
    var A = (meta && meta.teamA) || g.teamA, B = (meta && meta.teamB) || g.teamB;
    function nm(id, f) { return f || (byTeam[id] && byTeam[id].name) || (/^tbd-/i.test(id || "") ? "TBD " + id.slice(4).toUpperCase() : id || "TBD"); }
    function ros(id) { return ((D.rosters || {})[id] || []).filter(function (p) { return !p.official && p.n != null && p.n !== ""; }).map(function (p) { return { n: Number(p.n), name: p.name, gk: /^(GK|G|GOALKEEPER|GOALIE)$/i.test(p.pos || "") }; }).sort(function (a, b) { return a.n - b.n; }); }
    function offs(id) { var o = {}; ((D.rosters || {})[id] || []).filter(function (p) { return p.official; }).forEach(function (p) { var k = (String(p.pos || "").match(/Official ([A-D])/i) || [])[1]; if (k && !o[k.toUpperCase()]) o[k.toUpperCase()] = p.name; }); return o; }
    return { no: no, day: g.day, time: g.time, date: DATES[g.day] || "", division: (meta && meta.division) || g.division, group: g.group, nameA: nm(A, meta && meta.nameA), nameB: nm(B, meta && meta.nameB),
      jA: g.jA || "", jB: g.jB || "", refs: String(g.refs || "").split(/\s*\/\s*/).filter(Boolean), table: (g.table || []).slice(0, 2), td: "", officials: { A: offs(A), B: offs(B) }, roster: { A: ros(A), B: ros(B) }, practice: /^P/.test(String(no)) };
  }

  root.GameSheetView = { html: html, context: context, esc: esc, fit: fit, values: values };
})(typeof window !== "undefined" ? window : this);
