// CalCup live scores to the site: checks of the Full time dispatch (live function) and of the
// rules that write app scores into Games Schedule (mapper planAppScores). GitHub is stubbed.
// Usage: node test.mjs ./bundle.mjs
const sent = []; let fetchMode = "ok";
globalThis.fetch = async (u, o) => {
  if (fetchMode === "throw") throw new Error("network down");
  sent.push({ u: String(u), h: o.headers, b: JSON.parse(o.body) });
  return fetchMode === "refused" ? { ok: false, status: 401, text: async () => "Bad credentials" } : { ok: true, status: 204, text: async () => "" };
};
Object.assign(process.env, { SCORER_PIN: "123456", VOTE_ADMIN_TOKEN: "adm", VOTE_SYNC_TOKEN: "sync", GITHUB_DISPATCH_TOKEN: "ghtok", LIVE_OPEN: "now" });
const M = await import(process.argv[2]); const h = M.default;
let pass = 0, fail = 0;
const t = (name, cond, info) => { if (cond) pass++; else { fail++; console.log("FAIL", name, info === undefined ? "" : JSON.stringify(info).slice(0, 400)); } };
async function call(op, { body, headers = {}, token, method } = {}) {
  const hd = Object.assign({}, headers); if (body) hd["content-type"] = "application/json"; if (token) hd.authorization = "Bearer " + token;
  const r = await h(new Request("http://x/f?op=" + op, { method: method || (body ? "POST" : "GET"), headers: hd, body: body ? JSON.stringify(body) : undefined }));
  return { s: r.status, j: await r.json() };
}
let id = 0; const ev = (o) => ({ id: "ev-" + String(++id).padStart(4, "0"), w: Date.now(), t: o.t == null ? 60 : o.t, ...o });
const goal = (team, n, t) => ev({ type: "shot", team, n, r: "goal", z: "CB", t });

const tok = (await call("login", { body: { pin: "123456", name: "Table 1" } })).j.token;
t("scorer signs in", !!tok);
const open = (no, meta) => call("setup", { token: tok, body: { no, dev: "d1", meta } });
const push = (no, events) => call("push", { token: tok, body: { no, dev: "d1", clientNow: Date.now(), events } });

// game 3: Seattle v Boston TH
await open("3", { teamA: "seattle", teamB: "boston", nameA: "Seattle", nameB: "Boston TH", halfLen: 25 });
let r = await push("3", [ev({ type: "phase", p: "h1", t: 0 }), goal("A", 7, 100), goal("A", 9, 200), goal("B", 4, 300)]);
t("push accepted", r.s === 200 && r.j.accepted.length === 4, r);
t("no dispatch during the game", sent.length === 0, sent);
r = await push("3", [ev({ type: "phase", p: "ht", t: 1500 }), ev({ type: "phase", p: "h2", t: 1500 })]);
t("no dispatch at half time", sent.length === 0, sent);
r = await push("3", [ev({ type: "phase", p: "end", t: 3000 })]);
t("Full time sends one dispatch", sent.length === 1, sent);
const d = sent[0] || { b: {}, h: {} };
t("dispatch goes to the calcup repo", d.u === "https://api.github.com/repos/negrelthomas/calcup-2027/dispatches", d.u);
t("dispatch event and score", d.b.event_type === "game-final" && d.b.client_payload.no === "3" && d.b.client_payload.a === 2 && d.b.client_payload.b === 1, d.b);
t("dispatch uses the token", d.h.Authorization === "Bearer ghtok", d.h);
r = await push("3", [ev({ type: "clock", a: "stop", t: 3000 })]);
t("no second dispatch for the same final score", sent.length === 1, sent.length);
const lastGoal = (await call("game&no=3")).j.events.find((e) => e.type === "shot" && e.n === 9);
r = await push("3", [ev({ type: "void", ref: lastGoal.id })]);
t("score changed after Full time sends a new dispatch", sent.length === 2 && sent[1].b.client_payload.a === 1 && sent[1].b.client_payload.b === 1, sent[1] && sent[1].b);

// practice game never dispatches
await open("P1", { teamA: "seattle", teamB: "boston", halfLen: 10 });
await push("P1", [ev({ type: "phase", p: "h1", t: 0 }), goal("A", 7, 50), ev({ type: "phase", p: "end", t: 1200 })]);
t("practice game at Full time sends nothing", sent.length === 2, sent.length);

// failures never block the scorer
fetchMode = "throw";
await open("5", { teamA: "nyc", teamB: "massif", halfLen: 25 });
r = await push("5", [ev({ type: "phase", p: "h1", t: 0 }), goal("B", 3, 40), ev({ type: "phase", p: "end", t: 3000 })]);
t("push still accepted when GitHub cannot be reached", r.s === 200 && r.j.accepted.length === 3, r);
fetchMode = "refused";
await open("6", { teamA: "sd-w", teamB: "socal-w", halfLen: 25 });
r = await push("6", [ev({ type: "phase", p: "h1", t: 0 }), ev({ type: "phase", p: "end", t: 3000 })]);
t("push still accepted when GitHub refuses the token", r.s === 200, r);
fetchMode = "ok"; const before = sent.length;
delete process.env.GITHUB_DISPATCH_TOKEN;
await open("7", { teamA: "ch-w", teamB: "army-w", halfLen: 25 });
r = await push("7", [ev({ type: "phase", p: "h1", t: 0 }), goal("A", 1, 30), ev({ type: "phase", p: "end", t: 3000 })]);
t("without a token nothing is sent and the push is accepted", r.s === 200 && sent.length === before, sent.length - before);
process.env.GITHUB_DISPATCH_TOKEN = "ghtok";

