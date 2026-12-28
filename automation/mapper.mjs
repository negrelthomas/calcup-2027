// Pure mapping: master workbook rows -> CALCUP dynamic sections. Reader-agnostic.
// Input: sheets = { "Sheet Name": rows[][] } (row 0 may be junk; we find header by name)
const TEAM_ID = {
  "Calheat":"ch-orange","Boston TH":"boston","Seattle":"seattle","LATHC":"lathc",
  "Denver Wolves":"denver","San Diego M":"sd-m","Calheat U21":"ch-blue","West Point - Army M":"army-m",
  "Calheat W":"ch-w","Massif SLC":"massif","NYC":"nyc","San Diego W":"sd-w","West Point - Army W":"army-w",
  "SoCal W":"socal-w",
  // Placeholder for the last open men's slot (8M+4W), shown as "M8" in the workbook since Dec 19, 2026. Drop once the real team registers.
  "Men Team 8":"men-8", "M8":"men-8"
};
// Field size of the active format (8 men + 4 women). Change here if the format changes.
const EXPECTED_TEAMS = 12;
const idOf = (name) => TEAM_ID[String(name||"").trim()] || null;
const DAYS = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];

function findHeader(rows, must){ // returns {r, idx:{headerName:colIndex}}
  for(let r=0;r<Math.min(rows.length,8);r++){
    const row=(rows[r]||[]).map(c=>String(c==null?"":c).trim());
    if(must.every(m=>row.includes(m))){
      // first occurrence wins: Teams Master repeats "Team Name" and "Short Name" in the Team Styles
      // table (O:R) on the same header row, and the last occurrence used to point mapTeams at it
      const idx={}; row.forEach((h,i)=>{ if(h && idx[h]==null) idx[h]=i; }); return {r, idx};
    }
  }
  throw new Error("header not found; need: "+must.join(", "));
}
const val=(row,idx,name)=> (idx[name]==null?null:row[idx[name]]);

function fmtTime(v){
  if(v==null||v==="") return "";
  if(typeof v==="number"){ var frac=v-Math.floor(v); var mins=Math.round(frac*1440); var h=Math.floor(mins/60), m=mins%60; var ap=h<12?"AM":"PM"; var hh=h%12; if(hh===0)hh=12; return hh+":"+String(m).padStart(2,"0")+" "+ap; }
  var s=String(v).trim(); var mt=s.match(/(\d{1,2}):(\d{2})/); if(mt){ var H=+mt[1],M=+mt[2]; var ap2=H<12?"AM":"PM"; var HH=H%12; if(HH===0)HH=12; return HH+":"+String(M).padStart(2,"0")+" "+ap2; }
  return s;
}
function excelDate(v){ if(typeof v==="number") return new Date(Date.UTC(1899,11,30)+Math.round(v)*86400000); var d=new Date(v); return isNaN(d)?null:d; }
function dayOf(v){ var d=excelDate(v); return d?(DAYS[d.getUTCDay()]||""):""; }

export function mapTeams(sheets){
  const rows=sheets["Teams Master"]; const {r,idx}=findHeader(rows,["TeamID","Short Name","Division","Group Code"]);
  const out=[];
  for(let i=r+1;i<rows.length;i++){ const row=rows[i]||[]; const short=val(row,idx,"Short Name"); if(!short) continue;
    const id=idOf(short); if(!id) continue;
    out.push({ id, name:String(short).trim(),
      division: String(val(row,idx,"Division")||"").startsWith("W")?"W":"M",
      group: String(val(row,idx,"Group Code")||"").trim().charAt(0),
      jersey: { home:String(val(row,idx,"Jersey Color Home")||"").trim(), away:String(val(row,idx,"Jersey Color Away")||"").trim() } });
  }
  return out;
}

// Team Styles table (Teams Master O:R): every team CalHeat knows, registered or not, with
// short name and jerseys. Not the registered field (that is mapTeams). Used where a team
// that is not registered still needs a name, for example practice games in the scorer app.
export function mapTeamStyles(sheets){
  const rows=sheets["Teams Master"]; if(!rows||!rows.length) return [];
  for(let r=0;r<Math.min(rows.length,8);r++){
    const row=(rows[r]||[]).map(c=>String(c==null?"":c).trim());
    const sn=row.indexOf("Short Name"), sn2=row.indexOf("Short Name", sn+1);
    if(sn<0||sn2<0) continue;
    const jh=row.indexOf("Jersey Home"), ja=row.indexOf("Jersey Away");
    const out=[], seen={};
    for(let i=r+1;i<rows.length;i++){ const x=rows[i]||[]; const id=idOf(x[sn2]); if(!id||seen[id]) continue; seen[id]=1;
      out.push({ id, name:String(x[sn2]).trim(), jersey:{ home:jh<0?"":String(x[jh]||"").trim(), away:ja<0?"":String(x[ja]||"").trim() } }); }
    return out;
  }
  return [];
}

// Scores from the scoring app (live function, op=finals) into Games Schedule, cols "Score Team A/B".
// games   = { "12": {a, b, phase:"end", teamA, teamB} }   games at Full time in the app
// written = { "12": {a, b} }                               scores this pipeline already wrote
// Rules: an empty pair of cells takes the app score. Cells that still hold what the pipeline wrote
// take a later app correction. Anything else was typed by hand and wins: the app score is reported,
// never written. Teams must match the workbook row (sides swapped are turned around), so a score is
// never written to the wrong game. Returns { writes, apply(), record, notes, warnings }.
// Numbers also stand in the Game # column of the tables under the schedule (game parameters, total games).
// Only a row with a division is a game.
const isGameRow=(row,idx)=>{ const no=(row||[])[idx["Game #"]]; if(no==null||String(no).trim()===""||isNaN(Number(no))) return false;
  return idx["Div."]==null||String((row||[])[idx["Div."]]||"").trim()!==""; };
