/* CalCup 2027 table duty: sign up page (duty.html) and organizer page (duty-admin.html).
   Server: /.netlify/functions/duty (rules in netlify/duty-core.mjs). Nothing is stored in this file. */
(function () {
  // USATH course: length as given by someone who completed it, for example "About 45 minutes". Empty hides the line.
  var COURSE_TIME = "plan 3 to 4 days in your free time";
  // Table tutorial on YouTube (timekeeper and scorekeeper, with chapters). Empty hides the button.
  var VIDEO_URL = "https://youtu.be/CsHMnPkzSvs";
  var COURSE_URL = "https://usath.learn-usa.etrainu.com/training/index.cfm?event=courses.pricing.main&category=7D0D1D45-048A-4216-B89D-0228BC5F1029";
  var COURSE_INFO = "https://www.usateamhandball.org/rules-officials";
  var API = "/.netlify/functions/duty", TOK = "calcup_duty_token", ADM = "calcup_vote_admin", WHO = "calcup_duty_who";
  var root = document.getElementById("duty-app"); if (!root) return;
  var ADMIN = root.getAttribute("data-mode") === "admin";
  var DAYS = { Thu: "Thursday, January 28", Fri: "Friday, January 29", Sat: "Saturday, January 30", Sun: "Sunday, January 31" };
  var SHORT = { tk: "Timekeeper", sk: "Scorekeeper" };
  var D = null, day = null, onlyOpen = false, editing = false, flash = null, openSeat = null, refresher = null, baseTitle = document.title;

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function get(k, ss) { try { return (ss ? sessionStorage : localStorage).getItem(k); } catch (e) { return null; } }
  function set(k, v, ss) { try { var s = ss ? sessionStorage : localStorage; if (v == null) s.removeItem(k); else s.setItem(k, v); } catch (e) {} }
  function api(op, body, method) {
    var h = { "Content-Type": "application/json" };
    if (ADMIN) h["x-admin-token"] = get(ADM, true) || ""; else if (get(TOK)) h.Authorization = "Bearer " + get(TOK);
    return fetch(API + "?op=" + op, { method: method || (body ? "POST" : "GET"), headers: h, body: body ? JSON.stringify(body) : undefined, cache: "no-store" })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j._s = r.status; return j; }); })
      .catch(function () { return { _s: 0, message: "No connection. Check your network and try again." }; });
  }
  function busy(b, on, label) { if (!b) return; if (on) { b.dataset.l = b.innerHTML; b.disabled = true; b.innerHTML = '<span class="rs-spin"></span> ' + esc(label); } else { b.disabled = false; b.innerHTML = b.dataset.l || b.innerHTML; } }
  function each(q, f) { Array.prototype.forEach.call(root.querySelectorAll(q), f); }
  function $(id) { return document.getElementById(id); }
  function note(t, kind) { flash = t ? { t: t, k: kind || "ok" } : null; }
  function flashHTML() { var f = flash; flash = null; return '<div class="dt-flash" aria-live="polite">' + (f ? '<p class="vt-msg ' + f.k + '">' + esc(f.t) + '</p>' : '') + '</div>'; }
  function logo(id) { return /^tbd-/.test(id || "") ? "" : '<img class="tlogo" src="assets/logos/' + esc(id) + '.png" alt="" onerror="this.remove()">'; }
  function teamsBoxes(sel) { return Object.keys(D.clubTeams).map(function (t) { return '<label class="dt-ck"><input type="checkbox" name="team" value="' + t + '"' + (sel.indexOf(t) >= 0 ? " checked" : "") + '> ' + esc(D.clubTeams[t]) + '</label>'; }).join(""); }
  function pickedTeams(el) { return Array.prototype.map.call(el.querySelectorAll('input[name="team"]:checked'), function (x) { return x.value; }); }
  function days() { var o = []; D.games.forEach(function (g) { if (o.indexOf(g.day) < 0) o.push(g.day); }); return o; }
  function openIn(d) { var n = 0; D.games.forEach(function (g) { if (!d || g.day === d) ["tk", "sk"].forEach(function (s) { if (!g.seats[s].taken) n++; }); }); return n; }
  function tabs() {
    var ds = days(); if (!day || ds.indexOf(day) < 0) day = ds[0];
    return '<div class="rs-tabs" role="tablist">' + ds.map(function (d) { var n = openIn(d); return '<button type="button" role="tab" aria-selected="' + (d === day) + '" class="rs-tab' + (d === day ? " on" : "") + '" data-day="' + d + '">' + d + ' <span class="dt-n">' + (n ? n + " open" : "full") + '</span></button>'; }).join("") +
      '<label class="dt-ck dt-only"><input type="checkbox" id="dt-only"' + (onlyOpen ? " checked" : "") + '> Open spots only</label></div>';
  }
  function wireTabs(again) {
    each("[data-day]", function (b) { b.onclick = function () { day = b.getAttribute("data-day"); openSeat = null; again(); }; });
    $("dt-only").onchange = function () { onlyOpen = this.checked; again(); };
  }
  function shown() { return D.games.filter(function (g) { return g.day === day && (!onlyOpen || !g.seats.tk.taken || !g.seats.sk.taken); }); }
  function gameHead(g) {
    return '<div class="dt-g"><span class="dt-t">' + esc(g.time) + '<small>Game ' + g.no + '</small></span><span class="dt-m"><span>' + logo(g.teamA) + esc(g.nameA) + '</span><span>' + logo(g.teamB) + esc(g.nameB) + '</span></span>' +
      '<span class="pill ' + (g.final ? 'vt-part' : 'up') + '">' + (g.division === "W" ? "Women" : "Men") + (g.final ? " final" : "") + '</span>' + (g.thanks ? '<span class="pill dt-gift">Free T-shirt + drink</span>' : '') + '</div>';
  }

  /* ---------- volunteers ---------- */
  function rightHTML() {
    return '<div class="dt-right"><i class="ti ti-info-circle"></i><p><b>San Francisco CalHeat reserves the right to assign people to table duty, or to move them, based on their game schedule, so that every game is covered.</b> Taking a spot early lets you choose the one that suits you.</p></div>';
  }
  // Early games: the first two of Saturday and Sunday (flagged by the server, from the schedule).
  function thanksHTML() {
    var t = D.games.filter(function (g) { return g.thanks; }); if (!t.length) return "";
    return '<div class="dt-right dt-thanks"><i class="ti ti-heart-handshake"></i><p><b>Free CalCup T-shirt and drink for the early games.</b> Take a spot in one of the first two games on Saturday or Sunday and receive a T-shirt (your size, from what is available) and a drink voucher for each game. Two games in a row: two T-shirts and two drinks.</p></div>';
  }
  function readyHTML() {
    return '<details class="rs-sec dt-ready"' + (D.me && D.me.trained ? "" : " open") + '><summary>Get ready for the table</summary><div class="dt-cards">' +
      '<div><h3><i class="ti ti-circle-check"></i> USATH table course</h3><ul><li>USA Team Handball&rsquo;s Timekeeper and Scorekeeper course for indoor handball</li><li>Online, at your own pace' + (COURSE_TIME ? ', <b>' + esc(COURSE_TIME) + '</b>' : '') + '</li><li>Free for active USATH members, with a certificate</li></ul>' +
      '<p class="rs-small">Please plan the time for it before the tournament: the clock, the suspensions and the score depend on the table.</p><a class="btn btn-pri rs-sm" href="' + esc(COURSE_URL) + '" target="_blank" rel="noopener">Open the course <i class="ti ti-external-link"></i></a> <a class="rs-small" href="' + COURSE_INFO + '" target="_blank" rel="noopener">USATH page for officials</a>' +
      '<p class="rs-small muted">Sign in with your USATH membership (Sport80) account.</p></div>' +
      '<div><h3><i class="ti ti-bolt"></i> Live scoring app</h3><ul><li>The scorekeeper enters goals, saves, cards and time outs on a phone or tablet</li><li>The website shows the score and game stats as they happen</li></ul>' + (VIDEO_URL ? '<a class="btn btn-pri rs-sm" href="' + esc(VIDEO_URL) + '" target="_blank" rel="noopener"><i class="ti ti-player-play"></i> Watch the tutorial (6 min)</a> ' : '') + '<a class="btn rs-btn2 rs-sm" href="assets/docs/CalCup_2027_Live_scoring_how_to.pdf" target="_blank">One page guide</a></div>' +
      '<div><h3><i class="ti ti-clipboard-list"></i> At the table</h3><ul><li><b>Timekeeper:</b> clock, time outs, suspensions</li><li><b>Scorekeeper:</b> goals, cards, scoring app</li><li>Come when the game before yours shows 5 minutes left on the game clock, not earlier (first game of a day: 10 minutes before the throw off)</li></ul><a class="btn rs-btn2 rs-sm" href="assets/docs/CalCup_2027_At_the_table.pdf" target="_blank">Table duties sheet</a></div></div></details>';
  }
  function seatHTML(g, s) {
    var v = g.seats[s], past = g.at && Date.now() >= g.at, inn = '<span class="dt-role">' + SHORT[s] + '</span>';
    if (v.mine) return '<div class="dt-seat mine">' + inn + '<b><i class="ti ti-check"></i> You</b>' + (D.locked || past ? '' : '<button type="button" class="btn btn-red rs-sm" data-rel="' + g.no + '-' + s + '">Release</button>') + '</div>';
    if (v.taken) return '<div class="dt-seat taken">' + inn + '<b>' + esc(v.name || "Taken") + '</b></div>';
    if (past) return '<div class="dt-seat taken">' + inn + '<b>Closed</b></div>';
    if (g.conflict === "plays") return '<div class="dt-seat taken">' + inn + '<b>You play</b></div>';
    if (g.conflict === "next") return '<div class="dt-seat taken">' + inn + '<b>You play next</b></div>';
    if (g.seats[s === "tk" ? "sk" : "tk"].mine) return '<div class="dt-seat taken">' + inn + '<b>Open</b></div>';
    return '<div class="dt-seat open">' + inn + '<button type="button" class="btn btn-ok rs-sm" data-take="' + g.no + '-' + s + '" aria-label="Take ' + SHORT[s] + ', game ' + g.no + '">Take it</button></div>';
  }
  function hint(g) {
    var m = { before: "Your team plays the game just before.", beforemaybe: "Your team may play the game just before, depending on Saturday&rsquo;s results.", nextmaybe: "Your team may play the next game, depending on Saturday&rsquo;s results. If so, we will move you." }[g.conflict];
    if (m) return '<p class="dt-hint"><i class="ti ti-clock"></i> ' + m + '</p>';
    if (g.conflict === "maybe") return '<p class="dt-hint"><i class="ti ti-alert-triangle"></i> Your team may play this game, depending on Saturday&rsquo;s results. If so, we will move you.</p>';
    return "";
  }
  function signHTML() {
    return '<div class="card vt-card dt-sign" id="dt-sign"><h3><i class="ti ti-mail"></i> Sign in to take a spot</h3><form id="f-mail" class="vt-form"><label for="dt-mail">Your email</label><div class="vt-row"><input id="dt-mail" type="email" autocomplete="email" required><button class="btn btn-ok" type="submit">Email me a code</button></div></form>' +
      '<form id="f-code" class="vt-form" hidden><label for="dt-code">6 digit code from the email</label><div class="vt-row"><input id="dt-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required><button class="btn btn-ok" type="submit">Sign in</button></div></form><p class="vt-msg" id="dt-smsg" aria-live="polite"></p></div>';
  }
  function needMe() { var m = D.me; return !m.name || !m.phone || !(m.teams.length || m.noTeam) || editing; }
  function meHTML() {
    var m = D.me;
    if (needMe()) return '<form class="card vt-card" id="f-me"><h3><i class="ti ti-users"></i> About you</h3><label for="dt-name">First and last name</label><div class="vt-row"><input id="dt-name" autocomplete="name" maxlength="60" value="' + esc(m.name) + '" required></div>' +
      '<label for="dt-tel">WhatsApp number</label><div class="vt-row"><input id="dt-tel" type="tel" autocomplete="tel" maxlength="24" placeholder="415 555 0100, or +33 6 12 34 56 78" value="' + esc(m.phone) + '" required></div>' +
      '<p class="rs-small muted">Used only to send you WhatsApp reminders of your table duty during the tournament. Your number is seen by the organizers only, never on the site, and is not used for anything else. <a href="privacy.html">Privacy</a></p>' +
      '<p class="dt-lab">I play for or coach</p><div class="dt-cks">' + teamsBoxes(m.teams) + '</div><label class="dt-ck"><input type="checkbox" id="dt-none"' + (m.noTeam ? " checked" : "") + '> I do not play for or coach a CalHeat team</label><p class="rs-small muted">Your team&rsquo;s games, and the game just before each of them, are blocked for you.</p>' +
      '<label class="dt-ck"><input type="checkbox" id="dt-tr"' + (m.trained ? " checked" : "") + '> I completed the USATH timekeeper and scorekeeper course</label><div class="dt-right" id="dt-conf" hidden></div><div class="rs-actions" id="dt-acts"><button class="btn btn-ok" type="submit">Save</button>' + (m.name && m.phone && (m.teams.length || m.noTeam) ? '<button class="btn btn-red" type="button" id="dt-cancel">Cancel</button>' : '') + '</div><p class="vt-msg" id="dt-mmsg" aria-live="polite"></p></form>';
    var mine = []; D.games.forEach(function (g) { ["tk", "sk"].forEach(function (s) { if (g.seats[s].mine) mine.push('<li><b>' + esc(g.day + " " + g.time) + '</b> ' + esc(g.nameA + " v " + g.nameB) + ', ' + SHORT[s].toLowerCase() + '</li>'); }); });
    var gifts = D.games.filter(function (g) { return g.thanks && (g.seats.tk.mine || g.seats.sk.mine); }).length;
    return '<div class="card vt-card dt-me"><div class="vt-bar"><span><b>' + esc(m.name) + '</b>' + (m.teams.length ? ' <span class="muted">' + esc(m.teams.map(function (t) { return D.clubTeams[t]; }).join(", ")) + '</span>' : '') + (m.trained ? ' <span class="pill vt-ok">USATH course done</span>' : '') + '</span><span><button type="button" class="vt-link" id="dt-edit">Edit</button> <button type="button" class="vt-link" id="dt-out"><i class="ti ti-logout"></i> Sign out</button></span></div>' +
      (m.roster && m.roster.length ? '<p class="rs-small">Your name is on the roster of <b>' + esc(m.roster.join(", ")) + '</b>, so its games count too. Not you? Write to calcup@calheat.com.</p>' : '') +
      (mine.length ? '<p class="dt-lab">Your spots</p><ul class="dt-mine">' + mine.join("") + '</ul>' + (gifts ? '<p class="dt-gifts"><i class="ti ti-heart-handshake"></i> Thank you for the early start: ' + gifts + (gifts > 1 ? ' free T-shirts and ' + gifts + ' drink vouchers' : ' free T-shirt and 1 drink voucher') + ' for you.</p>' : '') + (D.locked ? '<p class="rs-small muted">Spots can no longer be released here. Write to calcup@calheat.com if something comes up.</p>' : '') : '<p class="muted" style="margin:0">No spot yet. Pick one below.</p>') + '</div>';
  }
  function render() {
    var pct = Math.round(100 * (D.total - D.open) / D.total);
    root.innerHTML = '<div class="dt-prog"><span><b>' + D.open + '</b> of ' + D.total + ' spots still open</span><i><em style="width:' + pct + '%"></em></i></div>' + rightHTML() + thanksHTML() +
      (D.me ? meHTML() : signHTML()) + readyHTML() + flashHTML() + tabs() + '<h2 class="dt-day">' + DAYS[day] + '</h2><div class="dt-list">' +
      (shown().map(function (g) { return '<div class="dt-row">' + gameHead(g) + '<div class="dt-seats">' + seatHTML(g, "tk") + seatHTML(g, "sk") + '</div>' + hint(g) + '</div>'; }).join("") || '<p class="muted">No open spot on this day.</p>') + '</div>' +
      '<p class="rs-small muted">Times are throw off times. Wei Wang, USATH certified, is the scorekeeper for most games.</p>';
    wireTabs(render);
    if (D.me) wireMe(); else wireSign();
    each("[data-take]", function (b) { b.onclick = function () {
      if (!D.me) { $("dt-sign").scrollIntoView({ behavior: "smooth", block: "center" }); $("dt-mail").focus({ preventScroll: true }); return msg("Sign in first, then take your spot.", ""); }
      if (needMe()) { $("f-me").scrollIntoView({ behavior: "smooth", block: "center" }); $(!D.me.name ? "dt-name" : !D.me.phone ? "dt-tel" : "dt-none").focus({ preventScroll: true }); return; }
      seatCall("take", b, "Taking...");
    }; });
    each("[data-rel]", function (b) { b.onclick = function () { if (b.dataset.sure) return seatCall("release", b, "Releasing..."); b.dataset.sure = 1; b.textContent = "Tap again to release"; setTimeout(function () { if (b.isConnected && !b.disabled) { delete b.dataset.sure; b.textContent = "Release"; } }, 4000); }; });
  }
  function msg(t, k) { var m = $("dt-smsg"); if (m) { m.textContent = t; m.className = "vt-msg" + (k ? " " + k : ""); } }
  function seatCall(op, b, label) {
    var p = (b.getAttribute("data-take") || b.getAttribute("data-rel")).split("-"); busy(b, true, label);
    api(op, { no: Number(p[0]), seat: p[1] }).then(function (r) {
      if (r._s === 401) { set(TOK, null); note("Please sign in again.", "bad"); return load(); }
      if (!r.ok) { note(r.message || "Not saved. Try again.", "bad"); return load(); }
      D = r; note(op === "take" ? "Spot saved. Thank you." + (r.mailed ? " A confirmation is on its way to " + r.me.email + "." : "") : "Spot released."); render();
    });
  }
  function wireSign() {
    var mail = "";
    $("f-mail").onsubmit = function (e) { e.preventDefault(); mail = $("dt-mail").value.trim(); var b = this.querySelector("button"); busy(b, true, "Sending...");
      api("code", { email: mail }).then(function (r) { busy(b, false); if (!r.ok) return msg(r.message || "Not sent.", "bad"); $("f-code").hidden = false; $("dt-code").focus(); msg("Code sent to " + mail + ". It can take a minute.", "ok"); }); };
    $("f-code").onsubmit = function (e) { e.preventDefault(); var b = this.querySelector("button"); busy(b, true, "Checking...");
      api("verify", { email: mail, code: $("dt-code").value }).then(function (r) { busy(b, false); if (!r.token) return msg(r.message || "Not signed in.", "bad"); set(TOK, r.token); load(); }); };
  }
  function wireMe() {
    if ($("f-me")) {
      // The team decides which games are blocked, so it is repeated back and confirmed before saving.
      var said = function (m) { $("dt-mmsg").textContent = m; $("dt-mmsg").className = "vt-msg bad"; };
      var back = function () { $("dt-conf").hidden = true; $("dt-acts").hidden = false; };
      $("f-me").onsubmit = function (e) { e.preventDefault(); var f = this, ts = pickedTeams(f), no = $("dt-none").checked, names = ts.map(function (t) { return D.clubTeams[t]; });
        said(""); if (!ts.length && !no) return said("Tick your team, or tick that you do not play for or coach a CalHeat team.");
        if (D.me.name && ts.join() === D.me.teams.join() && no === !!D.me.noTeam) return save(f, f.querySelector("button[type=submit]"));
        $("dt-conf").innerHTML = '<div><p><b>Please confirm your team</b></p><p>' + (no ? 'You do <b>not</b> play for or coach a CalHeat team at CalCup. You can take any open game.' : 'You play for or coach <b>' + esc(names.join(" and ")) + '</b>. ' + (names.length > 1 ? "Their" : "Its") + ' games, and the game just before each of them, will be blocked for you.') + '</p><div class="rs-actions"><button type="button" class="btn btn-ok" id="dt-yes">Yes, save</button><button type="button" class="btn btn-red" id="dt-no">Change</button></div></div>';
        $("dt-conf").hidden = false; $("dt-acts").hidden = true; $("dt-yes").onclick = function () { save(f, this); }; $("dt-no").onclick = back; $("dt-yes").focus(); };
      var save = function (f, b) { busy(b, true, "Saving...");
        api("me", { name: $("dt-name").value, phone: $("dt-tel").value, teams: pickedTeams(f), noTeam: $("dt-none").checked, trained: $("dt-tr").checked }, "PUT").then(function (r) { busy(b, false); if (!r.ok) { back(); return said(r.message || "Not saved."); } D = r; editing = false; render(); }); };
      var none = $("dt-none"), box = $("f-me").querySelectorAll(".dt-cks input");
      none.onchange = function () { back(); if (none.checked) box.forEach(function (x) { x.checked = false; }); };
      box.forEach(function (x) { x.onchange = function () { back(); if (x.checked) none.checked = false; }; });
      if ($("dt-cancel")) $("dt-cancel").onclick = function () { editing = false; render(); };
      return;
    }
    $("dt-edit").onclick = function () { editing = true; render(); };
    $("dt-out").onclick = function () { api("logout", {}).then(function () { set(TOK, null); load(); }); };
  }
  function load() {
    api("sheet").then(function (r) { if (!r.ok) { root.innerHTML = '<p class="vt-msg bad">' + esc(r.message || "The table duty sheet is not available right now.") + '</p>'; return; } if (get(TOK) && !r.me) set(TOK, null); D = r; render(); });
  }

  /* ---------- organizers ---------- */
  var WARN = { plays: "Their team plays this game", twice: "Same person on both seats", maybe: "Their team may play this game", next: "Their team plays next", nextmaybe: "Their team may play next", before: "Their team plays just before", beforemaybe: "Their team may play just before" };
  function serious(c) { return c === "plays" || c === "next" || c === "twice"; }
  function adminLogin(m) {
    root.innerHTML = '<div class="card vt-card vt-signin"><h3><i class="ti ti-lock"></i> Organizer sign in</h3><form id="f-adm" class="vt-form"><label for="dt-who">Your name (recorded with each change you make)</label><div class="vt-row"><input id="dt-who" autocomplete="name" maxlength="40" value="' + esc(get(WHO) || "") + '" required></div>' +
      (get(ADM, true) ? '<div class="vt-row"><button class="btn btn-ok" type="submit">Open</button></div>' : '<label for="dt-adm">Organizer token (same as the voting admin page)</label><div class="vt-row"><input id="dt-adm" type="password" autocomplete="current-password" required><button class="btn btn-ok" type="submit">Open</button></div>') + '</form><p class="vt-msg bad">' + esc(m || "") + '</p></div>';
    $("f-adm").onsubmit = function (e) { e.preventDefault(); set(WHO, $("dt-who").value.trim()); if ($("dt-adm")) set(ADM, $("dt-adm").value.trim(), true); loadAdmin(); };
  }
  function loadAdmin() {
    if (!get(ADM, true) || !get(WHO)) return adminLogin();
    api("admin").then(function (r) { if (r._s === 401) { set(ADM, null, true); return adminLogin("Wrong token."); } if (!r.ok) { root.innerHTML = '<p class="vt-msg bad">' + esc(r.message || "Could not load.") + '</p>'; return; } D = r; renderAdmin();
      // keep the WhatsApp reminders current: reload every minute unless the organizer is typing or has a seat open
      if (!refresher) refresher = setInterval(function () { var a = document.activeElement; if (!openSeat && !document.hidden && !(a && /INPUT|TEXTAREA|SELECT/.test(a.tagName))) loadAdmin(); }, 60000); });
  }
  function waLink(r) { return "https://wa.me/" + String(r.phone).replace(/\D/g, "") + "?text=" + encodeURIComponent(r.text); }
  function waItem(r, now) {
    var mins = Math.round((r.start - now) / 60000), when = mins > 0 ? "starts in " + mins + " min" : "started";
    return '<tr><td><b>' + r.stage + ' min</b></td><td>' + esc(r.name) + '</td><td>' + esc((r.games.length > 1 ? "Games " : "Game ") + r.games.join(", ")) + ' <span class="muted">' + stamp(r.start).split(", ").pop() + ", " + when + '</span></td><td>' +
      (r.sent ? '<span class="muted">Sent ' + stamp(r.sent.at).split(", ").pop() + (r.sent.by ? " by " + esc(r.sent.by) : "") + '</span> <button type="button" class="vt-link" data-waun="' + esc(r.id) + '">Undo</button>'
        : '<a class="btn btn-ok rs-sm dt-wa" href="' + esc(waLink(r)) + '" target="_blank" rel="noopener" data-wa="' + esc(r.id) + '">Open in WhatsApp</a>') + '</td></tr>';
  }
  function waHTML() {
    var now = Date.now(), W = D.wa || [], due = W.filter(function (r) { return !r.sent && r.due <= now && now < r.start; }), soon = W.filter(function (r) { return !r.sent && r.due > now && r.due <= now + 3 * 3600e3; }),
      done = W.filter(function (r) { return r.sent && now < r.start + 3 * 3600e3; }), next = W.filter(function (r) { return !r.sent && r.due > now; })[0];
    document.title = (due.length ? "(" + due.length + ") " : "") + baseTitle;
    var tbl = function (l) { return '<div class="dt-scroll"><table class="rs-tbl"><tbody>' + l.map(function (r) { return waItem(r, now); }).join("") + '</tbody></table></div>'; };
    return '<div class="card vt-card dt-waq noprint"><h3><i class="ti ti-brand-whatsapp"></i> WhatsApp reminders' + (due.length ? ' <span class="pill rs-warn">' + due.length + ' to send</span>' : "") + '</h3>' +
      '<p class="rs-small muted">Prepared 60 and 15 minutes before the first game of each shift (games in a row count as one shift). The button opens WhatsApp with the message written; press send there. The list refreshes every minute.</p>' +
      (due.length ? '<p class="dt-lab">To send now</p>' + tbl(due) : '<p class="muted" style="margin:0">Nothing to send now.' + (next ? " Next: " + esc(next.name) + ", " + stamp(next.due) + "." : "") + '</p>') +
      (soon.length ? '<p class="dt-lab">Next 3 hours</p>' + tbl(soon) : "") + (done.length ? '<details class="rs-sec" data-sec="wa-sent"><summary>Sent (' + done.length + ')</summary>' + tbl(done) + '</details>' : "") +
      (D.waMissing && D.waMissing.length ? '<p class="rs-small rs-warn">No WhatsApp number, no reminder: ' + esc(D.waMissing.join(", ")) + '</p>' : "") + '</div>';
  }
  function spotsOf(p) {
    var o = []; D.games.forEach(function (g) { ["tk", "sk"].forEach(function (s) { var v = g.seats[s]; if (v.taken && ((p.email && v.email === p.email) || (!v.email && v.name === p.name))) o.push(g.day + " " + g.time + ", game " + g.no + ", " + g.nameA + " v " + g.nameB + ": " + SHORT[s].toLowerCase()); }); }); return o;
  }
  function waText(p) {
    var sp = spotsOf(p), hi = "Hi " + String(p.name || "").split(" ")[0] + ", this is the CalCup 2027 team. ", url = location.origin + "/duty.html";
    return sp.length ? hi + "Your table duty (throw off times):\n" + sp.join("\n") + "\nPlease come to the scoring table when the game before yours shows 5 minutes left on the game clock, not earlier (first game of a day: 10 minutes before the throw off).\nBefore your first game, the 6 minute tutorial and the two sheets:\nTutorial: " + VIDEO_URL + "\nTable duties: " + location.origin + "/assets/docs/CalCup_2027_At_the_table.pdf\nLive scoring: " + location.origin + "/assets/docs/CalCup_2027_Live_scoring_how_to.pdf\nYour spots: " + url
      : hi + "Every game needs a timekeeper and a scorekeeper. Please choose your table duty spot here: " + url;
  }
  // Opens WhatsApp with the message written. Nothing is sent until the organizer presses send there.
  function waBtn(p) { return p.phone ? '<a class="btn btn-ok rs-sm dt-wa" href="https://wa.me/' + esc(p.phone.replace(/\D/g, "")) + '?text=' + esc(encodeURIComponent(waText(p))) + '" target="_blank" rel="noopener" aria-label="WhatsApp ' + esc(p.name) + '">WhatsApp</a>' : '<span class="muted">No number</span>'; }
  function peopleHTML() {
    var off = D.people.filter(function (p) { return p.club === false; }).length;
    return '<details class="rs-sec" data-sec="people"><summary>People signed in (' + D.people.length + ')' + (off ? ' &middot; <span class="rs-warn">' + off + ' not on the club list</span>' : '') + '</summary>' + (D.people.length ? '<div class="dt-scroll"><table class="rs-tbl"><thead><tr><th>Name</th><th>WhatsApp</th><th>Email</th><th>Teams</th><th>Course</th><th>Club list</th><th>Spots</th><th></th></tr></thead><tbody>' + D.people.map(function (p) { return '<tr><td>' + esc(p.name || "(no name yet)") + '</td><td>' + esc(p.phone) + '</td><td>' + esc(p.email) + '</td><td>' + esc(p.teams.map(function (t) { return D.clubTeams[t]; }).join(", ")) + '</td><td>' + (p.trained ? "Yes" : "No") + '</td><td>' + (p.club == null ? "" : p.club ? "Yes" : '<b class="rs-warn">Check</b>') + '</td><td>' + p.spots + '</td><td>' + waBtn(p) + '</td></tr>'; }).join("") + '</tbody></table></div>' : '<p class="muted">Nobody yet.</p>') + '</details>';
  }
  function clubHTML() {
    var c = D.club;
    return '<details class="rs-sec" data-sec="club"><summary>' + (c.total ? 'Club members without a spot (' + c.waiting.length + ' of ' + c.total + ')' : 'Club members without a spot') + '</summary>' + (c.total ? '<p class="rs-small muted">From the Volunteer Master List of the master file, read ' + stamp(c.at) + '.</p>' + (c.waiting.length ? '<div class="dt-scroll"><table class="rs-tbl"><thead><tr><th>Name</th><th>WhatsApp</th><th>Email</th><th>Signed in</th><th></th></tr></thead><tbody>' + c.waiting.map(function (p) { return '<tr><td>' + esc(p.name) + '</td><td>' + esc(p.phone) + '</td><td>' + esc(p.email) + '</td><td>' + (p.signedIn ? "Yes" : "No") + '</td><td>' + waBtn(p) + '</td></tr>'; }).join("") + '</tbody></table></div>' : '<p class="muted">Everyone on the list has a spot.</p>') : '<p class="muted">The club list has not been read yet. It comes from the Volunteer Master List of the master file at the next site update.</p>') + '</details>';
  }
  function stamp(t) { return t ? new Date(t).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : ""; }
  var ACTS = { take: "took", release: "released", assign: "assigned", clear: "opened", restore: "gave back" };
  function logHTML() {
    return '<details class="rs-sec" data-sec="log"><summary>Change history (' + D.log.length + ')</summary>' + (D.log.length ? '<div class="dt-scroll"><table class="rs-tbl"><thead><tr><th>When</th><th>By</th><th>Change</th></tr></thead><tbody>' + D.log.map(function (e) {
      var spot = e.no ? "game " + e.no + ", " + SHORT[e.seat].toLowerCase() : "";
      var txt = e.act === "name" ? "changed their name from " + e.was + " to " + e.who : e.act === "assign" ? "assigned " + e.who + " to " + spot + (e.was ? " (was " + e.was + ")" : "") : e.act === "restore" ? "gave " + spot + " back to " + e.who + (e.was && e.was !== e.who ? " (was " + e.was + ")" : "") : ACTS[e.act] + " " + spot + (e.act === "clear" && e.was ? " (was " + e.was + ")" : "");
      return '<tr><td>' + stamp(e.at) + '</td><td>' + esc(e.by) + (e.email ? ' <span class="muted">' + esc(e.email) + '</span>' : '') + '</td><td>' + esc(txt) + '</td></tr>'; }).join("") + '</tbody></table></div>' : '<p class="muted">No change yet.</p>') + '</details>';
  }
  function aSeat(g, s) {
    var v = g.seats[s], k = g.no + "-" + s;
    return '<button type="button" class="dt-seat dt-a ' + (v.taken ? (serious(v.conflict) ? "bad" : "taken") : "empty") + (openSeat === k ? " on" : "") + '" data-k="' + k + '"><span class="dt-role">' + SHORT[s] + '</span><b>' + esc(v.taken ? v.name : "Open") + '</b>' + (v.conflict ? '<small>' + WARN[v.conflict] + '</small>' : v.taken && v.trained ? '<small class="ok">USATH course</small>' : '') + '</button>';
  }
  function panel(g) {
    if (!openSeat || openSeat.split("-")[0] !== String(g.no)) return "";
    var s = openSeat.split("-")[1], v = g.seats[s];
    return '<form class="dt-panel" id="f-as"><div class="vt-bar"><b>Game ' + g.no + ', ' + SHORT[s].toLowerCase() + (v.taken ? ': ' + esc(v.name) + (v.email ? ' <span class="muted">' + esc(v.email) + '</span>' : '') : ': open') + '</b><button type="button" class="rs-x" id="as-x" aria-label="Close"><i class="ti ti-x"></i></button></div>' +
      '<div class="dt-as"><input id="as-name" list="as-people" placeholder="First and last name" maxlength="60" aria-label="Name" required><input id="as-mail" type="email" placeholder="Email (optional)" maxlength="80" aria-label="Email"><input id="as-tel" type="tel" placeholder="WhatsApp number (optional)" maxlength="24" aria-label="WhatsApp number"></div><datalist id="as-people">' + D.people.filter(function (p) { return p.name; }).map(function (p) { return '<option value="' + esc(p.name) + '">' + p.spots + ' spot(s)</option>'; }).join("") + D.club.waiting.filter(function (p) { return !p.signedIn; }).map(function (p) { return '<option value="' + esc(p.name) + '">Club list, no spot</option>'; }).join("") + '</datalist>' +
      '<div class="dt-cks">' + teamsBoxes([]) + '</div><label class="dt-ck"><input type="checkbox" id="as-notify"> Email them their table duty</label>' +
      '<div class="rs-actions"><button class="btn btn-ok" type="submit">Assign</button>' + (v.taken ? '<button class="btn btn-red" type="button" id="as-clear">Open this seat</button>' : '') + (v.pattern && !v.lead ? '<button class="btn rs-btn2" type="button" id="as-restore">Give back to Wei Wang</button>' : '') + (v.taken && !v.lead && v.phone ? waBtn(v) : '') + '</div><p class="vt-msg" id="as-msg" aria-live="polite"></p></form>';
  }
  function renderAdmin() {
    var warn = 0; D.games.forEach(function (g) { ["tk", "sk"].forEach(function (s) { var c = g.seats[s].conflict; if (serious(c)) warn++; }); });
    var up = {}; each("details[data-sec]", function (d) { up[d.getAttribute("data-sec")] = d.open; });
    root.innerHTML = '<div class="vt-bar noprint dt-abar"><span><b>' + D.open + '</b> of ' + D.total + ' spots open' + (warn ? ' &middot; <b class="rs-warn">' + warn + ' conflict(s) to fix</b>' : '') + ' &middot; Email reminders <b>' + (D.reminders ? 'on' : 'off') + '</b></span><span><button type="button" class="vt-link" id="dt-print"><i class="ti ti-file-text"></i> Print check in sheet</button> <button type="button" class="vt-link" id="dt-csv"><i class="ti ti-download"></i> CSV</button> <button type="button" class="vt-link" id="dt-aout"><i class="ti ti-logout"></i> Sign out</button></span></div>' +
      '<div class="noprint">' + flashHTML() + waHTML() + tabs() + '<h2 class="dt-day">' + DAYS[day] + '</h2><div class="dt-list">' + (shown().map(function (g) { return '<div class="dt-row">' + gameHead(g) + '<div class="dt-seats">' + aSeat(g, "tk") + aSeat(g, "sk") + '</div>' + panel(g) + '</div>'; }).join("") || '<p class="muted">No open spot on this day.</p>') + '</div>' +
      peopleHTML() + clubHTML() + logHTML() + '</div>' + printHTML();
    each("details[data-sec]", function (d) { d.open = !!up[d.getAttribute("data-sec")]; });
    wireTabs(renderAdmin);
    // the link opens WhatsApp; the reminder is marked sent at the same time
    each("[data-wa]", function (a) { a.onclick = function () { api("wa", { id: a.getAttribute("data-wa"), who: get(WHO) || "" }).then(function () { loadAdmin(); }); }; });
    each("[data-waun]", function (b) { b.onclick = function () { api("wa", { id: b.getAttribute("data-waun"), undo: true }).then(function () { loadAdmin(); }); }; });
    $("dt-print").onclick = function () { window.print(); };
    $("dt-csv").onclick = csv;
    $("dt-aout").onclick = function () { set(ADM, null, true); adminLogin(); };
    each("[data-k]", function (b) { b.onclick = function () { var k = b.getAttribute("data-k"); openSeat = openSeat === k ? null : k; renderAdmin(); if (openSeat) $("as-name").focus(); }; });
    if ($("f-as")) {
      var p = openSeat.split("-"), base = { no: Number(p[0]), seat: p[1] };
      var run = function (op, extra, b, label, done) { busy(b, true, label); api(op, Object.assign({ who: get(WHO) || "" }, base, extra || {})).then(function (r) { busy(b, false); if (!r.ok) { $("as-msg").textContent = r.message || "Not saved."; $("as-msg").className = "vt-msg bad"; return; } note(done + (r.mailed === true ? " Email sent." : r.mailed === false ? " The email could not be sent." : "")); openSeat = null; loadAdmin(); }); };
      $("as-x").onclick = function () { openSeat = null; renderAdmin(); };
      $("as-name").onchange = function () { var n = this.value, q = D.people.concat(D.club.waiting).filter(function (x) { return x.name === n; })[0]; if (q) { $("as-mail").value = q.email; $("as-tel").value = q.phone || ""; each('#f-as input[name="team"]', function (c) { c.checked = (q.teams || []).indexOf(c.value) >= 0; }); } };
      $("f-as").onsubmit = function (e) { e.preventDefault(); run("assign", { name: $("as-name").value, email: $("as-mail").value, phone: $("as-tel").value, teams: pickedTeams(this), notify: $("as-notify").checked }, this.querySelector("button[type=submit]"), "Assigning...", "Assigned."); };
      if ($("as-clear")) $("as-clear").onclick = function () { run("clear", null, this, "Opening...", "Seat open."); };
      if ($("as-restore")) $("as-restore").onclick = function () { run("restore", null, this, "Saving...", "Seat given back to Wei Wang."); };
    }
  }
  function printHTML() {
    return '<div class="dt-print">' + days().map(function (d) { return '<section><h2>CalCup XX table duty: ' + DAYS[d] + '</h2><table><thead><tr><th>Game</th><th>Throw off</th><th>Teams</th><th>Timekeeper</th><th>Signed in</th><th>Scorekeeper</th><th>Signed in</th></tr></thead><tbody>' + D.games.filter(function (g) { return g.day === d; }).map(function (g) { return '<tr><td>' + g.no + (g.thanks ? '<br><small>T-shirt + drink</small>' : '') + '</td><td>' + esc(g.time) + '</td><td>' + esc(g.nameA + " v " + g.nameB) + '</td><td>' + esc(g.seats.tk.name || "") + '</td><td></td><td>' + esc(g.seats.sk.name || "") + '</td><td></td></tr>'; }).join("") + '</tbody></table><p>Come to the table when the game before shows 5 minutes left on the game clock (first game of a day: 10 minutes before the throw off) and initial your box. San Francisco CalHeat reserves the right to assign people to table duty, or to move them, based on their game schedule.</p></section>'; }).join("") + '</div>';
  }
  function csv() {
    // a leading = + - @ would run as a formula in Excel
    var q = function (s) { s = String(s == null ? "" : s); if (/^[=+\-@]/.test(s) && !/^\+\d+$/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    var L = [["Game", "Day", "Throw off", "Team A", "Team B", "Seat", "Name", "Email", "WhatsApp", "USATH course", "Note", "Thank you"].map(q).join(",")];
    D.games.forEach(function (g) { ["tk", "sk"].forEach(function (s) { var v = g.seats[s]; L.push([g.no, g.day, g.time, g.nameA, g.nameB, SHORT[s], v.name, v.email, v.phone, v.taken ? (v.trained ? "Yes" : "No") : "", WARN[v.conflict] || "", v.taken && g.thanks ? "T-shirt + drink voucher" : ""].map(q).join(",")); }); });
    var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + L.join("\n")], { type: "text/csv" })); a.download = "CalCup_2027_table_duty.csv"; a.click();
  }
  if (ADMIN) loadAdmin(); else load();
})();
