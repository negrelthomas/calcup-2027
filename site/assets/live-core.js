/* CalCup live scoring: shared logic for the scorer app (score.html), the match center (live.html)
   and the live function (netlify/functions/live.mjs). Plain JS, works in the browser (window.LiveCore)
   and in Node (module.exports). No data lives here.

   Event log, one entry per tap. Fields:
     id    unique id made on the scoring device (lets an offline device resend safely)
     seq   order of arrival on the server
     type  phase | clock | shot | pun | timeout | turnover | gk | void
     t     game time in seconds when the event happened (0 to 2 x half length)
     w     wall time in ms, corrected to server time
     team  "A" or "B" (A = first team of the game in the schedule)
     n     jersey number, or null when unknown; for officials "A" to "D"
     r     shot result: goal | saved | missed | blocked
     z     shot zone (see ZONES)
     k     punishment: yellow | 2min | red | blue
     p     phase: h1 | ht | h2 | end
     a     clock action: start | stop | adjust ; d = seconds to add (adjust)
     ref   id of the event a void cancels, or an edit changes
     edit  correction of one entry (Wei, Dec 29): ref, and f = the new values of n, r, z or k. The entry keeps
           its time and its place in the order; the original stays in the log.
     sign  game sheet signature (Dec 23, 2026): role R1 R2 (referees), OA OB (team official A of team A
           and of team B), TK SK (timekeeper, scorekeeper); name; sig = PNG data URL of the signature
     note  remark on the game sheet: text
*/
(function (root) {
  var ZONES = [
    { id: "LW", label: "Left wing" }, { id: "LB", label: "Left back" }, { id: "CB", label: "Centre back" },
    { id: "RB", label: "Right back" }, { id: "RW", label: "Right wing" }, { id: "PV", label: "Pivot" },
    { id: "FB", label: "Fast break" }, { id: "7M", label: "7 metre" },
    { id: "EN", label: "Empty net" }
  ];
  // BT (breakthrough) is no longer offered at the table (Dec 20) but stays readable for older entries.
  var ZONE_LABEL = { BT: "Breakthrough" }; ZONES.forEach(function (z) { ZONE_LABEL[z.id] = z.label; });
  var TYPES = { phase: 1, clock: 1, shot: 1, pun: 1, timeout: 1, turnover: 1, gk: 1, void: 1, edit: 1, sign: 1, note: 1 };
  var SIGN_ROLES = { R1: "Referee", R2: "Referee", OA: "Team official A", OB: "Team official A", TK: "Timekeeper", SK: "Scorekeeper", TD: "USATH Technical Delegate/Official" };
  var SIGN_REQUIRED = ["R1", "R2", "OA", "OB"];
  var CORRECTION_MS = 5 * 60 * 1000; // corrections at the table close 5 minutes after Full time (Thomas, Dec 23)
  // Real games open for scoring at this time (Thomas, Dec 24): until then only practice games P1 to P3 take
  // entries. The Netlify variable LIVE_OPEN (a date, or "now") overrides it on the server.
  var REAL_OPEN = "2027-01-29T12:00:00-08:00";
  var RESULTS = { goal: 1, saved: 1, missed: 1, blocked: 1 };
  var PUNS = { yellow: "Yellow card", "2min": "2 minute suspension", red: "Red card", blue: "Blue card" };
  var PHASES = { h1: 1, ht: 1, h2: 1, end: 1 };

  function other(team) { return team === "A" ? "B" : "A"; }

  /* Voids and edits applied: what is left is the game as it should be read. A void can also cancel an edit. */
  var EDITABLE = { shot: ["n", "r", "z"], pun: ["n", "k"], turnover: ["n"], gk: ["n"] };
  function resolve(events) {
    var gone = {}, ed = {};
    (events || []).forEach(function (e) { if (e.type === "void" && e.ref) gone[e.ref] = 1; });
    (events || []).filter(function (e) { return e.type === "edit" && e.ref && !gone[e.id]; })
      .sort(function (a, b) { return ((a.seq || 0) - (b.seq || 0)) || (a.w - b.w); })
      .forEach(function (e) { ed[e.ref] = Object.assign(ed[e.ref] || {}, e.f); });
    return (events || []).filter(function (e) { return e.type !== "void" && e.type !== "edit" && !gone[e.id]; }).map(function (e) {
      var f = ed[e.id], keys = EDITABLE[e.type]; if (!f || !keys) return e;
      var c = Object.assign({}, e); c.edited = true;
      keys.forEach(function (k) { if (k in f && !(k === "n" && e.type !== "pun" && typeof f.n === "string")) { if (k === "z" && !f.z) delete c.z; else c[k] = f[k]; } });
      return c;
    });
  }
  /* Active events in game order: voids and edits applied, sorted by game time then arrival. */
  function active(events) {
    return resolve(events).sort(function (a, b) { return (a.t - b.t) || ((a.seq || 0) - (b.seq || 0)); });
  }
  /* Same, in arrival order (the clock is rebuilt in the order the taps happened). */
  function activeBySeq(events) {
    return resolve(events).sort(function (a, b) { return ((a.seq || 0) - (b.seq || 0)) || (a.w - b.w); });
  }

  /* Clock and phase. halfLen in minutes. Returns {phase, elapsed (s), running, runStart, halfEnd} */
  function clock(meta, events, now) {
    var H = (meta && meta.halfLen ? meta.halfLen : 30) * 60;
    var s = { phase: "pre", elapsed: 0, running: false, runStart: 0, halfEnd: H };
    function stop(w) { if (s.running) { s.elapsed = Math.min(s.halfEnd, s.elapsed + Math.max(0, (w - s.runStart) / 1000)); s.running = false; } }
    activeBySeq(events).forEach(function (e) {
      if (e.type === "phase") {
        if (e.p === "h1") { s.phase = "h1"; s.elapsed = 0; s.running = true; s.runStart = e.w; s.halfEnd = H; }
        else if (e.p === "ht") { s.phase = "ht"; s.elapsed = H; s.running = false; s.halfEnd = H; }
        else if (e.p === "h2") { s.phase = "h2"; s.elapsed = H; s.running = true; s.runStart = e.w; s.halfEnd = 2 * H; }
        else if (e.p === "end") { s.phase = "end"; s.elapsed = 2 * H; s.running = false; s.halfEnd = 2 * H; }
      } else if (e.type === "clock" && (s.phase === "h1" || s.phase === "h2")) {
        if (e.a === "stop") stop(e.w);
        else if (e.a === "start" && !s.running) { s.running = true; s.runStart = e.w; }
        else if (e.a === "adjust") {
          var lo = s.phase === "h2" ? H : 0;
          if (s.running) { stop(e.w); s.elapsed = Math.max(lo, Math.min(s.halfEnd, s.elapsed + (e.d || 0))); s.running = true; s.runStart = e.w; }
          else s.elapsed = Math.max(lo, Math.min(s.halfEnd, s.elapsed + (e.d || 0)));
        }
      } else if (e.type === "timeout") stop(e.w);
    });
    if (s.running && now != null) {
      var cur = s.elapsed + Math.max(0, (now - s.runStart) / 1000);
      s.now = Math.min(s.halfEnd, cur);
    } else s.now = s.elapsed;
    return s;
  }

  function fmt(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
  }
  function minuteLabel(sec) { return Math.floor((sec || 0) / 60) + 1 + "'"; }

  function score(events, upToT) {
    var sc = { A: 0, B: 0 };
    active(events).forEach(function (e) { if (e.type === "shot" && e.r === "goal" && (upToT == null || e.t <= upToT)) sc[e.team]++; });
    return sc;
  }

  /* Goalkeeper in goal for each team at each moment (last gk event before the shot). */
  function keeperAt(list, team, t, seq) {
    var k = null;
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (e.type !== "gk" || e.team !== team) continue;
      if (e.t < t || (e.t === t && (e.seq || 0) <= (seq || 0))) k = e.n; else break;
    }
    return k;
  }

  /* Everything the match center shows. roster: {A:[{n,name,pos}], B:[...]} */
  function stats(meta, events, roster) {
    var H = (meta && meta.halfLen ? meta.halfLen : 30) * 60;
    var list = active(events);
    var names = { A: {}, B: {} };
    ["A", "B"].forEach(function (s) { ((roster && roster[s]) || []).forEach(function (p) { names[s][p.n] = p.name; }); });
    function nm(team, n) { if (n == null || n === "") return "Unknown player"; return names[team][n] || ("#" + n); }

    var out = { score: { A: 0, B: 0 }, half: { A: [0, 0], B: [0, 0] }, players: { A: {}, B: {} }, keepers: { A: {}, B: {} },
      team: { A: tz(), B: tz() }, zones: { A: {}, B: {} }, puns: [], timeouts: { A: 0, B: 0 }, tos: { A: {}, B: {} }, timeline: [], prog: [], periods: [], lastGoals: [],
      runs: { best: null }, H: H };
    function tz() { return { goals: 0, shots: 0, saves: 0, faced: 0, m7g: 0, m7: 0, y: 0, s2: 0, r: 0, b: 0, to: 0, noShooter: 0, noZone: 0, kz: {} }; }

    var run = { team: null, len: 0, from: 0, to: 0 };
    list.forEach(function (e) {
      if (e.type === "shot") {
        var T = out.team[e.team], D = out.team[other(e.team)];
        var key = e.n == null ? "?" : String(e.n);
        var P = out.players[e.team][key] || (out.players[e.team][key] = { n: e.n, name: nm(e.team, e.n), g: 0, a: 0, m7g: 0, m7: 0 });
        var onTarget = e.r === "goal" || e.r === "saved";
        P.a++; T.shots++;
        if (e.n == null) T.noShooter++;
        if (!e.z) T.noZone++;
        if (e.z === "7M") { P.m7++; T.m7++; }
        var Z = out.zones[e.team][e.z || "?"] || (out.zones[e.team][e.z || "?"] = { g: 0, a: 0 });
        Z.a++;
        var gk = keeperAt(list, other(e.team), e.t, e.seq);
        if (onTarget && e.z !== "EN") {
          D.faced++;
          var gkey = gk == null ? "?" : String(gk);
          var K = out.keepers[other(e.team)][gkey] || (out.keepers[other(e.team)][gkey] = { n: gk, name: gk == null ? "Keeper not set" : nm(other(e.team), gk), saves: 0, faced: 0, m7s: 0, m7: 0 });
          K.faced++; if (e.z === "7M") K.m7++;
          K.z = K.z || {}; var kz = K.z[e.z || "?"] || (K.z[e.z || "?"] = { s: 0, f: 0 }); kz.f++;
          var dz = D.kz[e.z || "?"] || (D.kz[e.z || "?"] = { s: 0, f: 0 }); dz.f++;
          if (e.r === "saved") { K.saves++; D.saves++; kz.s++; dz.s++; if (e.z === "7M") K.m7s++; }
        }
        if (e.r === "goal") {
          out.score[e.team]++; T.goals++; P.g++; Z.g++;
          if (e.z === "7M") { P.m7g++; T.m7g++; }
          out.half[e.team][e.t >= H ? 1 : 0]++;
          out.prog.push({ t: e.t, A: out.score.A, B: out.score.B, team: e.team });
          if (run.team === e.team) { run.len++; run.to = e.t; } else { run = { team: e.team, len: 1, from: e.t, to: e.t }; }
          if (!out.runs.best || run.len > out.runs.best.len) out.runs.best = { team: run.team, len: run.len, from: run.from, to: run.to };
        }
        out.timeline.push({ e: e, kind: e.r === "goal" ? (e.z === "7M" ? "7m goal" : "Goal") : e.r === "saved" ? (e.z === "7M" ? "7m saved" : "Shot saved") : e.r === "blocked" ? "Blocked" : (e.z === "7M" ? "7m missed, off target" : "Missed, off target"),
          who: nm(e.team, e.n), keeper: e.r === "saved" ? (gk == null ? null : nm(other(e.team), gk)) : null, keeperN: e.r === "saved" ? gk : null, score: { A: out.score.A, B: out.score.B } });
      } else if (e.type === "pun") {
        var TT = out.team[e.team];
        if (e.k === "yellow") TT.y++; else if (e.k === "2min") TT.s2++; else if (e.k === "red") TT.r++; else if (e.k === "blue") TT.b++;
        var who = typeof e.n === "string" && /^[A-D]$/.test(e.n) ? ("Official " + e.n) : nm(e.team, e.n);
        out.puns.push({ e: e, who: who });
        out.timeline.push({ e: e, kind: PUNS[e.k] || "Punishment", who: who, score: { A: out.score.A, B: out.score.B } });
      } else if (e.type === "timeout") {
        out.timeouts[e.team]++;
        out.timeline.push({ e: e, kind: "Team timeout", who: "", score: { A: out.score.A, B: out.score.B } });
      } else if (e.type === "turnover") {
        out.team[e.team].to++;
        var tk = e.n == null ? "?" : String(e.n);
        out.tos[e.team][tk] = (out.tos[e.team][tk] || 0) + 1;
        out.timeline.push({ e: e, kind: "Turnover", who: nm(e.team, e.n), score: { A: out.score.A, B: out.score.B } });
      } else if (e.type === "gk") {
        out.timeline.push({ e: e, kind: "In goal", who: nm(e.team, e.n), score: { A: out.score.A, B: out.score.B } });
      } else if (e.type === "phase") {
        var lab = { h1: "Throw off", ht: "Half time", h2: "Second half", end: "Full time" }[e.p];
        out.timeline.push({ e: e, kind: lab, who: "", score: { A: out.score.A, B: out.score.B }, phase: true });
      }
    });
    // score by period: each half in blocks of 10 minutes when the half length allows, else 5
    var B = (H % 600 === 0 ? 600 : 300), n = Math.round(H / B);
    out.blockMin = B / 60;
    [0, 1].forEach(function (h) {
      for (var b = 0; b < n; b++) {
        var from = h * H + b * B, to = from + B, ga = 0, gb = 0;
        list.forEach(function (e) {
          if (e.type !== "shot" || e.r !== "goal") return;
          var last = b === n - 1; // goals entered after the buzzer of a half stay in its last block
          var inHalf = h === 0 ? e.t < H : e.t >= H;
          if (!inHalf) return;
          if (e.t >= from && (e.t < to || (last && e.t >= from))) { if (e.team === "A") ga++; else gb++; }
        });
        out.periods.push({ half: h + 1, from: from, to: to, A: ga, B: gb });
      }
    });
    out.lastGoals = out.prog.slice(-5).map(function (p) { return p.team; });
    out.timeline.reverse();
    return out;
  }

  /* Suspensions still running at game time t (2 minutes of playing time each). */
  /* Team reductions running at game time t. A 2 minute suspension, and a red or blue card (disqualification:
     the team plays short for 2 minutes, Wei Dec 24), each start one. A red entered with the third 2 minutes
     of the same player, or a blue entered with the red it follows (within 10 s), adds nothing. */
  function suspensions(events, t) {
    var list = active(events).filter(function (e) { return e.type === "pun" && (e.k === "2min" || e.k === "red" || e.k === "blue"); });
    function near(e, k) { return list.some(function (x) { return x !== e && x.k === k && x.team === e.team && x.n != null && x.n === e.n && Math.abs(x.t - e.t) <= 10; }); }
    return list.filter(function (e) {
      if (e.k === "red" && near(e, "2min")) return false;
      if (e.k === "blue" && (near(e, "red") || near(e, "2min"))) return false;
      return e.t <= t && t < e.t + 120;
    }).map(function (e) { return { team: e.team, n: e.n, left: e.t + 120 - t, kind: e.k === "2min" ? "2min" : "red" }; });
  }

  function uid() {
    var s = Date.now().toString(36) + "-";
    for (var i = 0; i < 8; i++) s += Math.floor(Math.random() * 36).toString(36);
    return s;
  }

  /* Server side check of one event as sent by a device. Returns a clean copy or null. */
  function clean(e) {
    if (!e || typeof e !== "object" || !TYPES[e.type]) return null;
    var id = String(e.id || ""); if (!/^[a-z0-9-]{6,40}$/i.test(id)) return null;
    var o = { id: id, type: e.type, t: Math.max(0, Math.min(10800, Math.round(Number(e.t) || 0))), w: Number(e.w) || 0 };
    if (e.type === "void") { if (!/^[a-z0-9-]{6,40}$/i.test(String(e.ref || ""))) return null; o.ref = String(e.ref); return o; }
    if (e.type === "edit") {
      if (!/^[a-z0-9-]{6,40}$/i.test(String(e.ref || "")) || !e.f || typeof e.f !== "object") return null;
      var f = {}, x = e.f.n;
      if ("n" in e.f) { if (x === null || x === "") f.n = null; else if (/^[A-D]$/.test(String(x))) f.n = String(x); else { x = Number(x); if (!(x >= 0 && x <= 99 && Math.floor(x) === x)) return null; f.n = x; } }
      if ("r" in e.f) { if (!RESULTS[e.f.r]) return null; f.r = e.f.r; }
      if ("z" in e.f) { if (e.f.z && !ZONE_LABEL[e.f.z]) return null; f.z = e.f.z || null; }
      if ("k" in e.f) { if (!PUNS[e.f.k]) return null; f.k = e.f.k; }
      if (!Object.keys(f).length) return null;
      o.ref = String(e.ref); o.f = f; return o;
    }
    if (e.type === "phase") { if (!PHASES[e.p]) return null; o.p = e.p; return o; }
    if (e.type === "sign") {
      if (!SIGN_ROLES[e.role]) return null; o.role = e.role;
      o.name = String(e.name == null ? "" : e.name).replace(/[<>]/g, "").trim().slice(0, 60);
      var sig = String(e.sig || "");
      if (!/^data:image\/png;base64,[A-Za-z0-9+\/=]+$/.test(sig) || sig.length > 60000) return null;
      o.sig = sig; return o;
    }
    if (e.type === "note") { var tx = String(e.text == null ? "" : e.text).replace(/[<>]/g, "").trim().slice(0, 400); if (!tx) return null; o.text = tx; return o; }
    if (e.type === "clock") {
      if (["start", "stop", "adjust"].indexOf(e.a) < 0) return null; o.a = e.a;
      if (e.a === "adjust") o.d = Math.max(-1800, Math.min(1800, Math.round(Number(e.d) || 0)));
      return o;
    }
    if (e.team !== "A" && e.team !== "B") return null; o.team = e.team;
    var n = e.n;
    if (n === null || n === undefined || n === "") o.n = null;
    else if (e.type === "pun" && /^[A-D]$/.test(String(n))) o.n = String(n);
    else { n = Number(n); if (!(n >= 0 && n <= 99 && Math.floor(n) === n)) return null; o.n = n; }
    if (e.type === "shot") { if (!RESULTS[e.r]) return null; o.r = e.r; if (e.z) { if (!ZONE_LABEL[e.z]) return null; o.z = e.z; } }
    if (e.type === "pun") { if (!PUNS[e.k]) return null; o.k = e.k; }
    return o;
  }

  /* Full time entry still standing (a voided Full time reopens the game), or null. */
  function endEvent(events) {
    var end = null;
    activeBySeq(events).forEach(function (e) { if (e.type === "phase") end = e.p === "end" ? e : null; });
    return end;
  }
  /* Entries that change what the game sheet records. A signature counts only if none of these came after it. */
  function sheetRelevant(e, byId) {
    if (e.type === "void") { var r = byId[e.ref]; return !!r && sheetRelevant(r, byId); }
    if (e.type === "edit") { // the place of a shot is not on the sheet, except a 7 metre throw
      var q = byId[e.ref], ks = Object.keys(e.f || {}); if (!q) return false;
      if (ks.length === 1 && ks[0] === "z" && e.f.z !== "7M" && q.z !== "7M") return false;
      return q.type === "shot" || q.type === "pun";
    }
    return (e.type === "shot" && e.r === "goal") || e.type === "pun" || e.type === "timeout" || e.type === "phase";
  }

  /* Everything the official game sheet shows. roster: {A:[{n,name,pos}], B:[...]}; officials: {A:{A:"name"},B:{...}} */
  function sheet(meta, events, roster, now) {
    var H = (meta && meta.halfLen ? meta.halfLen : 30) * 60;
    var list = active(events), byId = {};
    (events || []).forEach(function (e) { byId[e.id] = e; });
    var c = clock(meta, events, now), sc = score(events);
    var out = { score: sc, half: score(list.filter(function (e) { return e.t < H; })), phase: c.phase, clock: c.now, H: H,
      players: { A: {}, B: {} }, officials: { A: {}, B: {} }, timeouts: { A: [], B: [] }, goals: [], unknown: { A: 0, B: 0 }, notes: [], signs: {}, end: null };
    var names = { A: {}, B: {} };
    ["A", "B"].forEach(function (s) { ((roster && roster[s]) || []).forEach(function (p) { names[s][p.n] = p; }); });
    function P(team, n) {
      var k = String(n), m = out.players[team];
      if (!m[k]) { var r = names[team][n]; m[k] = { n: n, name: r ? r.name : "", gk: !!(r && r.gk), g: 0, m7g: 0, m7: 0, y: [], s2: [], red: null, blue: null }; }
      return m[k];
    }
    ["A", "B"].forEach(function (s) { ((roster && roster[s]) || []).forEach(function (p) { P(s, p.n); }); });
    list.forEach(function (e) {
      if (e.type === "shot") {
        if (e.n == null) { if (e.r === "goal") out.unknown[e.team]++; }
        else { var p = P(e.team, e.n); if (e.z === "7M") { p.m7++; if (e.r === "goal") p.m7g++; } if (e.r === "goal") p.g++; }
        if (e.r === "goal") { var last = out.goals[out.goals.length - 1] || { A: 0, B: 0 }; var g = { t: e.t, team: e.team, n: e.n, A: last.A, B: last.B }; g[e.team]++; out.goals.push(g); }
      } else if (e.type === "pun") {
        var tgt;
        if (typeof e.n === "string" && /^[A-D]$/.test(e.n)) { tgt = out.officials[e.team][e.n] || (out.officials[e.team][e.n] = { y: [], s2: [], red: null, blue: null }); }
        else if (e.n == null) return; else tgt = P(e.team, e.n);
        if (e.k === "yellow") tgt.y.push(e.t); else if (e.k === "2min") tgt.s2.push(e.t); else if (e.k === "red") tgt.red = e.t; else if (e.k === "blue") tgt.blue = e.t;
      } else if (e.type === "timeout") out.timeouts[e.team].push(e.t);
      else if (e.type === "note") out.notes.push({ text: e.text, w: e.w });
    });
    var lastW = 0;
    (events || []).forEach(function (e) { if (sheetRelevant(e, byId) && (e.w || 0) > lastW) lastW = e.w || 0; });
    var gone = {}; (events || []).forEach(function (e) { if (e.type === "void" && e.ref) gone[e.ref] = 1; });
    (events || []).filter(function (e) { return e.type === "sign" && !gone[e.id]; }).sort(function (a, b) { return (a.w || 0) - (b.w || 0); })
      .forEach(function (e) { out.signs[e.role] = { name: e.name, sig: e.sig, w: e.w, id: e.id, valid: (e.w || 0) >= lastW }; });
    var end = endEvent(events);
    if (end) out.end = { w: end.w, closes: end.w + CORRECTION_MS };
    out.signed = !!end && SIGN_REQUIRED.every(function (r) { return out.signs[r] && out.signs[r].valid; });
    out.status = !end ? (c.phase === "pre" ? "not_started" : "in_play") : out.signed ? "signed" : SIGN_REQUIRED.some(function (r) { return out.signs[r] && !out.signs[r].valid; }) ? "resign" : "to_sign";
    ["A", "B"].forEach(function (s) {
      out.players[s] = Object.keys(out.players[s]).map(function (k) { return out.players[s][k]; }).sort(function (a, b) { return Number(a.n) - Number(b.n); });
    });
    return out;
  }

  /* Goals per shooter and saves per goalkeeper of one game, by jersey number, for the leaderboards. Goals into
     an empty net never count against a goalkeeper, nor do shots off target or blocked. noShooter and noKeeper
     are what the table could not attribute. */
  function leaders(meta, events) {
    var s = stats(meta, events, null), out = { A: { g: {}, k: {} }, B: { g: {}, k: {} }, noShooter: { A: 0, B: 0 }, noKeeper: { A: 0, B: 0 } };
    ["A", "B"].forEach(function (t) {
      Object.keys(s.players[t]).forEach(function (n) { var p = s.players[t][n]; if (!p.g) return; if (n === "?") out.noShooter[t] = p.g; else out[t].g[n] = p.g; });
      Object.keys(s.keepers[t]).forEach(function (n) { var k = s.keepers[t][n]; if (n === "?") out.noKeeper[t] = k.faced; else out[t].k[n] = [k.saves, k.faced]; });
    });
    return out;
  }

  /* One line per game for the schedule and the live strip. */
  function summary(meta, events, now) {
    var c = clock(meta, events, now), sc = score(events);
    return { a: sc.A, b: sc.B, phase: c.phase, running: c.running, elapsed: c.elapsed, runStart: c.runStart, halfEnd: c.halfEnd };
  }

  var api = { ZONES: ZONES, ZONE_LABEL: ZONE_LABEL, PUNS: PUNS, active: active, clock: clock, fmt: fmt, minuteLabel: minuteLabel,
    score: score, stats: stats, suspensions: suspensions, leaders: leaders, uid: uid, clean: clean, summary: summary, other: other,
    sheet: sheet, endEvent: endEvent, SIGN_ROLES: SIGN_ROLES, SIGN_REQUIRED: SIGN_REQUIRED, CORRECTION_MS: CORRECTION_MS, REAL_OPEN: REAL_OPEN };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.LiveCore = api;
})(typeof window !== "undefined" ? window : this);