export function planAppScores(sheets, games, written, cleared){
  const rows=sheets["Games Schedule"]; const {r,idx}=findHeader(rows,["Game #","NameTeam A","NameTeam B","Score Team A","Score Team B"]);
  const cA=idx["Score Team A"], cB=idx["Score Team B"];
  const out={ writes:[], record:{}, gone:{}, notes:[], warnings:[], cells:[] };
  const empty=(v)=>v==null||String(v).trim()==="";
  const known=(x)=>!!x&&!/^tbd-/.test(x);
  const byNo={};
  for(let i=r+1;i<rows.length;i++){ if(isGameRow(rows[i],idx)) byNo[String(Number(rows[i][idx["Game #"]]))]=i; }
  for(const no of Object.keys(games||{}).sort((x,y)=>Number(x)-Number(y))){
    const g=games[no];
    if(!g||g.practice||g.phase!=="end"||!/^[0-9]{1,3}$/.test(no)) continue;
    const i=byNo[String(Number(no))];
    if(i==null){ out.warnings.push("Game "+no+": in the scoring app but not in Games Schedule, score not written."); continue; }
    let a=Number(g.a), b=Number(g.b), swapped=false;
    if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<0||a>99||b>99){ out.warnings.push("Game "+no+": app score "+g.a+"-"+g.b+" is not valid, not written."); continue; }
    const row=rows[i];
    const rowA=idOf(row[idx["NameTeam A"]]), rowB=idOf(row[idx["NameTeam B"]]);
    if(!rowA||!rowB){ out.warnings.push("Game "+no+": teams not set in Games Schedule yet ("+(row[idx["NameTeam A"]]||"TBD")+" v "+(row[idx["NameTeam B"]]||"TBD")+"), score "+a+"-"+b+" waits for the next run."); continue; }
    if(known(g.teamA)&&known(g.teamB)){
      if(g.teamA===rowB&&g.teamB===rowA&&rowA!==rowB){ [a,b]=[b,a]; swapped=true; }
      else if(!(g.teamA===rowA&&g.teamB===rowB)){ out.warnings.push("Game "+no+": app has "+g.teamA+" v "+g.teamB+", workbook has "+rowA+" v "+rowB+". Score "+g.a+"-"+g.b+" not written, check the game number."); continue; }
    } else out.notes.push("Game "+no+": app opened before the teams were known, matched on the game number.");
    const curA=row[cA], curB=row[cB], mine=(written||{})[no];
    const same=(x,y)=>!empty(x)&&!empty(y)&&Number(x)===a&&Number(y)===b;
    const ours=mine&&!empty(curA)&&!empty(curB)&&Number(curA)===mine.a&&Number(curB)===mine.b;
    if(same(curA,curB)){ if(!mine||mine.a!==a||mine.b!==b) out.record[no]={a,b}; continue; }
    if(swapped) out.notes.push("Game "+no+": app had the sides swapped, score turned around.");
    if(empty(curA)&&empty(curB)) out.notes.push("Game "+no+": "+a+"-"+b+" from the app.");
    else if(ours) out.notes.push("Game "+no+": corrected in the app from "+curA+"-"+curB+" to "+a+"-"+b+".");
    else { out.warnings.push("Game "+no+": workbook has "+(empty(curA)?"_":curA)+"-"+(empty(curB)?"_":curB)+" typed by hand, app says "+a+"-"+b+". Workbook kept."); continue; }
    if(cB===cA+1) out.writes.push({ sheet:"Games Schedule", r0:i, r1:i, c0:cA, c1:cB, values:[[a,b]] });
    else out.writes.push({ sheet:"Games Schedule", r0:i, r1:i, c0:cA, c1:cA, values:[[a]] },{ sheet:"Games Schedule", r0:i, r1:i, c0:cB, c1:cB, values:[[b]] });
    out.cells.push({i,a,b}); out.record[no]={a,b};
  }
  // Games an organizer cleared in the app: the score the app wrote is taken out, a score typed by hand stays.
  for(const no of Object.keys(cleared||{})){
    if(out.record[no]||((games||{})[no]||{}).phase==="end") continue;
    out.gone[no]=1;
    const i=byNo[String(Number(no))], mine=cleared[no]; if(i==null) continue;
    const curA=rows[i][cA], curB=rows[i][cB];
    if(empty(curA)&&empty(curB)) continue;
    if(empty(curA)||empty(curB)||Number(curA)!==mine.a||Number(curB)!==mine.b){ out.warnings.push("Game "+no+": cleared in the app, workbook has "+(empty(curA)?"_":curA)+"-"+(empty(curB)?"_":curB)+" typed by hand. Workbook kept."); continue; }
    out.notes.push("Game "+no+": cleared in the app, "+mine.a+"-"+mine.b+" taken out.");
    if(cB===cA+1) out.writes.push({ sheet:"Games Schedule", r0:i, r1:i, c0:cA, c1:cB, values:[["",""]] });
    else out.writes.push({ sheet:"Games Schedule", r0:i, r1:i, c0:cA, c1:cA, values:[[""]] },{ sheet:"Games Schedule", r0:i, r1:i, c0:cB, c1:cB, values:[[""]] });
    out.cells.push({i,a:"",b:""});
  }
  out.apply=()=>{ out.cells.forEach(c=>{ rows[c.i][cA]=c.a; rows[c.i][cB]=c.b; }); };
  return out;
}

// Table duty sheet of the site (duty function, op=export) into Games Schedule, cols "Time Keeper" and
// "Score Keeper". table = { "12": {tk:"Name", sk:"Name"} }, "" for an open seat.
// written = { "12-tk": "Name" }: names this pipeline already put in the workbook.
// data.js always follows the site sheet. In the workbook an empty cell takes the name, and a cell that
// still holds what the pipeline wrote follows later changes. Any other name was typed by hand: it is
// reported and left alone. Returns { writes, apply(), record, notes }.
export function planTableDuty(sheets, table, written){
  const rows=sheets["Games Schedule"]; const {r,idx}=findHeader(rows,["Game #","NameTeam A","NameTeam B","Time Keeper","Score Keeper"]);
  const out={ writes:[], cells:[], record:{}, notes:[] };
  for(let i=r+1;i<rows.length;i++){ const row=rows[i]||[]; const no=row[idx["Game #"]];
    if(!isGameRow(row,idx)) continue;
    const t=(table||{})[String(Number(no))]; if(!t) continue;
    [["Time Keeper","tk"],["Score Keeper","sk"]].forEach(([h,s])=>{
      const c=idx[h], k=Number(no)+"-"+s, name=String(t[s]||"").trim(), cur=String(row[c]==null?"":row[c]).trim(), mine=(written||{})[k]||"";
      out.cells.push({i,c,name});
      if(cur===name){ if(name&&mine!==name) out.record[k]=name; return; }
      if(cur&&cur!==mine){ out.notes.push("Game "+no+" "+h+": workbook has "+cur+", site has "+(name||"nobody yet")+". Workbook kept."); return; }
      out.writes.push({ sheet:"Games Schedule", r0:i, r1:i, c0:c, c1:c, values:[[name]] }); out.record[k]=name;
    });
  }
  out.apply=()=>out.cells.forEach(x=>{ rows[x.i][x.c]=x.name; });
  return out;
}

