// CalCup table duty: end to end checks of the duty function against an in memory store, with the
// clock and the email sender stubbed. Usage: node test.mjs ./bundle.mjs
const mails = []; globalThis.fetch = async (u, o) => { mails.push(JSON.parse(o.body)); return { ok: true, status: 200 }; };
Object.assign(process.env, { VOTE_SYNC_TOKEN: "sync", VOTE_ADMIN_TOKEN: "adm", RESEND_API_KEY: "k" });
let NOW = Date.parse("2027-01-02T18:00:00Z"); Date.now = () => NOW;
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

// ---------- thank you for the early games ----------
eq("early games: first two of Saturday and Sunday", C.thanksGames(G), [7, 8, 19, 20]);
eq("early games follow the schedule", C.thanksGames([{ no: 1, day: "Fri" }, { no: 2, day: "Sat" }, { no: 3, day: "Sun" }, { no: 4, day: "Sun" }, { no: 5, day: "Sun" }]), [2, 3, 4]);
{ const st = { "7-tk": { email: "z@z.org" }, "8-tk": { email: "z@z.org" }, "9-tk": { email: "z@z.org" } };
  eq("two early games in a row: two T-shirts and two drinks", M.sh.thanksCount(st, "z@z.org"), 2); eq("nothing for someone else", M.sh.thanksCount(st, "y@z.org"), 0);
  t("confirmation email names the gifts only when earned", /2 free CalCup T-shirts .* and 2 free drink vouchers/.test(M.sh.mailText("Z", [], 2)) && /a free CalCup T-shirt .* and a free drink voucher/.test(M.sh.mailText("Z", [], 1)) && !/T-shirt/.test(M.sh.mailText("Z", [], 0))); }

// ---------- public sheet ----------
let r = await call("sheet"); t("sheet is public", r.s === 200 && r.j.games.length === 24 && r.j.me === null);
eq("48 seats, 29 open", [r.j.total, r.j.open], [48, 29]);
eq("sheet flags the early games", r.j.games.filter((g) => g.thanks).map((g) => g.no), [7, 8, 19, 20]);
t("Wei shown on game 1, not on game 4", seat(r.j, 1, "sk").lead && !seat(r.j, 4, "sk").taken);
t("both finals flagged and Wei on them", [23, 24].every((n) => r.j.games.find((g) => g.no === n).final && seat(r.j, n, "sk").lead));

// ---------- sign in ----------
r = await call("code", { body: { email: "nope" } }); t("bad email refused", r.s === 400);
await call("code", { body: { email: "x@y.org" } }); r = await call("code", { body: { email: "x@y.org" } }); t("second code within 45 s refused", r.s === 429);
r = await call("verify", { body: { email: "x@y.org", code: "000000x" } }); t("wrong code refused", r.s === 400);
const a = await signIn("Ana@club.org"), b = await signIn("ben@club.org"); t("two people signed in", a && b);
r = await call("take", { token: a, body: { no: 1, seat: "tk" } }); t("name needed before taking a spot", r.s === 400 && r.j.error === "name_required");
r = await call("me", { method: "PUT", token: a, body: { name: "Ana Test", teams: [] } }); t("mobile number needed", r.s === 400 && r.j.error === "phone_required");
r = await call("me", { method: "PUT", token: a, body: { name: "Ana Test", phone: "12345", teams: [] } }); t("short number refused", r.s === 400);
eq("mobile numbers put in one form", ["415 555 0100", "1-415-555-0100", "+1 (415) 555-0100", "+33 6 12 34 56 78", "+1415", "0612345678901", "call me", ""].map(C.normPhone), ["+14155550100", "+14155550100", "+14155550100", "+33612345678", "", "", "", ""]);
r = await call("me", { method: "PUT", token: a, body: { name: "Ana" } }); t("first and last name needed", r.s === 400);
r = await call("me", { method: "PUT", token: a, body: { name: "Ana <b>Test", phone: "(415) 555-0100", teams: ["ch-w", "seattle"], trained: true } }); t("profile saved, other clubs dropped, markup cleaned", r.j.me.name === "Ana b Test" && r.j.me.teams.join() === "ch-w" && r.j.me.trained, r.j.me);
await call("me", { method: "PUT", token: b, body: { name: "Ben Test", phone: "+33 6 12 34 56 78", teams: ["ch-orange"], trained: false } });
r = await call("take", { body: { no: 1, seat: "tk" } }); t("no spot without sign in", r.s === 401);

