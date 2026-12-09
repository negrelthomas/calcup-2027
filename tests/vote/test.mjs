// CalCup voting: end to end checks of the function against an in memory store, email sender stubbed.
// Run: see README.md. Usage: node test.mjs ./bundle.mjs
const mails = []; let failSend = false;
globalThis.fetch = async (u, o) => { if (failSend) return { ok: false, status: 500 }; mails.push(JSON.parse(o.body)); return { ok: true, status: 200 }; };
Object.assign(process.env, { VOTE_SYNC_TOKEN: "sync", VOTE_ADMIN_TOKEN: "adm", RESEND_API_KEY: "k" });
const realNow = Date.now; let NOW = Date.parse("2026-12-10T18:00:00Z"); Date.now = () => NOW;
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const M = await import(process.argv[2]); const h = M.default;
let pass = 0, fail = 0;
const t = (name, cond, info) => { if (cond) pass++; else { fail++; console.log("FAIL", name, info === undefined ? "" : JSON.stringify(info).slice(0, 300)); } };
async function call(op, { method = "GET", body, headers = {}, token } = {}) {
  const hd = Object.assign({}, headers); if (body) hd["content-type"] = "application/json"; if (token) hd.authorization = "Bearer " + token;
  const r = await h(new Request("http://x/f?op=" + op, { method: body && method === "GET" ? "POST" : method, headers: hd, body: body ? JSON.stringify(body) : undefined }));
  return { s: r.status, j: await r.json() };
}
const adm = { "x-admin-token": "adm" }, syn = { "x-sync-token": "sync" };
const wipeAll = () => { for (const k of Object.keys(globalThis.__stores || {})) globalThis.__stores[k].clear(); mails.length = 0; };

// ---------- fixture: 3 men's teams, 3 women's teams ----------
const teams = [["chm", "Calheat", "M"], ["u21", "Calheat U21", "M"], ["sea", "Seattle", "M"], ["chw", "Calheat W", "W"], ["sdw", "San Diego W", "W"], ["nyw", "NYC", "W"]].map(([id, name, div]) => ({ id, name, div }));
const players = [];
teams.forEach((tm) => { for (let i = 1; i <= 5; i++) players.push({ id: tm.id + "-" + i, team: tm.id, n: i, name: tm.id + " player " + i, div: tm.div, gk: i === 1 }); });
const coach = (id, tm) => ({ id: "coach-" + tm.id, type: "coach", team: tm.id, label: "Head coach, " + tm.name, voterTeam: tm.name });
const ref = (n) => ({ id: "ref-r" + n, type: "ref", team: null, label: "Referee", voterTeam: "Referee Crew" });
const T = Object.fromEntries(teams.map((x) => [x.id, x]));
const voters = [
  { id: "v1", name: "Ref One", email: "ref1@x.org", roles: [ref(1)], exclude: [] },
  { id: "v2", name: "Ref Two", email: "ref2@x.org", roles: [ref(2)], exclude: [] },
  { id: "v3", name: "Coach Men", email: "men@x.org", roles: [coach("chm", T.chm)], exclude: ["chm"] },
  { id: "v4", name: "Coach Two Teams", email: "two@x.org", roles: [coach("u21", T.u21), coach("sea", T.sea)], exclude: ["u21", "sea"] },
  { id: "v5", name: "Ref And Coach", email: "both@x.org", roles: [ref(3), coach("nyw", T.nyw)], exclude: ["nyw"] },
  { id: "v6", name: "Coach No Email", email: null, roles: [coach("sdw", T.sdw)], exclude: ["sdw"] },
];
const FIRST = NOW + 2 * DAY, DEADLINE = NOW + 4 * DAY;
const payload = () => ({ deadline: new Date(DEADLINE).toISOString(), finalGame: 23, firstGame: new Date(FIRST).toISOString(), voters, players, teams,
  registeredTeams: teams.map((x) => x.id), missingEmail: ["Coach No Email (Head coach, San Diego W)"], sheetOrder: [] });
async function signIn(email) {
  NOW += 50 * 1000; const n = mails.length;
  const c = await call("code", { body: { email } }); if (!c.j.ok) return { c };
  const code = (mails[n].subject.match(/(\d{6})/) || [])[1];
  const v = await call("verify", { body: { email, code } });
  return { c, v, token: v.j.token, mail: mails[n] };
}
const vote = (token, role, cat, picks) => call("ballot", { method: "PUT", token, body: { role, cat, picks } });

