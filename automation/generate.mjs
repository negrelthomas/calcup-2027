// CalCup site generator: master workbook -> site/data/data.js
// Modes: --local <xlsx> (dev/test) | default reads Microsoft Graph (prod, env creds)
import {readFileSync,writeFileSync} from "fs";
import {createHash} from "crypto";
import * as M from "./mapper.mjs";
const SHEETS=["Teams Master","Games Schedule","Standings Engine","Individuals Stats Men","Individuals Stats Women","Referees Master"];
// Validation mode. VALIDATE_MODE=strict|permissive overrides.
// Auto: strict inside the tournament window, permissive the rest of the year.
const STRICT_FROM  = Date.UTC(2027, 0, 15);  // Jan 15 2027, roster lock
const STRICT_UNTIL = Date.UTC(2027, 1,  5);  // Feb  5 2027, post-event wrap
function resolveMode(){
  const forced=String(process.env.VALIDATE_MODE||"").trim().toLowerCase();
  if(forced==="strict"||forced==="permissive") return forced;
  const t=Date.now();
  return (t>=STRICT_FROM && t<=STRICT_UNTIL) ? "strict" : "permissive";
}
// In permissive mode a structurally empty section must not overwrite good data
// already in data.js. Applies to standings, games and referees only. Scorers are
// deliberately excluded: an empty scorers list is correct before the first game.
function keep(next, prev){
  const isEmpty = next==null
    || (Array.isArray(next) && next.length===0)
    || (!Array.isArray(next) && typeof next==="object" && Object.keys(next).length===0);
  return isEmpty && prev!=null ? prev : next;
}
function loadBase(dataJsPath){ // eval current data.js to get the static-content base
  const src=readFileSync(dataJsPath,"utf8");
  const win={}; new Function("window",src)(win); return win.CALCUP||{};
}
function mergeTeams(base, mapped){
  const byId={}; (base||[]).forEach(t=>byId[t.id]=t);
  return mapped.map(m=>{ const b=byId[m.id]||{}; return {
    id:m.id, name:m.name, city:b.city||"", division:m.division, group:m.group, logo:"",
    jersey:b.jersey||null, jerseyKit:m.jersey }; });
}
// Push the private voter list (names, emails, roles, eligible players, deadline) to the
// voting function. Runs on every generator run so the function always mirrors the workbook.
// Never blocks the site deploy: any failure is a warning only.
async function syncVoters(voting){
  const url=process.env.VOTE_SYNC_URL, tok=process.env.VOTE_SYNC_TOKEN;
  if(!voting||!url||!tok){ console.log("Voter sync skipped (no VOTE_SYNC_URL / VOTE_SYNC_TOKEN)."); return; }
  try{
    const r=await fetch(url+(url.indexOf("?")<0?"?":"&")+"op=sync",{method:"POST",
      headers:{"Content-Type":"application/json","x-sync-token":tok},body:JSON.stringify(voting.private)});
    const t=await r.text();
    if(!r.ok) console.warn("Voter sync failed: "+r.status+" "+t.slice(0,200));
    else console.log("Voter sync ok: "+t.slice(0,200));
    if(voting.private.missingEmail.length) console.warn("VOTERS WITHOUT EMAIL (cannot sign in): "+voting.private.missingEmail.join(", "));
  }catch(e){ console.warn("Voter sync error: "+e.message); }
}
async function siteRosters(sheets){
  const url=process.env.ROSTER_URL, tok=process.env.VOTE_SYNC_TOKEN;
  if(!url||!tok){ console.log("Roster sync skipped (no ROSTER_URL / VOTE_SYNC_TOKEN)."); return; }
  const call=async(op,body)=>{ const r=await fetch(url+(url.indexOf("?")<0?"?":"&")+"op="+op,{method:body?"POST":"GET",
    headers:{"Content-Type":"application/json","x-sync-token":tok},body:body?JSON.stringify(body):undefined});
    const t=await r.text(); if(!r.ok) throw new Error(op+" "+r.status+" "+t.slice(0,200)); return JSON.parse(t); };
  try{ const teams=M.mapRosterTeams(sheets); const r=await call("sync",{teams}); console.log("Roster teams sync ok: "+r.teams+" teams");
    const none=teams.filter(t=>!t.contacts.length).map(t=>t.short); if(none.length) console.warn("Teams with no contact email (add one on roster-admin.html): "+none.join(", ")); }
  catch(e){ console.warn("Roster teams sync failed: "+e.message); }
  let live=null;
  try{ live=(await call("export")).rosters; }catch(e){ console.warn("Roster export failed, workbook rosters used as they are: "+e.message); return; }
  if(!live||!Object.keys(live).length){ console.log("No site rosters yet."); return; }
  const res=M.mergeSiteRosters(sheets, live);
  res.warnings.forEach(w=>console.warn("Roster: "+w));
  console.log("Site rosters merged: "+(res.merged.join(", ")||"none"));
  // Jersey colors submitted with the rosters go to Team Styles (Teams Master).
  const cres=M.mergeSiteColors(sheets, live);
  cres.warnings.forEach(w=>console.warn("Jersey colors: "+w));
  if(cres.changed.length) console.log("Jersey colors from the site: "+cres.changed.join(", "));
  if(!res.writes.length&&!cres.writes.length){ console.log("Rosters Master already up to date."); return; }
  if(process.argv.indexOf("--local")>=0){ console.log("Local run: "+res.writes.length+" roster(s) and "+cres.writes.length+" jersey color pair(s) would be written to the workbook."); return; }
  try{
    const {writeGraph}=await import("./graph.mjs");
    const done={};
    for(const w of res.writes){
      await writeGraph(w.rects.map(x=>({ sheet:"Rosters Master", r0:w.r0, r1:w.r1, c0:x.c0, c1:x.c1, values:x.values })));
      done[w.id]=w.version;
    }
    for(const w of cres.writes){
      await writeGraph([{ sheet:"Teams Master", r0:w.r0, r1:w.r1, c0:w.c0, c1:w.c1, values:w.values }]);
      done[w.id]=w.version;
    }
    await call("written",{versions:done});
    console.log("Rosters written to the workbook: "+Object.keys(done).join(", "));
  }catch(e){ console.warn("ROSTER WORKBOOK WRITE FAILED (site and data.js still use the site rosters): "+e.message); }
}
// Scores from the scoring app (Dec 23, 2026). Every run, whatever started it (Full time dispatch,
// schedule or a manual run), reads the games at Full time from the live function, writes their
// scores into Games Schedule unless a score was typed by hand, then reads back Games Schedule and
// the Standings Engine so standings, the playoff bracket and data.js follow. Never blocks the deploy.
// LIVE_FINALS_FILE (tests): read the finals from a file and change the workbook in memory only.
const LIVE_URL=process.env.LIVE_URL||"https://calcup-2027.netlify.app/.netlify/functions/live";
let FEED=null; // games at Full time in the scoring app, with their scorers and goalkeepers
async function appScores(sheets){
  const file=process.env.LIVE_FINALS_FILE, local=process.argv.indexOf("--local")>=0;
  const tok=process.env.VOTE_SYNC_TOKEN;
  if(!file&&local){ console.log("App scores skipped (local run without LIVE_FINALS_FILE)."); return; }
  if(!file&&!tok){ console.log("App scores skipped (no VOTE_SYNC_TOKEN)."); return; }
  const call=async(op,body)=>{ const r=await fetch(LIVE_URL+"?op="+op,{method:body?"POST":"GET",
    headers:{"Content-Type":"application/json","x-sync-token":tok},body:body?JSON.stringify(body):undefined});
    const t=await r.text(); if(!r.ok) throw new Error(op+" "+r.status+" "+t.slice(0,200)); return JSON.parse(t); };
  let feed;
  try{ feed=file?JSON.parse(readFileSync(file,"utf8")):await call("finals"); }
  catch(e){ console.warn("App scores not read, workbook scores used as they are: "+e.message); return; }
  FEED=feed;
  // Up to 3 passes: a score written for a group or semi final game names the teams of the next
  // playoff game, which can then take its own score in the same run.
  for(let pass=1;pass<=3;pass++){
    const plan=M.planAppScores(sheets, feed.games||{}, feed.written||{}, feed.cleared||{});
    plan.notes.forEach(n=>console.log("App score: "+n));
    const last=!plan.writes.length||pass===3; // warnings once, from the final state
    if(last) plan.warnings.forEach(w=>console.warn("APP SCORE: "+w));
    if(file){ plan.apply(); Object.assign(feed.written=feed.written||{}, plan.record); feed.cleared={}; if(!plan.writes.length) return; console.log("Test run: "+plan.writes.length+" range(s) applied in memory only."); continue; }
    if((Object.keys(plan.record).length||Object.keys(plan.gone).length)&&!plan.writes.length){ try{ await call("written",{written:plan.record,cleared:plan.gone}); }catch(e){ console.warn("App score ledger not updated: "+e.message); } }
    if(!plan.writes.length) return;
    plan.apply(); // data.js shows the app score even if the workbook write below fails
    try{
      const {writeGraph,readGraph}=await import("./graph.mjs");
      await writeGraph(plan.writes);
      await call("written",{written:plan.record,cleared:plan.gone});
      Object.assign(feed.written=feed.written||{}, plan.record); feed.cleared={};
      Object.keys(plan.gone).forEach(n=>{ delete feed.written[n]; });
      console.log("App scores written to Games Schedule: "+(Object.keys(plan.record).join(", ")||"none")+(Object.keys(plan.gone).length?". Taken out: "+Object.keys(plan.gone).join(", "):""));
      Object.assign(sheets, await readGraph(["Games Schedule","Standings Engine"]));
    }catch(e){ console.warn("APP SCORE WORKBOOK WRITE FAILED (data.js shows the app score, standings wait for the next run): "+e.message); return; }
  }
}
// Table duty sheet (Dec 24, 2026): names taken on duty.html go into Games Schedule (Time Keeper, Score
// Keeper) and data.js, which prefill the game sheet and the schedule page. Never blocks the deploy.
const DUTY_URL=process.env.DUTY_URL||"https://calcup-2027.netlify.app/.netlify/functions/duty";
async function tableDuty(sheets){
  const tok=process.env.VOTE_SYNC_TOKEN, file=process.env.DUTY_FILE, local=process.argv.indexOf("--local")>=0;
  if(!file&&(local||!tok)){ console.log("Table duty skipped (local run or no VOTE_SYNC_TOKEN)."); return; }
  const call=async(op,body)=>{ const r=await fetch(DUTY_URL+"?op="+op,{method:body?"POST":"GET",headers:{"Content-Type":"application/json","x-sync-token":tok},body:body?JSON.stringify(body):undefined});
    const t=await r.text(); if(!r.ok) throw new Error(op+" "+r.status+" "+t.slice(0,200)); return JSON.parse(t); };
  try{
    const feed=file?JSON.parse(readFileSync(file,"utf8")):await call("export");
    const plan=M.planTableDuty(sheets, feed.table, feed.written); plan.apply();
    if(plan.notes.length) console.warn("Table duty, names typed by hand in Games Schedule and kept there ("+plan.notes.length+"):\n - "+plan.notes.join("\n - "));
    if(file||local){ console.log("Table duty: "+plan.writes.length+" cell(s) would be written to the workbook."); return; }
    if(plan.writes.length){ const {writeGraph}=await import("./graph.mjs"); await writeGraph(plan.writes); }
    if(Object.keys(plan.record).length) await call("written",{written:plan.record});
    console.log("Table duty: "+plan.writes.length+" cell(s) written to Games Schedule.");
  }catch(e){ console.warn("Table duty not updated: "+e.message); }
}
// Club list (Volunteer Master List) to the table duty function, so it can tell who has no spot yet and who
// is not on the list. Never blocks the deploy.
async function clubList(sheets){
  const tok=process.env.VOTE_SYNC_TOKEN;
  const members=M.mapMembers(sheets); if(!members.length){ console.log("Club list: no name found."); return; }
  if(!tok||process.argv.indexOf("--local")>=0){ console.log("Club list: "+members.length+" name(s), not sent."); return; }
  try{
    const r=await fetch(DUTY_URL+"?op=members",{method:"POST",headers:{"Content-Type":"application/json","x-sync-token":tok},body:JSON.stringify({members})});
    const t=await r.text(); if(!r.ok) throw new Error(r.status+" "+t.slice(0,200));
    console.log("Club list sent to the table duty page: "+members.length+" name(s).");
  }catch(e){ console.warn("Club list not sent: "+e.message); }
}
async function getSheets(names){
  const li=process.argv.indexOf("--local");
  if(li>=0){ const {readLocal}=await import("./readLocal.mjs"); return readLocal(process.argv[li+1],names); }
  const {readGraph}=await import("./graph.mjs"); return readGraph(names);
}
(async()=>{
  const DATAJS=process.env.DATA_JS||"../site/data/data.js";
  const base=loadBase(DATAJS);
  const sheets=await getSheets(SHEETS);
  // Rosters live on an optional tab. Read separately so a missing or renamed tab never aborts the deploy.
  try{ Object.assign(sheets, await getSheets(["Rosters Master"])); }
  catch(e){ console.warn("Rosters Master not read, keeping existing rosters:", e.message); }
  // Voters Master gives the MVP Voting row order for the vote export. Optional tab.
  try{ Object.assign(sheets, await getSheets(["Voters Master"])); }
  catch(e){ console.warn("Voters Master not read, vote export falls back to voter list order:", e.message); }
  // Registration list for the public "Registered teams" page. Optional tab, same safety as rosters.
  try{ Object.assign(sheets, await getSheets(["Registration 2027"])); }
  catch(e){ console.warn("Registration 2027 not read, keeping existing registration list:", e.message); }
  // Club list for the table duty page. Optional tab.
  try{ await clubList(await getSheets(["Volunteer Master List"])); }
  catch(e){ console.warn("Volunteer Master List not read, club list kept as it was:", e.message); }
  // Team rosters submitted on the site (roster.html): push the team contacts so they can sign in,
  // merge accepted rosters into Rosters Master (in memory, before anything is mapped) and write
  // them back to the workbook. Never blocks the deploy.
  await siteRosters(sheets);
  // Scores from the scoring app into Games Schedule, then standings read back. Never blocks the deploy.
  await appScores(sheets);
  await tableDuty(sheets); // after the scores, which read Games Schedule back from the workbook
  const model={
    teams: M.mapTeams(sheets), games: M.mapGames(sheets),
    standings: M.mapStandings(sheets), scorers: M.mapScorers(sheets), referees: M.mapReferees(sheets),
    rosters: M.mapRosters(sheets),
    registration: M.mapRegistration(sheets)
  };
  // Voting: public block (deadline) goes into data.js; voter emails go only to the voting function.
  let voting=null;
  try{ voting=M.mapVoting(sheets, model.teams); }
  catch(e){ console.warn("Voting data not built, keeping existing voting block:", e.message); }
  const audit=M.auditTeams(sheets);
  const {mode,errors,warnings}=M.validate(model,{mode:resolveMode(), audit});
  if(warnings.length){
    console.warn("VALIDATION WARNINGS ("+mode+" mode, not blocking):\n - "+warnings.join("\n - "));
  }
  if(errors.length){
    console.error("VALIDATION FAILED ("+mode+" mode), deploy aborted:\n - "+errors.join("\n - "));
    process.exit(2);
  }
  console.log("Validation passed in "+mode+" mode. warnings="+warnings.length);
  // merge into base (preserve static sections + team city/logo)
  const out=Object.assign({}, base);
  out.teams=mergeTeams(base.teams, model.teams);
  const styles=M.mapTeamStyles(sheets); if(styles.length) out.teamStyles=styles;
  out.games=keep(model.games, base.games);
  out.referees=keep(model.referees, base.referees);
  out.standings=keep(model.standings, base.standings);
  if(model.rosters) out.rosters=model.rosters;
  // Leaderboards: player by player from the scoring app, games at Full time only. A game kept on paper counts
  // from the Game 1 to Game 5 columns of the Individuals Stats tabs. App not reachable: last published lists stay.
  const li=process.argv.indexOf("--local")>=0;
  if(FEED||li||!process.env.VOTE_SYNC_TOKEN){
    const lead=M.planLeaders(sheets, out.games, out.teams, out.rosters||base.rosters, (FEED&&FEED.games)||{});
    lead.warnings.forEach(w=>console.warn("LEADERBOARD: "+w));
    out.scorers=lead.scorers; out.keepers=lead.keepers;
  } else console.warn("LEADERBOARD: scoring app not read, lists kept as published.");
  if(model.registration) out.registration=model.registration;
  if(voting) out.voting=voting.public;
  await syncVoters(voting);
  const header="/* AUTO-GENERATED from 2027_Calcup Master File.xlsx. Do not edit by hand. */\n";
  const body="window.CALCUP = "+JSON.stringify(out,null,2)+";\n";
  const next=header+body;
  const prev=(()=>{try{return readFileSync(DATAJS,"utf8");}catch(e){return "";}})();
  const h=x=>createHash("sha1").update(x.replace(/^\/\*.*\*\/\n/,"")).digest("hex");
  if(h(prev)===h(next)){ console.log("No data change, skipping deploy."); writeFileSync(process.env.CHANGED_FLAG||"/tmp/changed","0"); process.exit(0); }
  writeFileSync(DATAJS,next);
  writeFileSync(process.env.CHANGED_FLAG||"/tmp/changed","1");
  console.log("data.js regenerated. teams="+out.teams.length+" games="+out.games.length+" scorersM="+out.scorers.M.length+" scorersW="+out.scorers.W.length+" keepersM="+((out.keepers||{}).M||[]).length+" keepersW="+((out.keepers||{}).W||[]).length);
})().catch(e=>{ console.error("GENERATOR ERROR:",e.message); process.exit(1); });