// finals and ledger for the GitHub Action
t("finals refused without the sync token", (await call("finals")).s === 401);
t("finals refused with a wrong token", (await call("finals", { headers: { "x-sync-token": "nope" } })).s === 401);
r = await call("finals", { headers: { "x-sync-token": "sync" } });
const g = r.j.games || {};
t("finals lists games at Full time only, practice left out", Object.keys(g).sort().join(",") === "3,5,6,7", Object.keys(g));
t("finals carries score and teams", g["3"] && g["3"].a === 1 && g["3"].b === 1 && g["3"].teamA === "seattle" && g["3"].teamB === "boston", g["3"]);
t("ledger empty at first", Object.keys(r.j.written || {}).length === 0, r.j.written);
await open("8", { teamA: "nyc", teamB: "massif" }); await push("8", [ev({ type: "phase", p: "h1", t: 0 })]);
r = await call("finals", { headers: { "x-sync-token": "sync" } });
t("a game in play is not a final", !r.j.games["8"], r.j.games);
r = await call("written", { headers: { "x-sync-token": "sync" }, body: { written: { "3": { a: 1, b: 1 }, "P1": { a: 1, b: 0 }, "x": { a: 1, b: 1 }, "5": { a: "2", b: 0 } } } });
t("ledger keeps valid game numbers and whole numbers only", r.s === 200 && r.j.written.join(",") === "3", r.j);
r = await call("finals", { headers: { "x-sync-token": "sync" } });
t("ledger read back", r.j.written["3"] && r.j.written["3"].a === 1 && r.j.written["3"].b === 1, r.j.written);
t("ledger write refused without the token", (await call("written", { body: { written: { "3": { a: 9, b: 9 } } } })).s === 401);
t("game view still public", (await call("game&no=3")).s === 200);
t("scorer ops still need a session", (await call("push", { body: { no: "3", dev: "d1", events: [] } })).s === 401);

// turnedFinal
const tf = M.turnedFinal;
t("turnedFinal: first end", tf(null, { phase: "end", a: 1, b: 0 }) && tf({ phase: "h2", a: 1, b: 0 }, { phase: "end", a: 1, b: 0 }));
t("turnedFinal: same end score is quiet", !tf({ phase: "end", a: 1, b: 0 }, { phase: "end", a: 1, b: 0 }));
t("turnedFinal: practice and in play are quiet", !tf(null, { phase: "end", a: 1, b: 0, practice: true }) && !tf(null, { phase: "h2", a: 1, b: 0 }));

// ---------- planAppScores: rules for writing into Games Schedule ----------
const H = [null, "Date", "Game #", "Court Time", "Game time", "Half time", "Second Half start", "End of Game max", "Div.", "Gr.", null, "Code Team A", "Code Team B", "NameTeam A", "NameTeam B", "Referees", "Jersey Color Team A", "Jersey Color Team B", "Score Team A", "Score Team B"];
const row = (no, A, B, sA = null, sB = null) => { const x = new Array(H.length).fill(null); x[2] = no; x[8] = "M"; x[13] = A; x[14] = B; x[18] = sA; x[19] = sB; return x; };
const sheet = () => ({ "Games Schedule": [["title"], ["note"], [null, null, "DO NOT TOUCH"], H,
  row(1, "Seattle", "Boston TH"), row(2, "NYC", "Massif SLC", 5, 3), row(3, "LATHC", "Denver Wolves", 4, 4), row(4, "Calheat", "San Diego M", 10, 2),
  row(5, "TBD", "TBD"), row(6, "Calheat W", "West Point - Army W"), row(7, "SoCal W", "San Diego W"), row(8, "Calheat U21", "West Point - Army M"), row(9, "Seattle", "LATHC", 6, null), row(12, "NYC", "Massif SLC")] });