// ---------- sync ----------
let r = await call("sync", { body: payload(), headers: { "x-sync-token": "nope" } }); t("sync: wrong token refused", r.s === 401, r);
r = await call("status"); t("status: not ready before the first sync", r.j.ready === false, r);
r = await call("sync", { body: payload(), headers: syn }); t("sync: accepted", r.j.ok && r.j.changed && r.j.voters === 6, r);
r = await call("sync", { body: payload(), headers: syn }); t("sync: same list not rewritten", r.j.ok && r.j.changed === false, r);
r = await call("status"); t("status: deadline and first game", r.j.ready && Date.parse(r.j.deadline) === DEADLINE && Date.parse(r.j.firstGame) === FIRST && r.j.rehearsal === false, r);

// ---------- sign in ----------
r = await call("code", { body: { email: "stranger@x.org" } }); t("sign in: unlisted email refused", r.s === 404 && r.j.error === "not_listed", r);
t("sign in: no email sent to a stranger", mails.length === 0);
r = await call("code", { body: {} }); t("sign in: email required", r.s === 400, r);
r = await call("code", { body: { email: " REF1@x.org " } }); t("sign in: code sent, case and spaces ignored", r.j.ok && mails.length === 1 && mails[0].to[0] === "ref1@x.org", r);
t("sign in: code email names the voter and the 10 minutes", /Ref One/.test(mails[0].text) && /10 minutes/.test(mails[0].text) && !/^TEST/.test(mails[0].subject), mails[0]);
r = await call("code", { body: { email: "ref1@x.org" } }); t("sign in: second code within 45 seconds refused", r.s === 429 && r.j.error === "too_soon", r);
let code = mails[0].subject.match(/(\d{6})/)[1];
const wrong = code === "000000" ? "111111" : "000000";
for (let i = 0; i < 5; i++) r = await call("verify", { body: { email: "ref1@x.org", code: wrong } });
t("sign in: wrong code refused", r.s === 400 && r.j.error === "wrong_code", r);
r = await call("verify", { body: { email: "ref1@x.org", code } }); t("sign in: locked after five wrong codes, even with the right one", r.s === 429 && r.j.error === "locked", r);
NOW += MIN; r = await call("code", { body: { email: "ref1@x.org" } }); code = mails[mails.length - 1].subject.match(/(\d{6})/)[1];
NOW += 11 * MIN; r = await call("verify", { body: { email: "ref1@x.org", code } }); t("sign in: code expired after 10 minutes", r.s === 400 && r.j.error === "expired", r);
let s1 = await signIn("ref1@x.org"); t("sign in: fresh code works", !!s1.token, s1.v);
r = await call("verify", { body: { email: "ref1@x.org", code: s1.mail.subject.match(/(\d{6})/)[1] } }); t("sign in: a code works once", r.s === 400, r);
r = await call("me"); t("session: no token refused", r.s === 401, r);
r = await call("me", { token: "bogus" }); t("session: unknown token refused", r.s === 401, r);
{ let last; NOW += 2 * HOUR; for (let i = 0; i < 7; i++) { NOW += 50 * 1000; last = await call("code", { body: { email: "ref2@x.org" } }); }
  t("sign in: seventh code in an hour refused", last.s === 429 && last.j.error === "too_many", last); NOW += 2 * HOUR; }

// ---------- eligibility ----------
const me1 = (await call("me", { token: s1.token })).j;
const ids = (arr) => arr.slice().sort().join(",");
const want = (div, gk, ex = []) => ids(players.filter((p) => p.div === div && p.gk === gk && ex.indexOf(p.team) < 0).map((p) => p.id));
t("referee: MVP Men lists every men's field player and no goalkeeper", ids(me1.pool["mvp-m"]) === want("M", false) && me1.pool["mvp-m"].length === 12, me1.pool["mvp-m"]);
t("referee: MVG Men lists the goalkeepers only", ids(me1.pool["mvg-m"]) === want("M", true) && me1.pool["mvg-m"].length === 3);
t("referee: women's lists", ids(me1.pool["mvp-w"]) === want("W", false) && ids(me1.pool["mvg-w"]) === want("W", true));
t("voter sees no email of other voters", !JSON.stringify(me1).includes("men@x.org") && !JSON.stringify(me1).includes("ref2@x.org"));
const s3 = await signIn("men@x.org"); const me3 = (await call("me", { token: s3.token })).j;
t("head coach: own players absent", ids(me3.pool["mvp-m"]) === want("M", false, ["chm"]) && ids(me3.pool["mvg-m"]) === want("M", true, ["chm"]));
t("head coach: can vote for the club's women's team", me3.pool["mvp-w"].includes("chw-2") && ids(me3.pool["mvp-w"]) === want("W", false));
const s4 = await signIn("two@x.org"); const me4 = (await call("me", { token: s4.token })).j;
t("coach of two teams: two ballots", me4.person.roles.length === 2);
t("coach of two teams: players of both teams absent", ids(me4.pool["mvp-m"]) === want("M", false, ["u21", "sea"]) && me4.pool["mvg-m"].length === 1, me4.pool);
const s5 = await signIn("both@x.org"); const me5 = (await call("me", { token: s5.token })).j;
t("referee who coaches: one sign in, two ballots, team excluded", me5.person.roles.length === 2 && ids(me5.pool["mvp-w"]) === want("W", false, ["nyw"]));