export function mapGames(sheets){
  const rows=sheets["Games Schedule"]; const {r,idx}=findHeader(rows,["Game #","NameTeam A","NameTeam B","Score Team A"]);
  const out=[];
  for(let i=r+1;i<rows.length;i++){ const row=rows[i]||[]; const no=val(row,idx,"Game #");
    if(no==null||no==="" || isNaN(Number(no))) continue;
    const division=String(val(row,idx,"Div.")||"").trim(); if(!division) continue;  // skip helper/junk rows
    const nameA=val(row,idx,"NameTeam A"), nameB=val(row,idx,"NameTeam B");
    const sA=val(row,idx,"Score Team A"), sB=val(row,idx,"Score Team B");
    const played = sA!=null&&sA!==""&&sB!=null&&sB!=="";
    out.push({
      no:Number(no), day:dayOf(val(row,idx,"Date")), time:fmtTime(val(row,idx,"Game time")), court:1,
      division:division, group:String(val(row,idx,"Gr.")||"").trim(),
      teamA: idOf(nameA)||("tbd-"+String(val(row,idx,"Code Team A")||no).toLowerCase()),
      teamB: idOf(nameB)||("tbd-"+String(val(row,idx,"Code Team B")||no).toLowerCase()),
      scoreA: played?Number(sA):null, scoreB: played?Number(sB):null,
      status: played?"final":"upcoming",
      refs: String(val(row,idx,"Referees")||"").trim(),
      // always [timekeeper, scorekeeper], "" when a seat is open, so the game sheet fills the right line
      table: ((t)=>t.some(Boolean)?t:[])([val(row,idx,"Time Keeper"), val(row,idx,"Score Keeper")].map(x=>String(x==null?"":x).trim())),
      jA: String(val(row,idx,"Jersey Color Team A")||"").trim(),
      jB: String(val(row,idx,"Jersey Color Team B")||"").trim(),
      codeA:String(val(row,idx,"Code Team A")||"").trim(), codeB:String(val(row,idx,"Code Team B")||"").trim()
    });
  }
  // The workbook names the teams of the ranking games (codes A1, B2, W3) from the very first result on.
  // The site shows them only once every game of that group has its score. A ranking game that already
  // has a score keeps its teams.
  const open={}; out.forEach(g=>{ if(g.group!=="P"&&g.status!=="final") open[g.group]=1; });
  out.forEach(g=>{ if(g.group==="P"&&g.status!=="final") [["teamA","codeA"],["teamB","codeB"]].forEach(([t,c])=>{
      const m=/^([A-Z])[0-9]+$/.exec(g[c]); if(m&&open[m[1]]) g[t]="tbd-"+g[c].toLowerCase(); });
    delete g.codeA; delete g.codeB; });
  return out;
}

export function mapStandings(sheets){
  const rows=sheets["Standings Engine"]; const {r,idx}=findHeader(rows,["Team","Group","Pts","GF","GA","GD"]);
  const rankIdx = idx["RankInGrp"];
  const byGrp={};
  for(let i=r+1;i<rows.length;i++){ const row=rows[i]||[]; const team=val(row,idx,"Team"); if(!team) continue;
    const g=String(val(row,idx,"Group")||"").trim(); if(!g) continue;
    (byGrp[g]=byGrp[g]||[]).push({ id:idOf(team), name:String(team).trim(), group:g,
      pts:Number(val(row,idx,"Pts"))||0, gf:Number(val(row,idx,"GF"))||0, ga:Number(val(row,idx,"GA"))||0,
      gd:Number(val(row,idx,"GD"))||0, rank: rankIdx!=null?Number(row[rankIdx])||99:99 });
  }
  for(const g in byGrp) byGrp[g].sort((a,b)=>a.rank-b.rank);
  return byGrp;
}

function mapScorerSheet(rows){
  const {r,idx}=findHeader(rows,["Team","First Name","Last Name"]);
  const totName = idx["Total Goals"]!=null ? "Total Goals" : "Total";
  const out=[];
  for(let i=r+1;i<rows.length;i++){ const row=rows[i]||[]; const tot=val(row,idx,totName);
    const team=val(row,idx,"Team"); const fn=val(row,idx,"First Name"), ln=val(row,idx,"Last Name");
    if(!team||(!fn&&!ln)) continue; const goals=Number(tot)||0; if(goals<=0) continue;
    out.push({ player:(String(fn||"").trim()+" "+String(ln||"").trim()).trim(), team:idOf(team)||String(team).trim(), goals });
  }
  return out.sort((a,b)=>b.goals-a.goals);
}
export function mapScorers(sheets){ return { M: mapScorerSheet(sheets["Individuals Stats Men"]), W: mapScorerSheet(sheets["Individuals Stats Women"]) }; }