const fin = (a, b, teamA, teamB) => ({ a, b, phase: "end", teamA, teamB });
let S = sheet();
let p = M.planAppScores(S, {
  "1": fin(12, 9, "seattle", "boston"),          // empty cells: written
  "2": fin(5, 3, "nyc", "massif"),               // already equal: ledger only
  "3": fin(6, 4, "lathc", "denver"),             // 4-4 was written by the app earlier: correction
  "4": fin(11, 2, "ch-orange", "sd-m"),          // 10-2 typed by hand: kept
  "5": fin(3, 2, "tbd-g1w", "tbd-g2w"),          // workbook teams not known yet: waits
  "6": fin(2, 8, "army-w", "ch-w"),              // sides swapped in the app: turned around
  "7": fin(5, 5, "nyc", "massif"),               // wrong teams: not written
  "8": fin(7, 3, "tbd-x", "tbd-y"),              // app opened before teams known: game number
  "9": fin(6, 5, "seattle", "lathc"),            // one cell typed by hand: kept
  "10": fin(1, 0, "a", "b"),                     // not in the schedule
  "11": { a: 1, b: 0, phase: "h2" },             // not final
  "12": fin(-1, 3, "nyc", "massif")              // invalid
}, { "3": { a: 4, b: 4 } });
const wrote = (i) => p.writes.find((w) => w.r0 === i);
t("empty cells take the app score", wrote(4) && wrote(4).values[0].join("-") === "12-9" && wrote(4).c0 === 18 && wrote(4).c1 === 19, p.writes);
t("equal score is not rewritten but goes in the ledger", !wrote(5) && p.record["2"] && p.record["2"].a === 5, p.record);
t("app correction replaces the score the app wrote", wrote(6) && wrote(6).values[0].join("-") === "6-4", p.writes);
t("hand typed score wins", !wrote(7) && p.warnings.some((w) => /Game 4: workbook has 10-2 typed by hand, app says 11-2/.test(w)), p.warnings);
t("unknown teams in the workbook wait", !wrote(8) && p.warnings.some((w) => /Game 5: teams not set/.test(w)), p.warnings);
t("swapped sides turned around", wrote(9) && wrote(9).values[0].join("-") === "8-2", wrote(9));
t("wrong teams not written", !wrote(10) && p.warnings.some((w) => /Game 7: app has nyc v massif, workbook has socal-w v sd-w/.test(w)), p.warnings);
t("teams unknown in the app matched on game number", wrote(11) && wrote(11).values[0].join("-") === "7-3", p.writes);
t("half typed pair kept", !wrote(12) && p.warnings.some((w) => /Game 9: workbook has 6-_ typed by hand/.test(w)), p.warnings);
t("game missing from the schedule reported", p.warnings.some((w) => /Game 10: in the scoring app but not in Games Schedule/.test(w)), p.warnings);
t("invalid score reported", p.warnings.some((w) => /Game 12: app score -1-3 is not valid/.test(w)), p.warnings);
t("exactly four ranges written", p.writes.length === 4, p.writes.map((w) => w.r0));
t("ledger lists what was written", Object.keys(p.record).sort().join(",") === "1,2,3,6,8", p.record);
t("nothing changed before apply", S["Games Schedule"][4][18] === null);
p.apply();
t("apply puts the scores in memory", S["Games Schedule"][4][18] === 12 && S["Games Schedule"][4][19] === 9 && S["Games Schedule"][9][18] === 8);
t("hand typed cells untouched after apply", S["Games Schedule"][7][18] === 10 && S["Games Schedule"][7][19] === 2);
// second run on the same data: idempotent
p = M.planAppScores(S, { "1": fin(12, 9, "seattle", "boston") }, { "1": { a: 12, b: 9 } });
t("second run writes nothing", p.writes.length === 0 && Object.keys(p.record).length === 0, p);
// someone retypes an app score by hand: their value now wins over a later app correction
S["Games Schedule"][4][18] = 13;
p = M.planAppScores(S, { "1": fin(11, 9, "seattle", "boston") }, { "1": { a: 12, b: 9 } });
t("hand change after the app wrote is kept", p.writes.length === 0 && p.warnings.some((w) => /typed by hand/.test(w)), p);