// ---------- team answer and submitted rosters ----------
{ const z = await signIn("zoe@club.org"), P = { name: "Zoe Martin", phone: "415 555 0199", teams: [] }, cf = (j, n) => j.games.find((g) => g.no === n).conflict, RS = (globalThis.__stores["calcup-rosters"] ||= new Map()), put = (id, live) => RS.set("team/" + id, { v: JSON.stringify({ live, pending: null }), e: "x" + id });
  let q = await call("me", { method: "PUT", token: z, body: P }); t("team answer needed", q.s === 400 && q.j.error === "team_required");
  q = await call("me", { method: "PUT", token: z, body: { ...P, noTeam: true } }); t("no CalHeat team accepted", q.s === 200 && q.j.me.noTeam && cf(q.j, 1) === "");
  q = await call("take", { token: z, body: { no: 11, seat: "tk" } }); t("free to take game 11 before the roster", q.s === 200, q.j);
  put("ch-w", { players: [{ n: 5, first: "Zoé", last: "MARTIN", pos: "LW" }], officials: [] });
  q = await call("sheet", { token: z }); t("roster found by name, accents and capitals ignored", q.j.me.roster.join() === "Calheat W" && cf(q.j, 17) === "plays" && cf(q.j, 16) === "next", q.j.me);
  q = await call("take", { token: z, body: { no: 17, seat: "tk" } }); t("roster game refused", q.s === 409 && q.j.error === "plays");
  q = await call("admin", { headers: adm }); t("spot taken before the roster now shows as a conflict", seat(q.j, 11, "tk").conflict === "plays");
  put("ch-w", { players: [{ n: 5, first: "Zoe", last: "Martinez" }], officials: [{ role: "A", first: "Z.", last: "M.", email: "Zoe@Club.org" }] });
  q = await call("sheet", { token: z }); t("official found by email", cf(q.j, 17) === "plays");
  put("ch-w", { players: [{ n: 5, first: "Zoe", last: "Martinez" }], officials: [] }); put("seattle", { players: [{ n: 9, first: "Zoe", last: "Martin" }], officials: [] });
  q = await call("sheet", { token: z }); const sg = q.j.games.find((g) => g.teamA === "seattle" || g.teamB === "seattle"); t("a similar name does not match, another club's roster does", cf(q.j, 17) !== "plays" && !!sg && sg.conflict === "plays", q.j.me);
  RS.set("team/seattle", { v: "{broken", e: "x" }); q = await call("sheet", { token: z }); t("unreadable rosters never stop the page", q.s === 200 && q.j.me.roster.length === 0);
  RS.clear(); await call("release", { token: z, body: { no: 11, seat: "tk" } }); await call("restore", { headers: adm, body: { no: 11, seat: "tk" } }); const st = globalThis.__stores["calcup-duty"], pe = st.get("people"); pe.v = JSON.stringify(JSON.parse(pe.v).filter((x) => x !== "zoe@club.org")); }

// ---------- game schedule rules ----------
r = await call("sheet", { token: a }); const c = (n) => r.j.games.find((g) => g.no === n).conflict;
eq("women's player: own games, next and previous games, playoffs that may be hers", [1, 2, 3, 6, 7, 10, 11, 12, 16, 17, 18, 19, 20, 21, 22, 23, 24].map(c), ["plays", "before", "", "", "", "next", "plays", "before", "next", "plays", "before", "", "nextmaybe", "maybe", "nextmaybe", "maybe", "beforemaybe"]);
r = await call("take", { token: a, body: { no: 10, seat: "tk" } }); t("game just before hers refused", r.s === 409 && r.j.error === "next");
{ const S = [{ no: 1, day: "Fri", teamA: "x", teamB: "y" }, { no: 2, day: "Sat", teamA: "ch-w", teamB: "z" }, { no: 3, day: "Sun", teamA: "x", teamB: "y" }]; eq("another day is never next or before", [1, 3].map((n) => C.conflict(S, n, ["ch-w"], {})), ["", ""]);
  eq("two teams: the blocking reason wins over a flag", C.conflict([{ no: 1, day: "Sat", teamA: "ch-w", teamB: "z" }, { no: 2, day: "Sat", teamA: "x", teamB: "y" }, { no: 3, day: "Sat", teamA: "ch-blue", teamB: "z" }], 2, ["ch-w", "ch-blue"], {}), "next"); }