// Leaderboards. For each game at Full time in the scoring app: goals by jersey number, and saves and shots on
// target faced by the goalkeeper in goal (empty net goals left out). Names come from the rosters. A team's game
// that is not in the app (kept on paper) counts from its Game N column of Individuals Stats, typed by hand.
// Goalkeepers rank on save percentage, then on saves. To be ranked, a goalkeeper must have faced at least
// KEEPER_MIN_SHARE of the shots on target against the team, so one save on one shot does not lead the list.
export const KEEPER_MIN_SHARE=0.25;
export function planLeaders(sheets, games, teams, rosters, appGames){
  const div={}; (teams||[]).forEach(t=>{ div[t.id]=t.division; });
  const goals={}, keep={}, faced={}, warnings=[], inApp={}; // inApp[team]={game no}
  const known=(x)=>!!x&&!/^tbd-/.test(x);
  const nameOf=(team,n)=>{ const p=((rosters||{})[team]||[]).find(x=>!x.official&&x.n!=null&&String(x.n)===String(n)); return p?p.name:null; };
  const list=(games||[]).slice().sort((a,b)=>a.no-b.no);
  for(const g of list){
    const f=(appGames||{})[String(g.no)]; if(!f||f.phase!=="end"||f.practice||!f.stats) continue;
    if(!known(g.teamA)||!known(g.teamB)){ warnings.push("Game "+g.no+": teams not set in Games Schedule yet, players wait for the next run."); continue; }
    let side={A:g.teamA,B:g.teamB};
    if(known(f.teamA)&&known(f.teamB)&&!(f.teamA===g.teamA&&f.teamB===g.teamB)){
      if(f.teamA===g.teamB&&f.teamB===g.teamA) side={A:g.teamB,B:g.teamA};
      else { warnings.push("Game "+g.no+": app and schedule have different teams, players not counted."); continue; }
    }
    for(const s of ["A","B"]){
      const team=side[s], st=f.stats[s]||{g:{},k:{}};
      (inApp[team]=inApp[team]||{})[g.no]=1;
      Object.keys(st.g).forEach(n=>{ const k=team+"|"+n; goals[k]=(goals[k]||0)+st.g[n]; if(!nameOf(team,n)) warnings.push("Game "+g.no+": "+team+" number "+n+" scored but is not on the roster."); });
      Object.keys(st.k).forEach(n=>{ const k=team+"|"+n, x=keep[k]=keep[k]||{s:0,f:0}; x.s+=st.k[n][0]; x.f+=st.k[n][1]; faced[team]=(faced[team]||0)+st.k[n][1]; });
      const ns=(f.stats.noShooter||{})[s], nk=(f.stats.noKeeper||{})[s];
      if(ns) warnings.push("Game "+g.no+": "+ns+" goal(s) of "+team+" without a shooter, not in the top scorers.");
      if(nk) warnings.push("Game "+g.no+": "+nk+" shot(s) on target against "+team+" with no goalkeeper set.");
    }
  }
  const paperName={};
  for(const tab of ["Individuals Stats Men","Individuals Stats Women"]){
    const rows=sheets[tab]; if(!rows) continue; const {r,idx}=findHeader(rows,["Team","First Name","Last Name"]);
    const jc=idx["Jersey #"]!=null?idx["Jersey #"]:idx["Jersey"], cols=[1,2,3,4,5].filter(i=>idx["Game "+i]!=null);
    for(let i=r+1;i<rows.length;i++){ const row=rows[i]||[]; const team=idOf(val(row,idx,"Team")); if(!team) continue;
      const nm=(String(val(row,idx,"First Name")||"").trim()+" "+String(val(row,idx,"Last Name")||"").trim()).trim(); if(!nm) continue;
      const mine=list.filter(g=>g.teamA===team||g.teamB===team);
      let sum=0;
      if(!cols.length) sum=Object.keys(inApp[team]||{}).length?0:Number(val(row,idx,idx["Total Goals"]!=null?"Total Goals":"Total"))||0;
      cols.forEach(c=>{ const g=mine[c-1]; if(g&&(inApp[team]||{})[g.no]) return; sum+=Number(row[idx["Game "+c]])||0; });
      if(sum<=0) continue;
      const n=jc!=null&&row[jc]!=null&&String(row[jc]).trim()!==""?String(row[jc]).trim():nm, k=team+"|"+n;
      goals[k]=(goals[k]||0)+sum; paperName[k]=nm; }
  }
  const who=(k)=>{ const p=k.indexOf("|"), team=k.slice(0,p), n=k.slice(p+1); return { team, player:nameOf(team,n)||paperName[k]||("No. "+n) }; };
  const scorers={M:[],W:[]}, keepers={M:[],W:[]};
  Object.keys(goals).forEach(k=>{ const w=who(k), d=div[w.team]; if(d) scorers[d].push({ player:w.player, team:w.team, goals:goals[k] }); });
  Object.keys(keep).forEach(k=>{ const w=who(k), d=div[w.team], x=keep[k]; if(!d||!x.f||x.f<KEEPER_MIN_SHARE*faced[w.team]) return;
    keepers[d].push({ player:w.player, team:w.team, saves:x.s, faced:x.f, pct:Math.round(1000*x.s/x.f)/10 }); });
  const az=(a,b)=>a.player.localeCompare(b.player);
  for(const d of ["M","W"]){ scorers[d].sort((a,b)=>b.goals-a.goals||az(a,b)); keepers[d].sort((a,b)=>b.saves/b.faced-a.saves/a.faced||b.saves-a.saves||az(a,b)); }
  return { scorers, keepers, warnings:[...new Set(warnings)] };
}

export function mapReferees(sheets){
  const rows=sheets["Referees Master"]; const {r,idx}=findHeader(rows,["Pair #","Referee 1","Referee 2"]);
  // Preferred path: group the per-referee rows (Name, Location) by Pair #. The Referee 1 / Referee 2
  // block on the right of the tab is a label table whose rows do not line up with Pair #, so it is
  // only used as a fallback when the tab has no Name column (older layouts, self test).
  const CC={ "usa":"USA", "united states":"USA", "us":"USA", "france":"FRA", "canada":"CAN" };
  const isTbd=(s)=>!s || /tbd/i.test(s);
  const pairs={};
  if(idx["Name"]!=null){
    for(let i=r+1;i<rows.length;i++){ const row=rows[i]||[]; const p=val(row,idx,"Pair #"); if(p==null||p==="") continue;
      const name=String(val(row,idx,"Name")||"").trim(); if(!name) continue;
      const loc=String(val(row,idx,"Location")||"").trim().toLowerCase();
      if(!pairs[p]) pairs[p]={ id:"r"+p, refs:[], country: CC[loc]||"USA" };
      pairs[p].refs.push(name);
    }
  } else {
    for(let i=r+1;i<rows.length;i++){ const row=rows[i]||[]; const p=val(row,idx,"Pair #"); if(p==null||p==="") continue;
      if(!pairs[p]) pairs[p]={ id:"r"+p, refs:[String(val(row,idx,"Referee 1")||"TBD").trim(), String(val(row,idx,"Referee 2")||"TBD").trim()], country:"USA" };
    }
  }
  const BIO={
    USA:"USATH-certified referee pair.",
    CAN:"Referee pair from Edmonton, Alberta, Canada, involved in handball since their high school years. Refereeing together for two and a half years, they have built a strong partnership and gained experience at international and national level, including two IHF Trophy competitions and several Canadian and USA National Championships.",
    FRA:"IHF referee pair designated by the French Handball Federation. Both 30 and from Brittany, they have refereed in the Daikin Starligue, the French first division, for three years, at EHF level since 2024 and at IHF level since July 2026."
  };
  // Pair specific bios, matched on any referee name in the pair (lower case). Falls back to the country line.
  const PAIR_BIO={
    "ezekiel mcclintock": "USATH certified referee pair made up of Zeke, from California and also a goalkeeper for CalHeat, and Tora, who started refereeing in Norway five years ago and has lived in the US for a little over a year. Zeke and Tora have been refereeing together for the past six months, starting with the 2026 Open Nationals in Iowa. Later that year they officiated the first semifinal of the NORCA Championships, an IHF Trophy event in Salinas, Puerto Rico.",
    "tora johnsen": "USATH certified referee pair made up of Zeke, from California and also a goalkeeper for CalHeat, and Tora, who started refereeing in Norway five years ago and has lived in the US for a little over a year. Zeke and Tora have been refereeing together for the past six months, starting with the 2026 Open Nationals in Iowa. Later that year they officiated the first semifinal of the NORCA Championships, an IHF Trophy event in Salinas, Puerto Rico.",
    "halina lehto": "Halina from Finland and Azadeh from Iran form an experienced international refereeing duo sharing a deep passion for handball. Since 2024, they have been officiating across the USA at various tournaments and competitions, including CalCup, League, Fall Classic, USA Open Championship, and USATH Cup and will be officiating at CalCup for the second year in a row.",
    "azadeh ahmadi": "Halina from Finland and Azadeh from Iran form an experienced international refereeing duo sharing a deep passion for handball. Since 2024, they have been officiating across the USA at various tournaments and competitions, including CalCup, League, Fall Classic, USA Open Championship, and USATH Cup and will be officiating at CalCup for the second year in a row."
  };
  return Object.keys(pairs).sort((a,b)=>Number(a)-Number(b)).map(k=>{
    const p=pairs[k]; const tba=p.refs.every(isTbd);
    if(tba){ p.tba=true; p.refs=["TBD","TBD"]; p.bio = p.country==="FRA" ? "First division referee pair, to be announced." : "Referee pair to be announced."; }
    else { const hit=p.refs.map(n=>String(n).trim().toLowerCase()).find(n=>PAIR_BIO[n]); p.bio = hit ? PAIR_BIO[hit] : (BIO[p.country]||BIO.USA); }
    return p;
  });
}