// ---------- game sheet: signatures, remarks, correction window (Dec 23, 2026) ----------
const SIG = "data:image/png;base64," + "iVBORw0KGgo".repeat(20);
const sign = (role, name) => ev({ type: "sign", role, name, sig: SIG, t: 3000 });
await open("9", { teamA: "seattle", teamB: "lathc", halfLen: 25 });
let base = Date.now();
r = await push("9", [ev({ type: "phase", p: "h1", t: 0, w: base }), goal("A", 7, 100), goal("B", 3, 1600), ev({ type: "pun", team: "B", n: 3, k: "2min", t: 1700 }), ev({ type: "phase", p: "end", t: 3000, w: base + 1000 })]);
t("game 9 pushed", r.s === 200 && r.j.accepted.length === 5, r.j);
r = await push("9", [sign("R1", "Halina Lehto"), sign("R2", "Azadeh Ahmadi"), ev({ type: "note", text: "Player B3 injured at 30:00", t: 1800 })]);
t("signatures and remark accepted", r.s === 200 && r.j.accepted.length === 3 && r.j.rejected.length === 0, r.j);
t("bad signature refused by the cleaner", (await push("9", [ev({ type: "sign", role: "R1", name: "X", sig: "javascript:alert(1)", t: 3000 })])).j.accepted.length === 0);
t("unknown role refused", (await push("9", [ev({ type: "sign", role: "ZZ", name: "X", sig: SIG, t: 3000 })])).j.accepted.length === 0);
let pub = (await call("game&no=9")).j;
t("public game view hides signature images", pub.events.filter((e) => e.type === "sign").every((e) => e.sig === ""), pub.events.filter((e) => e.type === "sign"));
let prv = (await call("game&no=9", { token: tok })).j;
t("signed in view keeps signature images", prv.events.filter((e) => e.type === "sign").every((e) => e.sig === SIG));
// correction window
const realNow = Date.now; let shift = 6 * 60 * 1000; Date.now = () => realNow() + shift;
r = await push("9", [goal("A", 9, 2900)]);
t("goal entered 6 minutes after Full time refused for the table crew", r.s === 200 && r.j.rejected.length === 1 && r.j.accepted.length === 0, r.j);
r = await push("9", [sign("OA", "Coach A")]);
t("signature still accepted after the window", r.j.accepted.length === 1, r.j);
const late = ev({ type: "turnover", team: "A", n: 4, t: 2000 }); late.w = realNow() - 60000; // made during the game, sent late
r = await push("9", [late]);
t("entry made before the window closed still accepted when it arrives late", r.j.accepted.length === 1, r.j);
shift += 1000; // the correction comes after the signature, never in the same millisecond
const adm2 = (await call("login", { body: { pin: "adm", name: "Thomas" } })).j.token;
await call("setup", { token: adm2, body: { no: "9", dev: "d1" } });
r = await call("push", { token: adm2, body: { no: "9", dev: "d1", clientNow: Date.now(), events: [goal("A", 9, 2900)] } });
t("organizer can still correct after the window", r.j.accepted.length === 1, r.j);
Date.now = realNow;
// sheet model
const L = (await import("../../site/assets/live-core.js")).default;
const g9 = (await call("game&no=9", { token: tok })).j;
const ros = { A: [{ n: 7, name: "Ann Lee" }, { n: 9, name: "Bo Diaz" }], B: [{ n: 3, name: "Cy Fox", gk: false }] };
let m = L.sheet(g9.meta, g9.events, ros, Date.now());
t("sheet score includes the organizer correction", m.score.A === 2 && m.score.B === 1, m.score);
t("half time score", m.half.A === 1 && m.half.B === 0, m.half);
t("player lines", m.players.A.find((p) => p.n === 7).g === 1 && m.players.B.find((p) => p.n === 3).s2[0] === 1700, m.players);
t("remark on the sheet", m.notes.length === 1 && /injured/.test(m.notes[0].text));
t("signatures given before the correction must be given again", m.status === "resign" && !m.signs.R1.valid && !m.signs.R2.valid, m.status);
t("official A who signed before the organizer correction must sign again too", m.signs.OA.valid === false);
t("not signed while one required signature is missing", m.signed === false);
const evs = g9.events.concat([["R1", "Halina Lehto"], ["R2", "Azadeh Ahmadi"], ["OA", "Coach A"], ["OB", "Coach B"]].map(([ro, nm]) => Object.assign(sign(ro, nm), { w: Date.now() + 10 * 60 * 1000 })));
m = L.sheet(g9.meta, evs, ros, Date.now());
t("signed once both referees and both officials sign after the last change", m.status === "signed" && m.signed, m.status);
const voidOB = { id: "ev-void-ob", type: "void", ref: evs[evs.length - 1].id, w: Date.now() + 11 * 60 * 1000, t: 3000 };
m = L.sheet(g9.meta, evs.concat([voidOB]), ros, Date.now());
t("removing a signature does not void the others, sheet back to waiting", m.status === "to_sign" && m.signs.R1.valid && !m.signs.OB, m.status);
t("no Full time, no signing status", L.sheet({ halfLen: 25 }, [], null, Date.now()).status === "not_started");

// ---------- real games closed before the tournament (Dec 24) ----------
{
  const real = Date.now; const at = (iso) => { Date.now = () => Date.parse(iso); };
  delete process.env.LIVE_OPEN; at("2027-01-10T12:00:00-08:00");
  const k1 = (await call("login", { body: { pin: "123456", name: "Table 1" } })).j.token, k2 = (await call("login", { body: { pin: "adm", name: "Org" } })).j.token;
  const before = (await call("game&no=3")).j.events.length;
  const go = (op, token, no, extra) => call(op, { token, body: { no, dev: "d1", takeover: true, ...extra } });
  let x = await go("setup", k1, "20", { meta: {} }); t("scorer cannot open a real game before the opening", x.s === 403 && x.j.error === "not_open", x);
  x = await go("setup", k2, "20", { meta: {} }); t("nor can an organizer", x.s === 403, x);
  x = await go("push", k1, "3", { events: [goal("A", 7, 100)] }); t("no entry on a real game that already has a log", x.s === 403 && (await call("game&no=3")).j.events.length === before, x);
  x = await go("setup", k1, "P2", { meta: { halfLen: 25 } }); t("practice game opens", x.s === 200, x);
  x = await go("push", k1, "P2", { events: [goal("A", 7, 100)] }); t("practice game takes entries", x.s === 200 && x.j.accepted.length === 1, x);
  x = await go("reset", k2, "20"); t("organizer can still clear a real game", x.s === 200, x);
  t("opening time is published for the app", (await call("all")).j.realOpenAt === Date.parse("2027-01-29T12:00:00-08:00"));
  at("2027-01-29T12:00:01-08:00"); x = await go("setup", (await call("login", { body: { pin: "123456", name: "T" } })).j.token, "20", { meta: {} }); t("real games open Friday at noon", x.s === 200, x);
  process.env.LIVE_OPEN = "2027-01-28T09:00:00-08:00"; at("2027-01-28T10:00:00-08:00"); x = await go("setup", (await call("login", { body: { pin: "123456", name: "T" } })).j.token, "21", { meta: {} }); t("LIVE_OPEN opens earlier", x.s === 200, x);
  Date.now = real; process.env.LIVE_OPEN = "now";
}