// ---------- before the opening ----------
t("before the first game: page told voting is not open", me1.notOpen === true && me1.closed === false && Date.parse(me1.opensAt) === FIRST);
r = await vote(s1.token, "ref-r1", "mvp-m", ["chm-2", "chm-3", "chm-4"]); t("before the first game: ballot refused", r.s === 403 && r.j.error === "not_open", r);
r = await call("notes", { method: "PUT", token: s1.token, body: { text: "watch 7", stars: ["chm-2", "ghost"] } }); t("before the first game: notes and stars saved", r.j.ok, r);
r = await call("me", { token: s1.token }); t("notes: kept, unknown player dropped", r.j.notes.text === "watch 7" && ids(r.j.notes.stars) === "chm-2", r.j.notes);
r = await call("me", { token: s3.token }); t("notes: private to their author", r.j.notes.text === "", r.j.notes);

// ---------- technical document acknowledgment ----------
r = await call("ack", { method: "PUT", token: s1.token, body: { accept: true } }); t("acknowledgment: referee without a team refused", r.s === 403, r);
r = await call("ack", { method: "PUT", token: s3.token, body: { accept: false } }); t("acknowledgment: box must be ticked", r.s === 400, r);
r = await call("ack", { method: "PUT", token: s3.token, body: { accept: true } }); t("acknowledgment: on time before the first game", r.j.ok && r.j.items["coach-chm"].late === false, r);
r = await call("ack", { method: "PUT", token: s4.token, body: { accept: true } }); t("acknowledgment: covers both teams of a two team coach", r.j.ok && Object.keys(r.j.items).length === 2, r);