r = await call("take", { token: a, body: { no: 1, seat: "tk" } }); t("own game refused", r.s === 409 && r.j.error === "plays");
let n0 = mails.length;
r = await call("take", { token: a, body: { no: 2, seat: "tk" } }); t("free spot taken", r.s === 200 && seat(r.j, 2, "tk").mine && r.j.open === 28);
t("confirmation email lists the spot and the club's right to assign", mails.length === n0 + 1 && /game 2/.test(mails[n0].text) && /reserves the right to assign/.test(mails[n0].text) && mails[n0].to[0] === "ana@club.org", mails[n0]);
r = await call("take", { token: b, body: { no: 2, seat: "tk" } }); t("taken spot refused", r.s === 409);
r = await call("take", { token: b, body: { no: 3, seat: "sk" } }); t("Wei's spot refused", r.s === 409 && r.j.error === "taken");
r = await call("take", { token: a, body: { no: 4, seat: "sk" } }); t("Wei's break can be taken", r.s === 200);
r = await call("take", { token: a, body: { no: 4, seat: "tk" } }); t("both seats of a game refused", r.s === 409 && r.j.error === "both");
r = await call("take", { token: a, body: { no: 99, seat: "tk" } }); t("unknown game refused", r.s === 400);
r = await call("sheet", { token: b }); t("signed in people never see numbers of others", !JSON.stringify(r.j.games).includes("4155550100") && r.j.me.phone === "+33612345678");
const race = await Promise.all([call("take", { token: a, body: { no: 8, seat: "tk" } }), call("take", { token: b, body: { no: 8, seat: "tk" } })]);
eq("two people at once: one gets it", race.map((x) => x.s).sort(), [200, 409]);
r = await call("sheet"); t("public sheet hides volunteer names", seat(r.j, 2, "tk").taken && seat(r.j, 2, "tk").name === "" && !JSON.stringify(r.j).includes("club.org"));
r = await call("sheet", { token: b }); t("signed in people see names, never emails", seat(r.j, 2, "tk").name === "Ana b Test" && !JSON.stringify(r.j.games).includes("club.org"));
r = await call("release", { token: b, body: { no: 2, seat: "tk" } }); t("cannot release someone else", r.s === 409);
n0 = mails.length;
r = await call("release", { token: a, body: { no: 2, seat: "tk" } }); t("own spot released", r.s === 200 && !seat(r.j, 2, "tk").taken);
t("organizers told of a release, and the person gets a confirmation", mails.length === n0 + 2 && mails[n0].to[0] === "thomas@calheat.com" && /game 2/.test(mails[n0].text) && /4155550100/.test(mails[n0].text) && mails[n0 + 1].to[0] === "ana@club.org", mails.slice(n0));
await call("me", { method: "PUT", token: a, body: { name: "Ana Newname", phone: "4155550100", teams: ["ch-w"], trained: true } });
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

