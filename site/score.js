/* CalCup live scoring: the scorer app (score.html). One phone or tablet at the table per game.
   Every tap becomes an event in a local queue first, so a weak gym connection never loses a goal;
   the queue is sent to the live function every two seconds and resent until the server accepts it. */
(function () {
  var D = window.CALCUP || {}, L = window.LiveCore;
  var API = "/.netlify/functions/live";
  var JCOL = { White:"#FFFFFF", Blue:"#2E6FD6", Black:"#1F1F1F", Green:"#1E8449", Gold:"#C9A227", Red:"#C0392B", Yellow:"#E4B90B", Navy:"#1F3A93", Orange:"#F47920" };
  var games = D.games || [], rosters = D.rosters || {};
  // registered teams first, then every other team CalHeat knows (Team Styles), for practice games
  var teams = (D.teams || []).slice(), byTeam = {};
  teams.forEach(function (t) { byTeam[t.id] = t; });
  (D.teamStyles || []).forEach(function (t) { if (!byTeam[t.id]) { byTeam[t.id] = t; teams.push(t); } });
  var $app = document.getElementById("app"), $sheet = document.getElementById("sheet"), $veil = document.getElementById("veil");

  function ls(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || "null"); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]; }); }
  var dev = ls("live-dev"); if (!dev) { dev = L.uid(); ls("live-dev", dev); }
  var S = ls("live-sess"); // {token, role, name}
  var G = null; // current game: {no, meta, events, pending, serverOk, taken}
  var seqLocal = 1e9;

  function toast(msg) { var t = document.getElementById("toast"); t.textContent = msg; t.style.display = "block"; clearTimeout(toast._t); toast._t = setTimeout(function () { t.style.display = "none"; }, 2200); }
  function api(op, body) {
    // a stalled gym connection must not block the queue: give up after 10 seconds, the entries are resent
    var ac = window.AbortController ? new AbortController() : null, to = ac && setTimeout(function () { ac.abort(); }, 10000);
    var done = function (x) { clearTimeout(to); return x; };
    return fetch(API + "?op=" + op, { signal: ac ? ac.signal : undefined, method: "POST", headers: { "Content-Type": "application/json", Authorization: S ? "Bearer " + S.token : "" }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j._status = r.status; return j; }); }).then(done, function (e) { done(); throw e; });
  }

  /* ---------- teams and rosters ---------- */
  function tname(id, fallback) { return (byTeam[id] && byTeam[id].name) || fallback || (/^tbd-/i.test(id || "") ? "TBD " + id.slice(4).toUpperCase() : id) || "TBD"; }
  function roster(id) {
    return (rosters[id] || []).filter(function (p) { return !p.official && p.n != null && p.n !== ""; })
      .map(function (p) { return { n: Number(p.n), name: p.name, pos: p.pos || "", gk: /^(GK|G|GOALKEEPER|GOALIE)$/i.test(p.pos || "") }; })
      .sort(function (a, b) { return a.n - b.n; });
  }
  function colorOf(side) {
    var g = G && G.game, jn = g ? (side === "A" ? g.jA : g.jB) : null, id = G.meta[side === "A" ? "teamA" : "teamB"];
    var tj = byTeam[id] && byTeam[id].jersey;
    if (!g) { // practice game: home kit, and the second kit for the away team when both are the same
      var kit = function (x) { var t = byTeam[x] || {}; return t.jerseyKit || t.jersey || {}; }, a = kit(G.meta.teamA), b = kit(G.meta.teamB);
      jn = side === "A" ? a.home : (b.home === a.home ? b.away : b.home);
    }
    return visible(JCOL[jn] || (tj && (tj.c || JCOL[tj.home])) || (side === "A" ? "#FFFFFF" : "#F47920"));
  }
  // the scoring screen is dark: a black or very dark jersey is shown in mid gray so it stays visible
  function visible(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(hex || ""); if (!m) return hex;
    var v = parseInt(m[1], 16), r = v >> 16 & 255, g = v >> 8 & 255, b = v & 255;
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) < 60 ? "#6F8199" : hex;
  }
  function sideName(side) { return G.meta[side === "A" ? "nameA" : "nameB"] || tname(G.meta[side === "A" ? "teamA" : "teamB"]); }
  function sideRoster(side) { return roster(G.meta[side === "A" ? "teamA" : "teamB"]); }
  function rosterPair() { return { A: sideRoster("A"), B: sideRoster("B") }; }

  /* ---------- screens ---------- */
  function topbar(inner) {
    return '<div class="top"><div class="row"><span class="brand">CAL<b>CUP</b> live scoring</span><span class="sync" id="sync"></span></div>' + (inner || "") + '</div>';
  }
  function renderLogin(msg) {
    $app.innerHTML = topbar() + '<div class="wrap"><div class="card"><h2>Table crew sign in</h2><p class="muted">Use the scoring code from the tournament organizers. You sign in once per weekend on each device.</p>' +
      '<label>Your name</label><input id="nm" autocomplete="name" value="' + esc((ls("live-name") || "")) + '">' +
      '<label>Scoring code</label><input id="pin" type="password" autocomplete="off">' +
      '<div class="err" id="er">' + esc(msg || "") + '</div><button class="btn pri full" id="go">Sign in</button></div></div>';
    document.getElementById("go").onclick = function () {
      var name = document.getElementById("nm").value.trim(), pin = document.getElementById("pin").value.trim();
      ls("live-name", name);
      api("login", { name: name, pin: pin }).then(function (j) {
        if (!j.token) { document.getElementById("er").textContent = j.message || "Sign in failed."; return; }
        S = { token: j.token, role: j.role, name: j.name }; ls("live-sess", S); renderPick();
      }).catch(function () { document.getElementById("er").textContent = "No connection. Try again."; });
    };
  }

  var realOpen = Date.parse(L.REAL_OPEN); // refreshed from the server on the game list
  function realLocked() { return Date.now() < realOpen; }
  function openDay() { return new Date(realOpen).toLocaleString("en-US", { timeZone: "America/Los_Angeles", weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }); }
  function askOpen() {
    fetch(API + "?op=all", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (j) {
      if (j.realOpenAt == null) return; var was = realLocked(); realOpen = j.realOpenAt; if (was !== realLocked() && !G && document.getElementById("gl")) renderPick(true);
    }).catch(function () {});
  }
  function renderPick(again) {
    var lock = realLocked();
    var list = games.slice().sort(function (a, b) { return a.no - b.no; }).map(function (g) {
      var saved = ls("live-game-" + g.no);
      return '<button data-no="' + g.no + '"' + (lock ? ' disabled' : '') + '><span class="no">' + g.no + '</span><span class="tt">' + esc(tname(g.teamA)) + ' v ' + esc(tname(g.teamB)) +
        '<small>' + esc(g.day + " " + g.time + " · " + (g.division === "W" ? "Women" : "Men") + (g.label ? " · " + g.label : "")) + '</small></span>' +
        (saved && saved.events && saved.events.length ? '<span class="tag live">open</span>' : '') + '</button>';
    }).join("");
    var opts = teams.map(function (t) { return '<option value="' + esc(t.id) + '">' + esc(t.name) + '</option>'; }).join("");
    var real = '<div class="card' + (lock ? ' locked' : '') + '"><h2>' + (lock ? 'Tournament games' : 'Pick the game you are scoring') + '</h2>' + (lock ? '<p class="lockmsg">Closed until ' + esc(openDay()) + '. Use a practice game for now.</p>' : '') + '<div class="glist" id="gl">' + (list || '<p class="muted">No games in the schedule yet.</p>') + '</div></div>';
    var prac = '<div class="card"><h2>Practice game</h2><p class="muted">For training the table crew or scoring a video. Practice games show on the match center as practice and never count.</p>' +
      '<label>Home team</label><select id="pa">' + opts + '</select><label>Away team</label><select id="pb">' + opts + '</select>' +
      '<label>Practice slot</label><select id="ps"><option>P1</option><option>P2</option><option>P3</option></select>' +
      '<div style="margin-top:12px"><button class="btn full' + (lock ? ' pri' : '') + '" id="pgo">Open practice game</button></div></div>';
    $app.innerHTML = topbar() + '<div class="wrap">' + (lock ? prac + real : real + prac) +
      (S.role === "admin" ? '<div class="card" id="reset-card"><h2>Clear a game</h2><p class="muted">Organizers only. Deletes every entry of one game, for example practice games or tests before the tournament. The match center goes back to not started. This cannot be undone.</p><div id="reset-list"><p class="muted">Loading games with entries...</p></div></div>' :
        '<div class="card" id="reset-card"><h2>Start a practice slot over</h2><p class="muted">Deletes every entry of one practice slot so you can score it again from zero. Practice games never count. This cannot be undone.</p><div id="reset-list"><p class="muted">Loading practice slots...</p></div></div>') +
      '<p class="muted">Signed in as ' + esc(S.name) + (S.role === "admin" ? " (organizer)" : "") + ' · <a href="#" id="out">Sign out</a></p><p class="muted" id="offrdy">Preparing this device to work without internet...</p></div>';
    if (!again) askOpen();
    offlineReady();
    var pb = document.getElementById("pb"); if (pb.options.length > 1) pb.selectedIndex = 1;
    Array.prototype.forEach.call(document.querySelectorAll("#gl button"), function (b) {
      b.onclick = function () {
        var g = games.filter(function (x) { return String(x.no) === b.getAttribute("data-no"); })[0];
        askSettings({ no: String(g.no), teamA: g.teamA, teamB: g.teamB, nameA: tname(g.teamA), nameB: tname(g.teamB), division: g.division, label: g.label || "" }, g);
      };
    });
    document.getElementById("pgo").onclick = function () {
      var a = document.getElementById("pa").value, b = document.getElementById("pb").value;
      if (a === b) { toast("Pick two different teams."); return; }
      askSettings({ no: document.getElementById("ps").value, teamA: a, teamB: b, nameA: tname(a), nameB: tname(b), division: (byTeam[a] || {}).division || "M", label: "Practice" }, null);
    };
    document.getElementById("out").onclick = function (e) { e.preventDefault(); ls("live-sess", null); S = null; renderLogin(); };
    loadResetList();
  }

  /* ---------- organizer: clear a game ---------- */
  function loadResetList() {
    var el = document.getElementById("reset-list"); if (!el) return;
    fetch(API + "?op=all", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (j) {
      var s = j.games || {}, keys = Object.keys(s).filter(function (k) { return S.role === "admin" || /^P[1-3]$/.test(k); }).sort(function (a, b) { return (/^P/.test(a) - /^P/.test(b)) || (parseInt(a.replace(/\D/g, ""), 10) - parseInt(b.replace(/\D/g, ""), 10)); });
      if (!keys.length) { el.innerHTML = '<p class="muted">' + (S.role === "admin" ? 'No game has entries.' : 'No practice slot has entries.') + '</p>'; return; }
      el.innerHTML = '<div class="glist">' + keys.map(function (k) {
        var x = s[k];
        return '<button data-reset="' + esc(k) + '"><span class="no">' + esc(k) + '</span><span class="tt">' + esc(tname(x.teamA)) + ' v ' + esc(tname(x.teamB)) + '<small>' + x.a + '-' + x.b + ' · ' + ({ pre: "not started", h1: "1st half", ht: "half time", h2: "2nd half", end: "full time" }[x.phase] || "") + '</small></span><span class="tag">Clear</span></button>';
      }).join("") + '</div>';
      Array.prototype.forEach.call(el.querySelectorAll("[data-reset]"), function (b) {
        b.onclick = function () {
          var k = b.getAttribute("data-reset"), x = s[k];
          openSheet('<h2>Clear game ' + esc(k) + '?<button data-close>&times;</button></h2><p>' + esc(tname(x.teamA)) + ' v ' + esc(tname(x.teamB)) + ', ' + x.a + '-' + x.b + '.</p><p class="muted">' + (/^P/.test(k) ? 'Every entry of this practice slot is deleted, so it can be scored again from zero. A device still scoring it stops sending.' : 'Every entry of this game is deleted, a score already sent to the standings is taken out, and the match center shows it as not started. A phone still scoring it stops sending.') + '</p><button class="btn red full" id="ok">Clear game ' + esc(k) + '</button><div class="err" id="er3"></div>');
          document.getElementById("ok").onclick = function () {
            api("reset", { no: k }).then(function (r) {
              if (!r.ok) { document.getElementById("er3").textContent = r.message || "Could not clear the game."; return; }
              ls("live-game-" + k, null); closeSheet(); toast("Game " + k + " cleared"); loadResetList();
            }).catch(function () { document.getElementById("er3").textContent = "No connection. Try again."; });
          };
        };
      });
    }).catch(function () { el.innerHTML = '<p class="muted">Could not load the games. Check the connection.</p>'; });
  }

  function askSettings(meta, game) {
    var saved = ls("live-game-" + meta.no);
    var half = (saved && saved.meta && saved.meta.halfLen) || ls("live-half") || 25;
    openSheet('<h2>Game ' + esc(meta.no) + ': ' + esc(meta.nameA) + ' v ' + esc(meta.nameB) + '<button data-close>&times;</button></h2>' +
      '<label>Half length (minutes)</label><select id="hl">' + [20, 25, 30].map(function (m) { return '<option' + (m === half ? " selected" : "") + '>' + m + '</option>'; }).join("") + '</select>' +
      '<p class="hint" style="margin-top:8px">Check the two teams and the half length against the score sheet. They can change until the first event is entered.</p>' +
      '<label>Clock on this device, like the scoreboard</label>' + clockPicker(half) +
      '<button class="btn pri full" id="open">Open game</button><div class="err" id="er2"></div>');
    bindClockPicker();
    document.getElementById("open").onclick = function () {
      meta.halfLen = Number(document.getElementById("hl").value); ls("live-half", meta.halfLen);
      openGame(meta, game, false);
    };
  }

  function openGame(meta, game, takeover) {
    api("setup", { no: meta.no, dev: dev, meta: meta, takeover: takeover }).then(function (j) {
      if (j._status === 401) { ls("live-sess", null); S = null; closeSheet(); renderLogin("Your session ended. Sign in again."); return; }
      if (j._status === 409 && j.error === "held") {
        openSheet('<h2>Game ' + esc(meta.no) + '<button data-close>&times;</button></h2><p>' + esc(j.message) + '</p><p class="muted">Take over only if that device is no longer scoring, for example a phone with a dead battery. The other device stops sending as soon as you take over.</p>' +
          '<button class="btn red full" id="tk">Take over this game</button>');
        document.getElementById("tk").onclick = function () { openGame(meta, game, true); };
        return;
      }
      if (!j.ok) { var er = document.getElementById("er2"); if (er) er.textContent = j.message || "Could not open the game."; else toast(j.message || "Could not open the game."); return; }
      closeSheet();
      var off = j.serverNow - Date.now();
      var saved = ls("live-game-" + meta.no);
      var pending = (saved && saved.pending) || [];
      var serverIds = {}; j.events.forEach(function (e) { serverIds[e.id] = 1; });
      pending = pending.filter(function (e) { return !serverIds[e.id]; });
      var evs = fromServer(j.events, off).concat(pending);
      G = { no: meta.no, meta: j.meta, game: game, events: evs, pending: pending, taken: false };
      save(); renderGame(); keepAwake();
    }).catch(function () {
      // offline: reopen from this device's copy if there is one
      var saved = ls("live-game-" + meta.no);
      // or start it here: it is opened on the server as soon as the connection returns (sync)
      closeSheet(); saved = saved && saved.meta ? saved : { meta: meta, fresh: true };
      G = { no: meta.no, meta: saved.meta, game: game, events: saved.events || [], pending: saved.pending || [], fresh: !!saved.fresh };
      online = false; save(); renderGame(); keepAwake(); paintSync();
      toast("Offline: working from this device. Entries are sent when the connection returns.");
    });
  }
  function save() { if (G) ls("live-game-" + G.no, { meta: G.meta, events: G.events, pending: G.pending, fresh: G.fresh || undefined }); }
  function fromServer(events, off) { return events.map(function (e) { var c = Object.assign({}, e); c.w = e.w - off; return c; }); }
  // a game started without a connection is opened on the server first, then its entries go out
  function openFresh() {
    var g = G; syncing = true;
    api("setup", { no: g.no, dev: dev, meta: g.meta, takeover: false }).then(function (j) {
      syncing = false; online = true; if (G !== g) return;
      if (j._status === 401) { signedOut(); return; }
      if (j._status === 403 && j.error === "not_open") { G.taken = true; G.closed = true; renderGame(); return; }
      if (j._status === 409) { G.taken = true; G.held = true; save(); renderGame(); return; }
      if (!j.ok) { paintSync(); return; }
      var ids = {}; j.events.forEach(function (e) { ids[e.id] = 1; });
      G.events = fromServer(j.events, j.serverNow - Date.now()).concat(G.events.filter(function (e) { return !ids[e.id]; }));
      G.pending = G.pending.filter(function (e) { return !ids[e.id]; });
      G.meta = j.meta; G.fresh = false; save(); renderGame(); sync();
    }).catch(function () { syncing = false; online = false; paintSync(); });
  }
  function signedOut() { toast("Sign in again to keep sending."); ls("live-sess", null); S = null; renderLogin("Your session ended. Your events are kept on this device and sent after you sign in."); }

  /* ---------- events ---------- */
  function clk() { return L.clock(G.meta, G.events, Date.now()); }
  // How this device shows the time, to match the scoreboard of the gym (Wei, Dec 29). Only the display changes:
  // entries, game sheet and match center always keep the match time (0:00 to 50:00).
  var CLOCKS = { match: ["Counts up, 2nd half goes on", "0:00 to "], up: ["Counts up, each half from 0:00", "0:00 to "], down: ["Counts down, each half to 0:00", ""] };
  function cmode() { var m = ls("live-clock"); return CLOCKS[m] ? m : "match"; }
  function shown(t, second) {
    var H = G.meta.halfLen * 60, m = cmode(); if (m === "match") return L.fmt(t);
    var x = t - (second ? H : 0); return L.fmt(m === "down" ? H - x : x);
  }
  function shownClock(c) { return shown(c.now, c.phase === "h2" || c.phase === "end"); }
  function shownAt(e) { // time of one entry; the half is written when each half has its own time
    var second = e.t >= G.meta.halfLen * 60 && !(e.type === "phase" && e.p === "ht");
    return cmode() === "match" ? L.fmt(e.t) : (second ? "H2 " : "H1 ") + shown(e.t, second);
  }
  function clockPicker(H) {
    var ex = { match: "0:00 to " + H + ":00, then " + H + ":00 to " + 2 * H + ":00", up: "0:00 to " + H + ":00, twice", down: H + ":00 to 0:00, twice" };
    return '<div class="ckm">' + Object.keys(CLOCKS).map(function (k) { return '<button data-ck="' + k + '" class="' + (k === cmode() ? "on" : "") + '"><b>' + CLOCKS[k][0] + '</b><small>' + ex[k] + '</small></button>'; }).join("") + '</div>';
  }
  function bindClockPicker(done) {
    Array.prototype.forEach.call($sheet.querySelectorAll("[data-ck]"), function (b) { b.onclick = function () { ls("live-clock", b.getAttribute("data-ck")); Array.prototype.forEach.call($sheet.querySelectorAll("[data-ck]"), function (x) { x.classList.toggle("on", x === b); }); if (done) done(); }; });
  }
  // A second tap on the same button within 0.4 s records once (learned in the Coach Space recorder).
  var lastAdd = { k: "", at: 0 };
  function add(e) {
    var key = [e.type, e.team, e.n, e.r, e.k, e.p].join("|");
    if (e.type !== "clock" && key === lastAdd.k && Date.now() - lastAdd.at < 400) return null;
    lastAdd = { k: key, at: Date.now() };
    e.id = L.uid(); e.w = Date.now();
    // an entry made after the 1st half has run out (goal on the buzzer) still belongs to the 1st half
    if (e.t == null) { var c = clk(); e.t = Math.round(c.now); if (c.phase === "h1" || c.phase === "ht") e.t = Math.min(e.t, G.meta.halfLen * 60 - 1); }
    e.seq = ++seqLocal;
    G.events.push(e); G.pending.push(e); save(); renderGame(); sync();
    return e;
  }

  var syncing = false, lastOk = Date.now(), online = true;
  function sync() {
    if (!G || syncing || G.taken || (!G.fresh && !G.pending.length)) { paintSync(); return; }
    if (G.fresh) { openFresh(); return; }
    syncing = true;
    var batch = G.pending.slice(0, 100);
    api("push", { no: G.no, dev: dev, clientNow: Date.now(), events: batch }).then(function (j) {
      syncing = false; online = true;
      if (j._status === 401) { signedOut(); return; }
      if (j._status === 403 && j.error === "not_open") { G.taken = true; G.closed = true; renderGame(); return; }
      if (j._status === 409) { G.taken = true; renderGame(); return; }
      if (j._status === 404) { G.taken = true; G.cleared = true; ls("live-game-" + G.no, null); renderGame(); return; }
      if (j.ok) {
        var acc = {}; (j.accepted || []).forEach(function (id) { acc[id] = 1; });
        G.pending = G.pending.filter(function (e) { return !acc[e.id]; });
        if (j.rejected && j.rejected.length) {
          var rj = {}; j.rejected.forEach(function (id) { rj[id] = 1; });
          G.pending = G.pending.filter(function (e) { return !rj[e.id]; });
          G.events = G.events.filter(function (e) { return !rj[e.id]; });
          toast("Corrections are closed for this game. Ask the tournament desk."); renderGame();
        }
        lastOk = Date.now(); save();
        if (G.pending.length) setTimeout(sync, 200);
      }
      paintSync(); paintLog();
    }).catch(function () { syncing = false; online = false; paintSync(); });
  }
  // the app itself opens without internet once it has been opened online on this device (score-sw.js)
  function offlineReady() {
    var el = document.getElementById("offrdy"); if (!el || !window.caches) return;
    caches.match("score.html", { ignoreSearch: true }).then(function (hit) { if (hit && document.getElementById("offrdy")) document.getElementById("offrdy").textContent = "This device can open the app without internet."; }).catch(function () {});
  }
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("score-sw.js", { scope: "/score" }).then(function () { return navigator.serviceWorker.getRegistration("/score"); })
      .then(function () { [1500, 5000, 12000].forEach(function (t) { setTimeout(offlineReady, t); }); }).catch(function () {});
  }
  setInterval(sync, 2000);
  window.addEventListener("online", sync);

  function paintSync() {
    var el = document.getElementById("sync"); if (!el) return;
    if (!G) { el.innerHTML = S ? esc(S.name) : ""; return; }
    var n = G.pending.length;
    el.innerHTML = G.taken ? '<span class="dot off"></span>' + (G.closed ? 'Closed' : G.cleared ? 'Cleared' : 'Taken over') : !online ? '<span class="dot off"></span>Offline · ' + n + ' waiting' : n ? '<span class="dot wait"></span>' + n + ' sending' : '<span class="dot"></span>Live';
  }

  /* ---------- scoring screen ---------- */
  var PHASE_TXT = { pre: "Before throw off", h1: "1st half", ht: "Half time", h2: "2nd half", end: "Full time" };
  function renderGame() {
    if (!G) return;
    var c = clk(), sc = L.score(G.events), ph = c.phase;
    var play = ph === "h1" || ph === "h2";
    var o = sides(), L1 = o[0], R1 = o[1];
    var head = '<div class="board"><div class="tn"><i style="background:' + colorOf(L1) + '"></i>' + esc(sideName(L1)) + '</div>' +
      '<div class="sc">' + sc[L1] + '<em>:</em>' + sc[R1] + '</div><div class="tn b"><i style="background:' + colorOf(R1) + '"></i>' + esc(sideName(R1)) + '</div></div>' +
      '<div class="clockrow">' + (play ? '<button class="cbtn" id="cadj">&plusmn;</button>' : '') + '<span class="clk" id="clk">' + shownClock(c) + '</span>' +
      '</div>' +
      '<div class="phase">Game ' + esc(G.no) + ' · ' + PHASE_TXT[ph] + ' · ' + G.meta.halfLen + ' min halves' + (ph === "pre" ? '' : ' <button class="sides" id="sides">&#8646; Change sides</button>') + '</div><div class="susp" id="susp"></div><div id="alerts" aria-live="polite"></div>';
    var phaseBtn = { pre: ["Start 1st half", "h1", "pri"], h1: ["Half time", "ht", ""], ht: ["Start 2nd half", "h2", "pri"], h2: ["Full time", "end", ""] }[ph];
    var taken = G.taken ? '<div class="card" style="margin:10px;border-color:#9C3B35"><b>' + (G.closed ? 'Tournament games are closed until ' + esc(openDay()) + '.' : G.cleared ? 'An organizer cleared this game.' : G.held ? 'Another device is scoring this game.' : 'Another device took over this game.') + '</b><p class="muted">Nothing entered here is sent any more. ' + (G.held ? 'If this device should score it, open the game again from the list and take over. ' : '') + 'Tap below to go back to the game list.</p><button class="btn ghost full" id="back2">Game list</button></div>' : '';
    function col(side) {
      var dis = play && !G.taken ? "" : " disabled";
      var tk = G.taken || !canCorrect() ? " disabled" : "";
      function b(cls, a, label, sub, d) { return '<button class="act ' + cls + '" data-a="' + a + '" data-s="' + side + '"' + d + '><span>' + label + '</span>' + (sub ? '<small>' + sub + '</small>' : '') + '</button>'; }
      var kl = keeperLabel(side), kset = kl !== "not set";
      return '<div class="col"><div class="colhead" style="border-color:' + colorOf(side) + '"><span class="nm">' + esc(sideName(side)) + '</span><span class="to">TO ' + countTO(side) + '/3</span></div>' +
        '<div class="g3">' + b("p goal", "goal", "Goal", "", dis) + b("p save", "saved", "Saved", "by opp. GK", dis) + b("p miss", "missed", "Missed", "or blocked", dis) + '</div>' +
        b("s m7", "7m", "7 metre throw", "", dis) +
        '<div class="g3">' + b("s", "turnover", "Turnover", "", dis) + b("s", "2min", "2 min", "", tk) + b(countTO(side) < 3 ? "s to" : "s", "timeout", "Timeout", "", dis) + '</div>' +
        '<div class="g3">' + b("c y", "yellow", "Yellow", "", tk) + b("c r", "red", "Red", "", tk) + b("c b", "blue", "Blue", "", tk) + '</div>' +
        '<button class="act k' + (kset ? '' : ' unset') + '" data-a="gk" data-s="' + side + '"' + tk + '><span class="kl">GK</span><span class="kn">' + (kset ? esc(kl) : 'Not set') + '</span><span class="kc">' + (kset ? 'Change' : 'Set') + '</span><span class="kch">&rsaquo;</span></button></div>';
    }
    $app.innerHTML = topbar(head) + taken + '<div class="cols">' + col(L1) + col(R1) + '</div>' +
      (phaseBtn && !G.taken ? '<div class="ctl' + (play ? ' two' : '') + '">' + (play ? '<button class="ctlb ' + (c.running ? 'stop' : 'go') + '" id="cpp"><span>' + (c.running ? 'Stop clock' : 'Start clock') + '</span><small>' + (c.running ? 'Referees signal time out' : 'On the referees&rsquo; whistle') + '</small></button>' : '') + '<button class="ctlb ' + (play ? 'ph' : 'start') + '" id="ph"><span>' + phaseBtn[0] + '</span></button></div>' : '') +
      (ph === "pre" || G.taken ? '' : '<button class="refb' + (c.running ? '' : ' now') + '" id="refs"><span>Cards and 2 min</span><small>For the referees: every player with a card or a suspension</small></button>') +
      (ph === "end" ? '<div class="card" style="margin:0 10px 10px" id="ftcard"></div>' : '') +
      (G.taken ? '' : '<div class="lastbar" id="lastbar"></div>') +
      '<div class="log" id="log"></div>' +
      '<div style="margin:0 10px 30px;display:flex;gap:8px"><button class="btn ghost" id="back">Game list</button><a class="btn ghost" href="live.html?game=' + encodeURIComponent(G.no) + '&preview=stats" target="_blank">Match center</a></div>';
    Array.prototype.forEach.call(document.querySelectorAll("[data-a]"), function (b) { b.onclick = function () { action(b.getAttribute("data-a"), b.getAttribute("data-s")); }; });
    var p = document.getElementById("ph"); if (p) p.onclick = function () { phaseTap(phaseBtn[1], phaseBtn[0]); };
    var pp = document.getElementById("cpp"); if (pp) pp.onclick = function () { add({ type: "clock", a: clk().running ? "stop" : "start" }); };
    var rf = document.getElementById("refs"); if (rf) rf.onclick = sanctionSheet;
    var ca = document.getElementById("cadj"); if (ca) ca.onclick = adjustSheet;
    var sd = document.getElementById("sides"); if (sd) sd.onclick = function () { ls("live-flip-" + G.no, !ls("live-flip-" + G.no)); renderGame(); toast("Sides changed on the screen"); };
    document.getElementById("back").onclick = function () { G = null; logMode = ""; renderPick(); };
    var b2 = document.getElementById("back2"); if (b2) b2.onclick = function () { G = null; renderPick(); };
    paintFullTime();
    paintSync(); paintLog(); tick();
  }
  // Teams on the screen where they play on the court (Wei, Dec 24): they change ends at half time, so the
  // columns swap by themselves from the 2nd half. Change sides flips them on this device at any time.
  function sides() {
    var p = clk().phase, flip = (p === "h2" || p === "end") !== !!ls("live-flip-" + G.no);
    return flip ? ["B", "A"] : ["A", "B"];
  }
  function scoreTxt() { var sc = L.score(G.events), o = sides(); return sc[o[0]] + "-" + sc[o[1]]; } // in the order shown on the screen
  function countTO(side) { return L.active(G.events).filter(function (e) { return e.type === "timeout" && e.team === side; }).length; }
  // Cards and suspensions so far, by jersey number ("" when the number was not seen).
  function sanctions(side) {
    var m = {};
    L.active(G.events).forEach(function (e) {
      if (e.type !== "pun" || e.team !== side) return;
      var k = e.n == null ? "" : String(e.n); m[k] = m[k] || { yellow: 0, "2min": 0, red: 0, blue: 0 }; m[k][e.k]++;
    });
    return m;
  }
  function pips(u) {
    if (!u) return "";
    var h = ""; ["yellow", "2min", "red", "blue"].forEach(function (k) { for (var i = 0; i < u[k]; i++) h += '<i class="pip ' + k.replace("2min", "two") + '">' + (k === "2min" ? "2" : "") + '</i>'; });
    return h;
  }
  // One tap for the referees while the clock is stopped (JM and Thomas, Dec 24): who has what already.
  function sanctionSheet() {
    var out = L.suspensions(G.events, clk().now);
    function team(s) {
      var m = sanctions(s), ro = {}, yc = 0; sideRoster(s).forEach(function (p) { ro[p.n] = p.name; });
      var keys = Object.keys(m).sort(function (a, b) { var x = parseInt(a, 10), y = parseInt(b, 10); return (isNaN(x) ? 100 : x) - (isNaN(y) ? 100 : y) || (a < b ? 1 : -1); });
      keys.forEach(function (k) { yc += m[k].yellow; });
      return '<div class="rt"><div class="rth" style="border-color:' + colorOf(s) + '"><b>' + esc(sideName(s)) + '</b><span>Yellow cards: ' + yc + '</span></div>' +
        (keys.map(function (k) {
          var u = m[k], off = /^[A-D]$/.test(k), left = out.filter(function (x) { return x.team === s && k !== "" && String(x.n) === k; })[0];
          var words = [["yellow", "yellow"], ["2min", "x 2 min"], ["red", "red"], ["blue", "blue"]].filter(function (w) { return u[w[0]]; }).map(function (w) { return w[0] === "2min" ? u[w[0]] + " " + w[1] : (u[w[0]] > 1 ? u[w[0]] + " " : "") + w[1]; }).join(", ");
          return '<div class="rr"><b class="rn">' + (k === "" ? "?" : k) + '</b><span class="rw"><span>' + (k === "" ? "Number not seen" : off ? "Official " + k : esc(ro[k] || "Not on roster")) + '</span><small>' + words + (left ? (left.kind === "red" ? ' · team short for ' : ' · back in ') + L.fmt(left.left) : '') + '</small>' +
            (k !== "" && !off && u["2min"] === 2 && !u.red ? '<small class="w">Next 2 min is the third: red card</small>' : k !== "" && !off && u["2min"] > 2 && !u.red ? '<small class="w">Three suspensions, red card not entered</small>' : '') + '</span><span class="rp">' + pips(u) + '</span></div>';
        }).join("") || '<p class="hint" style="margin:10px 0">No card or suspension.</p>') + '</div>';
    }
    openSheet('<h2>Cards and 2 min · ' + shownClock(clk()) + '<button data-close>&times;</button></h2><div class="rts">' + team("A") + team("B") + '</div><p class="hint" style="margin:10px 0 0">A player who is not listed has no card and no suspension.</p>');
  }
  function keeperLabel(side) {
    var k = null; L.active(G.events).forEach(function (e) { if (e.type === "gk" && e.team === side) k = e.n; });
    if (k == null) return "not set";
    var p = sideRoster(side).filter(function (x) { return x.n === k; })[0];
    return "#" + k + (p ? " " + p.name.split(" ").slice(-1)[0] : "");
  }

  function tick() {
    if (!G) return;
    var c = clk(), el = document.getElementById("clk");
    if (el) { el.textContent = shownClock(c); el.className = "clk" + (!c.running && (c.phase === "h1" || c.phase === "h2") ? " stopped" : "") + (c.running && c.now >= c.halfEnd ? " over" : ""); }
    if (c.phase === "end") { paintCountdown(); paintGsCountdown(); }
    var su = document.getElementById("susp");
    var out = L.suspensions(G.events, c.now);
    if (su) su.innerHTML = out.map(function (s) { return '<span' + (s.left <= 10 ? ' class="soon"' : '') + '>' + esc(sideName(s.team) + " " + (s.kind === "red" ? "short (red " + (s.n == null ? "?" : /^[A-D]$/.test(String(s.n)) ? "Off. " + s.n : "#" + s.n) + ")" : "#" + (s.n == null ? "?" : s.n)) + " " + L.fmt(s.left)) + '</span>'; }).join("   ");
    paintAlerts(c, out);
  }
  // On screen reminders (Wei, Dec 29). No sound: the audible signals belong to the timekeeper.
  function paintAlerts(c, out) {
    var el = document.getElementById("alerts"); if (!el) return;
    var a = [], play = c.phase === "h1" || c.phase === "h2";
    // team timeout: 1 minute of real time from the tap, until the clock starts again
    var last = null; L.active(G.events).forEach(function (e) { if ((e.type === "timeout" || e.type === "phase" || (e.type === "clock" && e.a !== "adjust")) && (!last || e.seq > last.seq)) last = e; });
    if (play && !c.running && last && last.type === "timeout") {
      var s = Math.max(0, Math.floor((Date.now() - last.w) / 1000));
      a.push(['to' + (s >= 60 ? ' over' : s >= 50 ? ' warn' : ''), "Team timeout " + sideName(last.team) + " " + L.fmt(Math.min(s, 60)) + (s >= 60 ? " · Time is up" : s >= 50 ? " · 10 seconds left, timekeeper signals" : "")]);
    }
    // a reduction that ended in the last 10 seconds of playing time
    if (play) L.suspensions(G.events, c.now - 10).forEach(function (x) {
      if (out.some(function (y) { return y.team === x.team && y.n === x.n && y.kind === x.kind && Math.abs(y.left - (x.left - 10)) < 1; }) || x.left > 10) return;
      var red = x.kind === "red" || (x.n != null && (sanctions(x.team)[x.n] || {}).red);
      a.push(["back", red || x.n == null || /^[A-D]$/.test(String(x.n)) ? sideName(x.team) + ": 2 minutes over, one player can come on" : sideName(x.team) + " #" + x.n + ": 2 minutes over, can return"]);
    });
    var h = a.map(function (x) { return '<div class="al ' + x[0] + '">' + esc(x[1]) + '</div>'; }).join("");
    if (el._h !== h) { el._h = h; el.innerHTML = h; }
  }
  setInterval(tick, 250);

  function phaseTap(p, label) {
    if (p === "ht" || p === "end") {
      openSheet('<h2>' + esc(label) + '?<button data-close>&times;</button></h2><p class="muted">The clock stops at ' + (p === "ht" ? G.meta.halfLen : G.meta.halfLen * 2) + ':00.' + (p === "end" && !G.meta.practice ? ' The final score goes to the site, the standings and the master file.' : '') + ' Corrections stay possible from the log.</p><button class="btn pri full" id="ok">' + esc(label) + '</button>');
      document.getElementById("ok").onclick = function () { closeSheet(); add({ type: "phase", p: p, t: p === "ht" ? G.meta.halfLen * 60 : G.meta.halfLen * 120 }); };
    } else { add({ type: "phase", p: p, t: p === "h1" ? 0 : G.meta.halfLen * 60 }); if (p === "h2") { confirmKeepers(); toast("Teams changed ends on the screen"); } }
  }
  // At the start of the 2nd half teams often change keeper: confirm who is in goal for both sides.
  function confirmKeepers() {
    function row(s) { var k = keeperLabel(s); return '<div class="kcrow"><span><b>' + esc(sideName(s)) + '</b><small>' + (k === "not set" ? "Keeper not set" : "In goal: " + esc(k)) + '</small></span><button class="btn ghost" data-kc="' + s + '">Change</button></div>'; }
    openSheet('<h2>Keepers for the 2nd half<button data-close>&times;</button></h2><p class="hint">Check who is in goal now, so saves go to the right keeper.</p>' + row("A") + row("B") + '<button class="btn grn full" id="kok" style="margin-top:12px">Both correct</button>');
    document.getElementById("kok").onclick = closeSheet;
    Array.prototype.forEach.call($sheet.querySelectorAll("[data-kc]"), function (b) {
      b.onclick = function () { var s = b.getAttribute("data-kc"); closeSheet(); action("gk", s); };
    });
  }

  function adjustSheet() {
    var c = clk(), dn = cmode() === "down" ? -1 : 1, H = G.meta.halfLen * 60, second = c.phase === "h2";
    openSheet('<h2>Match the game clock<button data-close>&times;</button></h2><p class="hint">Match the clock to the scoreboard when they drift apart. Events already entered keep their time.</p>' +
      '<div class="zones">' + [-10, -1, 1, 10].map(function (d) { return '<button data-d="' + d + '">' + (d > 0 ? "+" : "") + d + ' s</button>'; }).join("") + '</div>' +
      '<label>Or set the clock (mm:ss)</label><div class="keypad"><input id="setc" inputmode="numeric" placeholder="' + shownClock(c) + '"><button class="btn" id="setok">Set</button></div>' +
      '<label>Clock on this device, like the scoreboard</label>' + clockPicker(G.meta.halfLen));
    bindClockPicker(function () { closeSheet(); renderGame(); toast("Clock " + shownClock(clk())); });
    Array.prototype.forEach.call($sheet.querySelectorAll("[data-d]"), function (b) { b.onclick = function () { add({ type: "clock", a: "adjust", d: dn * Number(b.getAttribute("data-d")) }); toast("Clock " + shownClock(clk())); }; });
    document.getElementById("setok").onclick = function () {
      var v = document.getElementById("setc").value.replace(/[^0-9:]/g, ""), m = v.split(":"), s;
      if (m.length === 2) s = Number(m[0]) * 60 + Number(m[1]); else if (v.length >= 3) s = Number(v.slice(0, -2)) * 60 + Number(v.slice(-2)); else s = NaN;
      if (!(s >= 0)) { toast("Use mm:ss, for example 12:40."); return; }
      if (cmode() !== "match") { if (s > H) { toast("Each half is " + G.meta.halfLen + " minutes long."); return; } s = (cmode() === "down" ? H - s : s) + (second ? H : 0); }
      add({ type: "clock", a: "adjust", d: s - Math.round(clk().now) }); closeSheet();
    };
  }

  /* ---------- sheets ---------- */
  function openSheet(html) {
    $sheet.innerHTML = html; $sheet.scrollTop = 0; $sheet.classList.add("open"); $veil.classList.add("open");
    Array.prototype.forEach.call($sheet.querySelectorAll("[data-close]"), function (b) { b.onclick = closeSheet; });
  }
  function closeSheet() { $sheet.classList.remove("open"); $veil.classList.remove("open"); }
  $veil.onclick = closeSheet;

  function playerGrid(side, opts) {
    opts = opts || {};
    var list = sideRoster(side);
    if (opts.gkFirst) list = list.filter(function (p) { return p.gk; }).concat(list.filter(function (p) { return !p.gk; }));
    var has = opts.officials ? sanctions(side) : {}; // the card buttons show what each player already has
    var pp = function (k) { return has[k] ? '<span class="pp">' + pips(has[k]) + '</span>' : ""; };
    var html = list.map(function (p) { return '<button data-n="' + p.n + '" class="' + (p.gk ? "gk" : "") + '"><b>' + p.n + '</b><small>' + esc(p.name.split(" ").slice(-1)[0]) + (p.gk ? " GK" : "") + '</small>' + pp(p.n) + '</button>'; }).join("");
    if (opts.officials) html += ["A", "B", "C", "D"].map(function (o) { return '<button data-n="' + o + '" class="unk"><b>' + o + '</b><small>Official</small>' + pp(o) + '</button>'; }).join("");
    return '<div class="players">' + html + '</div><div class="keypad"><input id="othn" inputmode="numeric" maxlength="2" placeholder="Other number"><button class="btn" id="othok">OK</button><button class="btn unkb" data-n="">Unknown</button></div>' +
      (list.length ? '' : '<p class="hint" style="margin-top:8px">No roster on file for this team yet: type the jersey number.</p>');
  }
  function bindGrid(cb) {
    Array.prototype.forEach.call($sheet.querySelectorAll("[data-n]"), function (b) { b.onclick = function () { var v = b.getAttribute("data-n"); cb(v === "" ? null : (/^[A-D]$/.test(v) ? v : Number(v))); }; });
    document.getElementById("othok").onclick = function () { var v = document.getElementById("othn").value.trim(); if (!/^[0-9]{1,2}$/.test(v)) { toast("Type a jersey number from 0 to 99."); return; } cb(Number(v)); };
  }

  // Half court seen from the attack, goal at the top, like the shot map of the match center. Each position
  // sits where the player stands; shots that have no fixed place are in a row below.
  function courtHTML() {
    function b(z, x, y) { return '<button data-z="' + z + '" style="left:' + x + '%;top:' + y + '%">' + zl(z) + '</button>'; }
    return '<div class="court"><svg viewBox="0 0 300 172" preserveAspectRatio="none" aria-hidden="true"><path d="M37.5 0 A90 80 0 0 0 127.5 80 L172.5 80 A90 80 0 0 0 262.5 0 Z" class="six"/><path d="M0 40 A135 80 0 0 0 127.5 121 L172.5 121 A135 80 0 0 0 300 40" class="nine"/><rect x="127.5" y="0" width="45" height="7" class="goalbox"/></svg>' +
      b("LW", 11, 19) + b("RW", 89, 19) + b("PV", 50, 47) + b("LB", 18, 76) + b("CB", 50, 83) + b("RB", 82, 76) + '</div>' +
      '<div class="zones z3">' + [["7M", "7 metre"], ["FB", "Fast break"], ["EN", "Empty net"]].map(function (z) { return '<button data-z="' + z[0] + '">' + z[1] + '</button>'; }).join("") + '</div>';
  }
  function zl(id) { return id === "EN" ? "E. Net" : id; } // short zone labels on the buttons and in the log
  function action(a, side) {
    var nm = sideName(side);
    if (a === "goal" || a === "saved" || a === "missed") {
      var title = { goal: "Goal", saved: "Shot saved", missed: "Shot missed" }[a];
      var zone = null;
      openSheet('<h2>' + title + ' · ' + esc(nm) + '<button data-close>&times;</button></h2>' +
        '<p class="hint">' + (a === "saved" ? esc(nm) + ' shot, on target and stopped by the opponent keeper, ' + esc(sideName(side === "A" ? "B" : "A")) + ' (' + esc(keeperLabel(side === "A" ? "B" : "A")) + '), who is credited with the save. ' : a === "missed" ? esc(nm) + ' shot, off target (wide, over, post) or blocked by a defender. It does not count as a save. ' : '') + 'Tap where the shot came from if you saw it, then the ' + esc(nm) + ' shooter.</p>' +
        courtHTML() +
        (a === "missed" ? '<div class="opts"><button class="opt on" data-r="missed">Off target</button><button class="opt" data-r="blocked">Blocked</button></div>' : '') +
        playerGrid(side));
      var res = a;
      Array.prototype.forEach.call($sheet.querySelectorAll("[data-z]"), function (b) {
        b.onclick = function () { var on = zone === b.getAttribute("data-z"); zone = on ? null : b.getAttribute("data-z"); Array.prototype.forEach.call($sheet.querySelectorAll("[data-z]"), function (x) { x.classList.toggle("on", x.getAttribute("data-z") === zone); }); };
      });
      Array.prototype.forEach.call($sheet.querySelectorAll("[data-r]"), function (b) {
        b.onclick = function () { res = b.getAttribute("data-r"); Array.prototype.forEach.call($sheet.querySelectorAll("[data-r]"), function (x) { x.classList.toggle("on", x === b); }); };
      });
      bindGrid(function (n) {
        closeSheet();
        add({ type: "shot", team: side, n: n, r: res, z: zone || undefined });
        toast((res === "goal" ? "Goal " : res === "saved" ? "Saved " : res === "blocked" ? "Blocked " : "Missed ") + (n == null ? "unknown" : "#" + n) + (zone ? " · " + zl(zone) : "") + (res === "goal" ? " · " + scoreTxt() : ""));
      });
    } else if (a === "7m") {
      // 7 metre throw in one place (Wei, Dec 24): result, then the thrower. Saved goes to the keeper in goal.
      var r7 = "goal";
      openSheet('<h2>7 metre throw · ' + esc(nm) + '<button data-close>&times;</button></h2>' +
        '<p class="hint">Tap the result, then the ' + esc(nm) + ' thrower. Saved is credited to the ' + esc(sideName(side === "A" ? "B" : "A")) + ' keeper (' + esc(keeperLabel(side === "A" ? "B" : "A")) + ').</p>' +
        '<div class="opts o3"><button class="opt on" data-r="goal">Goal</button><button class="opt" data-r="saved">Saved</button><button class="opt" data-r="missed">Missed</button></div>' +
        playerGrid(side));
      Array.prototype.forEach.call($sheet.querySelectorAll("[data-r]"), function (b) {
        b.onclick = function () { r7 = b.getAttribute("data-r"); Array.prototype.forEach.call($sheet.querySelectorAll("[data-r]"), function (x) { x.classList.toggle("on", x === b); }); };
      });
      bindGrid(function (n) {
        closeSheet(); add({ type: "shot", team: side, n: n, r: r7, z: "7M" });
        toast("7 metre " + ({ goal: "goal", saved: "saved", missed: "missed" }[r7]) + " " + (n == null ? "unknown" : "#" + n) + (r7 === "goal" ? " · " + scoreTxt() : ""));
      });
    } else if (a === "2min" || a === "yellow" || a === "red" || a === "blue") {
      var k = a;
      openSheet('<h2>' + L.PUNS[a] + ' · ' + esc(nm) + '<button data-close>&times;</button></h2>' +
        (a === "blue" ? '<p class="hint">Blue card: shown after a red card when a written report follows. Enter the red card first.</p>' : '') +
        playerGrid(side, { officials: true }));
      bindGrid(function (n) { closeSheet(); add({ type: "pun", team: side, n: n, k: k }); var u = n == null || /^[A-D]$/.test(n) ? null : sanctions(side)[n];
        toast(L.PUNS[k] + " · " + (n == null ? "unknown" : (/^[A-D]$/.test(n) ? "Official " + n : "#" + n)) + (k === "2min" && u && u["2min"] === 3 && !u.red ? ". Third suspension: enter the red card." : k === "red" ? ". Team plays short for 2 minutes." : "")); });
    } else if (a === "timeout") {
      openSheet('<h2>Team timeout · ' + esc(nm) + '<button data-close>&times;</button></h2><p class="muted">The clock stops. Tap Start clock on the whistle when play restarts.</p><button class="btn pri full" id="ok">Timeout ' + esc(nm) + '</button>');
      document.getElementById("ok").onclick = function () { closeSheet(); add({ type: "timeout", team: side }); };
    } else if (a === "turnover") {
      openSheet('<h2>Turnover · ' + esc(nm) + '<button data-close>&times;</button></h2><p class="hint">' + esc(nm) + ' lose the ball without a shot: bad pass, catching error, steps, double dribble, offensive foul (charging), entering the goal area, passive play. Tap the player who lost it, or Unknown.</p>' + playerGrid(side));
      bindGrid(function (n) { closeSheet(); add({ type: "turnover", team: side, n: n }); toast("Turnover " + (n == null ? "unknown" : "#" + n)); });
    } else if (a === "gk") {
      openSheet('<h2>Goalkeeper in goal · ' + esc(nm) + '<button data-close>&times;</button></h2><p class="hint">Set it before throw off and after every change, so saves go to the right keeper.</p>' + playerGrid(side, { gkFirst: true }));
      bindGrid(function (n) { closeSheet(); add({ type: "gk", team: side, n: n }); toast("In goal: " + (n == null ? "unknown" : "#" + n)); });
    }
  }

  /* ---------- log ---------- */
  function describe(e) {
    var who = e.n == null ? "unknown" : (/^[A-D]$/.test(String(e.n)) ? "Official " + e.n : "#" + e.n);
    if (e.type === "shot") return ({ goal: "Goal", saved: "Saved", missed: "Missed", blocked: "Blocked" }[e.r]) + " " + who + (e.z ? " · " + zl(e.z) : "");
    if (e.type === "pun") return L.PUNS[e.k] + " " + who;
    if (e.type === "timeout") return "Timeout";
    if (e.type === "turnover") return "Turnover " + who;
    if (e.type === "gk") return "In goal " + who;
    if (e.type === "phase") return { h1: "Throw off", ht: "Half time", h2: "Second half starts", end: "Full time" }[e.p];
    var ad = cmode() === "down" ? -e.d : e.d;
    if (e.type === "clock") return e.a === "adjust" ? "Clock " + (ad > 0 ? "+" : "") + ad + " s" : e.a === "stop" ? "Clock stopped" : "Clock started";
    if (e.type === "sign") return "Game sheet signed: " + (L.SIGN_ROLES[e.role] || e.role) + " " + (e.name || "");
    if (e.type === "note") return "Remark: " + e.text;
    return e.type;
  }
  // Last entry with a one tap Undo, so a wrong tap is fixed without scrolling the log.
  function paintLast() {
    var bar = document.getElementById("lastbar"); if (!bar || !G) return;
    var list = L.active(G.events).filter(function (e) { return e.type !== "clock" && e.type !== "sign" && e.type !== "note"; });
    var e = list[list.length - 1];
    if (e && !canCorrect()) { bar.innerHTML = ''; bar.style.display = "none"; return; }
    if (!e) { bar.innerHTML = ''; bar.style.display = "none"; return; }
    bar.style.display = "";
    bar.innerHTML = '<span class="lt">Last</span><span class="lw">' + shownAt(e) + ' · ' + (e.team ? '<i style="background:' + colorOf(e.team) + '"></i>' + esc(sideName(e.team)) + ' · ' : '') + esc(describe(e)) + '</span><button class="lu" id="undo">Undo</button>';
    document.getElementById("undo").onclick = function () { add({ type: "void", ref: e.id, t: e.t }); toast("Undone: " + describe(e)); };
  }
  var logMode = ""; // "" = last 40 entries, "all", or "miss" = without a jersey number
  var EDITS = { shot: 1, pun: 1, turnover: 1, gk: 1 };
  function noNumber(e) { return e.n == null && (e.type === "shot" || e.type === "pun" || e.type === "turnover"); }
  // Correct one entry in place (Wei, Dec 29): same time, same place in the order.
  function editSheet(id) {
    var e = L.active(G.events).filter(function (x) { return x.id === id; })[0]; if (!e) return;
    var v = { n: e.n == null ? null : e.n, r: e.r, z: e.z || null, k: e.k };
    function opts(name, list) { return '<div class="opts o4">' + list.map(function (x) { return '<button class="opt" data-' + name + '="' + x[0] + '">' + x[1] + '</button>'; }).join("") + '</div>'; }
    openSheet('<h2>Edit entry · ' + shownAt(e) + '<button data-close>&times;</button></h2><p class="hint"><b>' + esc(sideName(e.team)) + '</b> · ' + esc(describe(e)) + '. Change what is missing or wrong, then Save. The time stays the same.</p>' +
      (e.type === "shot" ? opts("r", [["goal", "Goal"], ["saved", "Saved"], ["missed", "Off target"], ["blocked", "Blocked"]]) + courtHTML() : e.type === "pun" ? opts("k", [["yellow", "Yellow"], ["2min", "2 min"], ["red", "Red"], ["blue", "Blue"]]) : '') +
      playerGrid(e.team, { officials: e.type === "pun", gkFirst: e.type === "gk" }) + '<div class="esave"><span id="esel"></span><button class="btn grn" id="esok">Save</button></div>');
    function paint() {
      ["r", "z", "k"].forEach(function (f) { Array.prototype.forEach.call($sheet.querySelectorAll("[data-" + f + "]"), function (b) { b.classList.toggle("on", b.getAttribute("data-" + f) === v[f]); }); });
      Array.prototype.forEach.call($sheet.querySelectorAll("[data-n]"), function (b) { b.classList.toggle("on", b.getAttribute("data-n") === (v.n == null ? "" : String(v.n))); });
      document.getElementById("esel").textContent = v.n == null ? "Player unknown" : /^[A-D]$/.test(String(v.n)) ? "Official " + v.n : "Player #" + v.n;
    }
    ["r", "z", "k"].forEach(function (f) { Array.prototype.forEach.call($sheet.querySelectorAll("[data-" + f + "]"), function (b) { b.onclick = function () { var x = b.getAttribute("data-" + f); v[f] = f === "z" && v.z === x ? null : x; paint(); }; }); });
    bindGrid(function (n) { v.n = n; paint(); });
    paint();
    document.getElementById("esok").onclick = function () {
      var f = {}; if (v.n !== (e.n == null ? null : e.n)) f.n = v.n;
      if (e.type === "shot") { if (v.r !== e.r) f.r = v.r; if (v.z !== (e.z || null)) f.z = v.z; }
      if (e.type === "pun" && v.k !== e.k) f.k = v.k;
      closeSheet(); if (!Object.keys(f).length) return;
      add({ type: "edit", ref: e.id, f: f, t: e.t }); toast("Entry updated" + ("r" in f || e.r === "goal" ? " · " + scoreTxt() : ""));
    };
  }
  function paintLog() {
    paintLast();
    var el = document.getElementById("log"); if (!el || !G) return;
    var pend = {}; G.pending.forEach(function (e) { pend[e.id] = 1; });
    var every = L.active(G.events).slice().reverse(), miss = every.filter(noNumber), list = logMode === "miss" ? miss : every, max = logMode ? 1e9 : 40;
    el.innerHTML = '<h3><span>Log · ' + every.length + ' entries</span><span class="lb">' + (miss.length || logMode === "miss" ? '<button class="btn ghost' + (logMode === "miss" ? " on" : "") + '" id="lmiss">No number · ' + miss.length + '</button>' : '') + '<button class="btn ghost" id="exp">Export CSV</button></span></h3>' +
      (logMode === "miss" ? '<p class="hint" style="margin:0 4px 8px">' + (miss.length ? 'Entries without a jersey number. Tap Edit to add it; time and order stay the same.' : 'Every entry has a jersey number.') + '</p>' : '') +
      list.slice(0, max).map(function (e) {
        var side = e.team ? '<i class="tb" style="background:' + colorOf(e.team) + '"></i><b>' + esc(sideName(e.team)) + '</b> ' : '<i class="tb"></i>';
        return '<div class="ev' + (pend[e.id] ? " pend" : "") + (e.type === "clock" ? " clk-ev" : "") + '"><span class="t">' + shownAt(e) + '</span><span class="d">' + side + esc(describe(e)) + (e.edited ? ' <small>edited</small>' : '') + '</span>' +
          (G.taken || (!canCorrect() && e.type !== "sign" && e.type !== "note") ? '' : (EDITS[e.type] ? '<button class="e" data-edit="' + e.id + '">Edit</button>' : '') + '<button class="x" data-del="' + e.id + '">Delete</button>') + '</div>';
      }).join("") + (list.length > max ? '<div class="ev"><button class="btn ghost full" id="lall">Show all ' + list.length + ' entries</button></div>' : '');
    var lm = document.getElementById("lmiss"); if (lm) lm.onclick = function () { logMode = logMode === "miss" ? "" : "miss"; paintLog(); };
    var la = document.getElementById("lall"); if (la) la.onclick = function () { logMode = "all"; paintLog(); };
    Array.prototype.forEach.call(el.querySelectorAll("[data-edit]"), function (b) { b.onclick = function () { editSheet(b.getAttribute("data-edit")); }; });
    Array.prototype.forEach.call(el.querySelectorAll("[data-del]"), function (b) {
      b.onclick = function () {
        var id = b.getAttribute("data-del"), e = L.active(G.events).filter(function (x) { return x.id === id; })[0]; if (!e) return;
        openSheet('<h2>Delete this entry?<button data-close>&times;</button></h2><p>' + shownAt(e) + ' · ' + (e.team ? esc(sideName(e.team)) + ' · ' : '') + esc(describe(e)) + '</p><p class="muted">Use this for an entry that did not happen. To change the player, the place or the result, use Edit: the time is kept.</p><button class="btn red full" id="ok">Delete</button>');
        document.getElementById("ok").onclick = function () { closeSheet(); add({ type: "void", ref: id, t: e.t }); toast("Deleted"); };
      };
    });
    var ex = document.getElementById("exp"); if (ex) ex.onclick = exportCSV;
  }

  /* ---------- game sheet and signatures (Dec 23, 2026) ---------- */
  // Corrections at the table stay open 5 minutes after Full time; organizers can always correct.
  function closesAt() { var end = G && L.endEvent(G.events); return end ? end.w + L.CORRECTION_MS : null; }
  function canCorrect() { var c = closesAt(); return !c || (S && S.role === "admin") || Date.now() <= c; }
  function sheetModel() { var ctx = window.GameSheetView.context(D, G.no, G.meta); return { m: L.sheet(G.meta, G.events, ctx.roster, Date.now()), ctx: ctx }; }
  function paintCountdown() {
    var el = document.getElementById("ftcd"); if (!el) return;
    var c = closesAt(); if (!c) { el.textContent = ""; return; }
    var left = c - Date.now();
    if (S && S.role === "admin" && left <= 0) el.textContent = "Correction window over; you can still correct as an organizer.";
    else if (left > 0) el.textContent = "Corrections close in " + L.fmt(left / 1000) + ".";
    else if (el.getAttribute("data-closed") !== "1") { el.setAttribute("data-closed", "1"); el.textContent = "Corrections closed. Ask the tournament desk for any change."; renderGame(); }
  }
  function paintFullTime() {
    var el = document.getElementById("ftcard"); if (!el) return;
    var m = sheetModel().m;
    var st = { to_sign: "waiting for signatures", resign: "changed after signing, sign again", signed: "signed" }[m.status] || "";
    var need = L.SIGN_REQUIRED.filter(function (r) { return !(m.signs[r] && m.signs[r].valid); }).length;
    el.innerHTML = '<b>Full time ' + m.score.A + ' : ' + m.score.B + '.</b> ' + (G.meta.practice ? 'Practice game, nothing goes to the site.' : 'The score goes to the site, the standings and the master file within a few minutes.') +
      '<p class="muted" style="margin:8px 0 0"><span id="ftcd"></span> Game sheet ' + esc(st) + (need ? ' (' + need + ' of 4 required signatures missing)' : '') + '.</p>' +
      '<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn pri" id="gsopen">Game sheet and signatures</button><button class="btn ghost" id="exp2">Export CSV</button><a class="btn ghost" href="live.html?game=' + encodeURIComponent(G.no) + '&preview=stats" target="_blank">Match center</a></div>';
    document.getElementById("gsopen").onclick = openGameSheet;
    document.getElementById("exp2").onclick = exportCSV;
    var c = closesAt(); if (c && Date.now() > c) document.getElementById("ftcd").setAttribute("data-closed", "1");
    paintCountdown();
  }
  var $gs = null;
  function openGameSheet() {
    if (!$gs) { $gs = document.createElement("div"); $gs.className = "gs gs-over"; document.body.appendChild($gs); }
    $gs.style.display = "block"; document.body.style.overflow = "hidden";
    paintGameSheet();
  }
  function closeGameSheet() { if ($gs) $gs.style.display = "none"; document.body.style.overflow = ""; if (G) renderGame(); }
  function gsCdText() {
    var c = closesAt(); if (!c) return "";
    var left = c - Date.now();
    if (left > 0) return "Corrections: tap Back to scoring (" + L.fmt(left / 1000) + " left).";
    if (S && S.role === "admin") return "Corrections: tap Back to scoring.";
    return "Corrections are closed; signatures and remarks stay open.";
  }
  function paintGsCountdown() { var el = document.getElementById("gscd"); if (el) el.textContent = gsCdText(); }
  function paintGameSheet() {
    if (!$gs || $gs.style.display === "none" || !G) return;
    var x = sheetModel(), m = x.m;
    var top = '<div class="gs-bar"><span class="t">Game sheet · Game ' + esc(G.no) + '</span><button class="btn-link" id="gsback">Back to scoring</button></div><div class="stripe"></div>';
    var help = '<div class="notice' + (m.status === "signed" ? ' ok' : m.status === "resign" ? ' bad' : '') + '">' + (m.status === "signed" ? '<b>Signed.</b> The sheet is complete. A correction made now asks for new signatures.' :
      m.status === "resign" ? '<b>The score or a punishment changed after signing.</b> The people marked Sign again check the sheet and sign again.' :
      '<b>Check the sheet with the referees, then each person taps Sign.</b> Both referees and both team officials A are required; the timekeeper, the scorekeeper and the USATH technical delegate sign if present.') +
      ' <span id="gscd">' + gsCdText() + '</span></div>';
    var acts = '<div class="btns noprint" style="margin:0 0 12px"><button class="btn other" id="gsnote">Add remark</button><button class="btn secondary" id="gsprint">Print</button></div>';
    $gs.innerHTML = top + '<div class="wrap">' + help + acts + window.GameSheetView.html(m, x.ctx, { mode: "sign" }) + '</div>';
    window.GameSheetView.fit($gs);
    document.getElementById("gsback").onclick = closeGameSheet;
    document.getElementById("gsprint").onclick = function () { window.print(); };
    document.getElementById("gsnote").onclick = noteSheet;
    Array.prototype.forEach.call($gs.querySelectorAll("[data-sign]"), function (b) { b.onclick = function () { signPad(b.getAttribute("data-sign"), x.ctx); }; });
    Array.prototype.forEach.call($gs.querySelectorAll("[data-unsign]"), function (b) {
      b.onclick = function () {
        var s = m.signs[b.getAttribute("data-unsign")]; if (!s) return;
        var p = padBox('<h2>Remove this signature?</h2><p>' + esc(s.name) + '. The removal stays in the log.</p><div class="btns"><button class="btn neg" id="uok">Remove signature</button><button class="btn-link" id="ux">Cancel</button></div>');
        p.querySelector("#ux").onclick = function () { p.remove(); };
        p.querySelector("#uok").onclick = function () { add({ type: "void", ref: s.id, t: Math.round(clk().now) }); p.remove(); paintGameSheet(); };
      };
    });
  }
  function padBox(inner) {
    var p = document.createElement("div"); p.className = "pad"; p.innerHTML = '<div class="box">' + inner + '</div>'; $gs.appendChild(p); return p;
  }
  function noteSheet() {
    var p = padBox('<h2>Remark</h2><label for="nt">Written on the game sheet, for example an injury, a protest or a correction agreed with the referees</label><textarea id="nt" rows="3" maxlength="400"></textarea>' +
      '<div class="btns" style="margin-top:12px"><button class="btn pos" id="ntok">Save remark</button><button class="btn-link" id="ntx">Cancel</button></div>');
    p.querySelector("#ntx").onclick = function () { p.remove(); };
    p.querySelector("#ntok").onclick = function () { var v = p.querySelector("#nt").value.trim(); if (!v) return; add({ type: "note", text: v, t: Math.round(clk().now) }); p.remove(); paintGameSheet(); };
  }
  function signPad(role, ctx) {
    var names = { R1: ctx.refs[0], R2: ctx.refs[1], OA: ctx.officials.A.A, OB: ctx.officials.B.A, TK: ctx.table[0], SK: ctx.table[1], TD: ctx.td };
    var title = { R1: "Referee", R2: "Referee", OA: "Off.A " + ctx.nameA, OB: "Off.A " + ctx.nameB, TK: "Timekeeper", SK: "Scorekeeper", TD: "USATH Technical Delegate/Official" }[role];
    var p = padBox('<h2>' + esc(title) + '</h2><label for="sn">Name</label><input id="sn" value="' + esc(names[role] || "") + '" maxlength="60" autocomplete="off">' +
      '<label>Sign with a finger</label><canvas id="sc" width="560" height="180"></canvas>' +
      '<div class="btns"><button class="btn pos" id="sok" disabled>Save signature</button><button class="btn neg" id="sclr">Clear</button><button class="btn-link" id="sx">Cancel</button></div>');
    var cv = p.querySelector("#sc"), cx = cv.getContext("2d"), drawn = false, down = false, last = null;
    cx.lineWidth = 3; cx.lineCap = "round"; cx.lineJoin = "round"; cx.strokeStyle = "#121926";
    function pt(ev) { var r = cv.getBoundingClientRect(); return { x: (ev.clientX - r.left) * cv.width / r.width, y: (ev.clientY - r.top) * cv.height / r.height }; }
    cv.addEventListener("pointerdown", function (ev) { down = true; last = pt(ev); try { cv.setPointerCapture(ev.pointerId); } catch (e) {} ev.preventDefault(); });
    cv.addEventListener("pointermove", function (ev) { if (!down) return; var q = pt(ev); cx.beginPath(); cx.moveTo(last.x, last.y); cx.lineTo(q.x, q.y); cx.stroke(); last = q; if (!drawn) { drawn = true; p.querySelector("#sok").disabled = false; } });
    cv.addEventListener("pointerup", function () { down = false; });
    p.querySelector("#sclr").onclick = function () { cx.clearRect(0, 0, cv.width, cv.height); drawn = false; p.querySelector("#sok").disabled = true; };
    p.querySelector("#sx").onclick = function () { p.remove(); };
    p.querySelector("#sok").onclick = function () {
      var nm = p.querySelector("#sn").value.trim(); if (!nm) { toast("Enter the name."); return; }
      add({ type: "sign", role: role, name: nm, sig: cv.toDataURL("image/png"), t: Math.round(clk().now) });
      p.remove(); paintGameSheet(); toast("Signature saved");
    };
  }

  function exportCSV() {
    var st = L.stats(G.meta, G.events, rosterPair());
    var rows = [["Game", "Team", "No", "Player", "Goals", "Shots", "7m goals", "7m shots", "Turnovers", "Yellow", "2 min", "Red", "Blue"]];
    ["A", "B"].forEach(function (s) {
      var pun = {}; st.puns.forEach(function (p) { if (p.e.team !== s) return; var k = String(p.e.n); pun[k] = pun[k] || { yellow: 0, "2min": 0, red: 0, blue: 0 }; pun[k][p.e.k]++; });
      var nos = {}; Object.keys(st.players[s]).forEach(function (k) { nos[k] = 1; }); Object.keys(pun).forEach(function (k) { nos[k === "null" ? "?" : k] = 1; }); Object.keys(st.tos[s]).forEach(function (k) { nos[k] = 1; });
      Object.keys(nos).forEach(function (k) {
        var p = st.players[s][k] || { n: k === "?" ? null : k, name: k === "?" ? "Unknown player" : (/^[A-D]$/.test(k) ? "Official " + k : "#" + k), g: 0, a: 0, m7g: 0, m7: 0 };
        var u = pun[k === "?" ? "null" : k] || { yellow: 0, "2min": 0, red: 0, blue: 0 };
        var named = sideRoster(s).filter(function (r) { return String(r.n) === k; })[0];
        rows.push([G.no, sideName(s), k === "?" ? "" : k, named ? named.name : p.name, p.g, p.a, p.m7g, p.m7, st.tos[s][k] || 0, u.yellow, u["2min"], u.red, u.blue]);
      });
    });
    rows.push([]); rows.push(["Final score", sideName("A") + " " + st.score.A, sideName("B") + " " + st.score.B]);
    var csv = rows.map(function (r) { return r.map(function (v) { v = String(v == null ? "" : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(","); }).join("\n");
    var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "CalCup_2027_Game_" + G.no + "_stats.csv"; document.body.appendChild(a); a.click(); a.remove();
  }

  /* keep the screen on while scoring */
  var lock = null;
  function keepAwake() { try { if (navigator.wakeLock && !lock) navigator.wakeLock.request("screen").then(function (l) { lock = l; l.addEventListener("release", function () { lock = null; }); }).catch(function () {}); } catch (e) {} }
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible" && G) { keepAwake(); sync(); } });

  if (S && S.token) renderPick(); else renderLogin();
})();