// Rosters Master tab: one row per person. Columns: Team, Type (Player/Official),
// Jersey, First Name, Last Name, Position, Role / Official. Players first, officials after.
export function mapRosters(sheets){
  const rows=sheets["Rosters Master"]; if(!rows||!rows.length) return null;
  let hdr; try{ hdr=findHeader(rows,["Team","Type","First Name","Last Name"]); }catch(e){ return null; }
  const {r,idx}=hdr;
  const roleName = idx["Role / Official"]!=null ? "Role / Official" : (idx["Role"]!=null ? "Role" : null);
  const out={};
  for(let i=r+1;i<rows.length;i++){ const row=rows[i]||[];
    const id=idOf(val(row,idx,"Team")); if(!id) continue;
    const fn=String(val(row,idx,"First Name")||"").trim(), ln=String(val(row,idx,"Last Name")||"").trim();
    if(!fn && !ln) continue;
    const isOfficial=String(val(row,idx,"Type")||"").trim().toLowerCase().indexOf("official")===0;
    const jv=val(row,idx,"Jersey"); const num=(jv==null||jv==="")?null:(isNaN(Number(jv))?String(jv).trim():Number(jv));
    (out[id]=out[id]||[]).push({
      name:(fn+" "+ln).trim(),
      n: isOfficial?null:num,
      pos: isOfficial ? (roleName?String(val(row,idx,roleName)||"").trim():"Official") : String(val(row,idx,"Position")||"").trim(),
      official: isOfficial
    });
  }
  Object.keys(out).forEach(function(id){ out[id].sort(function(a,b){ if(a.official!==b.official) return a.official?1:-1; var an=a.n==null?999:Number(a.n), bn=b.n==null?999:Number(b.n); return an-bn; }); });
  return Object.keys(out).length?out:null;
}

// Registration 2027 tab -> public "Registered teams" list (registered.html + home).
// A team is listed when "Entry Confirmed" is filled, or Status is set (host or deposit paid).
// Display names and logo files are mapped here; an unmapped team falls back to
// assets/logos/<slug>.png and the site shows initials if that file does not exist.
const REG_DISPLAY = {
  "SF Calheat U21":"San Francisco CalHeat U21",
  "San Diego M":"San Diego Team Handball Club", "San Diego W":"San Diego Team Handball Club",
  "West Point - Army M":"Army West Point", "West Point - Army W":"Army West Point",
  "Massif SLC M":"Massif SLC", "Seattle HC":"Seattle Handball Club",
  "LATHC":"Los Angeles Team Handball Club", "LATHC W":"Los Angeles Team Handball Club"
};
const REG_LOGO = {
  "San Francisco CalHeat":"ch-orange", "SF Calheat U21":"ch-blue", "San Francisco CalHeat W":"ch-w",
  "San Diego M":"sd-m", "San Diego W":"sd-w", "West Point - Army M":"army-m", "West Point - Army W":"army-w",
  "Boston Team Handball":"boston", "Denver Wolves":"denver", "LATHC":"lathc", "LATHC W":"lathc",
  "Massif SLC M":"massif", "Massif SLC":"massif", "NYC M":"nyc", "NYC":"nyc", "Seattle HC":"seattle"
};
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"");
export function mapRegistration(sheets){
  const rows=sheets["Registration 2027"]; if(!rows||!rows.length) return null;
  let hdr; try{ hdr=findHeader(rows,["Team","Division","Status"]); }catch(e){ return null; }
  const {r,idx}=hdr; const out={M:[],W:[]};
  for(let i=r+1;i<rows.length;i++){ const row=rows[i]||[];
    const name=String(val(row,idx,"Team")||"").trim(); if(!name) continue;
    const status=String(val(row,idx,"Status")||"").trim();
    const entry=String(val(row,idx,"Entry Confirmed")||"").trim();
    if(!status && !entry) continue;
    const div=String(val(row,idx,"Division")||"").trim().toUpperCase().startsWith("W")?"W":"M";
    const host=String(val(row,idx,"Host Team")||"").trim().toLowerCase()==="yes";
    const display=REG_DISPLAY[name]||name.replace(/\s+[MW]$/,"");
    out[div].push({ name:display, logo:REG_LOGO[name]||slug(display), host });
  }
  ["M","W"].forEach(d=>out[d].sort((a,b)=>a.name.localeCompare(b.name)));
  return out;
}