// ---------- voting open ----------
NOW = FIRST + MIN;
s1 = await signIn("ref1@x.org");
r = await call("ack", { method: "PUT", token: s5.token, body: { accept: true } }); t("acknowledgment: late after the first game", r.j.ok && r.j.items["coach-nyw"].late === true, r);
r = await vote(s1.token, "ref-r1", "mvp-m", ["chm-2", "chm-3"]); t("ballot: fewer than three picks refused", r.s === 400 && r.j.error === "need_picks", r);
r = await vote(s1.token, "ref-r1", "mvp-m", ["chm-2", "chm-2", "chm-3"]); t("ballot: same player twice refused", r.s === 400 && r.j.error === "duplicate", r);
r = await vote(s1.token, "ref-r1", "mvp-m", ["chm-2", "chm-3", "chm-1"]); t("ballot: goalkeeper in an MVP ballot refused", r.s === 400 && r.j.error === "not_eligible", r);
r = await vote(s1.token, "ref-r1", "mvp-m", ["chm-2", "chm-3", "chw-2"]); t("ballot: player of the other division refused", r.s === 400 && r.j.error === "not_eligible", r);
r = await vote(s1.token, "ref-r2", "mvp-m", ["chm-2", "chm-3", "chm-4"]); t("ballot: another voter's ballot refused", r.s === 403 && r.j.error === "not_your_ballot", r);
r = await vote(s1.token, "ref-r1", "best-hair", ["chm-2", "chm-3", "chm-4"]); t("ballot: unknown award refused", r.s === 400, r);
r = await vote(s3.token, "coach-chm", "mvp-m", ["chm-2", "u21-2", "sea-2"]); t("ballot: own player refused by the server", r.s === 400 && r.j.error === "not_eligible", r);
r = await vote(s4.token, "coach-u21", "mvp-m", ["sea-2", "chm-2", "chm-3"]); t("ballot: two team coach cannot pick the other team coached", r.s === 400 && r.j.error === "not_eligible", r);
r = await vote(s4.token, "coach-u21", "mvg-m", ["chm-1"]); t("ballot: one eligible goalkeeper, one pick accepted", r.j.ok, r);
r = await vote(s4.token, "coach-u21", "mvg-m", ["chm-1", "u21-1", "sea-1"]); t("ballot: and three picks refused in that case", r.s === 400, r);
// A known result for MVP Men. Points: chm-2 = 3+3+2 = 8, u21-2 = 2+3+3 = 8, sea-2 = 1+1 ...
r = await vote(s1.token, "ref-r1", "mvp-m", ["u21-3", "chm-3", "sea-3"]); t("ballot: saved", r.j.ok, r);
r = await vote(s1.token, "ref-r1", "mvp-m", ["chm-2", "u21-2", "sea-2"]); t("ballot: changed before the deadline", r.j.ok && r.j.ballot.cats["mvp-m"].picks[0] === "chm-2", r);
const s2 = await signIn("ref2@x.org");
await vote(s2.token, "ref-r2", "mvp-m", ["chm-2", "u21-2", "sea-2"]);
await vote(s5.token, "ref-r3", "mvp-m", ["u21-2", "chm-2", "sea-3"]);
await vote(s5.token, "coach-nyw", "mvp-m", ["u21-2", "sea-2", "chm-2"]);
await vote(s3.token, "coach-chm", "mvp-m", ["u21-2", "sea-3", "sea-2"]);
// chm-2: 3+3+2+1 = 9 (two 1st). u21-2: 2+2+3+3+3 = 13.
r = await call("admin"); t("organizer page: refused without the token", r.s === 401, r);
r = await call("admin", { headers: { "x-admin-token": "wrong" } }); t("organizer page: refused with a wrong token", r.s === 401, r);
let a = (await call("admin", { headers: adm })).j; let tm = a.tally["mvp-m"];
t("results: points add up", tm[0].id === "u21-2" && tm[0].pts === 13 && tm[1].id === "chm-2" && tm[1].pts === 9, tm.slice(0, 3));
t("results: the changed ballot counts once, the first version is gone", !tm.some((x) => x.id === "u21-3"), tm);
t("results: 1st, 2nd, 3rd counts", ids(tm[0].v.map(String)) === ids(["3", "2", "0"]) && tm[0].v[0] === 3, tm[0]);
// tie on points, decided by 1st choices: MVP Women. A: 3+1+1 = 5 (one 1st), B: 2+3 = 5 (one 1st, one 2nd) ...
await vote(s1.token, "ref-r1", "mvp-w", ["chw-2", "sdw-2", "nyw-2"]);   // chw-2 3, sdw-2 2, nyw-2 1
await vote(s2.token, "ref-r2", "mvp-w", ["sdw-2", "nyw-2", "chw-2"]);   // sdw-2 3, nyw-2 2, chw-2 1
await vote(s3.token, "coach-chm", "mvp-w", ["chw-2", "nyw-2", "sdw-3"]); // chw-2 3, nyw-2 2
await vote(s4.token, "coach-u21", "mvp-w", ["nyw-2", "sdw-2", "chw-3"]); // nyw-2 3, sdw-2 2
// chw-2 = 7 (two 1st). sdw-2 = 7 (one 1st, two 2nd). nyw-2 = 8.
a = (await call("admin", { headers: adm })).j; tm = a.tally["mvp-w"];
t("results: tie on points decided by 1st choices", tm[0].id === "nyw-2" && tm[1].id === "chw-2" && tm[2].id === "sdw-2" && tm[1].pts === tm[2].pts, tm.slice(0, 3));
t("tie rule: 2nd choices decide when 1st choices are level", (() => {
  const ro = { players, voters: [{ roles: [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }, { id: "e" }] }] };
  const b = (p) => ({ cats: { "mvp-m": { picks: p } } });
  // chm-2: 3 + 2 + 1 = 6 (one 1st, one 2nd). u21-2: 3 + 1 + 1 + 1 = 6 (one 1st, no 2nd).
  const out = M.tally(ro, { a: b(["chm-2", "sea-2", "u21-2"]), b: b(["u21-2", "chm-2", "sea-3"]), c: b(["sea-4", "sea-5", "chm-2"]), d: b(["sea-4", "sea-5", "u21-2"]), e: b(["sea-4", "sea-5", "u21-2"]) })["mvp-m"];
  const x = out.find((q) => q.id === "chm-2"), y = out.find((q) => q.id === "u21-2");
  return x.pts === 6 && y.pts === 6 && x.v[0] === y.v[0] && out.indexOf(x) < out.indexOf(y);
})());
t("organizer page: ballot progress per voter", a.voters.find((v) => v.email === "ref1@x.org").roles[0].done.length === 2 && a.missingEmail.length === 1, a.voters[0]);
const st = Object.fromEntries(a.ack.items.map((x) => [x.team, x.status]));
t("organizer page: acknowledgment status per team", st["Calheat"] === "on_time" && st["NYC"] === "late" && st["Calheat W"] === "no_coach" && st["San Diego W"] === "missing", st);
process.env.TECH_DOC_VERSION = "v3"; a = (await call("admin", { headers: adm })).j;
t("acknowledgment: older version flagged after the document changes", a.ack.items.find((x) => x.team === "Calheat").current === false, a.ack.items[0]); delete process.env.TECH_DOC_VERSION;
r = await call("logout", { method: "POST", token: s2.token }); r = await call("me", { token: s2.token }); t("sign out: session ended", r.s === 401, r);