// ---------- history, club list ----------
r = await call("assign", { headers: adm, body: { no: 6, seat: "tk", name: "Cy Test", phone: "12", who: "T" } }); t("bad number refused on assign", r.s === 400 && r.j.error === "bad_phone");
r = await call("assign", { headers: adm, body: { no: 7, seat: "tk", name: "Cy Test", phone: "4155550199", who: "Thomas <x>" } });
r = await call("admin", { headers: adm }); let L = r.j.log;
eq("last change on top, with the organizer's name", [L[0].act, L[0].no, L[0].who, L[0].by], ["assign", 7, "Cy Test", "Organizer: Thomas x"]);
t("take, release and name change recorded with the person", ["take", "release"].every((x) => L.some((e) => e.act === x && e.email === "ana@club.org")) && L.some((e) => e.act === "name" && e.was === "Ana b Test" && e.who === "Ana Newname"), L);
t("opening a seat says who had it", L.some((e) => e.act === "clear" && e.was === "Wei Wang"));
t("refused changes leave no trace", !L.some((e) => e.no === 1 || e.no === 99));
t("contacts on the seats for organizers", seat(r.j, 7, "tk").phone === "+14155550199" && seat(r.j, 4, "sk").phone === "+14155550100");
t("no club list yet: nobody flagged", r.j.club.total === 0 && r.j.people.every((p) => p.club === null));
t("history and club list stay with the organizers", !("log" in (await call("sheet", { token: a })).j) && !("club" in (await call("sheet", { token: a })).j));
r = await call("members", { body: { members: [{ name: "X Y" }] } }); t("club list needs the sync token", r.s === 401);
const wb = { "Volunteer Master List": [["VOLUNTEER MASTER LIST"], ["note"], ["VolunteerID", "First Name", "Last Name", "Full Name", "Team/Division", "Total Hours", "Notes", "Email", "Phone"], ["V001", "Ana ", "Néwname", "", "W", 0, "", "", ""], ["V002", "Dee", "Test (Maiden)", "", "M", 0, "", "Dee@Club.org ", 4155550123], ["V003", "Dee", "Test (Maiden)", "", "M", 0, "", "", ""], ["V005", "Wei", "Wang", "", "", "", "", "", ""], ["V006", "Cy", "Test", "", "", "", "", "bad", "n/a"], ["V007", "Ref", "Test", "", "", "", "Referee", "", ""], ["", "", "", "", "", "", "", "", ""], ["M", "24", "53", "", "", "", "", "", ""]] };
const mem = M.mapMembers(wb); eq("club list read from the workbook, once per person, without referees or the statistics below", mem.map((m) => m.name), ["Ana Néwname", "Dee Test (Maiden)", "Wei Wang", "Cy Test"]);
r = await call("members", { headers: syn, body: { members: mem } }); t("club list stored", r.s === 200 && r.j.members === 4);
r = await call("members", { headers: syn, body: { members: [] } }); t("an empty list never replaces it", r.s === 400);
r = await call("admin", { headers: adm });
eq("members without a spot, with their contact", r.j.club.waiting, [{ name: "Dee Test (Maiden)", email: "dee@club.org", phone: "+14155550123", signedIn: false }]);
eq("people checked against the list, accents ignored", r.j.people.map((p) => [p.name, p.club]), [["Ana Newname", true], ["Ben Test", false]]);
await call("clear", { headers: adm, body: { no: 7, seat: "tk" } });

// ---------- names on the public page ----------
{ const keep = NOW; NOW = Date.parse("2027-01-04T18:01:00Z"); r = await call("sheet"); const shown = seat(r.j, 4, "sk").name; NOW = Date.parse("2027-01-04T17:59:00Z"); r = await call("sheet");
  t("names hidden before the site is live, public after", shown === "Ana Newname" && seat(r.j, 4, "sk").name === ""); NOW = keep; }