// ---------------------------------------------------------------------------
// Diagnostics
// ---------------------------------------------------------------------------
// mapTeams silently drops any row whose Short Name is not in TEAM_ID. That is
// why a renamed team shows up only as a count mismatch. auditTeams re-reads the
// same tab and reports what was dropped and why.
const KNOWN_TEAM_NAMES = Object.keys(TEAM_ID);
function showName(s){
  const t = String(s);
  return JSON.stringify(t) + (t !== t.trim() ? " [leading or trailing whitespace]" : "");
}
export function auditTeams(sheets){
  const rows = (sheets && sheets["Teams Master"]) || [];
  let hdr;
  try { hdr = findHeader(rows, ["TeamID","Short Name","Division","Group Code"]); }
  catch(e){ return { matched: [], unknown: [], expected: KNOWN_TEAM_NAMES, readable: false }; }
  const { r, idx } = hdr;
  const matched = [], unknown = [];
  for(let i=r+1; i<rows.length; i++){
    const raw = val(rows[i]||[], idx, "Short Name");
    if(raw == null || String(raw).trim() === "") continue;
    if(idOf(raw)) matched.push(String(raw).trim()); else unknown.push(raw);
  }
  return { matched, unknown, expected: KNOWN_TEAM_NAMES, readable: true };
}
// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------
// strict     - every rule blocks. Publishing wrong standings mid-tournament is
//              worse than publishing nothing. Use from roster lock to wrap-up.
// permissive - only integrity breaches block. Completeness gaps become warnings.
//
// integrity    = the data we have is self-contradictory or unusable.
// completeness = the data we have is fine, there is just less of it.
//
// Returns { mode, errors, warnings }. Non-empty errors must abort the deploy.
export function validate(model, opts){
  const mode = (opts && opts.mode) === "strict" ? "strict" : "permissive";
  const audit = opts && opts.audit;
  const errors = [], warnings = [];
  const teams = (model && model.teams) || [];
  const games = (model && model.games) || [];
  const grp   = (model && model.standings) || {};
  const refs  = (model && model.referees) || [];
  // --- Integrity: fatal in every mode ---
  if(!teams.length) errors.push("no teams mapped from Teams Master");
  const seenId = {};
  teams.forEach(t => {
    if(seenId[t.id]) errors.push("duplicate team id \"" + t.id + "\" (two rows map to the same team)");
    seenId[t.id] = true;
  });
  games.forEach(g => {
    if(!g.teamA || !g.teamB) errors.push("game " + g.no + " missing team");
    if(g.teamA && g.teamA === g.teamB) errors.push("game " + g.no + " has the same team on both sides");
    if(g.status === "final" && (!Number.isFinite(g.scoreA) || !Number.isFinite(g.scoreB)))
      errors.push("game " + g.no + " is marked final but a score is not numeric");
  });
  const seenNo = {};
  games.forEach(g => {
    if(seenNo[g.no]) errors.push("duplicate game number " + g.no);
    seenNo[g.no] = true;
  });
  if(!model || !model.scorers || !model.scorers.M || !model.scorers.W)
    errors.push("scorers missing (check Individuals Stats Men and Individuals Stats Women)");
  // --- Completeness: fatal in strict, advisory in permissive ---
  const soft = mode === "strict" ? errors : warnings;
  if(teams.length !== EXPECTED_TEAMS) soft.push("teams != " + EXPECTED_TEAMS + " (got " + teams.length + ")");
  if(games.length < 20) soft.push("games < 20 (got " + games.length + ")");
  ["A","B","W"].forEach(g => { if(!grp[g] || !grp[g].length) soft.push("standings group " + g + " is empty"); });
  if(refs.length < 3) soft.push("referees < 3 (got " + refs.length + ")");
  // --- Team-name diagnostics: always advisory, they explain the counts above ---
  if(audit){
    if(!audit.readable){
      warnings.push("Teams Master header could not be located for the name audit");
    } else {
      audit.unknown.forEach(n =>
        warnings.push("Teams Master row ignored: " + showName(n) + " is not in the TEAM_ID map"));
      const missing = (audit.expected || []).filter(n => audit.matched.indexOf(n) < 0);
      if(missing.length)
        warnings.push("expected team(s) absent from Teams Master: " + missing.join(", "));
    }
  }
  return { mode, errors, warnings };
}

// ===== MVP / MVG voting =====
// Voters: every named referee (Referees Master) and each team's Official A (Rosters
// Master). One person = one email; a person holding several roles gets one ballot per
// role, and every ballot excludes all teams that person coaches.
// Deadline: court time of the earliest placement game for 1st place (the first final,
// Men or Women) in Games Schedule. Placement number sits in the unnamed column right
// after "Gr.".
// Returns { public, private }: public goes into data.js, private (emails) is pushed to
// the voting function and never published.
const GK_RE=/^(GK|G|GOALKEEPER|GOALIE|GOAL)$/i;
function pacificISO(serial){ // Excel serial (date + time fraction, Pacific wall clock) -> ISO with offset
  if(typeof serial!=="number"||!isFinite(serial)) return null;
  const ms=Math.round((serial-25569)*86400000); // wall clock expressed as if UTC
  const wall=new Date(ms);
  const fmt=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",timeZoneName:"longOffset"});
  const off=(fmt.formatToParts(wall).find(p=>p.type==="timeZoneName")||{}).value||"GMT-08:00";
  const m=off.match(/GMT([+-]\d{2}):?(\d{2})?/); const o=m?(m[1]+":"+(m[2]||"00")):"-08:00";
  return wall.toISOString().slice(0,19)+o;
}
const num=(v)=>{ if(typeof v==="number") return v; const n=Number(v); return isFinite(n)?n:null; };
function shortHash(s){ let h=2166136261; for(const ch of String(s)){ h^=ch.charCodeAt(0); h=Math.imul(h,16777619)>>>0; } return h.toString(36); }
export function playerId(teamId,n,name){ return teamId+"|"+(n==null?"":n)+"|"+String(name).trim(); }

