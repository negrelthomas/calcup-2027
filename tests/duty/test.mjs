// CalCup table duty: end to end checks of the duty function against an in memory store, with the
// clock and the email sender stubbed. Usage: node test.mjs ./bundle.mjs
const mails = []; globalThis.fetch = async (u, o) => { mails.push(JSON.parse(o.body)); return { ok: true, status: 200 }; };
Object.assign(process.env, { VOTE_SYNC_TOKEN: "sync", VOTE_ADMIN_TOKEN: "adm", RESEND_API_KEY: "k" });
let NOW = Date.parse("2027-01-05T18:00:00Z"); Date.now = () => NOW;
const M = await import(process.argv[2]), h = M.default, C = M.core;
let pass = 0, fail = 0;
const t = (n, c, i) => { if (c) pass++; else { fail++; console.log("FAIL", n, i === undefined ? "" : JSON.stringify(i).slice(0, 400)); } };
const eq = (n, a, b) => t(n, JSON.stringify(a) === JSON.stringify(b), a);
async function call(op, { method = "GET", body, token, headers = {} } = {}) {
  const hd = { ...headers }; if (token) hd.authorization = "Bearer " + token;
  const r = await h(new Request("http://x/f?op=" + op, { method: body && method === "GET" ? "POST" : method, headers: hd, body: body ? JSON.stringify(body) : undefined }));
  return { s: r.status, j: await r.json() };
}
const adm = { "x-admin-token": "adm" }, syn = { "x-sync-token": "sync" };
async function signIn(email) { NOW += 60000; const n = mails.length; await call("code", { body: { email } }); const v = await call("verify", { body: { email, code: mails[n].subject.match(/\d{6}/)[0] } }); return v.j.token; }
const seat = (j, no, s) => j.games.find((g) => g.no === no).seats[s];

// ---------- pattern ----------
const G = M.DATA.games;
t("window is not left behind by data.js", typeof globalThis.window === "undefined");
eq("Wei: three on, one off, restarted every day, both finals", C.leadGames(G), [1, 2, 3, 5, 6, 7, 8, 9, 11, 12, 13, 15, 16, 17, 19, 20, 21, 23, 24]);
eq("finals are the last two playoff games", C.finals(G), [23, 24]);
const sun = (n) => Array.from({ length: n }, (_, i) => ({ no: i + 1, day: "Sun", group: "P", teamA: "tbd-a1", teamB: "tbd-b1" }));
eq("a break landing on a final moves before the finals (4 games)", C.leadGames(sun(4)), [1, 3, 4]);
eq("5 games: finals 4 and 5", C.leadGames(sun(5)), [1, 2, 4, 5]);
for (let n = 2; n <= 12; n++) t("finals always covered, " + n + " games", [n - 1, n].every((x) => C.leadGames(sun(n)).includes(x)));
eq("throw off time", new Date(C.throwOff({ day: "Fri", time: "3:50 PM" })).toISOString(), "2027-01-29T23:50:00.000Z");
eq("noon hour", new Date(C.throwOff({ day: "Sat", time: "12:45 PM" })).toISOString(), "2027-01-30T20:45:00.000Z");

// ---------- public sheet ----------
let r = await call("sheet"); t("sheet is public", r.s === 200 && r.j.games.length === 24 && r.j.me === null);
eq("48 seats, 29 open", [r.j.total, r.j.open], [48, 29]);
t("Wei shown on game 1, not on game 4", seat(r.j, 1, "sk").lead && !seat(r.j, 4, "sk").taken);
t("both finals flagged and Wei on them", [23, 24].every((n) => r.j.games.find((g) => g.no === n).final && seat(r.j, n, "sk").lead));