// ---------- one game opened for the end to end test, and scores taken out after Clear a game (Dec 24) ----------
{
  const real = Date.now, L2 = process.env.LIVE_OPEN; delete process.env.LIVE_OPEN; Date.now = () => Date.parse("2027-01-11T12:00:00-08:00");
  const k1 = (await call("login", { body: { pin: "123456", name: "Table 1" } })).j.token, k2 = (await call("login", { body: { pin: "adm", name: "Org" } })).j.token;
  const go = (op, token, no, extra) => call(op, { token, body: { no, dev: "dt", takeover: true, clientNow: Date.now(), ...extra } });
  const fin = () => call("finals", { headers: { "x-sync-token": "sync" } });
  const wr = (body) => call("written", { body, headers: { "x-sync-token": "sync" } });
  let x = await go("setup", k2, "22", { meta: {} }); t("no test game set: an organizer cannot open a real game", x.s === 403, x);
  process.env.LIVE_TEST_GAME = "22";
  x = await go("setup", k1, "22", { meta: {} }); t("test game: a scorer still cannot open it", x.s === 403, x);
  x = await go("setup", k2, "23", { meta: {} }); t("test game: the other real games stay closed", x.s === 403, x);
  x = await go("setup", k2, "22", { meta: { teamA: "ch-w", teamB: "sd-w", halfLen: 25 } }); t("test game: an organizer opens it", x.s === 200, x);
  sent.length = 0; await go("push", k2, "22", { events: [ev({ type: "phase", p: "h1", t: 0 }), goal("A", 7, 10), ev({ type: "phase", p: "end", t: 20 })] });
  t("test game: Full time sends the dispatch", sent.length === 1 && sent[0].b.client_payload.no === "22", sent);
  await wr({ written: { 22: { a: 1, b: 0 } } }); sent.length = 0;
  x = await go("reset", k2, "22"); t("clear a game already in the master file: workflow runs at once", x.s === 200 && x.j.workbook === true && sent.length === 1, { x, sent });
  x = await fin(); t("cleared game listed for the workflow, no longer final", !x.j.games["22"] && x.j.cleared["22"] && x.j.cleared["22"].a === 1, x.j);
  await wr({ written: {}, cleared: { 22: 1 } }); x = await fin(); t("ledger and list emptied after the workflow", !x.j.cleared["22"] && !x.j.written["22"], x.j);
  sent.length = 0; x = await go("reset", k2, "21"); t("clear a game never written: no workflow run", x.j.workbook === false && sent.length === 0, x);
  await go("setup", k2, "22", { meta: { teamA: "ch-w", teamB: "sd-w", halfLen: 25 } }); await go("push", k2, "22", { events: [ev({ type: "phase", p: "h1", t: 0 }), goal("A", 7, 10), ev({ type: "phase", p: "end", t: 20 })] });
  sent.length = 0; x = await go("reset", k2, "22"); t("clear a finished game whose score never reached the master file: workflow runs to clean the site", x.j.workbook === false && sent.length === 1, { x, sent });
  delete process.env.LIVE_TEST_GAME; Date.now = real; process.env.LIVE_OPEN = L2;

  const H = ["Game #", "NameTeam A", "NameTeam B", "Score Team A", "Score Team B"];
  const book = (a, b) => ({ "Games Schedule": [H, [22, "Calheat W", "San Diego W", a, b]] });
  let p = M.planAppScores(book(1, 0), {}, { 22: { a: 1, b: 0 } }, { 22: { a: 1, b: 0 } });
  t("cleared: the app score is taken out of the master file", p.writes.length === 1 && JSON.stringify(p.writes[0].values) === '[["",""]]' && p.gone["22"], p);
  p = M.planAppScores(book(14, 9), {}, {}, { 22: { a: 1, b: 0 } }); t("cleared: a score typed by hand stays", !p.writes.length && p.warnings.length === 1 && p.gone["22"], p);
  p = M.planAppScores(book("", ""), {}, {}, { 22: { a: 1, b: 0 } }); t("cleared: empty cells, nothing written", !p.writes.length && !p.warnings.length && p.gone["22"], p);
  p = M.planAppScores(book(1, 0), { 22: { a: 5, b: 4, phase: "end", teamA: "ch-w", teamB: "sd-w" } }, { 22: { a: 1, b: 0 } }, { 22: { a: 1, b: 0 } });
  t("cleared then scored again: the new score wins", !p.gone["22"] && JSON.stringify(p.writes[0].values) === "[[5,4]]", p);
}