export function mapVoting(sheets, teams){
  const teamDiv={}, teamName={};
  (teams||[]).forEach(t=>{ teamDiv[t.id]=t.division; teamName[t.id]=t.name; });
  Object.keys(TEAM_ID).forEach(n=>{ const id=TEAM_ID[n]; if(!teamName[id]) teamName[id]=n; if(!teamDiv[id]) teamDiv[id]=/\bW$/.test(n)?"W":"M"; });

  // --- deadline + first game ---
  let deadline=null, finalGame=null, firstGame=null;
  try{
    const rows=sheets["Games Schedule"]; const {r,idx}=findHeader(rows,["Game #","Gr.","Court Time","Date"]);
    const placeCol=idx["Gr."]+1;
    for(let i=r+1;i<rows.length;i++){ const row=rows[i]||[];
      const no=num(val(row,idx,"Game #")); const d=num(val(row,idx,"Date")); const t=num(val(row,idx,"Court Time"));
      if(no==null||d==null||t==null||d<40000) continue;
      const when=Math.floor(d)+t; // a time past midnight is stored as 1.xx and rolls to the next day
      if(firstGame==null||when<firstGame) firstGame=when;
      const grp=String(val(row,idx,"Gr.")||"").trim().toUpperCase(); const place=num(row[placeCol]);
      if(grp==="P"&&place===1&&(deadline==null||when<deadline)){ deadline=when; finalGame=no; }
    }
  }catch(e){ /* schedule unreadable: no deadline, function falls back to env VOTE_DEADLINE */ }

  // --- players (from rosters) ---
  const players=[];
  try{
    const rows=sheets["Rosters Master"]; const {r,idx}=findHeader(rows,["Team","Type","First Name","Last Name"]);
    for(let i=r+1;i<rows.length;i++){ const row=rows[i]||[];
      const id=idOf(val(row,idx,"Team")); if(!id) continue;
      if(String(val(row,idx,"Type")||"").trim().toLowerCase()!=="player") continue;
      const name=(String(val(row,idx,"First Name")||"").trim()+" "+String(val(row,idx,"Last Name")||"").trim()).trim(); if(!name) continue;
      const jv=val(row,idx,"Jersey"); const n=(jv==null||jv==="")?null:(isNaN(Number(jv))?String(jv).trim():Number(jv));
      const gk=GK_RE.test(String(val(row,idx,"Position")||"").trim());
      players.push({ id:playerId(id,n,name), team:id, n, name, div:teamDiv[id]||"M", gk });
    }
  }catch(e){}

  // --- voters ---
  const people={}; const missing=[];
  function add(name,email,role){
    name=String(name||"").trim(); if(!name) return;
    const em=String(email||"").split(/[,;\s]+/)[0].trim().toLowerCase();
    if(!em){ missing.push(name+" ("+role.label+")"); }
    const key=em||("noemail:"+name.toLowerCase());
    const p=people[key]||(people[key]={ id:"v"+shortHash(key), name, email:em||null, roles:[], exclude:[] });
    if(!p.roles.some(x=>x.id===role.id)) p.roles.push(role);
    if(role.team&&p.exclude.indexOf(role.team)<0) p.exclude.push(role.team);
  }
  try{
    const rows=sheets["Referees Master"]; const {r,idx}=findHeader(rows,["RefID","Name","Email"]);
    for(let i=r+1;i<rows.length;i++){ const row=rows[i]||[];
      const rid=String(val(row,idx,"RefID")||"").trim(); const name=String(val(row,idx,"Name")||"").trim();
      if(!rid||!name||/tbd/i.test(name)) continue;
      add(name,val(row,idx,"Email"),{ id:"ref-"+rid.toLowerCase(), type:"ref", team:null, label:"Referee", voterTeam:"Referee Crew" });
    }
  }catch(e){}
  try{
    const rows=sheets["Rosters Master"]; const {r,idx}=findHeader(rows,["Team","Type","First Name","Last Name"]);
    const roleCol=idx["Role / Official"]!=null?"Role / Official":"Role";
    for(let i=r+1;i<rows.length;i++){ const row=rows[i]||[];
      if(String(val(row,idx,roleCol)||"").trim().toLowerCase()!=="official a") continue;
      const team=String(val(row,idx,"Team")||"").trim(); const id=idOf(team); if(!id) continue;
      const name=(String(val(row,idx,"First Name")||"").trim()+" "+String(val(row,idx,"Last Name")||"").trim()).trim();
      add(name,val(row,idx,"Email"),{ id:"coach-"+id, type:"coach", team:id, label:"Head coach, "+team, voterTeam:team });
    }
  }catch(e){}
  // A referee who also coaches: the coach exclusions already sit on the same person.
  const voters=Object.values(people);

  // Row order of the MVP Voting tab (its voter rows mirror Voters Master: REF1..REF8, then
  // one Official A per team), so the admin export pastes straight into columns C:E.
  const sheetOrder=[];
  try{
    const rows=sheets["Voters Master"]; const {r,idx}=findHeader(rows,["VoterID","Voter Name","Type","Team"]);
    for(let i=r+1;i<rows.length;i++){ const row=rows[i]||[];
      const vid=String(val(row,idx,"VoterID")||"").trim(); if(!vid||vid.indexOf("---")===0) continue;
      let role=null; const m=vid.match(/^REF(\d+)$/i);
      if(m) role="ref-r"+m[1];
      else { const id=idOf(val(row,idx,"Team")); if(id) role="coach-"+id; }
      sheetOrder.push({ voterId:vid, role, team:String(val(row,idx,"Team")||"").trim() });
    }
  }catch(e){}

  const pub={ deadline:pacificISO(deadline), finalGame, firstGame:pacificISO(firstGame),
    voters:voters.reduce((s,p)=>s+p.roles.length,0) };
  const priv={ deadline:pub.deadline, finalGame, firstGame:pub.firstGame, voters, players,
    teams:Object.keys(teamName).map(id=>({id,name:teamName[id],div:teamDiv[id]})), registeredTeams:(teams||[]).map(t=>t.id), missingEmail:missing, sheetOrder };
  return { public:pub, private:priv };
}