// ---------- sign in ----------
r = await call("code", { body: { email: "nope" } }); t("bad email refused", r.s === 400);
await call("code", { body: { email: "x@y.org" } }); r = await call("code", { body: { email: "x@y.org" } }); t("second code within 45 s refused", r.s === 429);
r = await call("verify", { body: { email: "x@y.org", code: "000000x" } }); t("wrong code refused", r.s === 400);
const a = await signIn("Ana@club.org"), b = await signIn("ben@club.org"); t("two people signed in", a && b);
r = await call("take", { token: a, body: { no: 1, seat: "tk" } }); t("name needed before taking a spot", r.s === 400 && r.j.error === "name_required");
r = await call("me", { method: "PUT", token: a, body: { name: "Ana" } }); t("first and last name needed", r.s === 400);
r = await call("me", { method: "PUT", token: a, body: { name: "Ana <b>Test", teams: ["ch-w", "seattle"], trained: true } }); t("profile saved, other clubs dropped, markup cleaned", r.j.me.name === "Ana b Test" && r.j.me.teams.join() === "ch-w" && r.j.me.trained, r.j.me);
await call("me", { method: "PUT", token: b, body: { name: "Ben Test", teams: ["ch-orange"], trained: false } });
r = await call("take", { body: { no: 1, seat: "tk" } }); t("no spot without sign in", r.s === 401);

// ---------- game schedule rules ----------
r = await call("sheet", { token: a }); const c = (n) => r.j.games.find((g) => g.no === n).conflict;
eq("women's player: own games, game before, playoffs that may be hers", [c(1), c(2), c(10), c(11), c(16), c(17), c(19), c(21), c(23)], ["plays", "", "next", "plays", "next", "plays", "", "maybe", "maybe"]);
r = await call("take", { token: a, body: { no: 1, seat: "tk" } }); t("own game refused", r.s === 409 && r.j.error === "plays");
let n0 = mails.length;
r = await call("take", { token: a, body: { no: 2, seat: "tk" } }); t("free spot taken", r.s === 200 && seat(r.j, 2, "tk").mine && r.j.open === 28);
t("confirmation email lists the spot and the club's right to assign", mails.length === n0 + 1 && /game 2/.test(mails[n0].text) && /reserves the right to assign/.test(mails[n0].text) && mails[n0].to[0] === "ana@club.org", mails[n0]);
r = await call("take", { token: b, body: { no: 2, seat: "tk" } }); t("taken spot refused", r.s === 409);
r = await call("take", { token: b, body: { no: 3, seat: "sk" } }); t("Wei's spot refused", r.s === 409 && r.j.error === "taken");
r = await call("take", { token: a, body: { no: 4, seat: "sk" } }); t("Wei's break can be taken", r.s === 200);
r = await call("take", { token: a, body: { no: 4, seat: "tk" } }); t("both seats of a game refused", r.s === 409 && r.j.error === "both");
r = await call("take", { token: a, body: { no: 99, seat: "tk" } }); t("unknown game refused", r.s === 400);
const race = await Promise.all([call("take", { token: a, body: { no: 8, seat: "tk" } }), call("take", { token: b, body: { no: 8, seat: "tk" } })]);
eq("two people at once: one gets it", race.map((x) => x.s).sort(), [200, 409]);
r = await call("sheet"); t("public sheet hides volunteer names", seat(r.j, 2, "tk").taken && seat(r.j, 2, "tk").name === "" && !JSON.stringify(r.j).includes("club.org"));
r = await call("sheet", { token: b }); t("signed in people see names, never emails", seat(r.j, 2, "tk").name === "Ana b Test" && !JSON.stringify(r.j.games).includes("club.org"));
r = await call("release", { token: b, body: { no: 2, seat: "tk" } }); t("cannot release someone else", r.s === 409);
r = await call("release", { token: a, body: { no: 2, seat: "tk" } }); t("own spot released", r.s === 200 && !seat(r.j, 2, "tk").taken);
await call("me", { method: "PUT", token: a, body: { name: "Ana Newname", teams: ["ch-w"], trained: true } });
r = await call("sheet", { token: a }); t("name change follows to the spots", seat(r.j, 4, "sk").name === "Ana Newname");