// ---------- reminders ----------
{ const R = M.rem, one = (no, by, at) => ({ [no + "-tk"]: { name: "Dee Test", email: "dee@club.org", by, at } }), P = (x) => Date.parse(x + "-08:00"), ids = (l) => l.map((d) => d.stage + (d.skip ? " skip" : ""));
  const st = { ...one(3, "organizers", "2027-01-05T00:00:00Z"), ...one(7, "self", "2027-01-05T00:00:00Z"), ...one(9, "self", "2027-01-05T00:00:00Z") }, at = (x, s = st, w = "") => R.due(G, s, P(x), w);
  const t3 = C.throwOff(G.find((g) => g.no === 3)), t7 = C.throwOff(G.find((g) => g.no === 7)), H = 3600e3;
  eq("nothing 8 days before", R.due(G, st, t3 - 8 * 24 * H, ""), []);
  let q = R.due(G, st, t3 - 7 * 24 * H, ""); eq("one week before: one email with all spots", [ids(q), q[0].spots.map((s) => s.no)], [["week"], [3, 7, 9]]);
  q = R.due(G, st, t3 - 24 * H, ""); eq("day before: that day only", [ids(q), q[0].spots.map((s) => s.no)], [["day"], [3]]);
  q = R.due(G, st, t3 - 2 * H, ""); t("2 hours before the game", q.some((d) => d.stage === "soon" && d.spots[0].no === 3) && !q.some((d) => d.stage === "day" && d.spots[0].no === 3), ids(q));
  t("nothing once the game started", !R.due(G, st, t3, "").some((d) => d.stage === "soon"));
  eq("spot taken after the week reminder was due: skipped", ids(R.due(G, one(3, "self", new Date(t3 - 3 * 24 * H).toISOString()), t3 - 2.5 * 24 * H, "")), ["week skip"]);
  eq("assigned late by the organizers: still told", ids(R.due(G, one(3, "organizers", new Date(t3 - 3 * 24 * H).toISOString()), t3 - 2.5 * 24 * H, "")), ["week"]);
  t("Wei only with her email set", R.due(G, {}, t7 - 24 * H, "").length === 0 && R.due(G, {}, t7 - 24 * H, "wei@x.org").some((d) => d.stage === "day" && d.spots.length === 9));
  const S = (globalThis.__stores["calcup-duty"]); const saved = S.get("seats"); S.set("seats", { v: JSON.stringify(st), e: "z" });
  const fake = { get: async (k) => (S.has(k) ? JSON.parse(S.get(k).v) : null), getWithMetadata: async (k) => (S.has(k) ? { data: JSON.parse(S.get(k).v), etag: S.get(k).e } : null), setJSON: async (k, v) => { S.set(k, { v: JSON.stringify(v), e: "e" + Math.random() }); return { modified: true }; } };
  const out = []; let ok = true; const send = async (to, sub, text) => { if (ok) out.push({ to, sub, text }); return { ok, reason: "x" }; };
  let x = await R.run(fake, t3 - 7 * 24 * H, send); t("nothing leaves without DUTY_EMAILS_ON", x.skipped && !out.length);
  process.env.DUTY_EMAILS_ON = "1"; ok = false; await R.run(fake, t3 - 7 * 24 * H, send); ok = true;
  await R.run(fake, t3 - 7 * 24 * H + 6e5, send); await R.run(fake, t3 - 7 * 24 * H + 12e5, send); eq("a failed email is tried again, then sent once", out.length, 1);
  await R.run(fake, t3 - 24 * H, send); S.set("seats", { v: JSON.stringify({ ...st, ...one(5, "organizers", "2027-01-28T23:59:00Z") }), e: "y" }); await R.run(fake, t3 - 23 * H, send);
  eq("day email sent again when that day's spots change", out.slice(1).map((m) => (m.text.match(/game \d+/g) || []).join()), ["game 3", "game 3,game 5"]);
  await R.run(fake, t3 - 1 * H, send); const soon = out.find((m) => /game 3/.test(m.sub)); t("2 hour email names the game", soon && /less than 2 hours/.test(soon.text));
  t("every reminder email links the tutorial", out.length > 2 && out.every((m) => m.text.includes("https://youtu.be/CsHMnPkzSvs")), out.map((m) => m.sub));
  t("no dash used as punctuation in the emails", !out.some((m) => /[\u2013\u2014]/.test(m.text + m.sub)));
  if (process.env.SHOW) [out[0], out[1], soon].forEach((m) => console.log("=== " + m.sub + "\n" + m.text + "\n"));
  S.set("seats", saved); delete process.env.DUTY_EMAILS_ON; }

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