// ===== Team rosters submitted on the site (roster.html) =====
// Teams Master -> team list and contact emails pushed to the roster function, so team contacts
// can sign in before any roster exists.
export function mapRosterTeams(sheets){
  const rows=sheets["Teams Master"]; const {r,idx}=findHeader(rows,["TeamID","Short Name","Division","Group Code"]);
  const out=[]; const styles={}; mapTeamStyles(sheets).forEach(t=>{ styles[t.id]=t.jersey; });
  for(let i=r+1;i<rows.length;i++){ const row=rows[i]||[];
    const short=String(val(row,idx,"Short Name")||"").trim(); const id=idOf(short); if(!id) continue;
    const name=String(val(row,idx,"Team Name")||short).trim();
    const raw=String(val(row,idx,"Contact Email")||"");
    const contacts=raw.split(/[,;\s]+/).map(x=>x.replace(/^.*</,"").replace(/>.*$/,"").trim().toLowerCase()).filter(x=>/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
    out.push({ id, name, short, div:String(val(row,idx,"Division")||"").trim().toUpperCase().startsWith("W")?"W":"M",
      contactName:String(val(row,idx,"Contact Name")||"").trim(), contacts, jersey:styles[id]||null });
  }
  return out;
}

// Jersey colors submitted with a site roster -> Team Styles (Teams Master), columns Jersey Home and
// Jersey Away, which the Games Schedule clash rule reads. Written only for a roster version not yet
// written to the workbook, and only when the colors differ, so a later hand edit in the workbook stays.
// live = { teamId: { version, written, colors:{home,away} } }
export function mergeSiteColors(sheets, live){
  const res={ writes:[], changed:[], warnings:[] };
  const rows=sheets["Teams Master"]; if(!rows||!rows.length||!live) return res;
  let hr=-1, sn2=-1, jh=-1, ja=-1;
  for(let r=0;r<Math.min(rows.length,8);r++){
    const row=(rows[r]||[]).map(c=>String(c==null?"":c).trim());
    const sn=row.indexOf("Short Name"), s2=row.indexOf("Short Name", sn+1);
    if(sn>=0&&s2>=0&&row.indexOf("Jersey Home")>=0&&row.indexOf("Jersey Away")>=0){ hr=r; sn2=s2; jh=row.indexOf("Jersey Home"); ja=row.indexOf("Jersey Away"); break; }
  }
  if(hr<0){ res.warnings.push("Team Styles header not found in Teams Master, jersey colors not written"); return res; }
  if(ja!==jh+1){ res.warnings.push("Team Styles Jersey Home and Jersey Away are not side by side, jersey colors not written"); return res; }
  Object.keys(live).forEach(id=>{
    const L=live[id]; const c=L&&L.colors; if(!c||!c.home||!c.away||L.version===L.written) return;
    let i=-1; for(let k=hr+1;k<rows.length;k++){ if(idOf((rows[k]||[])[sn2])===id){ i=k; break; } }
    if(i<0){ res.warnings.push("No Team Styles row for team "+id+": jersey colors kept on the site only"); return; }
    const row=rows[i]=(rows[i]||[]).slice(); while(row.length<=ja) row.push(null);
    if(String(row[jh]||"").trim()===c.home&&String(row[ja]||"").trim()===c.away) return;
    row[jh]=c.home; row[ja]=c.away;
    res.changed.push(id); res.writes.push({ id, version:L.version, r0:i, r1:i, c0:jh, c1:ja, values:[[c.home,c.away]] });
  });
  return res;
}

// Puts accepted site rosters into the Rosters Master rows held in memory (so data.js, the
// scoring app and the voter list use them) and returns the cell blocks to write back to the
// workbook. Only input columns are touched: Jersey, First Name, Last Name, Position, WhatsApp,
// Email. Team, Type and Role are formulas in the workbook and are never written.
// live = { teamId: { version, written, players:[{n,first,last,pos}], officials:[{role,first,last,email,phone}] } }
export function mergeSiteRosters(sheets, live){
  const rows=sheets["Rosters Master"]; const res={ merged:[], writes:[], warnings:[] };
  if(!rows||!rows.length||!live) return res;
  let hdr; try{ hdr=findHeader(rows,["Team","Type","First Name","Last Name"]); }catch(e){ res.warnings.push("Rosters Master header not found, site rosters not merged"); return res; }
  const {r,idx}=hdr; const roleCol=idx["Role / Official"]!=null?"Role / Official":"Role";
  const need=["Jersey","First Name","Last Name","Position","WhatsApp","Email"];
  const missing=need.filter(n=>idx[n]==null); if(missing.length){ res.warnings.push("Rosters Master columns missing: "+missing.join(", ")); return res; }
  const set=(row,name,v)=>{ row[idx[name]]=v; };
  Object.keys(live).forEach(id=>{
    const L=live[id]; const block=[];
    for(let i=r+1;i<rows.length;i++){ if(idOf(val(rows[i]||[],idx,"Team"))===id) block.push(i); }
    if(!block.length){ res.warnings.push("No Rosters Master rows for team "+id+": site roster kept on the site only"); return; }
    const playerRows=block.filter(i=>String(val(rows[i],idx,"Type")||"").trim().toLowerCase()==="player");
    if(L.players.length>playerRows.length) res.warnings.push(id+": "+L.players.length+" players but only "+playerRows.length+" player rows in Rosters Master");
    playerRows.forEach((i,k)=>{ const p=L.players[k]; const row=rows[i]=(rows[i]||[]).slice();
      while(row.length<=Math.max(...need.map(n=>idx[n]))) row.push(null);
      set(row,"Jersey",p?p.n:""); set(row,"First Name",p?p.first:""); set(row,"Last Name",p?p.last:""); set(row,"Position",p?p.pos:""); set(row,"Email","");
    });
    ["A","B","C","D"].forEach(role=>{
      const i=block.find(j=>String(val(rows[j],idx,roleCol)||"").trim().toLowerCase()==="official "+role.toLowerCase()); if(i==null) return;
      const o=(L.officials||[]).find(x=>x.role===role); const row=rows[i]=(rows[i]||[]).slice();
      while(row.length<=Math.max(...need.map(n=>idx[n]))) row.push(null);
      set(row,"Jersey",""); set(row,"Position",""); set(row,"First Name",o?o.first:""); set(row,"Last Name",o?o.last:""); set(row,"Email",o?o.email||"":""); set(row,"WhatsApp",o?o.phone||"":"");
    });
    res.merged.push(id);
    if(L.version!==L.written){
      const lo=Math.min(...block), hi=Math.max(...block);
      const span=(a,b)=>{ const c0=Math.min(idx[a],idx[b]), c1=Math.max(idx[a],idx[b]);
        return { c0, c1, values: rows.slice(lo,hi+1).map(row=>{ const out=[]; for(let c=c0;c<=c1;c++){ const v=(row||[])[c]; out.push(v==null?"":v); } return out; }) }; };
      // Two rectangles: Jersey..Position and WhatsApp..Email. Both must hold input columns only.
      const a=span("Jersey","Position"), b=span("WhatsApp","Email");
      const inputs=new Set(need.map(n=>idx[n]));
      const ok=[a,b].every(s=>{ for(let c=s.c0;c<=s.c1;c++) if(!inputs.has(c)) return false; return true; });
      if(!ok){ res.warnings.push("Rosters Master input columns are not side by side; workbook write skipped for "+id); return; }
      res.writes.push({ id, version:L.version, r0:lo, r1:hi, rects:[a,b] });
    }
  });
  return res;
}

// Club list for the table duty page: Volunteer Master List, one row per person. Emails and mobile numbers go
// only to the table duty function, never into data.js.
export function mapMembers(sheets){
  const rows=sheets["Volunteer Master List"]; if(!rows) return [];
  const {r,idx}=findHeader(rows,["First Name","Last Name"]); const out=[], seen={};
  for(let i=r+1;i<rows.length;i++){ const row=rows[i]||[]; const s=(h)=>String(val(row,idx,h)==null?"":val(row,idx,h)).replace(/\s+/g," ").trim();
    const first=s("First Name"), last=s("Last Name");
    if(!first&&!last){ if(out.length) break; continue; } // the 2026 statistics start after an empty row
    if(!first||!last||/^referee$/i.test(s("Notes"))) continue; // referees do not take table duty
    const name=first+" "+last; if(seen[name.toLowerCase()]) continue; seen[name.toLowerCase()]=1;
    out.push({ name, email:s("Email"), phone:s("Phone") }); }
  return out;
}