// ---------- organizers ----------
r = await call("admin"); t("admin needs the token", r.s === 401);
r = await call("assign", { headers: { "x-admin-token": "bad" }, body: { no: 5, seat: "tk", name: "Someone Else" } }); t("assign needs the token", r.s === 401);
n0 = mails.length;
r = await call("assign", { headers: adm, body: { no: 5, seat: "tk", name: "Coach Test", email: "", teams: ["ch-blue"] } }); t("assign without email", r.s === 200 && mails.length === n0);
r = await call("assign", { headers: adm, body: { no: 6, seat: "tk", name: "Ben Test", email: "ben@club.org", notify: true } }); t("assign with notice", r.s === 200 && r.j.mailed === true && mails.length === n0 + 1);
r = await call("admin", { headers: adm }); t("admin sees people, emails and course status", r.j.people.length === 2 && seat(r.j, 4, "sk").email === "ana@club.org" && r.j.people.find((p) => p.email === "ana@club.org").trained);
t("admin warned when an assigned person plays that game", seat(r.j, 5, "tk").conflict === "plays");
await call("clear", { headers: adm, body: { no: 23, seat: "sk" } }); r = await call("sheet", { token: b }); t("organizers can open a seat of Wei", !seat(r.j, 23, "sk").taken);
await call("restore", { headers: adm, body: { no: 23, seat: "sk" } }); r = await call("sheet"); t("and put her back", seat(r.j, 23, "sk").lead);

// ---------- lock ----------
NOW = Date.parse("2027-01-28T10:00:00-08:00");
r = await call("release", { token: a, body: { no: 4, seat: "sk" } }); t("no release after the lock", r.s === 409 && r.j.error === "locked");
r = await call("take", { token: a, body: { no: 3, seat: "tk" } }); t("open spots can still be taken after the lock", r.s === 200);
NOW = Date.parse("2027-01-29T20:00:00-08:00"); r = await call("take", { token: a, body: { no: 2, seat: "tk" } }); t("a started game is closed", r.s === 409 && r.j.error === "started");
await call("logout", { token: a, body: {} }); r = await call("take", { token: a, body: { no: 9, seat: "tk" } }); t("signed out", r.s === 401);

// ---------- workbook ----------
r = await call("export"); t("export needs the sync token", r.s === 401);
r = await call("export", { headers: syn }); eq("export: two seats in fixed order", r.j.table["4"], { tk: "", sk: "Ana Newname" });
const sheets = () => ({ "Games Schedule": [["Game #", "Div.", "Gr.", "Date", "Game time", "NameTeam A", "NameTeam B", "Time Keeper", "Score Keeper", "Score Team A", "Score Team B"], [1, "W", "W", 46416, 0.5, "Calheat W", "San Diego W", "Typed Name", ""], [4, "W", "W", 46416, 0.5, "SoCal W", "San Diego W", "", "Old Pipeline"]] });
let s = sheets(), p = M.planTableDuty(s, r.j.table, { "4-sk": "Old Pipeline" });
eq("empty cell and own earlier name are written, a typed name is kept", p.writes.map((w) => [w.r0, w.c0, w.values[0][0]]), [[1, 8, "Wei Wang"], [2, 8, "Ana Newname"]]);
t("the kept name is reported", p.notes.length === 1 && /Typed Name/.test(p.notes[0]));
p.apply(); const mg = M.mapGames(s);
eq("data.js follows the site; an open timekeeper seat stays on its own line", [mg[0].table, mg[1].table], [["", "Wei Wang"], ["", "Ana Newname"]]);
r = await call("written", { headers: syn, body: { written: p.record } }); t("ledger stored", r.j.written === 2);
r = await call("export", { headers: syn }); t("ledger returned", r.j.written["1-sk"] === "Wei Wang");
p = M.planTableDuty({ "Games Schedule": [sheets()["Games Schedule"][0], [4, "W", "W", 46416, 0.5, "SoCal W", "San Diego W", "", "Ana Newname"]] }, { 4: { tk: "", sk: "" } }, r.j.written);
eq("a released seat is emptied in the workbook", p.writes.map((w) => w.values[0][0]), [""]);
console.log(pass + " passed, " + fail + " failed");