// ---------- reminders ----------
const sent = []; const send = async (to, subject, text) => { sent.push({ to, subject, text }); return { ok: !failSend, reason: failSend ? "x" : null }; };
const S = M.store();
r = await M.run(S, NOW, send); t("reminders: off without the switch", !!r.skipped && sent.length === 0, r);
r = await M.runAck(S, FIRST - 3 * HOUR, send); t("acknowledgment reminders: off without the switch", !!r.skipped && sent.length === 0, r);
process.env.VOTE_EMAILS_ON = "1"; process.env.ACK_EMAILS_ON = "1";
r = await M.run(S, FIRST - 3 * HOUR, send); t("reminders: nothing before the welcome time", sent.length === 0, r);
r = await M.run(S, FIRST - 2 * HOUR + MIN, send); t("reminders: welcome to every voter with an email", sent.length === 5 && sent.every((m) => /you vote for MVP/.test(m.subject)), sent.map((m) => m.to));
t("reminders: welcome says when voting opens, before the first game", /Voting opens at the first game, /.test(sent[0].text) && !/open now/.test(sent[0].text), sent[0].text);
t("reminders: welcome names the roles", /head coach of Calheat U21 and Seattle/.test(sent.find((m) => m.to === "two@x.org").text) && /a referee/.test(sent.find((m) => m.to === "both@x.org").text));
r = await M.run(S, FIRST - 2 * HOUR + 11 * MIN, send); t("reminders: each stage once", sent.length === 5, r);
sent.length = 0; r = await M.run(S, DEADLINE - 20 * HOUR + MIN, send);
t("reminders: day before, only incomplete ballots", sent.length === 5 && sent.every((m) => /reminder/.test(m.subject)), sent.map((m) => m.to));
t("reminders: lists what is missing per ballot", /MVG Men, MVG Women/.test(sent.find((m) => m.to === "ref1@x.org").text) && /on your Seattle ballot/.test(sent.find((m) => m.to === "two@x.org").text), sent.find((m) => m.to === "two@x.org"));
// complete ref1, then the next stage must skip ref1
await vote(s1.token, "ref-r1", "mvg-m", ["chm-1", "u21-1", "sea-1"]); await vote(s1.token, "ref-r1", "mvg-w", ["chw-1", "sdw-1", "nyw-1"]);
sent.length = 0; failSend = true; r = await M.run(S, DEADLINE - 3 * HOUR + MIN, send); failSend = false;
const n1 = sent.length; r = await M.run(S, DEADLINE - 3 * HOUR + 11 * MIN, send);
t("reminders: a failed send is retried at the next run", n1 === 4 && sent.length === 8, [n1, sent.length]);
t("reminders: complete ballot not reminded", !sent.some((m) => m.to === "ref1@x.org"));
sent.length = 0; r = await M.run(S, DEADLINE - 44 * MIN, send); t("reminders: last call", sent.length === 4 && sent.every((m) => /last call/.test(m.subject)), sent.map((m) => m.subject));
sent.length = 0; r = await M.run(S, DEADLINE + MIN, send); t("reminders: nothing after the deadline", sent.length === 0, r);

