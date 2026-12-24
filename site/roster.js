/* CalCup 2027 team rosters: coach page (roster.html) and organizer page (roster-admin.html).
   Server: /.netlify/functions/roster (see netlify/functions/roster.mjs). Nothing is stored in this
   file; rosters, contacts and sessions live in Netlify Blobs. The daily GitHub Action copies accepted
   rosters into the Rosters Master tab of the master workbook and into data.js. */
(function () {
  var API = "/.netlify/functions/roster";
  var TOK_KEY = "calcup_roster_token", ADM_KEY = "calcup_vote_admin"; // same organizer token as voting
  var root = document.getElementById("roster-app");
  if (!root) return;
  var ADMIN = root.getAttribute("data-mode") === "admin";
  var MAXP = 16, MINP = 7;
  var POS = [["GK", "Goalkeeper"], ["LW", "Left wing"], ["LB", "Left back"], ["CB", "Center back"], ["RB", "Right back"], ["RW", "Right wing"], ["PV", "Pivot"]];
  var OFF = [["A", "Head coach"], ["B", "Official B"], ["C", "Official C"], ["D", "Official D"]];
  var DEFAULT_DEADLINE = "2027-01-24T18:00:00-08:00";
  // Same names as Team Styles in the master workbook (and roster.mjs JERSEY_COLORS); hex only for the swatch.
  var COLORS = [["White", "#FFFFFF"], ["Black", "#1F1F1F"], ["Navy", "#1F3A93"], ["Blue", "#2E6FD6"], ["Light Blue", "#7FB3E8"], ["Red", "#C0392B"], ["Maroon", "#7B1E2B"],
    ["Green", "#1E8449"], ["Gold", "#C9A227"], ["Yellow", "#E4B90B"], ["Orange", "#F47920"], ["Purple", "#6C3483"], ["Grey", "#8A949E"], ["Pink", "#E58FB5"]];
  function colorHex(n) { var c = COLORS.filter(function (x) { return x[0] === n; })[0]; return c ? c[1] : "transparent"; }
  // Colors on file in the workbook (Team Styles), used to prefill until the team submits its own.
  function fileColors(j) { var ok = function (x) { return COLORS.some(function (c) { return c[0] === x; }) ? x : ""; }; return j ? { home: ok(j.home), away: ok(j.away) } : { home: "", away: "" }; }

  /* ---------- helpers ---------- */
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function lsGet(k, ss) { try { return (ss ? sessionStorage : localStorage).getItem(k); } catch (e) { return null; } }
  function lsSet(k, v, ss) { try { if (v == null) (ss ? sessionStorage : localStorage).removeItem(k); else (ss ? sessionStorage : localStorage).setItem(k, v); } catch (e) {} }
  function api(op, opts) {
    opts = opts || {};
    var h = { "Content-Type": "application/json" };
    var t = lsGet(TOK_KEY); if (t && !opts.noAuth && !ADMIN) h.Authorization = "Bearer " + t;
    if (ADMIN) h["x-admin-token"] = lsGet(ADM_KEY, true) || "";
    return fetch(API + "?op=" + op, { method: opts.method || "GET", headers: h, body: opts.body ? JSON.stringify(opts.body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j._status = r.status; return j; }); })
      .catch(function () { return { _status: 0, error: "network", message: "No connection. Check your network and try again." }; });
  }
  function fmtWhen(iso, short) {
    var d = new Date(iso); if (isNaN(d)) return "";
    return d.toLocaleString("en-US", short ? { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" } :
      { timeZone: "America/Los_Angeles", weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }) + " PT";
  }
  function countdown(iso) {
    var ms = Date.parse(iso) - Date.now(); if (!isFinite(ms)) return "";
    if (ms <= 0) return "Deadline passed";
    var m = Math.floor(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
    return (d ? d + " d " : "") + (d || h ? h + " h " : "") + mm + " min left";
  }
  setInterval(function () { Array.prototype.forEach.call(document.querySelectorAll("[data-countdown]"), function (el) { el.textContent = countdown(el.getAttribute("data-countdown")); }); }, 30000);
  function busy(btn, on, label) {
    if (!btn) return;
    if (on) { btn.setAttribute("data-label", btn.innerHTML); btn.disabled = true; btn.classList.add("rs-busy"); btn.innerHTML = '<span class="rs-spin"></span> ' + esc(label || "Working..."); }
    else { btn.disabled = false; btn.classList.remove("rs-busy"); if (btn.getAttribute("data-label")) btn.innerHTML = btn.getAttribute("data-label"); }
  }
  function msg(id, text, kind) { var m = document.getElementById(id); if (!m) return; m.innerHTML = text || ""; m.className = "vt-msg" + (kind ? " " + kind : ""); }
  function posLabel(c) { var p = POS.filter(function (x) { return x[0] === c; })[0]; return p ? p[1] : c; }

  /* ---------- roster editor (shared by both pages) ---------- */
  // Renders 16 player lines and 4 official lines into `el`, filled from `v` ({players, officials}).
  function editorHTML(v, lateNote, cols) {
    v = v || { players: [], officials: [] };
    cols = v.colors || cols || { home: "", away: "" };
    function colSel(k, label) {
      return '<label class="rs-crow"><span class="rs-clab">' + label + '</span><i class="rs-sw" data-sw="' + k + '" style="background:' + colorHex(cols[k]) + '"></i>' +
        '<select class="rs-col" data-k="' + k + '" aria-label="' + label + '"><option value="">Choose a color</option>' +
        COLORS.map(function (c) { return '<option' + (cols[k] === c[0] ? " selected" : "") + '>' + c[0] + '</option>'; }).join("") + '</select></label>';
    }
    var rows = "";
    for (var i = 0; i < MAXP; i++) {
      var p = v.players[i] || {};
      rows += '<div class="rs-prow" data-i="' + i + '"><span class="rs-ln">' + (i + 1) + '</span>' +
        '<input class="rs-n" inputmode="numeric" maxlength="2" aria-label="Jersey number, player ' + (i + 1) + '" placeholder="#" value="' + esc(p.n != null ? p.n : "") + '">' +
        '<input class="rs-first" aria-label="First name, player ' + (i + 1) + '" placeholder="First name" maxlength="40" value="' + esc(p.first) + '">' +
        '<input class="rs-last" aria-label="Last name, player ' + (i + 1) + '" placeholder="Last name" maxlength="40" value="' + esc(p.last) + '">' +
        '<select class="rs-pos" aria-label="Position, player ' + (i + 1) + '"><option value="">Position</option>' +
        POS.map(function (x) { return '<option value="' + x[0] + '"' + (p.pos === x[0] ? " selected" : "") + '>' + x[0] + ' · ' + x[1] + '</option>'; }).join("") + '</select>' +
        '<button type="button" class="rs-clear" aria-label="Clear player ' + (i + 1) + '" title="Clear this line"><i class="ti ti-x"></i></button></div>';
    }
    var offs = OFF.map(function (o) {
      var x = (v.officials || []).filter(function (y) { return y.role === o[0]; })[0] || {};
      return '<div class="rs-orow" data-role="' + o[0] + '"><span class="rs-ln">' + o[0] + '</span>' +
        '<input class="rs-first" aria-label="First name, official ' + o[0] + '" placeholder="First name" maxlength="40" value="' + esc(x.first) + '">' +
        '<input class="rs-last" aria-label="Last name, official ' + o[0] + '" placeholder="Last name" maxlength="40" value="' + esc(x.last) + '">' +
        '<input class="rs-email" type="email" aria-label="Email, official ' + o[0] + '" placeholder="' + (o[0] === "A" ? "Email (required)" : "Email") + '" maxlength="80" value="' + esc(x.email) + '">' +
        '<input class="rs-phone" type="tel" aria-label="Mobile, official ' + o[0] + '" placeholder="Mobile" title="Mobile number, used for the team WhatsApp group" maxlength="24" value="' + esc(x.phone) + '">' +
        '<span class="rs-orole">' + o[1] + '</span></div>';
    }).join("");
    return '<div class="rs-ed">' +
      '<div class="rs-edhead"><h3><i class="ti ti-droplet"></i> Jersey colors</h3><span class="muted rs-small">Two different jersey colors for the court players. When both teams have the same main color, the second team listed for the game wears its second color.</span></div>' +
      '<div class="rs-clist">' + colSel("home", "Main jersey") + colSel("away", "Second jersey") + '</div>' +
      '<div class="rs-edhead"><h3><i class="ti ti-users"></i> Players <span class="rs-count" id="rs-count"></span></h3><span class="muted rs-small">Up to ' + MAXP + ' players, the same lines as the game sheet. Every player needs a jersey number and a position.</span></div>' +
      '<div class="rs-plist">' + rows + '</div>' +
      '<div class="rs-edhead"><h3><i class="ti ti-clipboard-list"></i> Team officials</h3><span class="muted rs-small">Official A is the head coach. Their email is used to sign in for the MVP and MVG vote.</span></div>' +
      '<div class="rs-olist">' + offs + '</div>' +
      (lateNote ? '<p class="rs-late"><i class="ti ti-clock"></i> ' + lateNote + '</p>' : '') +
      '</div>';
  }
  function readEditor(el) {
    var players = [], officials = [];
    Array.prototype.forEach.call(el.querySelectorAll(".rs-prow"), function (r) {
      var p = { n: r.querySelector(".rs-n").value.trim(), first: r.querySelector(".rs-first").value.trim(), last: r.querySelector(".rs-last").value.trim(), pos: r.querySelector(".rs-pos").value };
      if (p.n || p.first || p.last || p.pos) players.push(p);
    });
    Array.prototype.forEach.call(el.querySelectorAll(".rs-orow"), function (r) {
      var o = { role: r.getAttribute("data-role"), first: r.querySelector(".rs-first").value.trim(), last: r.querySelector(".rs-last").value.trim(), email: r.querySelector(".rs-email").value.trim(), phone: r.querySelector(".rs-phone").value.trim() };
      if (o.first || o.last || o.email || o.phone) officials.push(o);
    });
    var colors = {}; Array.prototype.forEach.call(el.querySelectorAll(".rs-col"), function (x) { colors[x.getAttribute("data-k")] = x.value; });
    return { players: players, officials: officials, colors: colors };
  }
  // Marks empty or wrong fields so the coach sees what is left before submitting.
  function checkEditor(el) {
    var used = {}, filled = 0, gk = false;
    Array.prototype.forEach.call(el.querySelectorAll(".rs-prow"), function (r) {
      var n = r.querySelector(".rs-n"), f = r.querySelector(".rs-first"), l = r.querySelector(".rs-last"), p = r.querySelector(".rs-pos");
      var any = n.value.trim() || f.value.trim() || l.value.trim() || p.value;
      [n, f, l, p].forEach(function (x) { x.classList.remove("rs-bad"); });
      if (!any) return;
      filled++;
      var nv = n.value.trim();
      if (!/^\d{1,2}$/.test(nv) || +nv < 1 || used[+nv]) n.classList.add("rs-bad"); else used[+nv] = 1;
      if (!f.value.trim()) f.classList.add("rs-bad");
      if (!l.value.trim()) l.classList.add("rs-bad");
      if (!p.value) p.classList.add("rs-bad"); else if (p.value === "GK") gk = true;
    });
    var a = el.querySelector('.rs-orow[data-role="A"]');
    if (a) ["rs-first", "rs-last", "rs-email"].forEach(function (c) { var x = a.querySelector("." + c); x.classList.toggle("rs-bad", !x.value.trim() || (c === "rs-email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x.value.trim()))); });
    var ch = el.querySelector('.rs-col[data-k="home"]'), ca = el.querySelector('.rs-col[data-k="away"]');
    if (ch && ca) {
      ch.classList.toggle("rs-bad", !ch.value); ca.classList.toggle("rs-bad", !ca.value || ca.value === ch.value);
      Array.prototype.forEach.call(el.querySelectorAll(".rs-sw"), function (w) { var s = el.querySelector('.rs-col[data-k="' + w.getAttribute("data-sw") + '"]'); w.style.background = colorHex(s && s.value); });
    }
    var c = document.getElementById("rs-count");
    if (c) { c.textContent = filled + " / " + MAXP; c.className = "rs-count" + (filled >= MINP && filled <= MAXP && gk ? " ok" : ""); }
    return el.querySelectorAll(".rs-bad").length === 0 && filled >= MINP && gk;
  }
  function wireEditor(el) {
    el.addEventListener("input", function () { checkEditor(el); });
    el.addEventListener("change", function () { checkEditor(el); });
    Array.prototype.forEach.call(el.querySelectorAll(".rs-clear"), function (b) {
      b.addEventListener("click", function () { var r = b.closest(".rs-prow"); r.querySelectorAll("input").forEach(function (x) { x.value = ""; }); r.querySelector("select").value = ""; checkEditor(el); });
    });
    checkEditor(el);
  }
  function fillEditor(el, v) {
    var rows = el.querySelectorAll(".rs-prow");
    for (var i = 0; i < rows.length; i++) {
      var p = (v.players || [])[i] || {}, r = rows[i];
      r.querySelector(".rs-n").value = p.n || ""; r.querySelector(".rs-first").value = p.first || ""; r.querySelector(".rs-last").value = p.last || ""; r.querySelector(".rs-pos").value = p.pos || "";
    }
    (v.officials || []).forEach(function (o, k) {
      var role = o.role || OFF[k] && OFF[k][0];
      var r = el.querySelector('.rs-orow[data-role="' + role + '"]'); if (!r) return;
      r.querySelector(".rs-first").value = o.first || ""; r.querySelector(".rs-last").value = o.last || ""; r.querySelector(".rs-email").value = o.email || ""; r.querySelector(".rs-phone").value = o.phone || "";
    });
    checkEditor(el);
  }
  function problemsHTML(r) {
    var list = r.problems && r.problems.length ? r.problems : [r.message || "The roster could not be saved."];
    return '<b>Not saved yet.</b><ul class="rs-probs">' + list.map(function (p) { return "<li>" + esc(p) + "</li>"; }).join("") + '</ul>';
  }
  function rosterTable(v) {
    if (!v) return '<p class="muted">No roster yet.</p>';
    return (v.colors ? '<p class="rs-small">Jerseys: <i class="rs-sw" style="background:' + colorHex(v.colors.home) + '"></i> ' + esc(v.colors.home) + ' &middot; <i class="rs-sw" style="background:' + colorHex(v.colors.away) + '"></i> ' + esc(v.colors.away) + '</p>' : '') + '<table class="rs-tbl"><thead><tr><th>#</th><th>Name</th><th>Pos.</th></tr></thead><tbody>' +
      v.players.map(function (p) { return '<tr><td>' + esc(p.n) + '</td><td>' + esc(p.first + " " + p.last) + '</td><td>' + esc(p.pos) + '</td></tr>'; }).join("") +
      v.officials.map(function (o) { return '<tr class="rs-off"><td>' + esc(o.role) + '</td><td>' + esc(o.first + " " + o.last) + (o.email ? ' <span class="muted">' + esc(o.email) + '</span>' : '') + '</td><td>Off.</td></tr>'; }).join("") +
      '</tbody></table>';
  }
  // Lines that differ between the accepted roster and a late change waiting for approval.
  function diffHTML(a, b) {
    var key = function (p) { return p.n + "|" + p.first + "|" + p.last + "|" + p.pos; };
    var ka = {}, kb = {}; ((a && a.players) || []).forEach(function (p) { ka[key(p)] = p; }); b.players.forEach(function (p) { kb[key(p)] = p; });
    var out = [];
    b.players.forEach(function (p) { if (!ka[key(p)]) out.push('<li class="add">+ #' + esc(p.n) + " " + esc(p.first + " " + p.last) + " (" + esc(p.pos) + ")</li>"); });
    ((a && a.players) || []).forEach(function (p) { if (!kb[key(p)]) out.push('<li class="del">&minus; #' + esc(p.n) + " " + esc(p.first + " " + p.last) + " (" + esc(p.pos) + ")</li>"); });
    var ok = function (o) { return o.role + "|" + o.first + "|" + o.last + "|" + o.email; };
    var oa = {}; ((a && a.officials) || []).forEach(function (o) { oa[ok(o)] = 1; });
    b.officials.forEach(function (o) { if (!oa[ok(o)]) out.push('<li class="add">+ Official ' + esc(o.role) + ": " + esc(o.first + " " + o.last) + (o.email ? ", " + esc(o.email) : "") + "</li>"); });
    var ca = (a && a.colors) || {}, cb = b.colors || {};
    if (cb.home && (ca.home !== cb.home || ca.away !== cb.away)) out.push('<li class="add">Jerseys: ' + esc(cb.home) + ' / ' + esc(cb.away) + (ca.home ? ' (was ' + esc(ca.home) + ' / ' + esc(ca.away) + ')' : '') + '</li>');
    return out.length ? '<ul class="rs-diff">' + out.join("") + '</ul>' : '<p class="muted">No difference with the accepted roster.</p>';
  }

  /* ---------- reading a file or pasted list (AI prefill) ---------- */
  function readAsDataURL(file) { return new Promise(function (ok, ko) { var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = ko; r.readAsDataURL(file); }); }
  function readAsText(file) { return new Promise(function (ok, ko) { var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = ko; r.readAsText(file); }); }
  function readAsBuffer(file) { return new Promise(function (ok, ko) { var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = ko; r.readAsArrayBuffer(file); }); }
  function loadSheetJS() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    return new Promise(function (ok, ko) { var s = document.createElement("script"); s.src = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"; s.onload = function () { ok(window.XLSX); }; s.onerror = ko; document.head.appendChild(s); });
  }
  // Photos are resized to 1600 px so they stay well under the upload limit.
  function shrinkImage(file) {
    return readAsDataURL(file).then(function (url) {
      return new Promise(function (ok, ko) {
        var img = new Image();
        img.onload = function () {
          var s = Math.min(1, 1600 / Math.max(img.width, img.height)); var c = document.createElement("canvas");
          c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); ok(c.toDataURL("image/jpeg", 0.85));
        };
        img.onerror = function () { ko(new Error("image")); };
        img.src = url;
      });
    });
  }
  function filePayload(file) {
    var name = (file.name || "").toLowerCase();
    if (/\.(xlsx|xlsm|xls|ods|numbers)$/.test(name)) {
      return Promise.all([loadSheetJS(), readAsBuffer(file)]).then(function (x) {
        var wb = x[0].read(x[1], { type: "array" });
        var text = wb.SheetNames.slice(0, 3).map(function (n) { return "Sheet " + n + ":\n" + x[0].utils.sheet_to_csv(wb.Sheets[n], { blankrows: false }); }).join("\n\n");
        return { kind: "text", text: text.slice(0, 30000) };
      });
    }
    if (/\.(csv|txt|tsv)$/.test(name) || file.type === "text/plain" || file.type === "text/csv") return readAsText(file).then(function (t) { return { kind: "text", text: t.slice(0, 30000) }; });
    if (/\.pdf$/.test(name) || file.type === "application/pdf") {
      if (file.size > 4 * 1024 * 1024) return Promise.reject(new Error("This PDF is larger than 4 MB. Export a smaller one, take a photo, or paste the list."));
      return readAsDataURL(file).then(function (u) { return { kind: "pdf", data: u.split(",")[1] }; });
    }
    if (/^image\//.test(file.type) || /\.(jpe?g|png|webp|heic|heif)$/.test(name)) {
      return shrinkImage(file).then(function (u) { return { kind: "image", mediaType: "image/jpeg", data: u.split(",")[1] }; })
        .catch(function () { return Promise.reject(new Error("This photo format cannot be read in this browser. Take a screenshot of it or save it as JPG.")); });
    }
    if (/\.(docx?|pages)$/.test(name)) return Promise.reject(new Error("Word files cannot be read here. Save it as PDF, or copy the list and paste it below."));
    return Promise.reject(new Error("This file type is not supported. Use a spreadsheet, PDF, photo, or paste the list."));
  }
  function prefillHTML() {
    return '<div class="card vt-card rs-prefill"><h3><i class="ti ti-sparkles"></i> Start from your own list</h3>' +
      '<p>Upload the list you already have: a spreadsheet, a PDF, a photo of a paper roster, or paste it from an email. It is read automatically and copied into the form below. Check every line before you submit.</p>' +
      '<div class="rs-upl"><label class="btn rs-filebtn" for="rs-file"><i class="ti ti-upload"></i> Choose a file</label>' +
      '<input id="rs-file" type="file" accept=".xlsx,.xls,.xlsm,.ods,.csv,.txt,.pdf,image/*" hidden>' +
      '<span class="muted rs-small">Excel, CSV, PDF, JPG or PNG. Up to 4 MB.</span></div>' +
      '<details class="rs-paste"><summary>Or paste the list</summary><textarea id="rs-text" rows="6" placeholder="7 Anna Smith LB&#10;12 Maria Lopez GK&#10;..."></textarea>' +
      '<button type="button" class="btn rs-btn2" id="rs-readtext"><i class="ti ti-wand"></i> Read the pasted list</button></details>' +
      '<p class="vt-msg" id="rs-aimsg"></p></div>';
  }
  function wirePrefill(team, ed) {
    function run(payloadP) {
      msg("rs-aimsg", '<span class="rs-spin"></span> Reading your list. This takes a few seconds...', "");
      payloadP.then(function (pl) {
        pl.team = team;
        return api("prefill", { method: "POST", body: pl });
      }).then(function (r) {
        if (!r.ok) return msg("rs-aimsg", esc(r.message || "The list could not be read. Type it in the form below."), "bad");
        var players = r.players.slice(0, MAXP);
        fillEditor(ed, { players: players, officials: r.officials });
        var extra = r.players.length > MAXP ? " The list had " + r.players.length + " players; only the first " + MAXP + " fit on the roster. Keep the " + MAXP + " who will play." : "";
        var missing = ed.querySelectorAll(".rs-bad").length;
        msg("rs-aimsg", "<b>" + players.length + " players copied into the form.</b> Check every line, fix the fields outlined in red" + (missing ? " (" + missing + ")" : "") + ", then submit." + esc(extra) + (r.notes ? '<br><span class="muted">Note: ' + esc(r.notes) + '</span>' : ""), "ok");
        ed.scrollIntoView({ behavior: "smooth", block: "start" });
      }).catch(function (e) { msg("rs-aimsg", esc(e && e.message ? e.message : "The file could not be read."), "bad"); });
    }
    document.getElementById("rs-file").addEventListener("change", function (e) { var f = e.target.files[0]; if (f) run(filePayload(f)); e.target.value = ""; });
    document.getElementById("rs-readtext").addEventListener("click", function () {
      var t = document.getElementById("rs-text").value; if (t.trim().length < 5) return msg("rs-aimsg", "Paste the list first.", "bad");
      run(Promise.resolve({ kind: "text", text: t }));
    });
  }

  /* ================= coach page ================= */
  var S = { me: null, team: null };
  function infoHTML(deadline) {
    return '<div class="vt-grid">' +
      '<div class="card vt-card vt-deadline"><h3><i class="ti ti-clock"></i> Deadline</h3><p class="vt-when">' + esc(fmtWhen(deadline)) + '</p>' +
      '<p class="muted">Submit and change your roster freely until then. After the deadline, changes are sent to the organizers for approval.</p>' +
      '<p class="vt-cd" data-countdown="' + esc(deadline) + '">' + esc(countdown(deadline)) + '</p></div>' +
      '<div class="card vt-card"><h3><i class="ti ti-list-check"></i> What a roster needs</h3><ul class="vt-list">' +
      '<li>Up to <b>16 players</b>, the lines of the game sheet.</li><li><b>Jersey number</b>, first and last name and position for every player, with at least one goalkeeper.</li>' +
      '<li><b>Head coach</b> (Official A) with an email, and up to three more officials.</li><li><b>Two jersey colors</b>, main and second.</li></ul></div>' +
      '<div class="card vt-card"><h3><i class="ti ti-route"></i> How it works</h3><ol class="vt-steps">' +
      '<li><b>Sign in</b> with the email your team gave the organizers.</li><li><b>Upload your list</b> to fill the form, or type it.</li>' +
      '<li><b>Check and submit.</b> You get a copy by email.</li></ol></div></div>';
  }
  function renderSignIn(m) {
    var dl = S.deadline || DEFAULT_DEADLINE;
    root.innerHTML = infoHTML(dl) +
      '<div class="card vt-card vt-signin"><h3><i class="ti ti-mail"></i> Sign in</h3>' +
      '<form id="f-email" class="vt-form"><label for="rs-email">Email address on file for your team</label>' +
      '<div class="vt-row"><input id="rs-email" type="email" autocomplete="email" required placeholder="name@example.com">' +
      '<button class="btn btn-ok" type="submit" id="rs-send">Send my code</button></div></form>' +
      '<form id="f-code" class="vt-form" hidden><label for="rs-code">6 digit code sent to <b id="rs-sentto"></b></label>' +
      '<div class="vt-row"><input id="rs-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required placeholder="123456">' +
      '<button class="btn btn-ok" type="submit" id="rs-verify">Sign in</button></div>' +
      '<p class="muted vt-small">No email after a minute? Check your spam folder, or <a href="#" id="rs-resend">send a new code</a>.</p></form>' +
      '<p class="vt-msg" id="rs-msg">' + esc(m || "") + '</p>' +
      '<p class="muted vt-small">Not on file? Write to <a href="mailto:calcup@calheat.com">calcup@calheat.com</a> with your team name and we add your email.</p></div>';
    var email = "";
    function ask() {
      var b = document.getElementById("rs-send"); busy(b, true, "Sending...");
      api("code", { method: "POST", body: { email: email }, noAuth: true }).then(function (r) {
        busy(b, false);
        if (r.ok) {
          document.getElementById("f-code").hidden = false; document.getElementById("rs-sentto").textContent = email;
          msg("rs-msg", r.devCode ? "Test mode, code: " + esc(r.devCode) : "Code sent. It expires in 10 minutes.", "ok"); document.getElementById("rs-code").focus();
        } else msg("rs-msg", esc(r.message || "The code could not be sent."), "bad");
      });
    }
    document.getElementById("f-email").addEventListener("submit", function (e) { e.preventDefault(); email = document.getElementById("rs-email").value.trim().toLowerCase(); if (email) ask(); });
    document.getElementById("rs-resend").addEventListener("click", function (e) { e.preventDefault(); if (email) ask(); });
    document.getElementById("f-code").addEventListener("submit", function (e) {
      e.preventDefault(); var b = document.getElementById("rs-verify"); busy(b, true, "Checking...");
      api("verify", { method: "POST", body: { email: email, code: document.getElementById("rs-code").value }, noAuth: true }).then(function (r) {
        busy(b, false);
        if (r.token) { lsSet(TOK_KEY, r.token); load(); } else msg("rs-msg", esc(r.message || "Sign in failed."), "bad");
      });
    });
  }
  function load(keepTeam) {
    root.innerHTML = '<p class="muted">Loading your team...</p>';
    api("me").then(function (r) {
      if (r._status === 401 || r._status === 403 || !r.ok) { lsSet(TOK_KEY, null); return renderSignIn(r._status === 403 ? r.message : ""); }
      S.me = r; S.deadline = r.deadline;
      if (!keepTeam || !r.teams.some(function (t) { return t.id === S.team; })) S.team = r.teams[0].id;
      renderTeam();
    });
  }
  function statusHTML(t, closed) {
    var live = t.live, pend = t.pending, d = t.lastDecision;
    if (pend) return '<div class="rs-status pend"><i class="ti ti-hourglass"></i><div><b>Change sent for approval</b> on ' + esc(fmtWhen(pend.at, true)) + '. The organizers will review it. The form below shows your change; until it is approved, the roster on file' + (t.live ? ' (' + t.live.players.length + ' players)' : '') + ' stays on the game sheet.' +
      ' <button type="button" class="btn btn-red rs-sm" id="rs-withdraw"><i class="ti ti-x"></i> Withdraw this change</button></div></div>';
    var dec = d && !d.approve && (!live || Date.parse(d.at) > Date.parse(live.at)) ? '<div class="rs-status bad"><i class="ti ti-alert-triangle"></i><div><b>Your last change was declined</b>' + (d.note ? ": " + esc(d.note) : ".") + '</div></div>' : "";
    if (live) return dec + '<div class="rs-status ok"><i class="ti ti-circle-check"></i><div><b>Roster on file</b>, ' + live.players.length + ' players, saved ' + esc(fmtWhen(live.at, true)) + '.' +
      (closed ? ' The deadline has passed: a change now goes to the organizers for approval.' : ' You can change it until the deadline.') + '</div></div>';
    return dec + '<div class="rs-status miss"><i class="ti ti-alert-circle"></i><div><b>No roster yet.</b> ' + (closed ? 'The deadline has passed: your roster goes to the organizers for approval.' : 'Due ' + esc(fmtWhen(S.deadline)) + '.') + '</div></div>';
  }
  function renderTeam() {
    var me = S.me, t = me.teams.filter(function (x) { return x.id === S.team; })[0];
    var tabs = me.teams.length > 1 ? '<div class="rs-tabs" role="tablist">' + me.teams.map(function (x) { return '<button type="button" role="tab" class="rs-tab' + (x.id === t.id ? " on" : "") + '" data-team="' + esc(x.id) + '">' + esc(x.name) + (x.pending ? ' <i class="ti ti-hourglass"></i>' : x.live ? ' <i class="ti ti-check"></i>' : '') + '</button>'; }).join("") + '</div>' : "";
    var base = t.pending || t.live;
    var submitLabel = me.closed ? '<i class="ti ti-send"></i> Send for approval' : '<i class="ti ti-device-floppy"></i> ' + (t.live ? "Save changes" : "Submit roster");
    root.innerHTML = '<div class="vt-bar"><span>Signed in as <b>' + esc(me.email) + '</b></span><span><a href="#" class="vt-link" id="rs-info"><i class="ti ti-info-circle"></i> Rules and deadline</a> <button type="button" class="vt-link" id="rs-out"><i class="ti ti-logout"></i> Sign out</button></span></div>' +
      (me.closed ? '<div class="vt-banner closed"><i class="ti ti-clock"></i> The roster deadline (' + esc(fmtWhen(me.deadline)) + ') has passed. Changes are sent to the organizers for approval.</div>' :
        '<div class="vt-banner"><i class="ti ti-clock"></i> Rosters due ' + esc(fmtWhen(me.deadline)) + '<span class="vt-cd" data-countdown="' + esc(me.deadline) + '">' + esc(countdown(me.deadline)) + '</span></div>') +
      tabs + '<h2 class="rs-team">' + esc(t.name) + '</h2>' + statusHTML(t, me.closed) +
      (me.aiOn ? prefillHTML() : "") +
      '<form id="rs-form" class="card vt-card" novalidate>' + editorHTML(base, null, fileColors(t.jersey)) +
      '<div class="rs-actions"><button type="submit" class="btn btn-ok" id="rs-save">' + submitLabel + '</button>' +
      '<button type="button" class="btn btn-red" id="rs-discard"><i class="ti ti-arrow-back-up"></i> Discard changes</button></div>' +
      '<div class="vt-msg" id="rs-savemsg"></div></form>';
    var ed = root.querySelector(".rs-ed"); wireEditor(ed);
    if (me.aiOn) wirePrefill(t.id, ed);
    Array.prototype.forEach.call(root.querySelectorAll(".rs-tab"), function (b) { b.addEventListener("click", function () { S.team = b.getAttribute("data-team"); renderTeam(); }); });
    document.getElementById("rs-out").addEventListener("click", function () { api("logout", { method: "POST" }); lsSet(TOK_KEY, null); renderSignIn(); });
    document.getElementById("rs-info").addEventListener("click", function (e) { e.preventDefault(); var box = document.getElementById("rs-infobox"); if (box) { box.remove(); return; } var d = document.createElement("div"); d.id = "rs-infobox"; d.innerHTML = infoHTML(me.deadline); root.insertBefore(d, root.children[1]); });
    document.getElementById("rs-discard").addEventListener("click", function () { renderTeam(); });
    var wd = document.getElementById("rs-withdraw");
    if (wd) wd.addEventListener("click", function () { busy(wd, true, "Withdrawing..."); api("withdraw", { method: "POST", body: { team: t.id } }).then(function () { load(true); }); });
    document.getElementById("rs-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var v = readEditor(ed); v.team = t.id; var b = document.getElementById("rs-save");
      busy(b, true, "Saving...");
      api("save", { method: "PUT", body: v }).then(function (r) {
        busy(b, false);
        if (!r.ok) { checkEditor(ed); return msg("rs-savemsg", problemsHTML(r), "bad"); }
        load(true);
        setTimeout(function () { var s = document.querySelector(".rs-status"); if (s) s.insertAdjacentHTML("afterend", '<p class="vt-msg ok rs-flash">' + (r.state === "pending" ? "Sent to the organizers for approval." : "Roster saved. A copy is on its way to " + esc(me.email) + ".") + '</p>'); }, 400);
      });
    });
  }

  /* ================= organizer page ================= */
  var A = { data: null, filter: "all", open: null };
  function renderAdminLogin(m) {
    root.innerHTML = '<div class="card vt-card vt-signin"><h3><i class="ti ti-lock"></i> Organizer sign in</h3><form id="f-adm" class="vt-form"><label for="rs-adm">Organizer token (same as the voting admin page)</label>' +
      '<div class="vt-row"><input id="rs-adm" type="password" autocomplete="current-password" required><button class="btn btn-ok" type="submit">Open</button></div></form><p class="vt-msg bad">' + esc(m || "") + '</p></div>';
    document.getElementById("f-adm").addEventListener("submit", function (e) { e.preventDefault(); lsSet(ADM_KEY, document.getElementById("rs-adm").value.trim(), true); loadAdmin(); });
  }
  function loadAdmin() {
    if (!lsGet(ADM_KEY, true)) return renderAdminLogin();
    root.innerHTML = '<p class="muted">Loading...</p>';
    api("admin").then(function (r) {
      if (r._status === 401) { lsSet(ADM_KEY, null, true); return renderAdminLogin("Wrong token."); }
      if (!r.ok) return root.innerHTML = '<p class="vt-msg bad">' + esc(r.message || "Could not load.") + '</p>';
      A.data = r; renderAdmin();
    });
  }
  var PILL = { missing: ['vt-bad', 'Missing'], accepted: ['vt-ok', 'On file'], pending: ['vt-part', 'To approve'] };
  function wbState(t) {
    if (!t.live) return '<span class="muted">&mdash;</span>';
    return t.written === t.live.version ? '<span class="rs-wb ok" title="Written ' + esc(t.writtenAt ? fmtWhen(t.writtenAt, true) : "") + '"><i class="ti ti-file-check"></i> In workbook</span>' : '<span class="rs-wb"><i class="ti ti-file-time"></i> Next sync</span>';
  }
  function renderAdmin() {
    var d = A.data, cnt = { missing: 0, accepted: 0, pending: 0 };
    d.teams.forEach(function (t) { cnt[t.status]++; });
    var list = d.teams.filter(function (t) { return A.filter === "all" || t.status === A.filter; });
    var chip = function (k, label, n) { return '<button type="button" class="rs-chip' + (A.filter === k ? " on" : "") + '" data-f="' + k + '">' + label + (n != null ? ' <b>' + n + '</b>' : '') + '</button>'; };
    root.innerHTML = '<div class="vt-bar"><span>Deadline <b>' + esc(fmtWhen(d.deadline)) + '</b> &middot; ' + (d.closed ? "passed, team changes need approval" : '<span data-countdown="' + esc(d.deadline) + '">' + esc(countdown(d.deadline)) + '</span>') +
      ' &middot; Teams synced ' + esc(d.syncedAt ? fmtWhen(d.syncedAt, true) : "never") + (d.aiOn ? "" : ' &middot; <b class="rs-warn">File reading off (no API key)</b>') + '</span>' +
      '<span><button type="button" class="vt-link" id="rs-csv"><i class="ti ti-download"></i> CSV of all rosters</button> <button type="button" class="vt-link" id="rs-aout"><i class="ti ti-logout"></i> Sign out</button></span></div>' +
      '<div class="rs-chips">' + chip("all", "All", d.teams.length) + chip("pending", "To approve", cnt.pending) + chip("missing", "Missing", cnt.missing) + chip("accepted", "On file", cnt.accepted) + '</div>' +
      '<details class="rs-sec rs-testsec"><summary>Test Team for checks on the live site</summary><p class="rs-small">Adds a team named Test Team that one email can sign in for. Its roster is never written to the workbook or the site. Switch it off after the check: that deletes it.</p>' +
      (d.testOn ? '<button type="button" class="btn btn-red" id="rs-testoff"><i class="ti ti-x"></i> Remove Test Team</button>' :
        '<div class="vt-row"><input id="rs-testmail" type="email" placeholder="Email that signs in for Test Team"><button type="button" class="btn btn-ok" id="rs-teston">Add Test Team</button></div>') + '</details>' +
      (d.teams.length ? '<div class="rs-atbl"><div class="rs-ahead"><span>Team</span><span>Status</span><span>Players</span><span>Last change</span><span>Workbook</span></div>' +
        list.map(function (t) {
          var p = PILL[t.status]; var last = t.pending || t.live;
          return '<button type="button" class="rs-arow' + (A.open === t.id ? " on" : "") + '" data-team="' + esc(t.id) + '"><span><b>' + esc(t.name) + '</b> <span class="muted">' + (t.div === "W" ? "Women" : "Men") + '</span></span>' +
            '<span><span class="pill ' + p[0] + '">' + p[1] + '</span></span><span>' + (t.live ? t.live.players.length : "&mdash;") + (t.live && t.live.colors ? ' <i class="rs-sw" title="Main ' + esc(t.live.colors.home) + '" style="background:' + colorHex(t.live.colors.home) + '"></i><i class="rs-sw" title="Second ' + esc(t.live.colors.away) + '" style="background:' + colorHex(t.live.colors.away) + '"></i>' : "") + '</span>' +
            '<span class="muted">' + (last ? esc(fmtWhen(last.at, true)) + '<br>' + esc(last.by) : "&mdash;") + '</span><span>' + wbState(t) + '</span></button>' + (A.open === t.id ? '<div class="rs-apanel" id="rs-panel"></div>' : "");
        }).join("") + '</div>' : '<p class="muted">No teams yet. They arrive with the next run of the daily workbook sync.</p>');
    Array.prototype.forEach.call(root.querySelectorAll(".rs-chip"), function (b) { b.addEventListener("click", function () { A.filter = b.getAttribute("data-f"); renderAdmin(); }); });
    Array.prototype.forEach.call(root.querySelectorAll(".rs-arow"), function (b) { b.addEventListener("click", function () { var id = b.getAttribute("data-team"); A.open = A.open === id ? null : id; renderAdmin(); }); });
    document.getElementById("rs-aout").addEventListener("click", function () { lsSet(ADM_KEY, null, true); renderAdminLogin(); });
    document.getElementById("rs-csv").addEventListener("click", downloadCSV);
    var ton = document.getElementById("rs-teston"), toff = document.getElementById("rs-testoff");
    if (ton) ton.addEventListener("click", function () { busy(ton, true, "Adding..."); api("testteam", { method: "POST", body: { on: true, email: document.getElementById("rs-testmail").value } }).then(loadAdmin); });
    if (toff) toff.addEventListener("click", function () { busy(toff, true, "Removing..."); api("testteam", { method: "POST", body: { on: false } }).then(loadAdmin); });
    if (A.open) renderPanel(d.teams.filter(function (t) { return t.id === A.open; })[0]);
  }
  function renderPanel(t) {
    var el = document.getElementById("rs-panel"); if (!t || !el) return;
    var pend = t.pending ? '<div class="rs-pendbox"><h4><i class="ti ti-hourglass"></i> Late change from ' + esc(t.pending.by) + ', ' + esc(fmtWhen(t.pending.at, true)) + '</h4>' + diffHTML(t.live, t.pending) +
      '<div class="vt-row"><input id="rs-note" placeholder="Note to the team (optional, shown on their page)" maxlength="300"></div>' +
      '<div class="rs-actions"><button type="button" class="btn btn-ok" id="rs-approve"><i class="ti ti-check"></i> Approve</button><button type="button" class="btn btn-red" id="rs-decline"><i class="ti ti-x"></i> Decline</button></div><p class="vt-msg" id="rs-decmsg"></p></div>' : "";
    var hist = (t.history || []).slice().reverse().map(function (h) { return '<li>' + esc(fmtWhen(h.at, true)) + ': ' + esc(h.action) + ' by ' + esc(h.by) + (h.note ? ' (' + esc(h.note) + ')' : '') + '</li>'; }).join("");
    el.innerHTML = '<div class="rs-pclose"><button type="button" class="rs-x" id="rs-pclose" aria-label="Close"><i class="ti ti-x"></i></button></div>' + pend +
      '<details class="rs-sec"><summary>Who can sign in for this team</summary><p class="rs-small">From Teams Master: ' + (t.contacts.length ? esc(t.contacts.join(", ")) : '<b>none</b>') +
      (t.live ? '<br>Officials on the roster: ' + esc(t.live.officials.filter(function (o) { return o.email; }).map(function (o) { return o.email; }).join(", ") || "none") : "") + '</p>' +
      '<label class="rs-small" for="rs-extra">Added by the organizers (comma separated)</label><div class="vt-row"><input id="rs-extra" value="' + esc((t.extra || []).join(", ")) + '"><button type="button" class="btn btn-ok" id="rs-savex">Save</button></div><p class="vt-msg" id="rs-xmsg"></p></details>' +
      '<details class="rs-sec"><summary>Edit the roster (accepted at once, any time)</summary><form id="rs-aform" novalidate>' + editorHTML(t.live, null, fileColors(t.jersey)) +
      '<div class="rs-actions"><button type="submit" class="btn btn-ok" id="rs-asave"><i class="ti ti-device-floppy"></i> Save roster</button><button type="button" class="btn btn-red" id="rs-acancel"><i class="ti ti-arrow-back-up"></i> Discard changes</button></div><div class="vt-msg" id="rs-amsg"></div></form></details>' +
      (hist ? '<details class="rs-sec"><summary>History</summary><ul class="rs-hist">' + hist + '</ul></details>' : '') +
      (/test/i.test(t.name + t.id) ? '<details class="rs-sec"><summary>Delete this test roster</summary><div class="vt-row"><input id="rs-delc" placeholder="Type DELETE"><button type="button" class="btn btn-red" id="rs-del">Delete</button></div></details>' : '');
    document.getElementById("rs-pclose").addEventListener("click", function () { A.open = null; renderAdmin(); });
    var ed = el.querySelector(".rs-ed"); wireEditor(ed);
    document.getElementById("rs-acancel").addEventListener("click", function () { renderAdmin(); });
    document.getElementById("rs-aform").addEventListener("submit", function (e) {
      e.preventDefault(); var v = readEditor(ed); v.team = t.id; var b = document.getElementById("rs-asave"); busy(b, true, "Saving...");
      api("adminsave", { method: "PUT", body: v }).then(function (r) { busy(b, false); if (!r.ok) return msg("rs-amsg", problemsHTML(r), "bad"); loadAdmin(); });
    });
    document.getElementById("rs-savex").addEventListener("click", function () {
      var b = this; busy(b, true, "Saving...");
      api("contacts", { method: "PUT", body: { team: t.id, extra: document.getElementById("rs-extra").value } }).then(function (r) { busy(b, false); if (!r.ok) return msg("rs-xmsg", esc(r.message || "Not saved."), "bad"); t.extra = r.extra; msg("rs-xmsg", "Saved.", "ok"); });
    });
    function decide(approve, b) { busy(b, true, approve ? "Approving..." : "Declining..."); api("decide", { method: "POST", body: { team: t.id, approve: approve, note: document.getElementById("rs-note").value } }).then(function (r) { busy(b, false); if (!r.ok) return msg("rs-decmsg", esc(r.message || "Failed."), "bad"); loadAdmin(); }); }
    var ap = document.getElementById("rs-approve"); if (ap) ap.addEventListener("click", function () { decide(true, ap); });
    var dc = document.getElementById("rs-decline"); if (dc) dc.addEventListener("click", function () { decide(false, dc); });
    var del = document.getElementById("rs-del"); if (del) del.addEventListener("click", function () { api("reset", { method: "POST", body: { team: t.id, confirm: document.getElementById("rs-delc").value } }).then(function () { loadAdmin(); }); });
  }
  function downloadCSV() {
    var q = function (s) { s = String(s == null ? "" : s); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    var lines = [["Team", "Type", "Jersey", "First Name", "Last Name", "Position", "Role / Official", "Email", "Mobile", "Status"].join(",")];
    A.data.teams.forEach(function (t) {
      if (!t.live) return;
      t.live.players.forEach(function (p) { lines.push([t.short, "Player", p.n, p.first, p.last, p.pos, "Player", "", "", t.status].map(q).join(",")); });
      t.live.officials.forEach(function (o) { lines.push([t.short, "Official", "", o.first, o.last, "", "Official " + o.role, o.email, o.phone, t.status].map(q).join(",")); });
    });
    var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" })); a.download = "CalCup_2027_rosters.csv"; a.click();
  }

  if (ADMIN) loadAdmin();
  else { api("status").then(function (r) { if (r.deadline) S.deadline = r.deadline; if (lsGet(TOK_KEY)) load(); else renderSignIn(); }); }
})();
