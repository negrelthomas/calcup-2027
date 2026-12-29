/* CalCup 2027 — renders all views from window.CALCUP. No data lives here. */
(function () {
  /* ===== PREVIEW MODE — THE SWITCH =====
     true  = only LIVE_PAGES show content. Every other page keeps its nav + hero (structure
             stays visible) but shows a short "goes live closer to CalCup 2027" notice.
             The ref-quiz ribbon is hidden site-wide.
     false = full site back on. Nothing else to change. */
  var PREVIEW_MODE = true;
  var QUIZ_LIVE = true; // referee quiz and flashcards open while the rest of the site is in preview (practice board until the first game)
  var LIVE_PAGES = ["refquiz.html", "handball-referee-flashcards.html", "donors.html", "concession.html", "raffle.html", "physio.html", "registered.html", "toolkit.html", "vote-admin.html", "schedule.html", "standings.html", "roster.html", "roster-admin.html", "duty.html", "duty-admin.html", "refquiz-admin.html", "referees.html", "history.html", "info.html", "privacy.html"];
  // Live game stats (match center) stay hidden until Thomas opens them: no menu item, header button or links,
  // and live.html shows the preview gate. Set to true and add "live.html" back to LIVE_PAGES to publish.
  var STATS_PUBLIC = false;

  var D = window.CALCUP || {};
  var M = D.meta || {};
  if (!M.streamUrl) M.streamUrl = "https://www.youtube.com/embed/XsOU8JnEpNM"; // TEST feed — replace/remove when the real stream is set
  var teams = D.teams || [], refs = D.referees || [], vols = D.volunteers || [], games = D.games || [];
  var WIN = M.winPoints != null ? M.winPoints : 2, DRAW = M.drawPoints != null ? M.drawPoints : 1, LOSS = M.lossPoints != null ? M.lossPoints : 0;
  var DAYS = ["Thu", "Fri", "Sat", "Sun"];
  var DAY_DATE = { Thu:"2027-01-28", Fri:"2027-01-29", Sat:"2027-01-30", Sun:"2027-01-31" };
  var JCOL = { White:"#FFFFFF", Blue:"#2E6FD6", Black:"#1F1F1F", Green:"#1E8449", Gold:"#C9A227", Red:"#C0392B", Yellow:"#E4B90B", Navy:"#1F3A93", Orange:"#F47920", "Light Blue":"#7FB3E8", Maroon:"#7B1E2B", Purple:"#6C3483", Grey:"#8A949E", Pink:"#E58FB5" };

  /* Single source of truth for both the top nav and the home "Explore" grid — they can't drift. */
  /* primary:true → top nav. All items → home "Explore" directory. Watch live is a header CTA, not a nav item. */
  var SECTIONS = [
    { href:"schedule.html",   nav:"Schedule",    tile:"Schedule",     icon:"ti-clock",           primary:true },
    { href:"standings.html",  nav:"Standings",   tile:"Standings",    icon:"ti-friends",         primary:true },
    { href:"scorers.html",    nav:"Top performers", tile:"Top performers",  icon:"ti-run",             primary:true },
    { href:"teams.html",      nav:"Teams",       tile:"Teams",        icon:"ti-users",           primary:true },
    { href:"referees.html",   nav:"The Officials", tile:"The Officials",   icon:"whistle",            primary:true },
    { href:"info.html",       nav:"Info",        tile:"Visitor info", icon:"ti-map-pin",         primary:true },
    { href:"physio.html",     nav:"Physio",      tile:"Physio",       icon:"ti-stethoscope",     primary:true },
    { href:"concession.html", nav:"Concession",  tile:"Concession",   icon:"ti-bolt",            primary:true },
    { href:"history.html",    nav:"History",     tile:"History",      icon:"ti-trophy",          primary:true },
    { href:"raffle.html",     nav:"Raffle",      tile:"Raffle",       icon:"ticket",             primary:true },
    { href:"donors.html",     nav:"Donors",      tile:"Donated jerseys", icon:"ti-heart-handshake", primary:true },
    { href:"toolkit.html",    nav:"Organizer toolkit", tile:"Tournament organizer toolkit", icon:"ti-tools", primary:false },
    { href:"watch.html",      nav:"Watch live",  tile:"Watch live",   icon:"ti-player-play",     primary:false },
    { href:"sponsors.html",   nav:"Sponsors",    tile:"Sponsors",     icon:"ti-heart-handshake", primary:false },
    { href:"press.html",      nav:"Press",       tile:"Press kit",    icon:"ti-file-text",       primary:false },
    { href:"registered.html", nav:"Registered",  tile:"Registered teams", icon:"ti-users",       primary:false }
  ];
  function currentPage(){ var p=location.pathname.replace(/\/+$/,"").split("/").pop()||"index.html"; if(p.indexOf(".")<0) p+=".html"; return p; } // Netlify serves /toolkit for toolkit.html
  function renderNav(){
    var menu=document.getElementById("menu"); if(menu){
      var cur=currentPage();
      var items=[{href:"index.html",nav:"Home"}].concat(SECTIONS.filter(function(s){return s.primary;}));
      menu.innerHTML=items.map(function(it){
        var act=(it.href===cur)?' class="active"':'';
        return '<a href="'+it.href+'"'+act+'>'+it.nav+'</a>';
      }).join("");
    }
    // "Watch live" CTA pinned in the header on every page (visible on mobile too)
    var wrap=document.querySelector(".nav .wrap");
    if(wrap && !document.getElementById("watch-cta")){
      var cta=document.createElement("a");
      cta.id="watch-cta"; cta.className="watch-cta"; cta.href="watch.html";
      cta.innerHTML='<i class="ti ti-player-play"></i> Watch live';
      wrap.insertBefore(cta, document.getElementById("burger"));
      // "Live stats" pinned next to it: the match center (live.html), only once stats are public
      if(STATS_PUBLIC){
      var st=document.createElement("a");
      st.id="stats-cta"; st.className="watch-cta stats-cta"; st.href="live.html";
      st.innerHTML='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M7 18v-6M12 18V6M17 18v-9"/></svg><span class="cta-lbl"> Live stats</span>';
      st.setAttribute("aria-label","Live stats"); st.title="Live stats";
      wrap.insertBefore(st, cta);
      }
    }
    if(menu && !menu.querySelector(".menu-tk")){
      var mt=document.createElement("a"); mt.href="toolkit.html"; mt.className="menu-tk"+(currentPage()==="toolkit.html"?" active":"");
      mt.title="Free toolkit for clubs organizing a handball tournament";
      mt.innerHTML='<i class="ti ti-tools"></i> Organizer toolkit for clubs';
      menu.appendChild(mt);
    }
  }
  var WHISTLE_SVG='<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9.5" cy="14.5" r="5.5"/><path d="M14 11.5 21 9v4l-7 1.5"/><path d="M9.5 9V5.5h4"/></svg>';
  var TICKET_SVG='<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 0 0-4z"/><path d="M15 5v2M15 11v2M15 17v2"/></svg>';
  var CHART_SVG='<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h16"/><path d="M7 16v-5M12 16V6M17 16v-8"/></svg>';
  function iconHTML(icon){ return icon==="whistle" ? WHISTLE_SVG : icon==="ticket" ? TICKET_SVG : icon==="chart" ? CHART_SVG : '<i class="ti '+icon+'"></i>'; }
  var BUNDLE_SVG='<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8h12l-1 11a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>';
  function renderExplore(){
    var el=document.getElementById("explore-grid"); if(!el) return;
    el.innerHTML=SECTIONS.map(function(it){
      return '<a class="tile" href="'+it.href+'"><span class="ico">'+iconHTML(it.icon)+'</span><span>'+it.tile+'</span></a>';
    }).join("");
  }
  /* click-to-zoom for product images (class "zoomable") */
  function setupZoom(){
    if(document.getElementById("zoom-overlay")) return;
    var ov=document.createElement("div");
    ov.id="zoom-overlay"; ov.className="zoom-overlay";
    ov.innerHTML='<img alt=""><button class="zoom-close" aria-label="Close">&times;</button>';
    document.body.appendChild(ov);
    function close(){ ov.classList.remove("open"); }
    ov.addEventListener("click", close);
    document.addEventListener("keydown", function(e){ if(e.key==="Escape") close(); });
    document.addEventListener("click", function(e){
      var t=e.target;
      if(t && t.classList && t.classList.contains("zoomable")){
        e.preventDefault();
        ov.querySelector("img").src=t.getAttribute("src");
        ov.classList.add("open");
      }
    });
  }
  /* real datetime for a game, used to pick the next game by actual date & time */
  function gameDate(g){
    var d=DAY_DATE[g.day]; if(!d) return null;
    var m=String(g.time||"").match(/(\d+):(\d+)\s*(AM|PM)?/i); if(!m) return null;
    var hh=parseInt(m[1],10), mm=parseInt(m[2],10), ap=(m[3]||"").toUpperCase();
    if(ap==="PM"&&hh<12) hh+=12; if(ap==="AM"&&hh===12) hh=0;
    return new Date(d+"T"+("0"+hh).slice(-2)+":"+("0"+mm).slice(-2)+":00");
  }
  function chronSorted(){ return games.slice().sort(function(a,b){ var da=gameDate(a),db=gameDate(b); if(da&&db) return da-db; return (a.no||0)-(b.no||0); }); }
  function upcomingByTime(){
    var now=new Date(), sorted=chronSorted();
    var notFinal=sorted.filter(function(g){ return g.status!=="final"; });
    var future=notFinal.filter(function(g){ var d=gameDate(g); return d? d>=now : true; });
    return future.length? future : notFinal;
  }
  function nextGame(){
    var live=games.find(function(g){ return g.status==="live"; }); if(live) return live;
    var pool=upcomingByTime();
    return pool.find(function(g){ return isReal(g.teamA)&&isReal(g.teamB); }) || pool[0]
        || chronSorted().reverse().find(function(g){ return g.status==="final"; }) || games[games.length-1];
  }

  var byId = {}; teams.forEach(function (t) { byId[t.id] = t; });
  var refMap = {}; refs.forEach(function (r) { refMap[r.id] = r; });
  var volMap = {}; vols.forEach(function (v) { volMap[v.id] = v; });

  function teamName(id) {
    if (byId[id]) return byId[id].name;
    if (id && id.indexOf("tbd-") === 0) return "TBD (" + id.slice(4).toUpperCase() + ")";
    return id || "TBD";
  }
  function isReal(id) { return !!byId[id]; }
  function teamLogo(id, cls) { return byId[id] ? '<img class="' + (cls || "tlogo") + '" src="assets/logos/' + id + '.png" alt="" onerror="this.style.display=\'none\'">' : ""; }
  function refName(id) { var r = refMap[id]; if (r) return r.refs ? r.refs.join(" / ") : r.pair; var s = String(id || "").trim(); return (!s || /assign manually/i.test(s) || /^referee \d+ \(tbd\)\s*\/\s*referee \d+ \(tbd\)$/i.test(s)) ? "TBD" : s; }
  function flagEmoji(c) { return c === "USA" ? "🇺🇸" : c === "FRA" ? "🇫🇷" : c === "CAN" ? "🇨🇦" : "🏳️"; }
  function flagImg(c) { var m = { USA: "flag-us.png", FRA: "flag-fr.png", CAN: "flag-ca.png" }; return m[c] ? '<img class="ref-flag-img" src="assets/' + m[c] + '" alt="' + c + '">' : ""; }
  function tableNames(ids) { return (ids || []).map(function (i) { return volMap[i] ? volMap[i].name : i; }).filter(Boolean).join(", ") || "TBD"; }
  function statusPill(s) {
    if (s === "final") return '<span class="pill final">Final</span>';
    if (s === "live") return '<span class="pill live"><i class="ti ti-player-play"></i> Live</span>';
    return '<span class="pill up">Upcoming</span>';
  }
  function gameTitle(g) { return g.label || ((g.division === "W" ? "Women" : "Men") + (g.group === "A" || g.group === "B" ? " · Group " + g.group : "")); }
  function set(id, html) { var el = document.getElementById(id); if (el) el.innerHTML = html; }

  function divPill(g){ var w=g.division==="W"; return '<span class="dvp '+(w?"dvp-w":"dvp-m")+'" title="'+(w?"Women’s":"Men’s")+' game">'+(w?"W":"M")+'</span>'; }

  /* ---------- game card ---------- */
  function gameCardHTML(g) {
    var a = g.status === "upcoming" ? '<span class="sc" style="color:var(--muted)">–</span>' : '<span class="sc">' + g.scoreA + "</span>";
    var b = g.status === "upcoming" ? '<span class="sc" style="color:var(--muted)">–</span>' : '<span class="sc">' + g.scoreB + "</span>";
    return '<div class="game">' +
      '<div class="meta">' + divPill(g) + " " + gameTitle(g) + " · Game " + g.no + " · " + g.day + " " + g.time + "</div>" +
      '<div class="row"><span class="gt">' + teamLogo(g.teamA) + teamName(g.teamA) + "</span>" + a + "</div>" +
      '<div class="row"><span class="gt">' + teamLogo(g.teamB) + teamName(g.teamB) + "</span>" + b + "</div>" +
      '<div style="margin-top:8px">' + statusPill(g.status) + "</div>" +
      '<div class="offi">' +
        '<div>Refs: ' + refName(g.refs) + "</div>" +
        '<div>Table: ' + tableNames(g.table) + "</div>" +
      "</div></div>";
  }

  /* ---------- top scorers ---------- */
  function topScorers(division, limit) {
    if (D.scorers && D.scorers[division]) {
      var s = D.scorers[division].slice().sort(function (a, b) { return b.goals - a.goals; });
      return limit ? s.slice(0, limit) : s;
    }
    var tally = {};
    games.forEach(function (g) {
      (g.goals || []).forEach(function (e) {
        var t = byId[e.team]; if (!t || t.division !== division) return;
        var key = e.player + "|" + e.team;
        if (!tally[key]) tally[key] = { player: e.player, team: e.team, goals: 0 };
        tally[key].goals += e.goals;
      });
    });
    var arr = Object.keys(tally).map(function (k) { return tally[k]; }).sort(function (a, b) { return b.goals - a.goals; });
    return limit ? arr.slice(0, limit) : arr;
  }
  function leaderHTML(list) {
    if (!list.length) return '<div style="color:var(--muted);font-size:14px">No goals recorded yet.</div>';
    return '<div class="lead">' + list.map(function (s, i) {
      return '<div class="lrow"><span><span class="rk ' + (i === 0 ? "top" : "") + '">' + (i + 1) + "</span> " +
        s.player + ' · <span class="gt">' + teamLogo(s.team) + teamName(s.team) + "</span></span><span style=\"font-weight:700\">" + s.goals + "</span></div>";
    }).join("") + "</div>";
  }

  // top goalkeepers: ranked on save percentage by the generator, only games at full time
  function keeperHTML(division, limit) {
    var list = ((D.keepers || {})[division] || []).slice(0, limit || 999);
    if (!list.length) return '<div style="color:var(--muted);font-size:14px">No saves recorded yet.</div>';
    return '<div class="lead keep"><div class="lrow lhead"><span>Goalkeeper</span><span class="kv">Save %</span><span class="kv">Saves</span><span class="kv">Shots</span></div>' + list.map(function (s, i) {
      return '<div class="lrow"><span><span class="rk ' + (i === 0 ? "top" : "") + '">' + (i + 1) + "</span> " + s.player + ' · <span class="gt">' + teamLogo(s.team) + teamName(s.team) +
        '</span></span><span class="kv"><b>' + Number(s.pct).toFixed(1) + '%</b></span><span class="kv">' + s.saves + '</span><span class="kv">' + s.faced + "</span></div>";
    }).join("") + "</div>";
  }

  /* ---------- standings (with head-to-head tiebreak) ---------- */
  function finalsFor(div, grp) {
    return games.filter(function (g) {
      return g.status === "final" && g.division === div && g.group === grp && isReal(g.teamA) && isReal(g.teamB);
    });
  }
  function computeTable(div, grp) {
    var row = {};
    teams.filter(function (t) { return t.division === div && t.group === grp; })
      .forEach(function (t) { row[t.id] = { id: t.id, name: t.name, P: 0, W: 0, D: 0, L: 0, GF: 0, GA: 0, Pts: 0 }; });
    var fin = finalsFor(div, grp);
    fin.forEach(function (g) {
      var A = row[g.teamA], B = row[g.teamB]; if (!A || !B) return;
      A.P++; B.P++; A.GF += g.scoreA; A.GA += g.scoreB; B.GF += g.scoreB; B.GA += g.scoreA;
      if (g.scoreA > g.scoreB) { A.W++; B.L++; A.Pts += WIN; B.Pts += LOSS; }
      else if (g.scoreB > g.scoreA) { B.W++; A.L++; B.Pts += WIN; A.Pts += LOSS; }
      else { A.D++; B.D++; A.Pts += DRAW; B.Pts += DRAW; }
    });
    var arr = Object.keys(row).map(function (k) { return row[k]; });
    arr.sort(function (a, b) { return b.Pts - a.Pts; });
    // resolve equal-points clusters by mini-league (h2h), then overall GD, GF
    var out = [], i = 0;
    while (i < arr.length) {
      var j = i; while (j < arr.length && arr[j].Pts === arr[i].Pts) j++;
      var cluster = arr.slice(i, j);
      if (cluster.length > 1) {
        var ids = {}; cluster.forEach(function (t) { ids[t.id] = { pts: 0, gd: 0 }; });
        fin.forEach(function (g) {
          if (ids[g.teamA] && ids[g.teamB]) {
            ids[g.teamA].gd += g.scoreA - g.scoreB; ids[g.teamB].gd += g.scoreB - g.scoreA;
            if (g.scoreA > g.scoreB) { ids[g.teamA].pts += WIN; ids[g.teamB].pts += LOSS; }
            else if (g.scoreB > g.scoreA) { ids[g.teamB].pts += WIN; ids[g.teamA].pts += LOSS; }
            else { ids[g.teamA].pts += DRAW; ids[g.teamB].pts += DRAW; }
          }
        });
        cluster.sort(function (a, b) {
          var m = ids[b.id].pts - ids[a.id].pts; if (m) return m;
          var mg = ids[b.id].gd - ids[a.id].gd; if (mg) return mg;
          var gd = (b.GF - b.GA) - (a.GF - a.GA); if (gd) return gd;
          if (b.GF !== a.GF) return b.GF - a.GF;
          return a.name.localeCompare(b.name);
        });
      }
      cluster.forEach(function (t) { out.push(t); });
      i = j;
    }
    return out;
  }
  function standingsFromExcel(grp) {
    return D.standings[grp].map(function (s) {
      var P = 0, W = 0, Dr = 0, L = 0;
      games.forEach(function (g) {
        if (g.status !== "final") return;
        var me = g.teamA === s.id ? "A" : (g.teamB === s.id ? "B" : null); if (!me) return;
        var us = me === "A" ? g.scoreA : g.scoreB, th = me === "A" ? g.scoreB : g.scoreA;
        P++; if (us > th) W++; else if (us < th) L++; else Dr++;
      });
      return { id: s.id, name: s.name, P: P, W: W, D: Dr, L: L, GF: s.gf, GA: s.ga, Pts: s.pts };
    });
  }
  function tableHTML(div, grp, qualLabels) {
    qualLabels = qualLabels || [];
    var rows = (D.standings && D.standings[grp] && D.standings[grp].length) ? standingsFromExcel(grp) : computeTable(div, grp);
    // before the first result the page shows the groups: no rank, no "plays for" label next to a team
    var started = rows.some(function (t) { return t.P > 0; });
    var body = rows.map(function (t, i) {
      var ql = started && qualLabels[i], label = ql ? (ql.t || ql) : "", champ = !!(ql && ql.c);
      var q = champ ? ' class="qual"' : '';
      var badge = label ? '<span class="qbadge' + (champ ? '' : ' qbadge-plain') + '">&rarr; ' + label + '</span>' : '';
      return '<tr' + q + '><td>' + (started ? i + 1 : "") + '</td><td class="tm"><span class="gt">' + teamLogo(t.id) + t.name + '</span>' + badge + '</td><td>' + t.P + '</td><td>' + t.W + '</td><td>' + t.D + '</td><td>' + t.L + '</td><td>' + t.GF + '</td><td>' + t.GA + '</td><td>' + (t.GF - t.GA > 0 ? "+" : "") + (t.GF - t.GA) + '</td><td class="pts">' + t.Pts + '</td></tr>';
    }).join("");
    return '<table class="tbl"><thead><tr><th>#</th><th style="text-align:left">Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GF</th><th>GA</th><th>GD</th><th>Pts</th></tr></thead><tbody>' + body + '</tbody></table>';
  }

  /* ---------- schedule ---------- */
  function jerseySwatch(name){ if(!name) return '<span class="jersey jersey-tbd" title="Jersey TBD"></span>'; var c=JCOL[name]||"#8895a3"; return '<span class="jersey" style="background:'+c+'" title="'+name+' jersey"></span>'; }
  function schedTeam(g, side){ var id=side==="A"?g.teamA:g.teamB, sc=side==="A"?g.scoreA:g.scoreB, jn=side==="A"?g.jA:g.jB, played=g.status!=="upcoming"; var win=played&&((side==="A"&&g.scoreA>g.scoreB)||(side==="B"&&g.scoreB>g.scoreA)); return '<div class="gteam'+(win?" gwin":"")+'">'+jerseySwatch(jn)+teamLogo(id)+'<span class="gtn">'+teamName(id)+'</span>'+(played?'<span class="gsc">'+sc+'</span>':'')+'</div>'; }
  function rowHTML(g){
    return '<div class="grow" data-div="'+g.division+'">'+
      '<div class="gno">'+g.no+'</div>'+
      '<div class="gmain">'+
        '<div class="gmeta">'+divPill(g)+' '+gameTitle(g)+' · '+g.time+'</div>'+
        schedTeam(g,"A")+schedTeam(g,"B")+
        '<div class="goff">Refs: '+refName(g.refs)+(PREVIEW_MODE?' (tentative)':' · Table: '+tableNames(g.table))+'</div>'+
      '</div>'+
      '<div class="gstat">'+statusPill(g.status)+(STATS_PUBLIC?'<br><a class="lc-link" href="live.html?game='+g.no+'">Live stats</a>':'')+'</div>'+
    '</div>';
  }
  function renderSchedule(el) {
    var html = DAYS.filter(function (d) { return games.some(function (g) { return g.day === d; }); }).map(function (d) {
      var gs = games.filter(function (g) { return g.day === d; });
      return '<div class="dayblock"><h3 class="dayhead">' + dayLabel(d) + '</h3>' + gs.map(rowHTML).join("") + '</div>';
    }).join("");
    // While the site is in preview, the schedule is public as a tentative draft: referee pairs show as tentative, table crews stay private.
    var tentative = PREVIEW_MODE ? '<div class="card sched-note"><b>Tentative schedule.</b> The last men&rsquo;s place (M8) is still open. Times are throw-off times. Referee assignments are tentative and may change; table crews are added closer to the tournament. The schedule is not adjusted for team requests.</div>' : '';
    var legend = tentative + '<div class="sched-legend"><span class="lg lg-m">Men</span><span class="lg lg-w">Women</span><span class="lg-sw">Swatch = jersey each team wears this game</span></div>';
    el.innerHTML = legend + html;
  }
  function dayLabel(d) {
    return { Thu: "Thursday, January 28: opener", Fri: "Friday, January 29", Sat: "Saturday, January 30", Sun: "Sunday, January 31: placements & finals" }[d] || d;
  }

  /* ---------- watch ---------- */
  function renderWatch(el) {
    if (M.streamUrl) {
      el.innerHTML = '<div class="video"><iframe src="' + M.streamUrl + '" title="CalCup live stream" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>' +
        (STATS_PUBLIC?'<p class="watch-stats"><a class="btn btn-pri" href="live.html">Live game stats &rarr;</a></p>':'');
    } else {
      el.innerHTML = '<div class="video placeholder"><div><i class="ti ti-player-play" style="font-size:34px;color:var(--orange)"></i><p>The live stream goes live when the tournament begins.</p><p style="font-size:13px;color:var(--muted)">All games are streamed. Bookmark this page.</p></div></div>';
    }
  }

  /* ---------- featured / preview ---------- */
  function featured() { return nextGame(); }
  function previewRows(list) {
    return '<div class="sched">' + list.map(function (g) {
      var res = g.status === "final" ? '<span style="color:var(--green);font-weight:600">' + g.scoreA + "-" + g.scoreB + "</span>"
        : g.status === "live" ? '<span style="color:var(--red);font-weight:600">live</span>'
        : '<span style="color:var(--muted)">' + g.time + "</span>";
      return '<div class="srow"><span style="color:var(--muted)">' + g.day + "</span>" +
        '<span><span class="gt">' + teamLogo(g.teamA) + teamName(g.teamA) + '</span> v <span class="gt">' + teamLogo(g.teamB) + teamName(g.teamB) + "</span>" +
        '<div class="refs">' + divPill(g) + ' Refs: ' + refName(g.refs) + ' · Table: ' + tableNames(g.table) + "</div></span>" +
        "<span style=\"text-align:right\">" + res + "</span></div>";
    }).join("") + "</div>";
  }

  /* ---------- teams ---------- */
  function getParam(k) { return new URLSearchParams(location.search).get(k); }
  function teamFinals(id) { return games.filter(function (g) { return g.status === "final" && (g.teamA === id || g.teamB === id); }); }
  function teamGames(id) { return games.filter(function (g) { return g.teamA === id || g.teamB === id; }); }
  function teamRecord(id) {
    var r = { W: 0, L: 0, D: 0, GF: 0, GA: 0 };
    teamFinals(id).forEach(function (g) {
      var us = g.teamA === id ? g.scoreA : g.scoreB, th = g.teamA === id ? g.scoreB : g.scoreA;
      r.GF += us; r.GA += th; if (us > th) r.W++; else if (us < th) r.L++; else r.D++;
    });
    return r;
  }
  function divLabel(d, g) { return (d === "W" ? "Women" : "Men" + (g === "A" || g === "B" ? " · Group " + g : "")); }
  function renderTeamsDirectory(el) {
    var groups = [["Men · Group A", "M", "A"], ["Men · Group B", "M", "B"], ["Women", "W", "W"]];
    el.innerHTML = groups.map(function (grp) {
      var ts = teams.filter(function (t) { return t.division === grp[1] && t.group === grp[2]; });
      return '<section><div class="sec-head"><h2>' + grp[0] + '</h2></div><div class="grid cols-3">' +
        ts.map(function (t) {
          var r = teamRecord(t.id);
          return '<a class="card teamcard" href="team.html?id=' + t.id + '"><div class="team-logo"><img src="assets/logos/' + t.id + '.png" alt="' + t.name + '" onerror="this.parentNode.style.display=\'none\'"></div><h3>' + t.name + '</h3>' +
            '<div class="muted">' + t.city + '</div>' +
            '<div class="rec">' + r.W + 'W · ' + r.L + 'L</div></a>';
        }).join("") + '</div></section>';
    }).join("");
  }
  function renderTeamDetail(el) {
    var t = byId[getParam("id")];
    if (!t) { el.innerHTML = '<div class="card">Team not found. <a href="teams.html">Back to teams</a></div>'; return; }
    document.title = t.name + " | CalCup 2027";
    var r = teamRecord(t.id);
    var ros = (D.rosters && D.rosters[t.id]) || [];
    var _pl = ros.filter(function (p) { return !p.official; });
    var _off = ros.filter(function (p) { return p.official; });
    var rosterHTML = ros.length
      ? '<table class="tbl"><thead><tr><th>#</th><th style="text-align:left">Player</th><th style="text-align:left">Position</th></tr></thead><tbody>' +
        _pl.map(function (p) { return '<tr><td>' + (p.n != null ? p.n : '') + '</td><td class="tm">' + p.name + '</td><td style="text-align:left">' + (p.pos || '') + '</td></tr>'; }).join("") + '</tbody></table>' +
        (_off.length ? '<div class="sec-head" style="margin-top:14px"><h3 style="margin:0">Officials &amp; staff</h3></div><ul class="off-list">' + _off.map(function (p) { return '<li><b>' + p.name + '</b>' + (p.pos ? ' — ' + p.pos : '') + '</li>'; }).join("") + '</ul>' : '')
      : '<div class="muted">Roster to be announced.</div>';
    var gs = teamGames(t.id).map(function (g) {
      var opp = g.teamA === t.id ? teamName(g.teamB) : teamName(g.teamA);
      var us = g.teamA === t.id ? g.scoreA : g.scoreB, th = g.teamA === t.id ? g.scoreB : g.scoreA;
      var res = g.status === "final" ? '<span class="res final">' + us + "–" + th + (us > th ? " W" : us < th ? " L" : "") + "</span>"
        : g.status === "live" ? '<span class="res live">live</span>' : '<span class="res up">' + g.day + " " + g.time + "</span>";
      return '<div class="grow"><div class="gno">' + g.no + '</div><div class="gmain"><div class="gteams">vs ' + opp + '</div><div class="gsub">' + gameTitle(g) + '</div></div><div class="gres">' + res + '</div></div>';
    }).join("");
    el.innerHTML =
      '<section><img src="assets/logos/' + t.id + '.png" alt="' + t.name + '" onerror="this.style.display=\'none\'" style="max-height:72px;margin:0 0 10px;display:block"><h1 style="font-size:28px;margin:0 0 4px">' + t.name + '</h1>' +
      '<p class="muted" style="margin:0 0 14px">' + t.city + ' · ' + divLabel(t.division, t.group) + ' · Record ' + r.W + 'W–' + r.L + 'L</p>' +
      '<div class="grid cols-2"><div><div class="sec-head"><h2>Roster</h2></div>' + rosterHTML + '</div>' +
      '<div><div class="sec-head"><h2>Games</h2></div>' + gs + '</div></div></section>';
  }

  /* ---------- referees ---------- */
  function flagBadge(c){ var m={USA:["flag-us.png","United States"],FRA:["flag-fr.png","France"],CAN:["flag-ca.png","Canada"]}; return m[c]?'<img class="rp-badge" src="assets/'+m[c][0]+'" alt="'+m[c][1]+'" title="'+m[c][1]+'">':''; }
  // Federation logo under a pair: IHF for the French pair, USATH for US pairs, none for Canada (for now).
  function fedLogo(c){ var m={FRA:["ihf-logo.png","International Handball Federation"],USA:["usath-logo.png","USA Team Handball"]}; return m[c]?'<div class="rc-fed"><img src="assets/'+m[c][0]+'" alt="'+m[c][1]+'" title="'+m[c][1]+'" loading="lazy"></div>':''; }
  function flagFace(c){ var m={USA:"flag-us.png",FRA:"flag-fr.png",CAN:"flag-ca.png"}; return m[c]?'<img class="rp-flag" src="assets/'+m[c]+'" alt="'+c+'">':''; }
  var TABLE_OFFICIALS = [
    { name:"Wei Wang", country:"USA", role:"USATH certified timekeeper and scorekeeper",
      bio:"Former goalkeeper for the Chinese national handball team, Wei later coached in Beijing and is now based in Georgia. She completed USA Team Handball's Indoor Handball Timekeeper and Scorekeeper certification in December 2026 and will work at the scoring table across the weekend, alongside the international and North American referees." }
  ];
  function renderReferees(el){
    function refKey(s){ return String(s||"").toLowerCase().replace(/[^a-z]+/g," ").trim().split(" ").filter(Boolean).sort().join(""); }
    function isRealRef(s){ s=String(s||""); return !!s && !/tbd/i.test(s) && !/assign manually/i.test(s); }
    // Optional bio/country metadata, keyed by referee name.
    var meta={};
    (D.referees||[]).forEach(function(r){ var k=refKey((r.refs||[]).join(" ")); if(k) meta[k]={country:r.country,bio:r.bio}; });
    // Game counts come from the actual assignments in the schedule (exactly what the schedule shows).
    var byGame={}, gameOrder=[];
    games.forEach(function(g){
      if(PREVIEW_MODE || !isRealRef(g.refs)) return; // draft schedule assignments stay private until the site goes live
      var k=refKey(g.refs);
      if(!byGame[k]){ byGame[k]={ names:String(g.refs).split(/\s*\/\s*/), nums:[] }; gameOrder.push(k); }
      byGame[k].nums.push(g.no);
    });
    // Named pairs come from the referee roster, so they show before the schedule assigns games.
    var pairs=[], used={};
    (D.referees||[]).forEach(function(r){
      var names=(r.refs||[]).filter(Boolean), k=refKey(names.join(" "));
      if(names.length && names.every(isRealRef)){
        used[k]=true;
        pairs.push({ real:true, names:names, nums:byGame[k]?byGame[k].nums:[], meta:{country:r.country,bio:r.bio} });
      } else if(r.tba){
        pairs.push({ real:false, tba:true, names:[r.country==="FRA"?"D1 pair from France":"To be announced"], nums:[], meta:{country:r.country,bio:r.bio} });
      } else {
        pairs.push({ real:false, names:["To be confirmed"], nums:[] });
      }
    });
    // Table officials (timekeeper and scorekeeper) appear on their own card after the referee pairs.
    // Bios come from what each official wrote to us; a portrait goes in assets/refs/<name-slug>.jpg.
    TABLE_OFFICIALS.forEach(function(o){ pairs.push({ real:true, table:true, names:[o.name], nums:[], meta:{country:o.country,bio:o.bio}, role:o.role }); });
    // The roster is the reference: a pair named in the schedule but not on the roster is not shown.
    if(!pairs.length){ el.innerHTML='<div class="muted">Referee pairs will appear here once assignments are confirmed.</div>'; return; }
    var cards=pairs.map(function(p){
      var m=p.meta||{country:"USA",bio:"USATH-certified referee pair."};
      var people=p.names.map(function(n){
        var init=p.real?((n.replace(/[^A-Za-z ]/g,"").trim().split(/\s+/).map(function(w){return w[0]||"";}).join("").slice(0,2).toUpperCase())||"?"):"?";
        var slug=n.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
        var photo=p.real?'<img class="rp-photo" src="assets/refs/'+slug+'.jpg" alt="'+n+'" loading="lazy" onerror="this.remove()">':'';
        return '<div class="ref-person"><div class="ref-ph"><div class="ref-portrait'+(p.real?'':' ref-tbd')+'"><span class="rp-init">'+init+'</span>'+photo+'</div>'+flagBadge(m.country)+'</div><div class="ref-name">'+n+'</div></div>';
      }).join("");
      var asg, bio;
      if(p.table){ asg=p.role; bio=m.bio; }
      else if(p.real && p.nums.length){ var nums=p.nums.sort(function(a,b){return a-b;}).join(" · "); asg='Officiates '+p.nums.length+' game'+(p.nums.length>1?'s':'')+' · Game'+(p.nums.length>1?'s':'')+' '+nums; bio=m.bio; }
      else if(p.real){ asg='Game assignments follow with the schedule'; bio=m.bio; }
      else if(p.tba){ asg='Names to be announced'; bio=m.bio; }
      else { asg='Assignment to be confirmed'; bio='Referee pair to be confirmed.'; }
      return '<div class="rc-card"><div class="ref-people">'+people+'</div>'+fedLogo(m.country)+
        (bio?'<div class="muted rc-bio">'+bio+'</div>':'')+
        '<div class="rc-assign">'+asg+'</div></div>';
    });
    el.innerHTML='<div class="ref-cf" id="refcf">'+
      '<button class="rc-arrow rc-prev" aria-label="Previous official">&#8249;</button>'+
      '<div class="rc-stage">'+cards.map(function(c,i){return '<div class="rc-slot" data-i="'+i+'">'+c+'</div>';}).join("")+'</div>'+
      '<button class="rc-arrow rc-next" aria-label="Next official">&#8250;</button>'+
      '<div class="rc-dots">'+pairs.map(function(_,i){return '<button class="rc-dot" data-i="'+i+'" aria-label="Official '+(i+1)+'"></button>';}).join("")+'</div></div>';
    setupRefCarousel(el.querySelector("#refcf"), pairs.length);
  }
  function setupRefCarousel(root,N){
    if(!root||!N)return;
    var slots=Array.prototype.slice.call(root.querySelectorAll(".rc-slot"));
    var dots=Array.prototype.slice.call(root.querySelectorAll(".rc-dot"));
    var idx=0, half=Math.floor(N/2);
    function dist(i){ var d=i-idx; while(d>half)d-=N; while(d<-half)d+=N; return d; }
    function layout(){
      slots.forEach(function(sl){ var d=dist(+sl.getAttribute("data-i")), ad=Math.abs(d);
        sl.className="rc-slot"+(ad>2?" rc-hide":" rc-p"+(d<0?"m":"")+ad);
        sl.style.zIndex=String(10-ad); sl.setAttribute("aria-hidden", ad===0?"false":"true"); });
      dots.forEach(function(dt,i){ dt.className="rc-dot"+(i===idx?" on":""); });
    }
    function go(n){ idx=((n%N)+N)%N; layout(); }
    root.querySelector(".rc-next").addEventListener("click",function(){go(idx+1);});
    root.querySelector(".rc-prev").addEventListener("click",function(){go(idx-1);});
    dots.forEach(function(dt){ dt.addEventListener("click",function(){go(+dt.getAttribute("data-i"));}); });
    slots.forEach(function(sl){ sl.addEventListener("click",function(){ if(dist(+sl.getAttribute("data-i"))!==0) go(+sl.getAttribute("data-i")); }); });
    root.tabIndex=0; root.addEventListener("keydown",function(e){ if(e.key==="ArrowRight")go(idx+1); else if(e.key==="ArrowLeft")go(idx-1); });
    // The stage is absolutely positioned, so size it to the tallest card: a longer bio is never cut off.
    var stage=root.querySelector(".rc-stage");
    function fit(){ var h=0; slots.forEach(function(sl){ h=Math.max(h,sl.offsetHeight); }); if(stage&&h) stage.style.height=Math.max(344,h+24)+"px"; }
    window.addEventListener("resize",fit);
    layout(); fit();
  }

  /* ---------- sponsors ---------- */
  function renderSponsors(el) {
    var s = D.sponsors || {};
    var current = (s.list && s.list.length)
      ? s.list.map(function (x) { return '<div class="sponsor"><div class="sname">' + x.name + '</div>' + (x.tier ? '<div class="muted">' + x.tier + '</div>' : '') + '</div>'; }).join("")
      : '<div class="sponsor ph">Your logo here</div><div class="sponsor ph">Your logo here</div><div class="sponsor ph">Your logo here</div>';
    el.innerHTML =
      '<section><div class="card" style="border-color:var(--orange);background:var(--orange-tint)">' +
      '<h3 style="margin-top:0">Become a CalCup sponsor: ' + (s.ask || '') + '</h3>' +
      '<p style="margin:0 0 6px">' + (s.intro || '') + '</p>' +
      '<a class="btn btn-pri" href="mailto:' + (s.contact || 'calcup@calheat.com') + '?subject=CalCup%202027%20sponsorship"><i class="ti ti-mail"></i> Sponsor CalCup</a></div></section>' +
      '<section><div class="sec-head"><h2>What sponsors receive</h2></div><div class="card"><ul class="rules" style="margin:0;padding-left:18px">' +
      (s.benefits || []).map(function (b) { return '<li>' + b + '</li>'; }).join("") + '</ul></div></section>' +
      '<section><div class="sec-head"><h2>Our supporters</h2></div><div class="sponsorgrid">' + current + '</div></section>';
  }

  /* ---------- history ---------- */
  function renderHistory(el) {
    var h = D.history || {};
    if (h.timeline && !h.timeline.some(function (e) { return e.year === 2025; })) { h.timeline.push({ year: 2025, text: "Welcomed a guest team from Brisbane, Australia in both the men's and women's divisions." }); h.timeline.sort(function (a, b) { return a.year - b.year; }); }
    // 2026 podium & individual awards — official CalCup 2026 final rankings.
    function w26logo(id){ return teamLogo(id, "aw-logo"); }
    function podRow(p, id, name){ var n=p.replace(/\D/g,""); return '<div class="pod-row"><span class="pod-rank pod-'+n+'">'+p+'</span><span class="pod-team">'+w26logo(id)+'<span>'+name+'</span></span></div>'; }
    function podCol(title, cls, rows){ return '<div class="card podium-card"><div class="ac-div '+cls+'">'+title+'</div>'+rows+'</div>'; }
    var podiumSection =
      '<div class="sec-head" style="margin-top:8px"><h2>2026 podium</h2><span class="note">Jack Holleman Trophy &middot; 19th edition</span></div>' +
      '<div class="grid cols-2">' +
        podCol('Men’s Division','ac-m', podRow('1st','sd-m','San Diego')+podRow('2nd','ch-orange','CalHeat')+podRow('3rd','army-m','West Point Army')) +
        podCol('Women’s Division','ac-w', podRow('1st','sd-w','San Diego')+podRow('2nd','nyc','NYC')+podRow('3rd','ch-w','CalHeat')) +
      '</div>';
    function winner(w){ if(!w) return ''; var init=(w.name||'').split(/\s+/).map(function(x){return x[0]||'';}).slice(0,2).join('').toUpperCase(); var slug=(w.name||'').toLowerCase().replace(/[^a-z]+/g,'-').replace(/^-|-$/g,''); return '<div class="aw-win"><div class="aw-photo"><span class="aw-ph-init">'+init+'</span><img src="assets/awards/'+slug+'.jpg" alt="'+w.name+'" onerror="this.remove()"></div><div class="aw-wmeta"><div class="aw-wname">'+w.name+'</div><div class="aw-wteam">'+w26logo(w.id)+'<span>'+w.team+(w.extra?' · '+w.extra:'')+'</span></div></div></div>'; }
    function awardCard(trophy, cat, m, w){ return '<div class="card award-card"><div class="aw-trophy">'+trophy+'</div><div class="aw-cat">'+cat+'</div><div class="aw-winners"><div class="aw-side"><span class="aw-dv aw-m">Men</span>'+winner(m)+'</div><div class="aw-side"><span class="aw-dv aw-w">Women</span>'+winner(w)+'</div></div></div>'; }
    var awardsSection =
      '<div class="sec-head" style="margin-top:8px"><h2>The awards &amp; 2026 winners</h2><span class="note">official results</span></div>' +
      '<div class="grid cols-3">' +
        awardCard('Steve Goss Award','Most Valuable Player',{name:'Hassen Dhouioui',id:'boston',team:'Boston TH'},{name:'Mire Chew',id:'sd-w',team:'San Diego'}) +
        awardCard('Mark Ragatz Award','Most Valuable Goalkeeper',{name:'Aleix Navarro',id:'sd-m',team:'San Diego'},{name:'Marilia Cantagessi',id:'sd-w',team:'San Diego'}) +
        awardCard('Joe McVein Award','Top Scorer',{name:'Hassen Dhouioui',id:'boston',team:'Boston TH',extra:'41 goals'},{name:'Elizaveta Danilova',id:'massif',team:'Massif SLC',extra:'33 goals'}) +
      '</div>';
    var tl = (h.timeline || []).map(function (e) { return '<div class="tlrow"><div class="tlyear">' + e.year + '</div><div class="tltext">' + e.text + '</div></div>'; }).join("");
    // Award names are merged into the 2026 winners cards above (no separate names-only list).
    function champCell(name, logo, toConfirm, none) {
      if (!name) return none ? '<span class="tbd">Not on record</span>' : '<span class="tbd">To be confirmed</span>';
      var src = logo === 'calheat' ? 'assets/calheat-logo.png' : (logo ? 'assets/logos/' + logo + '.png' : '');
      return '<span class="ch-team">' + (src ? '<img class="ch-logo" src="' + src + '" alt="" onerror="this.remove()">' : '') + '<span>' + name + (toConfirm ? ' <span class="ch-tc">to confirm</span>' : '') + '</span></span>';
    }
    var champ = (h.champions && h.champions.length)
      ? '<table class="tbl champs"><thead><tr><th>Year</th><th style="text-align:left">Men\'s champion</th><th style="text-align:left">Women\'s champion</th></tr></thead><tbody>' +
        h.champions.map(function (c) {
          if (c.notHeld) return '<tr class="notheld"><td>' + c.year + '</td><td colspan="2" class="tm">Not held (COVID-19)</td></tr>';
          return '<tr><td>' + c.year + (c.edition ? '<span class="ch-ed">' + c.edition + '</span>' : '') + '</td><td class="tm">' + champCell(c.men, c.menLogo, c.menToConfirm, false) + '</td><td class="tm">' + champCell(c.women, c.womenLogo, false, c.womenNone) + '</td></tr>';
        }).join("") + '</tbody></table>' +
        (h.championsNote ? '<p class="muted" style="font-size:13px;margin-top:10px">' + h.championsNote + '</p>' : '')
      : '<div class="callout">Two decades of champions are being compiled. Have results or photos from past editions? Email <a href="mailto:' + M.contactEmail + '">' + M.contactEmail + '</a>.</div>';
    el.innerHTML =
      '<section><p style="font-size:17px;max-width:760px">' + (h.blurb || '') + '</p></section>' +
      '<section><div class="sec-head"><h2>Milestones</h2></div><div class="timeline">' + tl + '</div></section>' +
      '<section>' + podiumSection + '</section>' +
      '<section>' + awardsSection + '</section>' +
      '<section><div class="sec-head"><h2>Hall of Champions</h2><span class="note">roll of honour</span></div>' + champ + '</section>';
  }

  /* ---------- press ---------- */
  function renderPress(el) {
    var p = D.press || {};
    var facts = (p.facts || []).map(function (f) { return '<li>' + f + '</li>'; }).join("");
    var assets = (p.assets || []).map(function (a) {
      return a.url
        ? '<a class="btn btn-ghost" href="' + a.url + '" target="_blank" rel="noopener" style="margin:0 8px 8px 0"><i class="ti ti-download"></i> ' + a.name + '</a>'
        : '<span class="btn btn-ghost" style="margin:0 8px 8px 0;opacity:.55;cursor:default"><i class="ti ti-clock"></i> ' + a.name + ' (soon)</span>';
    }).join("");
    el.innerHTML =
      '<section><p style="font-size:17px;max-width:760px">' + (p.intro || '') + '</p></section>' +
      (p.about ? '<section><div class="sec-head"><h2>About CalCup</h2></div><div class="card"><p style="margin:0">' + p.about + '</p></div></section>' : '') +
      '<section><div class="sec-head"><h2>Key facts</h2></div><div class="card"><ul class="rules" style="margin:0;padding-left:18px">' + facts + '</ul></div></section>' +
      '<section><div class="sec-head"><h2>Media assets</h2></div><div>' + assets + '</div></section>' +
      '<section><div class="card" style="border-color:var(--orange);background:var(--orange-tint)"><h3 style="margin-top:0">Press contact</h3><p style="margin:0">For interviews, credentials or assets: <a href="mailto:' + (p.contact || 'calcup@calheat.com') + '">' + (p.contact || 'calcup@calheat.com') + '</a></p></div></section>';
  }

  /* ---------- physiotherapy ---------- */
  /* ---------- registered teams (registered.html + home while in preview) ---------- */
  /* Data: D.registration = {M:[{name,logo,host}], W:[...]}, generated from the
     Registration 2027 tab (Entry Confirmed, or a Status of host / deposit paid). */
  function regInitials(n) { return String(n).split(/\s+/).filter(function (w) { return /^[A-Za-z]/.test(w); }).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join(""); }
  function registeredHTML() {
    var R = D.registration;
    if (!R || (!(R.M || []).length && !(R.W || []).length)) return '<p class="muted">The list of registered teams is being updated. Check back shortly.</p>';
    function col(label, list) {
      list = list || [];
      return '<div class="reg-col"><div class="sec-head"><h2>' + label + '</h2><span class="note">' + list.length + (list.length === 1 ? ' team' : ' teams') + '</span></div>' +
        (list.length ? '<div class="reg-grid">' + list.map(function (t) {
          var ini = regInitials(t.name);
          // Every card has the same three rows (logo, name, tag) so the tiles line up; the open men's place shows as such.
          if (/^(M8|Men Team \d+)$/i.test(String(t.name).trim())) {
            return '<div class="card reg-card reg-open"><div class="reg-logo"><span class="reg-ini reg-ini-open">?</span></div>' +
              '<div class="reg-name">Place open</div><span class="reg-host reg-tag-open">First deposit</span></div>';
          }
          return '<div class="card reg-card"><div class="reg-logo"><img src="assets/logos/' + t.logo + '.png" alt="' + t.name + '" onerror="this.parentNode.innerHTML=\'<span class=&quot;reg-ini&quot;>' + ini + '</span>\'"></div>' +
            '<div class="reg-name">' + t.name + '</div>' + (t.host ? '<span class="reg-host">Host</span>' : '<span class="reg-host reg-tag-none" aria-hidden="true">Host</span>') + '</div>';
        }).join("") + '</div>' : '<p class="muted">No team confirmed yet.</p>') + '</div>';
    }
    return '<div class="reg-cols">' + col("Men", R.M) + col("Women", R.W) + '</div>' +
      '<p class="reg-foot muted">Clubs: confirm your entry and $300 deposit at <a href="mailto:calcup@calheat.com">calcup@calheat.com</a>.</p>';
  }
  function renderRegistered(el) { el.innerHTML = registeredHTML(); }

  function renderPhysio(el) {
    var p = D.physio || {}, L = p.lead || {};
    var c = [];
    if (L.website) c.push('<a href="' + L.website + '" target="_blank" rel="noopener"><i class="ti ti-world"></i> ' + L.website.replace(/^https?:\/\//, "") + '</a>');
    if (L.email) c.push('<a href="mailto:' + L.email + '"><i class="ti ti-mail"></i> ' + L.email + '</a>');
    if (L.phone) c.push('<span><i class="ti ti-phone"></i> ' + L.phone + '</span>');
    if (L.address) c.push('<span><i class="ti ti-map-pin"></i> ' + L.address + '</span>');
    var lead = L.org ? '<section><div class="sec-head"><h2>Lead care provider</h2></div>' +
      '<div class="card" style="border-color:var(--orange)">' +
      (L.logo ? '<img src="' + L.logo + '" alt="' + L.org + '" style="max-height:50px;width:auto;margin:0 0 12px;display:block">' : '<h3 style="margin-top:0">' + L.org + '</h3>') +
      (L.tagline ? '<div class="muted" style="margin:0 0 8px">' + L.tagline + '</div>' : '') +
      '<p style="margin:0 0 10px">' + (L.desc || '') + '</p>' +
      (c.length ? '<div class="physio-contact">' + c.join("") + '</div>' : '') + '</div></section>' : '';
    var team = (p.team || []).map(function (m) {
      var clean = m.name.replace(/^Dr\.?\s*/i, "");
      var init = (clean.replace(/[^A-Za-z ]/g, "").trim().split(/\s+/).map(function (w) { return w[0] || ""; }).join("").slice(0, 2).toUpperCase()) || "?";
      var slug = clean.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      return '<div class="physio-portrait">' +
        '<span class="pp-init">' + init + '</span>' +
        '<img class="pp-photo" src="assets/physio/' + slug + '.jpg" alt="' + m.name + '" onerror="this.remove()">' +
        '<div class="pp-cap"><span class="pp-name">' + m.name + '</span><span class="pp-role">' + (m.role || "Vibrant Niche") + '</span></div>' +
        '</div>';
    }).join("");
    var prot = (p.protocols || []).map(function (x) {
      if (/^Supplies\b/i.test(x)) x = "We provide the medical supplies on site: ice, tape, gel, Biofreeze and more.";
      return '<li>' + x + '</li>';
    }).join("");
    el.innerHTML =
      '<section><p style="font-size:17px;max-width:760px">' + (p.intro || '') + '</p></section>' + lead +
      '<section><div class="sec-head"><h2>The physiotherapy team</h2></div><div class="physio-team-grid">' + team + '</div></section>' +
      '<section><div class="sec-head"><h2>Protocols at CalCup</h2></div><div class="card"><ul class="rules" style="margin:0;padding-left:18px">' + prot + '</ul></div></section>' + recoveryHTML(p.recovery);
  }

  /* ---------- recovery (physio) ---------- */
  function recoveryHTML(R){
    if(!R) return "";
    var tips=(R.tips||[]).map(function(t){return '<div class="card reccard"><span class="rec-ico"><i class="ti '+(t.icon||"ti-bolt")+'"></i></span><h3 style="margin:0 0 5px">'+t.title+'</h3><p class="muted" style="margin:0">'+t.body+'</p></div>';}).join("");
    var src=(R.sources&&R.sources.length)?'<p class="muted" style="font-size:12.5px;margin-top:12px">Further reading: '+R.sources.map(function(o){return '<a href="'+o.url+'" target="_blank" rel="noopener">'+o.name+'</a>';}).join(" &nbsp;·&nbsp; ")+'</p>':'';
    return '<section><div class="sec-head"><h2>Recover like a pro</h2><span class="note">4 games, 3 days</span></div>'+
      '<p style="max-width:760px;margin:0 0 14px">'+(R.intro||'')+'</p>'+
      '<div class="grid cols-2">'+tips+'</div>'+src+'</section>';
  }

  /* ---------- club news (home page) ----------
     Kept here, not in data.js: data.js is regenerated from the Master File. Newest item first. */
  var NEWS = [
    {
      date: "December 2026",
      tag: "Registration",
      title: "Denver Wolves join the men's tournament and the format is confirmed",
      img: "assets/photos/news-denver-2026-12.jpg",
      alt: "Denver Wolves Handball Club crest in front of the Golden Gate Bridge",
      body: [
        "The Denver Wolves have registered for the men's tournament at CalCup XX, which takes place from January 29 to 31, 2027, at Centerville Middle School in Fremont. Seven men's teams are now entered: Army West Point, Denver Wolves, Los Angeles Team Handball Club, San Diego Team Handball Club, Seattle Handball Club and the two host teams, San Francisco CalHeat and CalHeat U21.",
        "With this entry the format is confirmed: eight men's teams in two groups of four and four women's teams in one group, 24 games over three days, with every team playing four games. The women's tournament is complete with Army West Point, San Diego Team Handball Club, SoCal Handball Club and San Francisco CalHeat.",
        "One place remains in the men's tournament and goes to the first club whose deposit arrives. Clubs can write to <a href=\"mailto:calcup@calheat.com\">calcup@calheat.com</a>. The tentative game schedule is on the <a href=\"schedule.html\">schedule</a> page."
      ]
    },
    {
      date: "December 2026",
      tag: "Registration",
      title: "Los Angeles Team Handball Club joins the men's tournament",
      img: "assets/photos/news-lathc-2026-12.jpg",
      alt: "Los Angeles Handball Club crest in front of the Golden Gate Bridge",
      body: [
        "Los Angeles Team Handball Club has registered for the men's tournament at CalCup XX, which takes place from January 29 to 31, 2027, at Centerville Middle School in Fremont. The men's field now counts six teams: Army West Point, Los Angeles, San Diego Team Handball Club, Seattle Handball Club and the two host teams, San Francisco CalHeat and CalHeat U21.",
        "Ten of the twelve places in the tournament are now taken. Clubs that would like one of the last two can write to <a href=\"mailto:calcup@calheat.com\">calcup@calheat.com</a>, and the current field is on the <a href=\"registered.html\">registered teams</a> page."
      ]
    },
    {
      date: "December 2026",
      tag: "Registration",
      title: "Army West Point joins the men's tournament",
      img: "assets/photos/news-west-point-2026-12.jpg",
      alt: "Army West Point Team Handball crest in front of the Golden Gate Bridge",
      body: [
        "The Army West Point men's team has registered for CalCup XX, which takes place from January 29 to 31, 2027, at Centerville Middle School in Fremont. The West Point women's team was already entered, so the Academy will compete in both tournaments.",
        "The men's field now counts five teams: Army West Point, San Diego Team Handball Club, Seattle Handball Club and the two host teams, San Francisco CalHeat and CalHeat U21. The current field is on the <a href=\"registered.html\">registered teams</a> page."
      ]
    },
    {
      date: "November 2026",
      tag: "Registration",
      title: "Seattle Handball Club joins the men's tournament",
      img: "assets/photos/news-seattle-2026-11.jpg",
      alt: "Seattle Handball Club crest in front of the Golden Gate Bridge",
      body: [
        "Seattle Handball Club has registered for the men's tournament at CalCup XX, which takes place from January 29 to 31, 2027, at Centerville Middle School in Fremont. Seattle joins San Diego Team Handball Club and the two host teams, San Francisco CalHeat and CalHeat U21, in the men's field.",
        "Entries remain open in both divisions. Clubs that would like to take part can write to <a href=\"mailto:calcup@calheat.com\">calcup@calheat.com</a>, and the current field is on the <a href=\"registered.html\">registered teams</a> page."
      ]
    },
    {
      date: "October 2026",
      tag: "Refereeing",
      title: "Ezekiel McClintock referees a NORCA semifinal in Puerto Rico",
      img: "assets/photos/zeke-norca-2026.jpg",
      alt: "Ezekiel McClintock in his referee jersey",
      body: [
        "Ezekiel McClintock, goalkeeper for CalHeat and one of the referees on the CalCup roster, was appointed to officiate the first semifinal of the North America and Caribbean (NORCA) Championships in Salinas, Puerto Rico. The tournament is an official IHF Trophy event and brings together national teams from across the region.",
        "Semifinal appointments at a continental event go to referees who have been consistent through the group stage, in their decisions, their positioning and the way they manage a game. Zeke earned his place on court with that work, and the club is proud of him.",
        "Many CalHeat members followed the game from home. As one of them put it in the club chat, it was the first time most of us had ever cheered for a referee.",
        "Zeke will be on court again at CalCup XX, from January 29 to 31, 2027, at Centerville Middle School in Fremont. If you would like to start refereeing, test yourself on our <a href=\"refquiz.html\">referee quiz</a> and write to <a href=\"mailto:calcup@calheat.com\">calcup@calheat.com</a>."
      ]
    },
    {
      date: "October 2026",
      tag: "Registration",
      title: "San Diego Team Handball Club enters a men's and a women's team",
      img: "assets/photos/news-san-diego-2026-10.jpg",
      alt: "San Diego Team Handball Club crest in front of the Golden Gate Bridge",
      body: [
        "San Diego Team Handball Club has registered a men's team and a women's team for CalCup XX, which takes place from January 29 to 31, 2027, at Centerville Middle School in Fremont, and has paid both deposits.",
        "With San Diego in, seven teams are registered: San Diego and the two host teams, San Francisco CalHeat and CalHeat U21, in the men's tournament, and Army West Point, San Diego, SoCal Handball Club and San Francisco CalHeat in the women's tournament. The current field is on the <a href=\"registered.html\">registered teams</a> page."
      ]
    }
  ];
  function renderNews(el){ el.innerHTML=newsHTML(); }
  function newsHTML(){
    if(!NEWS.length) return "";
    return '<div class="sec-head"><h2>Club news</h2></div>'+NEWS.map(function(n){
      return '<article class="card news-item">'+
        (n.img?'<img class="news-img" src="'+n.img+'" alt="'+(n.alt||"")+'" loading="lazy">':'')+
        '<div class="news-txt"><div class="news-meta"><span class="news-tag">'+n.tag+'</span> '+n.date+'</div>'+
        '<h3 class="news-title">'+n.title+'</h3>'+
        n.body.map(function(p){return '<p>'+p+'</p>';}).join("")+'</div></article>';
    }).join("");
  }

  /* ---------- lottery ---------- */
  var LOTTERY = {
    headline: "Three jerseys, drawn live at the Sunday finals",
    blurb: "Every ticket backs the tournament and the youth handball programs behind it.",
    prizes: [
      { place:"1st prize", item:"France national team jersey signed by Les Bleues", src:"Signed by the French women&rsquo;s national team. <a href=\"raffle.html#bleues\">Details</a>" },
      { place:"2nd prize", item:"CalHeat jersey signed by Les Bleus", src:"Signed by the French men&rsquo;s national team. <a href=\"raffle.html#bleus\">Details</a>" },
      { place:"3rd prize", item:"Vid Kavti&#269;nik&rsquo;s game-worn USAM N&icirc;mes Gard away jersey", src:"Two-time Champions League winner and EHF Hall of Famer. <a href=\"raffle.html#kavticnik\">Meet Vid</a>" }
    ],
    tickets: [ {name:"Single",price:"$5"}, {name:"3-pack",price:"$12"}, {name:"Team 12-pack",price:"$40"}, {name:"School 20-pack",price:"$60"} ],
    where: "Tickets are sold on site only, at the concession stand, Friday through Sunday noon. No advance sales.",
    draw: "Drawn at the finals ceremony on Sunday. You must be present, or represented by someone holding your ticket, to collect your prize. If a number goes unclaimed, we draw another.",
    pay: "Venmo · PayPal · Zelle accepted"
  };
  function renderLottery(el){
    var L=LOTTERY; if(!L){el.innerHTML="";return;}
    var prizes=L.mystery
      ? '<div class="lot-prize lot-mystery"><span class="lot-q" aria-hidden="true">?</span><div><div class="lot-item">'+L.mystery.item+'</div><div class="muted" style="font-size:12px">'+L.mystery.src+'</div></div></div>'
      : (L.prizes||[]).map(function(p){return '<div class="lot-prize"><div class="lot-place">'+p.place+'</div><div><div class="lot-item">'+p.item+'</div><div class="muted" style="font-size:12px">'+p.src+'</div></div></div>';}).join("");
    var tix=(L.tickets||[]).map(function(t){return '<div class="lot-tix"><span class="lot-tname">'+t.name+'</span><span class="lot-tprice">'+t.price+'</span></div>';}).join("");
    el.innerHTML='<div class="lottery"><span class="lot-badge">Grand-prize lottery</span>'+
      '<h2 class="lot-head">'+L.headline+'</h2><p class="lot-blurb">'+L.blurb+'</p>'+
      '<div class="lot-prizes'+(L.prizes&&L.prizes.length===3?' lot-3':'')+'">'+prizes+'</div>'+
      '<div class="lot-tix-row">'+tix+'</div>'+
      '<div class="lot-meta"><span><i class="ti ti-map-pin"></i> '+L.where+'</span><span><i class="ti ti-trophy"></i> '+L.draw+'</span><span class="lot-pay">'+L.pay+'</span></div></div>';
  }

  /* ---------- concession ---------- */
  function renderConcession(el){
    var C=D.concession; if(!C)return;
    function rows(list){ return list.map(function(it){return '<div class="con-row"><span>'+it.n+'</span><span class="con-p">'+it.p+'</span></div>';}).join(""); }
    function bcard(b){
      var slug=(b.n||"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
      return '<div class="card con-bundle"><div class="cb-vis"><span class="cb-ico">'+BUNDLE_SVG+'</span><img class="cb-img" src="assets/concession/'+slug+'.jpg" alt="'+b.n+'" onerror="this.remove()"></div>'+
        '<div class="con-bname">'+b.n+'</div><div class="muted" style="font-size:13px">'+b.d+'</div><div class="con-bprice">'+b.p+'</div></div>';
    }
    var menu=(C.menu||[]).map(function(g){return '<div class="card"><h3 style="margin:0 0 8px">'+g.group+'</h3><div class="con-list">'+rows(g.items)+'</div></div>';}).join("");
    var bundles=(C.bundles||[]).map(bcard).join("");
    var M=C.merch||{};
    var merchExtras='';
    function gcard(img,name,desc,price){
      var im=img?'<div class="gear-img"><img class="zoomable" src="assets/merch/'+img+'" alt="'+name+'" onerror="this.closest(\'.gear-img\').style.display=\'none\'"></div>':'';
      return '<div class="card gear-card"><span class="preorder-tag">Pre-orders closed</span>'+im+'<div class="gear-name">'+name+'</div><div class="muted" style="font-size:13px">'+desc+'</div><div class="gear-price">'+price+'</div></div>';
    }
    var teeSec='<section class="con-hero card"><div class="con-hero-img"><img class="zoomable" src="assets/merch/calcup-tshirt.jpg" alt="CalCup T-shirt" onerror="this.closest(\'.con-hero\').classList.add(\'noimg\');this.remove()"></div>'+
      '<div class="con-hero-txt"><span class="con-tag">Best seller</span><h2 style="margin:.2em 0">The CalCup tee</h2><p class="muted">Sport-grey heavyweight cotton, three-colour print. Available in <b>men&rsquo;s, women&rsquo;s and kids&rsquo;</b> sizes &mdash; <b>$20</b>, grab yours at the booth.</p></div></section>';
    function capCard(img,label,visor){ return '<div class="card cap-card"><div class="gear-img"><img class="zoomable" src="assets/merch/'+img+'" alt="'+label+'" onerror="this.closest(\'.gear-img\').style.display=\'none\'"></div><div class="gear-name">'+label+'</div><div class="muted" style="font-size:13px">'+visor+' &middot; embroidered CalHeat crest</div><div class="gear-price">$25</div></div>'; }
    var capSec='<section><div class="sec-head"><h2>CalHeat cap</h2><span class="note">two styles &middot; $25 each &middot; at the concession stand</span></div><div class="grid cols-2">'+
      capCard('calheat-cap-flat.jpg','CalHeat cap &mdash; flat visor','Flat visor')+
      capCard('calheat-cap-curved.jpg','CalHeat cap &mdash; curved visor','Curved visor')+
      '</div></section>';
    var gearMsg='<p class="muted" style="max-width:820px;margin:2px 0 14px">Pre-orders are closed and reserved hoodies are handed out at the tournament. A limited number of extra <b>XXth-edition</b> hoodies will be for sale at the booth during the tournament, while they last.</p>';
    var hoodieCard='<div class="card gear-card"><span class="preorder-tag">Limited stock</span><div class="gear-img"><img class="zoomable" src="assets/merch/calcup-hoodie.jpg" alt="Commemorative hoodie" onerror="this.closest(\'.gear-img\').style.display=\'none\'"></div><div class="gear-name">Commemorative hoodie</div><div class="muted" style="font-size:13px">XXth-edition, navy with orange strings</div><div class="gear-price">$79</div></div>';
    var buyCard='<div class="card"><h3 style="margin:0 0 8px">At the booth</h3><ul class="rules" style="margin:0;padding-left:18px"><li>Friday to Sunday at the concession booth</li><li>Limited sizes, first come, first served</li><li>Runs large: try one size down</li><li>Cashless: Venmo, PayPal or Zelle</li></ul></div>';
    var gearSec='<section><div class="sec-head"><h2>Commemorative hoodie</h2><span class="note">limited stock at the booth &middot; XXth edition</span></div>'+gearMsg+'<div class="grid cols-2">'+
      hoodieCard+buyCard+
      '</div></section>';
    var foodSec='<section><div class="sec-head"><h2>Food &amp; drink</h2></div><div class="grid cols-3">'+menu+'</div></section>'+
      '<section><div class="sec-head"><h2>Food bundles</h2><span class="note">save vs. buying separately</span></div><div class="grid cols-3">'+bundles+'</div></section>';
    var merchHead='<section style="padding-top:4px"><div class="sec-head"><h2>Merch</h2><span class="note">gear up &mdash; cashless (Venmo/PayPal/Zelle)</span></div></section>';
    var starterSec='<section><div class="card starter-kit"><div class="sk-txt"><span class="con-tag">Starter kit</span><h3>Fan starter kit</h3><p class="muted">One CalCup tee <b>+</b> a $12 prepaid food &amp; drinks card &mdash; gear up and fuel up in one.</p></div><div class="sk-price"><span class="sk-was">$32 value</span><span class="sk-now">$27</span><span class="sk-save">save 16%</span></div></div></section>';
    function dealCard(o){ return '<div class="deal-card'+(o.theme?' '+o.theme:'')+'">'+(o.save?'<span class="deal-save">Save '+o.save+'</span>':'')+'<div class="deal-vis">'+o.vis+'</div><div class="deal-body"><div class="deal-title">'+o.title+'</div><div class="deal-desc">'+o.desc+'</div><div class="deal-price"><span class="deal-now">'+o.price+'</span>'+(o.value?'<span class="deal-was">'+o.value+'</span>':'')+'</div><div class="deal-cta"><i class="ti '+o.cicon+'"></i> '+o.cta+'</div></div></div>'; }
    var teeImg='<img class="deal-img" src="assets/merch/calcup-tshirt.jpg" alt="CalCup tee" onerror="this.style.display=\'none\'">';
    var hatImg='<img class="deal-img" src="assets/merch/calcup-hat.jpg" alt="CalHeat cap" onerror="this.style.display=\'none\'">';
    var athleteVis='<svg class="deal-svg" viewBox="0 0 160 120" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Banana and sports drink"><path d="M14 70 C 4 44 22 14 60 12 C 44 22 32 42 35 58 C 37 70 48 71 58 65 C 46 78 22 80 14 70 Z" fill="#F4C22B" stroke="#D9A400" stroke-width="2.5" stroke-linejoin="round"/><path d="M58 13 l7 -5 3 6 -7 4 Z" fill="#6b4a1b"/><g transform="translate(102,8)"><rect x="16" y="0" width="16" height="11" rx="3" fill="#A8420C"/><path d="M12 13 h24 a9 9 0 0 1 9 9 v66 a11 11 0 0 1 -11 11 h-20 a11 11 0 0 1 -11 -11 v-66 a9 9 0 0 1 9 -9 Z" fill="#EA6A1E"/><rect x="2" y="44" width="44" height="30" rx="3" fill="#ffffff"/><path d="M26 48 l-10 15 h7 l-4 11 14 -17 h-7 Z" fill="#EA6A1E"/></g></svg>';
    var dealsSec='<section><div class="sec-head"><h2>Bundles &amp; deals</h2><span class="note">grab them at the concession stand</span></div><div class="grid cols-3 deal-grid">'+
      dealCard({theme:'',save:'$10',title:'Family bundle',desc:'3 CalCup tees &mdash; pick your sizes',price:'$50',value:'$60 value',cta:'Concession stand',cicon:'ti-shopping-bag',vis:'<img class="deal-img" src="assets/merch/family-bundle.jpg" alt="Three CalCup tees" onerror="this.style.display=\'none\'">'})+
      dealCard({theme:'',save:'$5',title:'Hat &amp; shirt bundle',desc:'CalHeat cap + CalCup tee',price:'$40',value:'$45 value',cta:'Concession stand',cicon:'ti-shopping-bag',vis:'<img class="deal-img" src="assets/merch/hat-shirt-bundle.jpg" alt="CalHeat cap and CalCup tee" onerror="this.style.display=\'none\'">'})+
      dealCard({theme:'',save:'$5',title:'Welcome bundle',desc:'CalCup tee + $12 prepaid card',price:'$27',value:'$32 value',cta:'Concession stand',cicon:'ti-shopping-bag',vis:'<img class="deal-img" src="assets/merch/welcome-bundle.jpg" alt="CalCup tee and $12 Welcome Bundle prepaid card" onerror="this.style.display=\'none\'">'})+
      dealCard({theme:'deal-orange',save:'',title:'Prepaid card',desc:'Pay $10, get $12 to spend',price:'$10',value:'$12 value',cta:'Concession stand',cicon:'ti-credit-card',vis:'<img class="deal-img" src="assets/merch/prepaid-card.jpg" alt="$12 SF CalHeat prepaid card" onerror="this.style.display=\'none\'">'})+
      dealCard({theme:'',save:'$0.50',title:'Athlete bundle',desc:'Banana + energy bar + sports drink',price:'$4.50',value:'$5 value',cta:'Concession stand',cicon:'ti-bolt',vis:'<img class="deal-img" src="assets/merch/athlete-bundle.jpg" alt="Banana, energy bar and sports drink" onerror="this.style.display=\'none\'">'})+
      '</div></section>';
    var introBlock='<section><p style="font-size:17px;max-width:760px">'+C.intro+'</p>'+(C.card?'<div class="callout" style="margin-top:10px"><b>'+C.card+'</b></div>':'')+'</section>';
    var hoodieHero='<section><div class="merch-hero"><img class="merch-hero-img zoomable" src="assets/merch/hoodie-model.jpg" alt="CalCup XXth-edition commemorative hoodie" onerror="this.closest(\'section\').style.display=\'none\'"></div>'+
      '<div class="merch-hero-cap"><span class="con-tag">New &middot; XXth edition</span><h2 style="margin:.15em 0">Wear the 20th California Cup</h2><p class="muted" style="max-width:640px">The commemorative <b>navy hoodie</b> &mdash; CalHeat crest, orange trim. Pre-orders are closed; a limited number are for sale at the booth during the tournament.</p></div></section>';
    el.innerHTML=hoodieHero+gearSec+'<div id="preorder-anchor"></div>'+teeSec+capSec+dealsSec+introBlock+foodSec;
    // The Netlify pre-order form stays static in concession.html (so Netlify detects it);
    // move it into place directly below the commemorative gear.
    var _pf=document.getElementById('preorder'), _anchor=document.getElementById('preorder-anchor');
    if(_pf&&_anchor){ _anchor.parentNode.replaceChild(_pf,_anchor); } else if(_anchor){ _anchor.parentNode.removeChild(_anchor); }
  }
  function renderConcessionTeaser(el){
    var C=D.concession; if(!C){el.innerHTML="";return;}
    var picks=(C.bundles||[]).slice(0,3).map(function(b){return '<span class="cteas-pick">'+b.n+' <b>'+b.p+'</b></span>';}).join("");
    el.innerHTML='<a class="cteas" href="concession.html"><span class="cteas-txt"><b>Hungry courtside?</b> Grab a bundle at the concession booth</span><span class="cteas-picks">'+picks+'</span><span class="cteas-cta">Full menu →</span></a>';
  }

  /* ---------- "You think you can ref?" quiz ---------- */
  // The server (netlify/functions/refquiz.mjs) holds the IHF Catalogue 2025 question bank, draws
  // each round, times each question and scores it. This page only shows questions and sends picks.
  // Leaderboard: players who verified their email and declared they are not a certified referee.
  var QAPI="/.netlify/functions/refquiz", QTOK="calcup_quiz_tok";
  var QUIZ_PRIZE='<b>Dylan Nahi&rsquo;s game-worn France jersey from EHF EURO 2026</b>'; // one place to change the prize wording
  function qEsc(x){ return String(x==null?"":x).replace(/[<>&"]/g,function(c){return {'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c];}); }
  function qMs(ms){ if(ms==null||isNaN(ms))return "&mdash;"; var s=ms/1000,m=Math.floor(s/60),sec=Math.floor(s%60),t=Math.floor((s*10)%10); return m+":"+("0"+sec).slice(-2)+"."+t; }
  // Sign in in progress (email, so a phone that reloads the page while the player reads the code email
  // comes back to the code form) and the best round played without signing in (added to the board on joining).
  function qKeep(key,maxMs,v){ try{ if(v===undefined){ var x=JSON.parse(localStorage.getItem(key)||"null"); return x&&Date.now()-x.at<maxMs?x:null; } if(v===null) localStorage.removeItem(key); else localStorage.setItem(key,JSON.stringify(v)); }catch(e){} return null; }
  function qPend(v){ return qKeep("calcup_quiz_pending",30*60000,v); }
  function qClaim(v){ return qKeep("calcup_quiz_claim",170*60000,v); }
  // Google refuses sign in from the browsers built into social apps (Instagram, Facebook, TikTok, LinkedIn...),
  // so the button is not shown there and the email code stays the way in.
  function qInApp(){ return /Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|LinkedInApp|Snapchat|Line\/|; wv\)/i.test(navigator.userAgent||""); }
  function qGoogleBtn(box,clientId,cb){
    function go(){ try{ window.google.accounts.id.initialize({client_id:clientId,callback:function(r){ if(r&&r.credential)cb(r.credential); },ux_mode:"popup"});
      window.google.accounts.id.renderButton(box,{theme:"outline",size:"large",text:"continue_with",shape:"pill",width:260}); box.style.display=""; var o=box.nextSibling; if(o)o.style.display=""; }catch(e){} }
    if(window.google&&window.google.accounts&&window.google.accounts.id) return go();
    var sc=document.createElement("script"); sc.src="https://accounts.google.com/gsi/client"; sc.async=true; sc.onload=go; document.head.appendChild(sc);
  }
  function qTok(v){ try{ if(v===undefined) return localStorage.getItem(QTOK)||""; if(v) localStorage.setItem(QTOK,v); else localStorage.removeItem(QTOK); }catch(e){} return v||""; }
  function qCall(op,body,cb){
    var h={"Accept":"application/json"}, t=qTok(); if(t)h.Authorization="Bearer "+t;
    var o={method:body?"POST":"GET",headers:h}; if(body){h["Content-Type"]="application/json"; o.body=JSON.stringify(body);}
    fetch(QAPI+"?op="+op,o).then(function(r){ return r.json().then(function(j){ cb(r.ok?null:(j||{error:"error"}), j); }); })
      .catch(function(){ cb({error:"network",message:"No connection. Check your network and try again."},null); });
  }
  function qOrd(n){ var t=n%100; if(t>=11&&t<=13)return n+'th'; return n+(['th','st','nd','rd'][n%10]||'th'); }
  function qWhen(iso){ try{ return new Date(iso).toLocaleString("en-US",{timeZone:"America/Los_Angeles",weekday:"long",month:"long",day:"numeric",hour:"numeric",minute:"2-digit"})+" Pacific time"; }catch(e){ return ""; } }
  function qBoard(list,meName,phase){
    list=list||[];
    var prac=phase==="practice";
    var head='<div class="quiz-lb-h">'+(prac?'Practice leaderboard':'Weekend leaderboard')+' <span class="lb-live">live</span></div>'+
      (prac?'<div class="muted" style="font-size:12px;text-align:center;margin:-4px 0 8px">Practice only. These scores do not count for the prize and the leaderboard resets at the first game of the tournament.</div>':'');
    if(!list.length) return head+'<div class="muted" style="font-size:13px;text-align:center">No scores yet. Be the first on the board.</div>';
    return head+'<table class="lb"><thead><tr><th>#</th><th style="text-align:left">Player</th><th>Score</th><th>Time</th></tr></thead><tbody>'+
      list.map(function(r){ return '<tr'+(meName&&r.name===meName?' class="me"':'')+'><td>'+r.rank+'</td><td class="lb-name">'+qEsc(r.name)+'</td><td>'+r.score+'/'+r.total+'</td><td>'+qMs(r.ms)+'</td></tr>'; }).join("")+'</tbody></table>'+
      '<div class="muted" style="font-size:11px;text-align:center;margin-top:6px">Best round per player. Ranked by score, then fastest total time.</div>';
  }
  function qRules(closesAt,opensAt){
    return '<details class="quiz-rules"><summary>Leaderboard rules</summary><ul>'+
      '<li>Until the first game of the tournament'+(opensAt?', '+qWhen(opensAt):'')+', scores go on a practice leaderboard that does not count for the prize. The prize leaderboard starts empty at that time.</li>'+
      '<li>Anyone can play. To appear on the leaderboard, verify your email with a 6 digit code, or continue with Google where the button is shown, and choose a nickname. Only your email address is used (see <a href="privacy.html">Privacy</a>). The code is valid for 30 minutes. A round played without signing in can be added when you join from the same phone or computer, within 3 hours.</li>'+
      '<li>No code email? Check your spam folder for a message from calcup@calheat.com or send the code again. You can also write to calcup@calheat.com, and during the tournament the organizers at the concession stand can give you a code.</li>'+
      '<li>Certified referees, in the USA or any other country, can play but cannot appear on the leaderboard or win the prize. The organizers confirm the winner is not a certified referee before awarding it.</li>'+
      '<li>Play as often as you like. Your best round counts. Ties go to the fastest total time.</li>'+
      '<li>Prize: '+QUIZ_PRIZE+' for the top of the board when it closes'+(closesAt?', '+qWhen(closesAt):'')+'.</li>'+
      '<li>The winner must be at the venue, or represented by a proxy, when the prize is awarded at the Sunday finals. Otherwise the prize goes to the next player on the board.</li>'+
      '<li>Nicknames must suit a family event. Not accepted, among others: swear words and crude language, including disguised spellings; insults, slurs or hateful terms about anyone&rsquo;s origin, religion, gender, sexuality or disability; sexual references; references to drugs, alcohol abuse, weapons, violence or extremist groups, symbols and number codes; names that mock or target a player, referee, team or club; names that impersonate a real person, an official or the organizers (for example &ldquo;Referee&rdquo;, &ldquo;CalCup&rdquo; or &ldquo;Admin&rdquo;); email addresses, phone numbers, links or advertising. The organizers may change or remove any nickname, or remove a player from the leaderboard, at their discretion. A removed player cannot win the prize.</li>'+
      '<li>Your email is used only to identify you and, unless you opt out, to tell you when someone takes your place in the top 10. It goes on no mailing list unless you tick the news box.</li>'+
      '</ul></details>';
  }
  function renderQuizBoard(el){
    el.innerHTML='<div class="quiz-lb-wrap"><div class="quiz-lb-h">Weekend leaderboard</div><div class="muted" style="font-size:13px;text-align:center">Loading&hellip;</div></div>';
    qCall("board",null,function(e,j){ el.innerHTML='<div class="quiz-lb-wrap">'+(e?'<div class="muted" style="font-size:13px;text-align:center">The leaderboard is not available right now.</div>':qBoard(j.board,null,j.phase))+'</div>'; });
  }
  function renderRefQuiz(el){
    var me=null, info={}, round=null, q=null, score=0, timer=null, left=0, answered=false, openSign=false, flash="", ROUND=(D.refQuiz&&D.refQuiz.round)||15;
    function intro(){
      el.innerHTML='<div class="quiz quiz-intro"><div class="quiz-badge"><i class="ti ti-flag"></i></div>'+
        '<h2 style="margin:10px 0 4px">You think you can ref?</h2>'+
        '<p class="muted" style="max-width:520px;margin:0 auto 14px">'+ROUND+' questions &middot; <b>15 to 45 seconds each</b>, depending on length. Some questions have more than one correct answer. Questions from the IHF Catalogue of Rules Questions 2025.</p>'+
        '<div class="quiz-prize"><i class="ti ti-trophy"></i> Top the weekend leaderboard and win '+QUIZ_PRIZE+'.'+
          '<div class="quiz-prize-pics"><img class="zoomable" src="assets/photos/donors/nahi-jersey-front.jpg" alt="Dylan Nahi\'s white France jersey, number 31, front" loading="lazy"><img class="zoomable" src="assets/photos/donors/nahi-jersey-back.jpg" alt="Dylan Nahi\'s white France jersey, Nahi 31, back" loading="lazy"></div>'+
          '<div class="quiz-prize-cap">The white number 31 France jersey Dylan Nahi wore at EHF EURO 2026, donated by Guillaume Gille. Tap a photo to enlarge. <a href="donors.html#gille">See all donated jerseys &rarr;</a></div></div>'+
        '<div id="qclosed"></div><div id="qwho"></div>'+
        '<div class="quiz-lb-wrap" id="qlb"><div class="quiz-lb-h">Weekend leaderboard</div><div class="muted" style="font-size:13px;text-align:center">Loading&hellip;</div></div>'+
        '<div id="qrules"></div></div>';
      qCall("board",null,function(e,j){
        info=j||{}; var w=el.querySelector("#qlb"); if(w)w.innerHTML=e?'<div class="muted" style="font-size:13px;text-align:center">The leaderboard is not available right now.</div>':qBoard(info.board,me&&me.name,info.phase);
        var r=el.querySelector("#qrules"); if(r)r.innerHTML=qRules(info.closesAt,info.opensAt);
        var c=el.querySelector("#qclosed");
        if(c&&info.closed)c.innerHTML='<div class="callout" style="margin:0 0 12px">The leaderboard is <b>closed</b>. You can still play for fun.</div>';
        else if(c&&info.phase==="practice")c.innerHTML='<div class="callout" style="margin:0 0 12px"><b>Practice mode.</b> Scores posted now are for practice only and do not count for the prize. The leaderboard resets at the first game of the tournament'+(info.opensAt?', '+qWhen(info.opensAt):'')+', and the prize leaderboard starts empty.</div>';
      });
      if(qTok()) qCall("me",null,function(e,j){ if(e){ if(e.error==="signed_out")qTok(null); me=null; } else me=j; who(); });
      else who();
    }
    function who(){
      var w=el.querySelector("#qwho"); if(!w)return;
      if(me){
        var line='Playing as <b>'+qEsc(me.name)+'</b>'+(me.removed?' &middot; not on the leaderboard (contact calcup@calheat.com)':me.best?' &middot; '+(me.phase==="practice"?'practice best ':'best ')+me.best.score+'/'+me.best.total+(me.rank?' &middot; rank '+me.rank:''):'');
        var pass=(me.passed&&me.passed.length)?'<div class="callout" style="margin:8px auto 0;max-width:460px">Since your last game, '+qEsc(me.passed.slice(0,3).join(", "))+(me.passed.length>3?' and '+(me.passed.length-3)+' more':'')+' passed you.'+(me.rank?' You are now '+qOrd(me.rank)+'.':'')+'</div>':'';
        var fl=flash?'<div class="callout" style="margin:0 auto 8px;max-width:460px">'+flash+'</div>':''; flash="";
        w.innerHTML=fl+'<p style="margin:0 0 4px">'+line+'</p>'+pass+'<div style="margin:14px 0"><button class="btn btn-pri btn-lg" id="qstart">'+(me.best?'Play again':'Start the test')+'</button></div><p class="muted" style="font-size:12px;margin:0"><a href="#" id="qout">Sign out</a></p>';
        w.querySelector("#qstart").addEventListener("click",start);
        w.querySelector("#qout").addEventListener("click",function(ev){ ev.preventDefault(); qCall("logout",{},function(){}); qTok(null); me=null; who(); });
      } else {
        w.innerHTML='<div class="btn-row"><button class="btn btn-pri btn-lg" id="qjoin">Join the leaderboard</button><button class="btn btn-ghost btn-lg" id="qguest">Play without signing in</button></div>'+
          '<p class="muted" style="font-size:12px;margin:-6px 0 0">Without signing in, your score is not saved.</p><div id="qsign"></div>';
        w.querySelector("#qguest").addEventListener("click",start);
        var hide=function(){ var j=w.querySelector("#qjoin"); j.parentNode.style.display="none"; j.parentNode.nextSibling.style.display="none"; };
        w.querySelector("#qjoin").addEventListener("click",function(){ hide(); signStep1(); });
        var pend=qPend();
        if(pend){ hide(); signStep2(pend.email,null,'Enter the 6 digit code sent to <b>'+qEsc(pend.email)+'</b>.'); }
        else if(openSign){ hide(); signStep1(); }
        openSign=false;
      }
    }
    function claimNote(){ var c=qClaim(); return c?'<p class="muted" style="margin:0;font-size:13px">Your round of <b>'+c.score+'/'+c.total+'</b> will be added to the leaderboard when you join.</p>':''; }
    function signStep1(){
      var s=el.querySelector("#qsign");
      s.innerHTML='<div class="quiz-sign">'+claimNote()+'<div id="qgoogle" style="display:none;min-height:44px"></div><p class="muted" style="display:none;font-size:12px;margin:0">or get a code by email</p><label>Your email<input id="qemail" class="quiz-name" type="email" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false" placeholder="you@example.com"></label>'+
        '<button class="btn btn-pri" id="qsend">Email me a code</button><a href="#" id="qcancel" style="font-size:13px">Play without signing in instead</a><div class="quiz-err" id="qerr"></div></div>';
      var inp=s.querySelector("#qemail");
      (function tryG(n){ var box=s.querySelector("#qgoogle"); if(!box||qInApp())return; if(info.google) qGoogleBtn(box,info.google,function(c){ gJoin(c,null); }); else if(n&&info.google===undefined) setTimeout(function(){ tryG(n-1); },700); })(4);
      s.querySelector("#qcancel").addEventListener("click",function(ev){ ev.preventDefault(); start(); });
      function send(){ var em=(inp.value||"").trim(); var b=s.querySelector("#qsend"); b.disabled=true;
        qCall("code",{email:em},function(e,j){ b.disabled=false;
          if(e&&e.error!=="email_failed"&&e.error!=="too_soon"){ s.querySelector("#qerr").textContent=e.message||"Something went wrong."; return; }
          qPend({email:em,at:Date.now()});
          signStep2(em,j&&j.devCode,e&&e.error==="email_failed"?'The code could not be emailed to <b>'+qEsc(em)+'</b> right now.':e?'A code was sent to <b>'+qEsc(em)+'</b> a moment ago.':null); }); }
      s.querySelector("#qsend").addEventListener("click",send);
      inp.addEventListener("keydown",function(ev){ if(ev.key==="Enter")send(); });
    }
    function signStep2(email,dev,notice){
      var s=el.querySelector("#qsign");
      s.innerHTML='<div class="quiz-sign">'+claimNote()+'<p class="muted" style="margin:0">'+(notice||'We sent a 6 digit code to <b>'+qEsc(email)+'</b>.')+' A code is valid for 30 minutes.'+(dev?' (test code '+dev+')':'')+'</p>'+
        '<p class="muted" style="font-size:12px;margin:0">No email after a minute? Check your spam folder for a message from calcup@calheat.com, or <a href="#" id="qresend">send the code again</a>. Wrong address? <a href="#" id="qback">Change email</a>. During the tournament you can also get a code at the concession stand.</p>'+
        '<div class="muted" id="qsent" style="font-size:12px" aria-live="polite"></div>'+
        '<label>Code<input id="qcode" class="quiz-name" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="123456"></label>'+
        '<label>Nickname on the leaderboard<input id="qnick" class="quiz-name" maxlength="18" autocomplete="nickname" spellcheck="false" placeholder="Your nickname"></label><p class="muted" style="font-size:12px;margin:-4px 0 4px">Family friendly, shown publicly. See the leaderboard rules below.</p>'+
        '<label class="quiz-check"><input type="checkbox" id="qnotref" onchange="var e=document.getElementById(\'qerr\');if(e)e.textContent=\'\'"> I am not a certified referee in the USA or any other country.</label>'+
        '<label class="quiz-check"><input type="checkbox" id="qnews"> Send me CalCup and CalHeat news (optional).</label>'+
        '<button class="btn btn-pri" id="qverify">Confirm and join</button><div class="quiz-err" id="qerr"></div></div>';
      s.querySelector("#qback").addEventListener("click",function(ev){ ev.preventDefault(); qPend(null); signStep1(); });
      s.querySelector("#qresend").addEventListener("click",function(ev){ ev.preventDefault(); var m=s.querySelector("#qsent"); m.textContent="Sending...";
        qCall("code",{email:email},function(e){ m.textContent=e?(e.message||"The code could not be sent."):"A new code was sent. Use the most recent one."; if(!e||e.error==="email_failed"||e.error==="too_soon") qPend({email:email,at:Date.now()}); }); });
      s.querySelector("#qverify").addEventListener("click",function(){
        var b=this, er=s.querySelector("#qerr"); er.textContent="";
        if(!s.querySelector("#qnotref").checked){ er.textContent="Certified referees can play without signing in, but cannot join the leaderboard."; return; }
        b.disabled=true;
        var c=qClaim();
        qCall("verify",{email:email,code:s.querySelector("#qcode").value,name:s.querySelector("#qnick").value,notReferee:true,news:s.querySelector("#qnews").checked,round:c?c.round:undefined},function(e,j){
          b.disabled=false; if(e){ er.textContent=e.message||"Something went wrong."; return; }
          joined(j);
        });
      });
    }
    function joined(j){
      qPend(null); qClaim(null);
      if(j.claimed) flash='Your round of <b>'+j.claimed.score+'/'+j.claimed.total+'</b> is on the '+(j.claimed.which==="practice"?'practice ':'')+'leaderboard'+(j.claimed.rank?'. You are <b>'+qOrd(j.claimed.rank)+'</b>.':'.');
      qTok(j.token); qCall("me",null,function(e2,m){ me=e2?{name:j.name}:m; intro(); });
    }
    // Google sign in: the server checks the Google token; a new player then gives a nickname and the declaration.
    function gJoin(cred,extra){
      var s=el.querySelector("#qsign"); if(!s)return;
      var c=qClaim(), body={credential:cred,round:c?c.round:undefined}; if(extra){ body.name=extra.name; body.notReferee=true; body.news=extra.news; }
      var er=s.querySelector("#qerr"); if(er)er.textContent="";
      qCall("google",body,function(e,j){
        if(e){ var x=s.querySelector("#qerr"); if(x)x.textContent=e.message||"Google sign in did not work. Use an email code."; var vb=s.querySelector("#qgverify"); if(vb)vb.disabled=false; return; }
        if(j.need==="profile"){ gProfile(cred,j); return; }
        joined(j);
      });
    }
    function gProfile(cred,j){
      var s=el.querySelector("#qsign");
      s.innerHTML='<div class="quiz-sign">'+claimNote()+'<p class="muted" style="margin:0">Signed in with Google as <b>'+qEsc(j.email)+'</b>. Only your email address is used.</p>'+
        '<label>Nickname on the leaderboard<input id="qnick" class="quiz-name" maxlength="18" autocomplete="nickname" spellcheck="false" placeholder="Your nickname" value="'+qEsc(j.name||"")+'"></label><p class="muted" style="font-size:12px;margin:-4px 0 4px">Family friendly, shown publicly. See the leaderboard rules below.</p>'+
        '<label class="quiz-check"><input type="checkbox" id="qnotref" onchange="var e=document.getElementById(\'qerr\');if(e)e.textContent=\'\'"> I am not a certified referee in the USA or any other country.</label>'+
        '<label class="quiz-check"><input type="checkbox" id="qnews"> Send me CalCup and CalHeat news (optional).</label>'+
        '<button class="btn btn-pri" id="qgverify">Confirm and join</button> <a href="#" id="qback" style="font-size:13px">Use an email code instead</a><div class="quiz-err" id="qerr"></div></div>';
      s.querySelector("#qback").addEventListener("click",function(ev){ ev.preventDefault(); signStep1(); });
      s.querySelector("#qgverify").addEventListener("click",function(){
        var er=s.querySelector("#qerr"); er.textContent="";
        if(!s.querySelector("#qnotref").checked){ er.textContent="Certified referees can play without signing in, but cannot join the leaderboard."; return; }
        this.disabled=true; gJoin(cred,{name:s.querySelector("#qnick").value,news:s.querySelector("#qnews").checked});
      });
    }
    function start(){
      var b=el.querySelector("#qstart")||el.querySelector("#qguest"); if(b)b.disabled=true;
      qCall("start",{},function(e,j){ if(e){ if(b)b.disabled=false; alertBox(e.message||"The quiz is not available right now."); return; } round=j.round; score=0; q=j.question; show(); });
    }
    function alertBox(msg){ var w=el.querySelector("#qwho")||el; var d=document.createElement("div"); d.className="quiz-err"; d.textContent=msg; w.appendChild(d); }
    function show(){
      answered=false; left=q.t;
      var opts=q.a.map(function(t,idx){return '<button class="quiz-opt" data-i="'+idx+'">'+qEsc(t)+'</button>';}).join("");
      el.innerHTML='<div class="quiz"><div class="quiz-top"><span class="quiz-count">Q '+q.n+' / '+q.of+'</span><span class="quiz-score">Score '+score+'</span><span class="quiz-timer" id="qtimer">'+left+'</span></div>'+
        '<div class="quiz-bar"><div class="quiz-bar-in" id="qbar"></div></div>'+
        '<div class="quiz-q">'+qEsc(q.q)+'</div>'+(q.multi?'<div class="quiz-multi">More than one answer is correct. Select every correct answer, then submit.</div>':'')+
        '<div class="quiz-opts">'+opts+'</div>'+(q.multi?'<div style="margin-top:12px"><button class="btn btn-pri" id="qsubmit">Submit</button></div>':'')+'<div class="quiz-fb" id="qfb"></div></div>';
      Array.prototype.forEach.call(el.querySelectorAll(".quiz-opt"),function(b){ b.addEventListener("click",function(){
        if(answered)return;
        if(q.multi){ b.classList.toggle("picked"); b.setAttribute("aria-pressed",b.classList.contains("picked")?"true":"false"); }
        else send([+b.getAttribute("data-i")],false); }); });
      if(q.multi) el.querySelector("#qsubmit").addEventListener("click",function(){ send(picked(),false); });
      var bar=el.querySelector("#qbar"); if(bar){ bar.style.transition="none"; bar.style.width="100%"; void bar.offsetWidth; bar.style.transition="width "+q.t+"s linear"; bar.style.width="0%"; }
      clearInterval(timer); timer=setInterval(function(){ left--; var t=el.querySelector("#qtimer"); if(t)t.textContent=Math.max(0,left); if(left<=0){ clearInterval(timer); if(!answered) send(q.multi?picked():[],true); } },1000);
    }
    function picked(){ var p=[]; Array.prototype.forEach.call(el.querySelectorAll(".quiz-opt.picked"),function(b){p.push(+b.getAttribute("data-i"));}); return p; }
    function send(picks,timedOut){
      if(answered)return; answered=true; clearInterval(timer);
      Array.prototype.forEach.call(el.querySelectorAll(".quiz-opt"),function(b){ b.disabled=true; });
      var sb=el.querySelector("#qsubmit"); if(sb)sb.disabled=true;
      qCall("answer",{round:round,picks:picks},function(e,r){
        if(e){ el.querySelector("#qfb").innerHTML='<b>'+qEsc(e.message||"Connection problem.")+'</b> <button class="btn btn-ghost" id="qrestart">Back to start</button>'; el.querySelector("#qrestart").addEventListener("click",intro); return; }
        score=r.score;
        Array.prototype.forEach.call(el.querySelectorAll(".quiz-opt"),function(b){ var i=+b.getAttribute("data-i"), ok=r.correct.indexOf(i)>=0, was=picks.indexOf(i)>=0;
          b.classList.remove("picked"); if(ok)b.classList.add("correct"); if(was&&!ok)b.classList.add("wrong"); });
        if(sb)sb.parentNode.removeChild(sb);
        var st=el.querySelector(".quiz-score"); if(st)st.textContent="Score "+score;
        var head=r.ok?"Correct! ":((timedOut||r.late)?"Time&rsquo;s up! ":"Nope. ");
        el.querySelector("#qfb").innerHTML='<b>'+head+'</b>'+qEsc(r.why)+'<div class="muted" style="font-size:12px;margin-top:6px">Take your time. The clock is paused while you read.</div><div style="margin-top:10px"><button class="btn btn-pri" id="qnext">'+(r.last?"Finish":"Next &rarr;")+'</button></div>';
        el.querySelector("#qnext").addEventListener("click",function(){
          if(r.last){ finish(r); return; }
          this.disabled=true;
          qCall("next",{round:round},function(e2,j){ if(e2){ alertBox(e2.message||"Connection problem."); return; } q=j.question; show(); });
        });
      });
    }
    function finish(r){
      var f=r.final, x=f.score/f.total, g=x>=0.86?["Certified referee","You could officiate the final."]:x>=0.6?["Table official","Strong rules knowledge."]:x>=0.33?["Rookie","Keep studying the rulebook."]:["Spectator","Best leave the whistle to the pros!"];
      var board=r.which==="practice"?'practice board':'board';
      var canKeep=r.unranked==="guest"&&!info.closed;
      if(canKeep){ var old=qClaim(); if(!old||f.score>old.score||(f.score===old.score&&f.ms<old.ms)) qClaim({round:round,score:f.score,total:f.total,ms:f.ms,at:Date.now()}); }
      var note=r.unranked==="guest"?(canKeep?'You played without signing in. Join the leaderboard now and this score goes on the board.':'You played without signing in, so this score is not on the leaderboard.'):r.unranked==="closed"?'The leaderboard is closed. This round was for fun.':
        r.unranked==="removed"?'Your scores are not on the leaderboard. Contact calcup@calheat.com if you think this is a mistake.':
        (r.improved?'New personal best. You are <b>'+qOrd(r.rank)+'</b> on the '+board+'.':'Your best round ('+r.best.score+'/'+r.best.total+', '+qMs(r.best.ms)+') still counts. You are <b>'+qOrd(r.rank)+'</b> on the '+board+'.');
      el.innerHTML='<div class="quiz quiz-result"><div class="quiz-bigscore"><span class="bs-num">'+f.score+'</span> / '+f.total+'</div><h2 style="margin:8px 0 2px">'+g[0]+'</h2><p class="muted" style="margin:0 0 4px">'+g[1]+' Time: '+qMs(f.ms)+'.</p>'+
        '<p style="margin:6px 0 0">'+note+'</p>'+
        '<div class="quiz-lb-wrap">'+qBoard(r.board,me&&me.name,r.which==="practice"?"practice":"prize")+'</div>'+
        (canKeep?'<div style="margin-top:12px"><button class="btn btn-pri btn-lg" id="qkeep">Join the leaderboard with this score</button></div>':'')+
        '<div style="margin-top:14px"><button class="btn '+(canKeep?'btn-ghost':'btn-pri')+'" id="qretry">Play again</button> <a class="btn btn-ghost" href="referees.html">Meet the real refs</a></div></div>';
      el.querySelector("#qretry").addEventListener("click",function(){ if(me) qCall("me",null,function(e,m){ if(!e)me=m; intro(); }); else intro(); });
      var kb=el.querySelector("#qkeep"); if(kb) kb.addEventListener("click",function(){ openSign=true; intro(); });
    }
    intro();
  }

  /* ---------- hero photo backgrounds (graceful: navy stays if photo missing) ---------- */
  function applyHeroPhotos() {
    var el = document.querySelector("[data-hero]");
    if (!el) return;
    var base = el.getAttribute("data-hero").replace(/\.[^.]+$/, "");
    var exts = ["jpg", "jpeg", "png"], i = 0;
    var layer = document.createElement("div");
    layer.className = "page-photo";
    document.body.appendChild(layer);
    (function tryNext() {
      if (i >= exts.length) return;
      var src = "assets/photos/" + base + "." + exts[i++];
      var img = new Image();
      img.onload = function () {
        layer.style.backgroundImage = "linear-gradient(rgba(246,248,250,.78), rgba(246,248,250,.82)), url('" + src + "')";
      };
      img.onerror = tryNext;
      img.src = src;
    })();
  }

  function init() {
    renderNav();          // top nav from SECTIONS (every page)
    renderExplore();      // home "Explore" grid from the same SECTIONS
    setupZoom();          // click-to-zoom product images
    var b = document.getElementById("burger");
    if (b) b.addEventListener("click", function () { document.getElementById("menu").classList.toggle("open"); });

    // Site-wide contact footer (every page)
    if (!document.querySelector(".site-foot")) {
      var _ft = document.createElement("footer");
      _ft.className = "site-foot";
      _ft.innerHTML = '<div class="wrap">Questions? Contact the organizing committee at <a href="mailto:calcup@calheat.com">calcup@calheat.com</a> &middot; Hosted by San Francisco CalHeat &middot; <a href="privacy.html">Privacy</a></div>';
      document.body.appendChild(_ft);
    }

    // Shared "you think you can ref?" ribbon — one source of truth for every page.
    var _rbt = document.querySelector(".refbar .refbar-txt");
    if (_rbt) _rbt.innerHTML = '<i class="ti ti-flag"></i> <b>You think you can ref?</b> Timed rules quiz. Top the weekend board and win <b>Dylan Nahi&rsquo;s game-worn France jersey</b>.';

    // Preview gate — see PREVIEW_MODE switch at the top of this file.
    // Organizers can test the quiz before launch with refquiz.html?preview=quiz (not linked anywhere).
    // Same for the coaches and referees page during a voting rehearsal: vote.html?preview=vote.
    var _qprev = (/[?&]preview=quiz\b/.test(location.search) && currentPage() === "refquiz.html") ||
      (/[?&]preview=vote\b/.test(location.search) && currentPage() === "vote.html") ||
      (/[?&]preview=stats\b/.test(location.search) && currentPage() === "live.html"); // match center for the scoring table while stats are hidden
    if (PREVIEW_MODE) {
      if (!QUIZ_LIVE) {
        var _rb = document.querySelector(".refbar"); if (_rb) _rb.remove(); // quiz opens with the rest of the site
        var _rq = document.getElementById("refquiz"); if (!_qprev && _rq && _rq.closest(".wrap")) _rq.closest(".wrap").remove(); // referee page is live, its quiz section is not
      }
      if (!_qprev && LIVE_PAGES.indexOf(currentPage()) < 0) {
        var _start = document.querySelector(".hero") || document.querySelector("header");
        if (_start) {
          var _n = _start.nextSibling;
          while (_n) {
            var _nx = _n.nextSibling;
            if (!(_n.nodeType === 1 && (_n.tagName === "SCRIPT" || _n.className === "site-foot"))) _n.parentNode.removeChild(_n);
            _n = _nx;
          }
        }
        var _g = document.createElement("div");
        _g.className = "wrap";
        _g.innerHTML = '<section class="gate"><div class="gate-q"><i class="ti ti-lock"></i></div><h2>This page goes live as we get closer to CalCup 2027</h2><p class="muted">Schedule, teams and results open closer to the tournament: Jan 29 to 31, 2027 &middot; Fremont, CA.</p><div class="gate-ctas"><a class="gate-cta" href="concession.html"><i class="ti ti-shopping-bag"></i> Merch &amp; concession &rarr;</a><a class="gate-cta" href="raffle.html">'+TICKET_SVG+' Raffle prizes &rarr;</a><a class="gate-cta" href="toolkit.html"><i class="ti ti-tools"></i> Organizing a tournament? Free toolkit &rarr;</a></div></section>';
        if (currentPage() === "index.html") {
          // Home only: raffle announcement above the preview notice
          _g.innerHTML = '<a class="home-toolkit" href="toolkit.html"><span class="ht-ico"><i class="ti ti-tools"></i></span><span class="ht-txt"><b>Organizing a handball tournament?</b> Our free organizer toolkit shares what we use to run CalCup: AI prompts, the Excel master workbook and the website starter code, with honest estimates of the time and cost involved.</span><span class="ht-cta">Open the toolkit &rarr;</span></a>' + '<a class="home-raffle" href="raffle.html"><span class="hr-ico">'+TICKET_SVG+'</span><span class="hr-txt"><b>Enter our raffle at the tournament</b> for a chance to win one of three jerseys: a France jersey signed by Les Bleues, a CalHeat jersey signed by Les Bleus, or Vid Kavti&#269;nik&rsquo;s game-worn N&icirc;mes jersey.</span><span class="hr-cta">See the prizes &rarr;</span></a>' +
            '<section class="home-news">' + newsHTML() + '</section>' +
            '<section class="home-reg"><div class="sec-head"><h2>Registered teams</h2><a class="note" href="registered.html">Full page &rarr;</a></div>' + registeredHTML() + '</section>' + _g.innerHTML;
        }
        if (_start && _start.parentNode) _start.parentNode.insertBefore(_g, _start.nextSibling); else document.body.appendChild(_g);
        return; // skip all data rendering on gated pages
      }
    }

    // home
    var f = featured(); if (document.getElementById("featured") && f) set("featured", gameCardHTML(f));
    if (document.getElementById("top-m")) set("top-m", leaderHTML(topScorers("M", 5)));
    if (document.getElementById("top-w")) set("top-w", leaderHTML(topScorers("W", 5)));
    if (document.getElementById("topgk-m")) set("topgk-m", keeperHTML("M", 5));
    if (document.getElementById("topgk-w")) set("topgk-w", keeperHTML("W", 5));
    if (document.getElementById("sched-preview")) {
      var now = new Date();
      // Next two games that haven't started yet by the actual date & time — excludes any game currently live.
      var upcoming = chronSorted().filter(function (g) { var d = gameDate(g); return d ? d > now : true; });
      var next = upcoming.slice(0, 2);
      if (!next.length) next = chronSorted().slice(-2);
      set("sched-preview", previewRows(next));
    }

    // standings
    var MEN_Q = [{t:"Championship · 1st/2nd place final",c:true},{t:"Plays 3rd/4th place",c:false},{t:"Plays 5th/6th place",c:false},{t:"Plays 7th/8th place",c:false}];
    var WOMEN_Q = [{t:"Championship · 1st/2nd place final",c:true},{t:"Championship · 1st/2nd place final",c:true},{t:"Plays 3rd/4th place",c:false},{t:"Plays 3rd/4th place",c:false}];
    if (document.getElementById("tbl-ma") && !games.some(function (g) { return g.status === "final"; })) {
      var _sk = document.querySelector(".hero .kicker"), _ss = document.querySelector(".hero .sub"), open8 = teams.some(function (t) { return t.id === "men-8"; });
      if (_sk) _sk.textContent = "Round-robin groups";
      if (_ss) _ss.style.maxWidth = "720px"; // clear of the logo
      if (_ss) _ss.textContent = "The groups for CalCup 2027. The tables fill in from the first game on Friday, January 29." + (open8 ? " M8 is the last men\u2019s place, still open." : "");
    }
    if (document.getElementById("tbl-ma")) set("tbl-ma", tableHTML("M", "A", MEN_Q));
    if (document.getElementById("tbl-mb")) set("tbl-mb", tableHTML("M", "B", MEN_Q));
    if (document.getElementById("tbl-w")) set("tbl-w", tableHTML("W", "W", WOMEN_Q));

    // scorers (full)
    if (document.getElementById("scorers-m")) set("scorers-m", leaderHTML(topScorers("M")));
    if (document.getElementById("scorers-w")) set("scorers-w", leaderHTML(topScorers("W")));
    if (document.getElementById("keepers-m")) set("keepers-m", keeperHTML("M"));
    if (document.getElementById("keepers-w")) set("keepers-w", keeperHTML("W"));

    // schedule
    var sc = document.getElementById("schedule"); if (sc) { renderSchedule(sc); var _hs = PREVIEW_MODE && document.querySelector(".hero .sub"); if (_hs) _hs.textContent = "Tentative schedule: throw-off times, one court. Results update after every game."; }
    document.querySelectorAll("[data-filter]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var f = btn.getAttribute("data-filter");
        document.querySelectorAll("[data-filter]").forEach(function (x) { x.classList.toggle("on", x === btn); });
        document.querySelectorAll(".grow").forEach(function (r) {
          r.style.display = (f === "all" || r.getAttribute("data-div") === f) ? "" : "none";
        });
        document.querySelectorAll(".dayblock").forEach(function (db) {
          var any = Array.prototype.some.call(db.querySelectorAll(".grow"), function (r) { return r.style.display !== "none"; });
          db.style.display = any ? "" : "none";
        });
      });
    });

    // teams / referees / sponsors / history
    var td = document.getElementById("teams-dir"); if (td) renderTeamsDirectory(td);
    var tdet = document.getElementById("team-detail"); if (tdet) renderTeamDetail(tdet);
    var rfp = document.getElementById("referees"); if (rfp) renderReferees(rfp);
    var spn = document.getElementById("sponsors"); if (spn) renderSponsors(spn);
    var his = document.getElementById("history"); if (his) renderHistory(his);
    var phy = document.getElementById("physio"); if (phy) renderPhysio(phy);
    var reg = document.getElementById("registered"); if (reg) renderRegistered(reg);
    var prs = document.getElementById("press"); if (prs) renderPress(prs);
    var nws = document.getElementById("news"); if (nws) renderNews(nws);
    var lot = document.getElementById("lottery"); if (lot) renderLottery(lot);
    var cot = document.getElementById("concession-teaser"); if (cot) renderConcessionTeaser(cot);
    var con = document.getElementById("concession"); if (con) renderConcession(con);
    var rq = document.getElementById("refquiz"); if (rq) renderRefQuiz(rq);
    var qlb = document.getElementById("quiz-leaderboard"); if (qlb) renderQuizBoard(qlb);
    applyHeroPhotos();

    // watch
    var w = document.getElementById("watch"); if (w) renderWatch(w);
    var sb = document.getElementById("stream-btn"); if (sb && M.streamUrl) sb.setAttribute("href", M.streamUrl);
  }
  if (document.readyState !== "loading") init();
  else document.addEventListener("DOMContentLoaded", init);
})();