// ---------- closing ----------
NOW = DEADLINE + MIN;
r = await vote(s1.token, "ref-r1", "mvp-m", ["u21-3", "chm-3", "sea-3"]); t("after the deadline: ballot refused", r.s === 403 && r.j.error === "closed", r);
r = await call("me", { token: s1.token }); t("after the deadline: page told voting is closed", r.j.closed === true);
a = (await call("admin", { headers: adm })).j; t("after the deadline: results unchanged", a.tally["mvp-m"][0].id === "u21-2" && a.tally["mvp-m"][0].pts === 13 && a.closed === true);
r = await call("reset", { body: { confirm: "RESET" }, headers: adm }); t("reset: blocked once the real vote has opened", r.s === 409 && r.j.error === "vote_open", r);
r = await call("rehearsal", { body: { testers: [], firstGame: 1, deadline: 2 }, headers: adm }); t("rehearsal: blocked once the real vote has opened", r.s === 409, r);
a = (await call("admin", { headers: adm })).j; t("organizer page says the test tools are blocked", a.realVoteOpen === true && a.tally["mvp-m"][0].pts === 13);

// ---------- late switch on: only the latest stage ----------
wipeAll(); NOW = Date.parse("2026-12-10T18:00:00Z"); await call("sync", { body: payload(), headers: syn });
sent.length = 0; r = await M.run(S, DEADLINE - 2 * HOUR, send);
t("reminders switched on late: only the latest stage goes", sent.length === 5 && sent.every((m) => /reminder to submit/.test(m.subject)), sent.map((m) => m.subject));
sent.length = 0; r = await M.runAck(S, FIRST - 8 * DAY, send); t("acknowledgment reminders: nothing more than 7 days ahead", sent.length === 0, r);
r = await M.runAck(S, FIRST - 7 * DAY + MIN, send);
t("acknowledgment reminders: 7 days before, head coaches with an email only", ids(sent.map((m) => m.to)) === ids(["men@x.org", "two@x.org", "both@x.org"]), sent.map((m) => m.to));
t("acknowledgment reminders: link to the document and the page", /assets\/docs\/CalCup_2027_Technical_Document\.pdf/.test(sent[0].text) && /vote\.html/.test(sent[0].text), sent[0].text);
{ const s = await signIn("men@x.org"); await call("ack", { method: "PUT", token: s.token, body: { accept: true } }); }
sent.length = 0; r = await M.runAck(S, FIRST - 29 * MIN, send);
t("acknowledgment reminders: last call skips coaches who confirmed", ids(sent.map((m) => m.to)) === ids(["two@x.org", "both@x.org"]) && /last call/.test(sent[0].subject), sent.map((m) => m.to));
sent.length = 0; r = await M.runAck(S, FIRST + MIN, send); t("acknowledgment reminders: nothing after the first game", sent.length === 0, r);
delete process.env.VOTE_EMAILS_ON; delete process.env.ACK_EMAILS_ON;

// ---------- reset before the opening (no rehearsal) ----------
r = await call("reset", { body: { confirm: "RESET" } }); t("reset: refused without the token", r.s === 401, r);
r = await call("reset", { body: { confirm: "yes" }, headers: adm }); t("reset: RESET must be typed", r.s === 400, r);
r = await call("reset", { method: "GET", headers: adm }); t("reset: not by a simple link", r.s === 405, r);
r = await call("reset", { body: { confirm: "RESET" }, headers: adm }); t("reset: done, voter list kept", r.j.ok && r.j.endedRehearsal === false && r.j.deleted.ack === 1 && r.j.deleted.sess >= 1, r);
a = (await call("admin", { headers: adm })).j; t("reset: acknowledgments gone, voters still listed", a.voters.length === 6 && a.ack.items.every((x) => x.status !== "on_time"), a.ack.items);

// ---------- rehearsal ----------
const RO = NOW + HOUR, RC = NOW + 30 * HOUR;
const reh = (over = {}) => Object.assign({ firstGame: new Date(RO).toISOString(), deadline: new Date(RC).toISOString(), testers: [
  { name: "Constance", email: "Constance@test.org", roles: ["Calheat W"] }, { name: "Benoit", email: "benoit@test.org", roles: ["calheat", "referee"] },
  { name: "Max", email: "max@test.org", roles: ["Calheat U21", "Seattle"] }] }, over);