// ---------- WhatsApp reminders ----------
{ const S = C.sorted(G), fri = S.filter((g) => g.day === S[0].day), sat = S.filter((g) => g.day !== S[0].day);
  const a = fri[1].no, b = fri[2].no, c = fri[4].no, d = sat[0].no, me = { name: "Wa Test", email: "wa@club.org", phone: "+14155550111" };
  const e = { [a + "-tk"]: me, [b + "-sk"]: me, [b + "-tk"]: me, [c + "-tk"]: me, [d + "-tk"]: me, [fri[0].no + "-sk"]: { name: "Wei Wang", lead: true } };
  const sh = C.shifts(G, e).filter((x) => x.key === "wa@club.org");
  eq("games in a row are one shift; a gap or a new day starts another", sh.map((x) => [...new Set(x.spots.map((s) => s.no))]), [[a, b], [c], [d]]);
  const R = M.sh.waReminders(G, e), mine = R.filter((r) => r.name === "Wa Test");
  eq("two reminders per shift, 60 and 15 minutes before its first game", mine.slice(0, 2).map((r) => [r.stage, (r.start - r.due) / 60000, r.games]), [[60, 60, [a, b]], [15, 15, [a, b]]]);
  t("no number, no reminder (Wei without DUTY_LEAD_PHONE)", !R.some((r) => r.name === "Wei Wang"));
  const t60 = mine.find((r) => r.stage === 60).text, t15 = mine.find((r) => r.stage === 15).text;
  t("60 minute text lists the shift, says to come at 5 minutes left on the clock, and links the tutorial and sheets", /2 games in a row/.test(t60) && t60.includes("Game " + a + " at ") && t60.includes("Game " + b + " at ") && /5 minutes left on the game clock/.test(t60) && t60.includes("https://youtu.be/CsHMnPkzSvs") && /At_the_table\.pdf/.test(t60) && /Live_scoring_how_to\.pdf/.test(t60) && !/15 minutes/.test(t60), t60);
  { const f = M.sh.waReminders(G, { [fri[0].no + "-tk"]: me }); t("first game of a day: 10 minutes before the throw off", /at \d{1,2}:\d{2} [AP]M, 10 minutes before the throw off/.test(f[0].text) && /scoring table now/.test(f[1].text), f.map((x) => x.text)); }
  t("15 minute text: come at 5 minutes left on the clock", /5 minutes left on the game clock/.test(t15), t15);
  t("15 minute text names the first game and the rest of the shift", t15.includes("Game " + a + " at ") && /then 1 more game in a row/.test(t15), t15);
  t("no email or WhatsApp text asks people to come 15 minutes early", !mails.concat(R).some((m) => /15 minutes before/.test(m.text || "")));
  t("no dash used as punctuation in the WhatsApp texts", !R.some((r) => /[\u2013\u2014]| - /.test(r.text)));
  if (process.env.SHOW) console.log(t60 + "\n\n" + t15 + "\n");

  await call("assign", { headers: adm, body: { no: a, seat: "tk", name: "Wa Test", email: "wa@club.org", phone: "415 555 0111", who: "T" } });
  await call("assign", { headers: adm, body: { no: b, seat: "tk", name: "Wa Test", email: "wa@club.org", phone: "415 555 0111", who: "T" } });
  r = await call("admin", { headers: adm }); let w = r.j.wa.filter((x) => x.name === "Wa Test");
  eq("organizers get the prepared reminders for the shift", w.map((x) => [x.stage, x.games, x.sent]), [[60, [a, b], null], [15, [a, b], null]]);
  t("the link number is in international form", w[0].phone === "+14155550111");
  t("Wei listed as having no WhatsApp number", r.j.waMissing.includes("Wei Wang"));
  r = await call("wa", { headers: adm, body: { id: w[0].id, who: "Thomas" } }); t("reminder marked sent", r.s === 200);
  r = await call("admin", { headers: adm }); w = r.j.wa.filter((x) => x.name === "Wa Test"); t("sent with the organizer's name", w[0].sent && w[0].sent.by === "Thomas" && !w[1].sent);
  await call("wa", { headers: adm, body: { id: w[0].id, undo: true } }); r = await call("admin", { headers: adm }); t("undo", !r.j.wa.find((x) => x.id === w[0].id).sent);
  r = await call("wa", { body: { id: w[0].id } }); t("marking needs the organizer token", r.s === 401);
  process.env.DUTY_LEAD_PHONE = "678 369 3318"; r = await call("admin", { headers: adm });
  t("Wei gets reminders once DUTY_LEAD_PHONE is set, one per shift", r.j.wa.some((x) => x.name === "Wei Wang" && x.phone === "+16783693318") && !r.j.waMissing.includes("Wei Wang"));
  delete process.env.DUTY_LEAD_PHONE;
  await call("clear", { headers: adm, body: { no: a, seat: "tk" } }); await call("clear", { headers: adm, body: { no: b, seat: "tk" } }); }
console.log(pass + " passed, " + fail + " failed");