// ---------- leaderboards: per player, only at Full time (Dec 24) ----------
{
  const k = (await call("login", { body: { pin: "123456", name: "LB" } })).j.token;
  const go = (op, no, extra) => call(op, { token: k, body: { no, dev: "lb", clientNow: Date.now(), ...extra } });
  const fin = async () => (await call("finals", { headers: { "x-sync-token": "sync" } })).j.games;
  const shot = (team, n, r, z, t) => ev({ type: "shot", team, n, r, z, t }), gk = (team, n, t) => ev({ type: "gk", team, n, t });
  await go("setup", "11", { meta: { teamA: "ch-w", teamB: "sd-w", halfLen: 25 } });
  await go("push", "11", { events: [gk("A", 0, 0), gk("B", 1, 0), ev({ type: "phase", p: "h1", t: 0 }), shot("A", 7, "goal", "LW", 10), shot("A", 7, "goal", "7M", 20), shot("A", null, "goal", "CB", 30), shot("A", 9, "saved", "CB", 40),
    shot("B", 4, "saved", "CB", 50), shot("B", 4, "goal", "EN", 60), shot("B", 5, "missed", "CB", 70), shot("B", 5, "blocked", "CB", 80), gk("A", 16, 90), shot("B", 6, "goal", "PV", 100)] });
  t("during the game nothing goes to the leaderboards", !(await fin())["11"]);
  const end = ev({ type: "phase", p: "end", t: 3000 }); sent.length = 0; await go("push", "11", { events: [end] });
  let f = (await fin())["11"]; const S = f && f.stats;
  t("Full time: goals by jersey number", S && S.A.g["7"] === 2 && S.B.g["4"] === 1 && S.B.g["6"] === 1 && S.noShooter.A === 1, S);
  t("Full time: saves by the goalkeeper in goal, empty net, misses and blocks left out", S && JSON.stringify(S.A.k) === '{"0":[1,1],"16":[0,1]}' && JSON.stringify(S.B.k) === '{"1":[1,4]}', S);
  t("Full time: one dispatch", sent.length === 1, sent.length);
  const g7 = (await call("game&no=11")).j.events.find((e) => e.type === "shot" && e.n === 9);
  await go("push", "11", { events: [ev({ type: "void", ref: g7.id }), shot("A", 9, "missed", "CB", 40)] });
  t("goalkeeper figure corrected after Full time, same score: sent again", sent.length === 2 && JSON.stringify((await fin())["11"].stats.B.k) === '{"1":[0,3]}', sent.length);
  await go("push", "11", { events: [ev({ type: "note", text: "remark" })] }); t("a remark sends nothing", sent.length === 2, sent.length);

  const teams = [{ id: "ch-w", division: "W" }, { id: "sd-w", division: "W" }, { id: "seattle", division: "M" }, { id: "denver", division: "M" }];
  const games = [{ no: 1, teamA: "ch-w", teamB: "sd-w" }, { no: 2, teamA: "sd-w", teamB: "ch-w" }, { no: 3, teamA: "seattle", teamB: "denver" }, { no: 4, teamA: "tbd-w1", teamB: "tbd-w2" }];
  const ros = { "ch-w": [{ name: "Ana Seven", n: 7 }, { name: "Gia Zero", n: 0, pos: "GK" }, { name: "Gil Sixteen", n: 16, pos: "GK" }, { name: "Coach", n: null, official: true }], "sd-w": [{ name: "Kay One", n: 1, pos: "GK" }], seattle: [{ name: "Felix Seven", n: 7 }] };
  const st = (Ag, Ak, Bg, Bk) => ({ A: { g: Ag, k: Ak }, B: { g: Bg, k: Bk }, noShooter: { A: 1, B: 0 }, noKeeper: { A: 0, B: 0 } });
  const H = ["Team", "Position", "Jersey #", "First Name", "Last Name", "Game 1", "Game 2", "Game 3", "Game 4", "Total Goals"];
  const sh = { "Individuals Stats Men": [["title"], H, ["Seattle", "LB", 7, "Felix", "Seven", 5, "", "", "", 5]], "Individuals Stats Women": [["title"], H, ["Calheat W", "LB", 7, "Ana", "Seven", 9, 3, "", "", 12]] };
  let P = M.planLeaders(sh, games, teams, ros, { 1: { a: 5, b: 1, phase: "end", teamA: "ch-w", teamB: "sd-w", stats: st({ 7: 4 }, { 0: [10, 30], 16: [1, 1] }, { 22: 1 }, { 1: [12, 30] }) } });
  t("paper game added to the app game, app game not counted twice", P.scorers.W[0].player === "Ana Seven" && P.scorers.W[0].goals === 7, P.scorers.W);
  t("game on paper only: typed goals", P.scorers.M.length === 1 && P.scorers.M[0].goals === 5 && P.scorers.M[0].player === "Felix Seven", P.scorers.M);
  t("number not on the roster shown by number and reported", P.scorers.W.some((x) => x.player === "No. 22") && P.warnings.some((w) => /number 22/.test(w)), P);
  t("goalkeepers ranked on save %, saves shown, 1 save on 1 shot not ranked", JSON.stringify(P.keepers.W.map((x) => [x.player, x.pct, x.saves])) === '[["Kay One",40,12],["Gia Zero",33.3,10]]', P.keepers.W);
  P = M.planLeaders(sh, games, teams, ros, { 2: { phase: "end", teamA: "ch-w", teamB: "sd-w", stats: st({ 7: 2 }, {}, {}, { 1: [3, 9] }) }, 4: { phase: "end", stats: st({ 1: 1 }, {}, {}, {}) }, 3: { phase: "h2", teamA: "seattle", teamB: "denver", stats: st({ 7: 30 }, {}, {}, {}) } });
  t("sides swapped in the app: right teams", P.scorers.W[0].goals === 11 && P.keepers.W[0].team === "sd-w", P);
  t("game in play ignored, unknown teams wait", P.scorers.M[0].goals === 5 && P.warnings.some((w) => /Game 4/.test(w)), P);
  P = M.planLeaders(sh, games, teams, ros, { 1: { phase: "end", teamA: "ch-w", teamB: "denver", stats: st({ 7: 4 }, {}, {}, {}) } });
  t("wrong teams: players not counted, reported", P.warnings.length === 1 && P.scorers.W[0].goals === 12, P);
}