r = await call("rehearsal", { body: reh() }); t("rehearsal: refused without the token", r.s === 401, r);
r = await call("rehearsal", { body: reh({ testers: [] }), headers: adm }); t("rehearsal: needs a tester", r.s === 400, r);
r = await call("rehearsal", { body: reh({ testers: [{ name: "X", email: "nope", roles: ["referee"] }] }), headers: adm }); t("rehearsal: needs a valid email", r.s === 400, r);
r = await call("rehearsal", { body: reh({ testers: [{ name: "X", email: "x@test.org", roles: ["Atlantis"] }] }), headers: adm }); t("rehearsal: unknown team named in the error", r.s === 400 && /Atlantis/.test(r.j.message), r);
r = await call("rehearsal", { body: reh({ testers: [{ name: "X", email: "x@test.org", roles: ["Seattle"] }, { name: "Y", email: "y@test.org", roles: ["Seattle"] }] }), headers: adm }); t("rehearsal: one head coach per team", r.s === 400, r);
r = await call("rehearsal", { body: reh({ deadline: new Date(RO - HOUR).toISOString() }), headers: adm }); t("rehearsal: closing after opening", r.s === 400, r);
a = (await call("admin", { headers: adm })).j; t("rehearsal: a refused start changes nothing", a.rehearsal === null && a.voters.length === 6);
// real players for some teams, none for others
{ const p = payload(); p.players = players.filter((x) => x.team === "chm" || x.team === "chw"); p.firstGame = new Date(FIRST + HOUR).toISOString(); await call("sync", { body: p, headers: syn }); }
process.env.VOTE_OPEN = new Date(NOW + 10 * DAY).toISOString();
r = await call("rehearsal", { body: reh(), headers: adm }); t("rehearsal: started", r.j.ok && r.j.voters === 3 && r.j.ballots === 5 && r.j.invented === 4 * 14, r);
r = await call("status"); t("rehearsal: page gets the test dates and the notice flag", r.j.rehearsal === true && Date.parse(r.j.deadline) === RC && Date.parse(r.j.firstGame) === RO, r);
r = await call("code", { body: { email: "ref1@x.org" } }); t("rehearsal: real voters cannot sign in and get no email", r.s === 404 && mails.every((m) => m.to[0] !== "ref1@x.org" || !/^TEST/.test(m.subject)), r);
let c = await signIn("constance@test.org"); t("rehearsal: tester signs in, email marked TEST", !!c.token && /^TEST: /.test(c.mail.subject), c.mail);
let mc = (await call("me", { token: c.token })).j;
t("rehearsal: tester sees the notice flag and the test opening", mc.rehearsal === true && mc.notOpen === true && Date.parse(mc.opensAt) === RO, [mc.opensAt]);
t("rehearsal: real players kept, invented ones added for empty teams", mc.players.some((p) => p.id === "chm-2") && mc.players.filter((p) => p.team === "sea").length === 14 && mc.players.filter((p) => p.team === "sea" && p.gk).length === 2 && mc.players.filter((p) => p.team === "chm").length === 5, mc.players.length);
t("rehearsal: Constance, head coach of Calheat W, does not see her players", mc.person.roles[0].id === "coach-chw" && mc.pool["mvp-w"].every((id) => mc.players.find((p) => p.id === id).team !== "chw") && mc.pool["mvp-w"].length === 24 && mc.pool["mvp-m"].length === 4 + 2 * 12, mc.pool["mvp-w"].length);
r = await call("ack", { method: "PUT", token: c.token, body: { accept: true } }); t("rehearsal: head coach confirms the technical document", r.j.ok && r.j.items["coach-chw"].late === false, r);
// workbook refresh during the rehearsal is parked
{ const p = payload(); p.voters = voters.slice(0, 5); r = await call("sync", { body: p, headers: syn }); }
t("rehearsal: workbook refresh is parked", r.j.ok && r.j.rehearsal === true && (await call("status")).j.rehearsal === true, r);
// emails without the switch, testers only
sent.length = 0; r = await M.runAck(S, RO - 20 * MIN, send);
t("rehearsal: acknowledgment reminder goes to testers who coach and have not confirmed, without the switch", ids(sent.map((m) => m.to)) === ids(["benoit@test.org", "max@test.org"]) && sent.every((m) => /^TEST: /.test(m.subject) && /preview=vote/.test(m.text)), sent);
sent.length = 0; r = await M.run(S, RC - 19 * HOUR, send);
t("rehearsal: voting reminders go to the three testers only", ids(sent.map((m) => m.to)) === ids(["constance@test.org", "benoit@test.org", "max@test.org"]) && sent.every((m) => /^TEST: /.test(m.subject) && /vote\.html\?preview=vote/.test(m.text)), sent.map((m) => [m.to, m.subject]));
NOW = RO + MIN;
r = await vote(c.token, "coach-chw", "mvp-w", mc.pool["mvp-w"].slice(0, 3)); t("rehearsal: ballot accepted at the test opening, whatever VOTE_OPEN says", r.j.ok, r);
const b = await signIn("benoit@test.org"); const mb = (await call("me", { token: b.token })).j;
t("rehearsal: referee and coach tester has two ballots", mb.person.roles.length === 2 && mb.person.roles.some((x) => x.type === "ref") && mb.pool["mvp-m"].every((id) => mb.players.find((p) => p.id === id).team !== "chm"));
r = await vote(b.token, mb.person.roles.find((x) => x.type === "ref").id, "mvp-w", mb.pool["mvp-w"].slice(0, 3));
a = (await call("admin", { headers: adm })).j;
t("rehearsal: organizer page shows it and counts the test ballots", a.rehearsal && a.rehearsal.invented === 56 && a.voters.length === 3 && a.tally["mvp-w"].reduce((n, x) => n + x.pts, 0) === 12, a.tally["mvp-w"].slice(0, 2));
// restart keeps the real list aside and clears the first attempt
r = await call("rehearsal", { body: reh({ firstGame: new Date(NOW - MIN).toISOString() }), headers: adm }); a = (await call("admin", { headers: adm })).j;
t("rehearsal: restart clears the previous attempt", r.j.ok && a.tally["mvp-w"].length === 0 && (await call("me", { token: c.token })).s === 401, a.tally["mvp-w"]);
c = await signIn("constance@test.org"); await vote(c.token, "coach-chw", "mvp-m", mc.pool["mvp-m"].slice(0, 3));
NOW = RC + MIN; r = await vote(c.token, "coach-chw", "mvg-m", mc.pool["mvg-m"].slice(0, 3)); t("rehearsal: closes at the test closing time", r.s === 403 && r.j.error === "closed", r);
r = await call("reset", { body: { confirm: "RESET" }, headers: adm }); t("reset: allowed after a rehearsal has closed", r.j.ok && r.j.endedRehearsal && r.j.restored && r.j.deleted.ballot === 1, r);
a = (await call("admin", { headers: adm })).j;
t("reset: workbook list is back, with the refresh received meanwhile", a.rehearsal === null && a.voters.length === 5 && a.players.length === 30, [a.voters.length, a.players.length]);
t("reset: no ballot, confirmation or note left", Object.keys(a.ballots).length === 0 && a.ack.items.every((x) => x.status === "missing" || x.status === "no_coach") && CATSEMPTY(a.tally), a.tally);
function CATSEMPTY(x) { return Object.values(x).every((l) => l.length === 0); }
r = await call("me", { token: c.token }); t("reset: testers are signed out", r.s === 401, r);
r = await call("code", { body: { email: "constance@test.org" } }); t("reset: testers are off the list", r.s === 404, r);
{ NOW += MIN; const s = await signIn("ref1@x.org"); t("reset: real voters can sign in again, email not marked TEST", !!s.token && !/^TEST/.test(s.mail.subject), s.mail); }
t("reset: nothing left in the store but the voter list and that sign in", [...globalThis.__stores["calcup-voting"].keys()].filter((k) => !/^(roster|code\/|sess\/)/.test(k)).length === 0, [...globalThis.__stores["calcup-voting"].keys()]);
delete process.env.VOTE_OPEN;
// real vote opened, then the override
NOW = FIRST + MIN; r = await call("reset", { body: { confirm: "RESET" }, headers: adm }); t("reset: blocked again once the real vote opens", r.s === 409, r);
process.env.VOTE_ALLOW_RESET = "1"; r = await call("reset", { body: { confirm: "RESET" }, headers: adm }); t("reset: VOTE_ALLOW_RESET=1 lifts the block", r.j.ok, r); delete process.env.VOTE_ALLOW_RESET;
// short window: no reminder before the welcome
{ const ro = { deadline: "2026-12-12T02:00:00Z", firstGame: "2026-12-11T20:00:00Z" };
  const ids2 = M.stages(ro).map((x) => x.id).join(",");
  t("reminders: a 6 hour window gives welcome, morning, last call, in that order", ids2 === "welcome,morning,last-call", ids2);
  const ro2 = { deadline: new Date(DEADLINE).toISOString(), firstGame: new Date(FIRST).toISOString() };
  t("reminders: the real tournament keeps all four stages", M.stages(ro2).map((x) => x.id).join(",") === "welcome,day-before,morning,last-call"); }
// rehearsal before any workbook sync
wipeAll(); NOW = Date.parse("2026-12-10T18:00:00Z"); r = await call("rehearsal", { body: reh(), headers: adm }); t("rehearsal: needs one workbook sync first", r.s === 409 && r.j.error === "no_roster", r);

Date.now = realNow;
console.log(pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