// ---------- the tables under the schedule hold numbers in the Game # column: never taken for games (Dec 24) ----------
{
  const H = ["Game #", "Div.", "NameTeam A", "NameTeam B", "Score Team A", "Score Team B", "Time Keeper", "Score Keeper"];
  const book = () => ({ "Games Schedule": [H, [5, "W", "Calheat W", "San Diego W", "", "", "", ""], ["", "", "", "", "", "", "", ""], [5, "", "", "", "", "", "", ""], [50, "", "", "", "", "", "", ""]] });
  let p = M.planAppScores(book(), { 5: { a: 20, b: 18, phase: "end", teamA: "ch-w", teamB: "sd-w" } }, {});
  t("score written on the game row, not in the parameters table", p.writes.length === 1 && p.writes[0].r0 === 1 && !p.warnings.length, p);
  p = M.planTableDuty(book(), { 5: { tk: "", sk: "Wei Wang" }, 50: { tk: "", sk: "X" } }, {});
  t("table names written on the game row only", p.writes.length === 1 && p.writes[0].r0 === 1, p.writes);
  const b2 = book(); b2["Games Schedule"][1][7] = "Wei Wang"; p = M.planTableDuty(b2, { 5: { tk: "", sk: "Wei Wang" } }, {});
  t("a name already equal to the site is taken over by the sync", !p.writes.length && p.record["5-sk"] === "Wei Wang", p);
  p = M.planTableDuty(b2, { 5: { tk: "", sk: "" } }, { "5-sk": "Wei Wang" });
  t("then follows a change on the site", p.writes.length === 1 && p.writes[0].values[0][0] === "", p.writes);
}
// ---------- ranking games: teams shown once the group is complete (Dec 24) ----------
{
  const H2 = ["Game #", "Div.", "Gr.", "Date", "Game time", "Code Team A", "Code Team B", "NameTeam A", "NameTeam B", "Score Team A", "Score Team B"];
  const row = (no, d, gr, ca, cb, a, b, x, y) => [no, d, gr, 46416, 0.5, ca, cb, a, b, x, y];
  const games = (w2, m1, p) => M.mapGames({ "Games Schedule": [H2, row(1, "W", "W", "W1", "W2", "Calheat W", "San Diego W", 4, 3), row(2, "W", "W", "W3", "W4", "SoCal W", "West Point - Army W", ...w2),
    row(3, "M", "A", "A1", "A2", "Calheat", "LATHC", ...m1), row(4, "W", "P", "W1", "W2", "Calheat W", "SoCal W", ...p), row(5, "M", "P", "A1", "B1", "Calheat", "San Diego M", "", "")] });
  let g = games(["", ""], ["", ""], ["", ""]);
  t("ranking games stay open after the first result", g[3].teamA === "tbd-w1" && g[3].teamB === "tbd-w2" && g[4].teamA === "tbd-a1", g);
  t("group games keep their teams", g[0].teamA === "ch-w" && g[2].teamB === "lathc", g);
  g = games([9, 8], ["", ""], ["", ""]);
  t("a complete group names its ranking game, the other group waits", g[3].teamA === "ch-w" && g[3].teamB === "socal-w" && g[4].teamA === "tbd-a1", g);
  g = games(["", ""], ["", ""], [10, 9]);
  t("a ranking game with a score keeps its teams", g[3].teamA === "ch-w" && g[3].status === "final", g);
  t("no code in the published game", !("codeA" in g[3]) && !("codeB" in g[0]), Object.keys(g[0]));
}
// ---------- Wei's feedback (Dec 24): red and blue start the team reduction, scorers clear practice slots ----------
{
  const pun = (k, team, n, tt) => ({ id: "p-" + k + "-" + team + "-" + n + "-" + tt, type: "pun", k, team, n, t: tt, w: 0 });
  let s = L.suspensions([pun("red", "A", 7, 600)], 650);
  t("red card: team plays short for 2 minutes", s.length === 1 && s[0].kind === "red" && s[0].left === 70, s);
  t("red card: reduction over after 2 minutes", L.suspensions([pun("red", "A", 7, 600)], 720).length === 0);
  s = L.suspensions([pun("red", "A", 7, 600), pun("blue", "A", 7, 605)], 650);
  t("blue entered after the red adds nothing", s.length === 1 && s[0].kind === "red", s);
  s = L.suspensions([pun("2min", "B", 4, 900), pun("2min", "B", 4, 1300), pun("2min", "B", 4, 1700), pun("red", "B", 4, 1700)], 1720);
  t("red entered with the third 2 minutes adds nothing", s.length === 1 && s[0].kind === "2min", s);
  s = L.suspensions([pun("blue", "B", "A", 300)], 310);
  t("blue alone on an official starts the reduction", s.length === 1 && s[0].kind === "red", s);
  s = L.suspensions([pun("red", "A", null, 100), pun("2min", "A", 9, 100)], 110);
  t("red for an unknown player still counts next to another player's 2 minutes", s.length === 2, s);

  const k1 = (await call("login", { body: { pin: "123456", name: "Wei" } })).j.token;
  const go = (op, no, extra) => call(op, { token: k1, body: { no, dev: "dw", takeover: true, clientNow: Date.now(), ...extra } });
  await go("setup", "P1", { meta: { halfLen: 25 } }); await go("push", "P1", { events: [goal("A", 7, 100)] });
  let x = await go("reset", "P1"); t("a scorer can start a practice slot over", x.s === 200 && x.j.ok, x);
  x = await call("game&no=P1"); t("the practice slot is empty after it", !x.j.exists || !(x.j.events || []).length, x.j);
  x = await go("reset", "3"); t("a scorer still cannot clear a real game", x.s === 403 && x.j.error === "admin_only", x);
  x = await go("reset", "P4"); t("only slots P1 to P3", x.s === 403, x);
}

// ---------- edit an entry in place, buzzer goal, reopened sheet (Wei, Dec 29) ----------
{
  const L = M.core || (await import("../../site/assets/live-core.js")).default, meta = { halfLen: 25 };
  let sq = 0; const q = (o) => ({ ...ev(o), seq: ++sq, w: 1000 * sq });
  const g1 = q({ type: "shot", team: "A", n: null, r: "goal", t: 100 }), g2 = q({ type: "shot", team: "B", n: 4, r: "goal", z: "LW", t: 100 }), g3 = q({ type: "shot", team: "A", n: 9, r: "saved", t: 1600 }), pn = q({ type: "pun", team: "A", n: null, k: "2min", t: 200 });
  const base = [g1, g2, g3, pn], ed = (ref, f) => q({ type: "edit", ref: ref.id, f, t: ref.t });
  const e1 = ed(g1, { n: 7, z: "7M" }); let A = L.active(base.concat(e1));
  t("edit: number and place added, time and order kept", A[0].id === g1.id && A[0].n === 7 && A[0].z === "7M" && A[0].t === 100 && A[1].id === g2.id && A.length === 4, A);
  t("edit: the goal counts for the player", L.leaders(meta, base.concat(e1)).A.g["7"] === 1 && L.leaders(meta, base.concat(e1)).noShooter.A === 0);
  t("edit: the original entry is not changed", g1.n === null && !g1.edited);
  t("edit: result changed, score follows", L.score(base.concat(ed(g3, { r: "goal" }))).A === 2);
  t("edit: last one wins, place removed", (() => { const x = L.active(base.concat(ed(g2, { n: 5 }), ed(g2, { n: 6, z: null })))[1]; return x.n === 6 && !("z" in x); })());
  t("edit: a void cancels the edit, another the entry", L.active(base.concat(e1, q({ type: "void", ref: e1.id, t: 100 })))[0].n === null && L.active(base.concat(e1, q({ type: "void", ref: g1.id, t: 100 }))).length === 3);
  t("edit: an official only on a card", L.active(base.concat(ed(g2, { n: "A" })))[1].n === 4 && L.active(base.concat(ed(pn, { n: "A" }))).find((x) => x.id === pn.id).n === "A");
  t("edit: half time score on the sheet", (() => { const s = L.sheet(meta, base.concat(ed(g3, { r: "goal" })), { A: [], B: [] }, 0); return s.half.A === 1 && s.score.A === 2; })());
  t("edit: bad values refused", [{ n: 100 }, { r: "x" }, { z: "Q" }, { k: "pink" }, {}].every((f) => L.clean({ id: "abcdef1", type: "edit", ref: g1.id, f }) === null) && L.clean({ id: "abcdef1", type: "edit", ref: g1.id, f: { n: "12", junk: 1 } }).f.n === 12);
  const signs = ["R1", "R2", "OA", "OB"].map((role) => q({ type: "sign", role, name: "T", sig: "x", t: 3000 })), start = q({ type: "phase", p: "h1", t: 0 }), end = q({ type: "phase", p: "end", t: 3000 });
  const full = [start, ...base, end, ...signs.map((s) => ({ ...s, w: 1e6 }))], late = (f, ref = g2) => ({ ...ed(ref, f), w: 2e6 });
  const st = (l) => L.sheet(meta, l, { A: [], B: [] }, 0).status;
  t("signed sheet: a new shooter asks for new signatures, a new place does not", st(full) === "signed" && st(full.concat(late({ n: 5 }))) === "resign" && st(full.concat(late({ z: "RW" }))) === "signed" && st(full.concat(late({ z: "7M" }))) === "resign", [st(full), st(full.concat(late({ n: 5 })))]);
  t("long clock correction accepted", L.clean({ id: "abcdef1", type: "clock", a: "adjust", d: 1200 }).d === 1200);
  // through the server
  await open("P2", { teamA: "seattle", teamB: "ch-orange", halfLen: 25 }); const s1 = ev({ type: "shot", team: "A", n: null, r: "goal", t: 50 });
  await push("P2", [ev({ type: "phase", p: "h1", t: 0 }), s1]); const rr = await push("P2", [ev({ type: "edit", ref: s1.id, f: { n: 10 }, t: 50 })]);
  const got = await call("game&no=P2"); t("server stores the edit", rr.j.accepted.length === 1 && L.active(got.j.events).some((x) => x.id === s1.id && x.n === 10), got.j);
}
console.log(pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
