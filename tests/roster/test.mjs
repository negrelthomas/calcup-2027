// CalCup rosters: end to end checks of the roster function against an in memory store.
// Email sender and the Anthropic API are stubbed. Usage: node test.mjs ./bundle.mjs
const mails = []; let ai = null, aiCalls = 0;
globalThis.fetch = async (u, o) => {
  if (String(u).indexOf("anthropic") >= 0) { aiCalls++; return ai ? ai(JSON.parse(o.body)) : { ok: false, status: 500 }; }
  mails.push(JSON.parse(o.body)); return { ok: true, status: 200 };
};
Object.assign(process.env, { VOTE_SYNC_TOKEN: "sync", VOTE_ADMIN_TOKEN: "adm", RESEND_API_KEY: "k", ROSTER_DEADLINE: "2027-01-24T18:00:00-08:00" });
let NOW = Date.parse("2026-12-20T18:00:00Z"); Date.now = () => NOW;
const M = await import(process.argv[2]); const h = M.default;
let pass = 0, fail = 0;
const t = (name, cond, info) => { if (cond) pass++; else { fail++; console.log("FAIL", name, info === undefined ? "" : JSON.stringify(info).slice(0, 400)); } };
async function call(op, { method = "GET", body, headers = {}, token } = {}) {
  const hd = Object.assign({}, headers); if (body) hd["content-type"] = "application/json"; if (token) hd.authorization = "Bearer " + token;
  const r = await h(new Request("http://x/f?op=" + op, { method: body && method === "GET" ? "POST" : method, headers: hd, body: body ? JSON.stringify(body) : undefined }));
  return { s: r.status, j: await r.json() };
}
const adm = { "x-admin-token": "adm" }, syn = { "x-sync-token": "sync" };
const teams = [
  { id: "sd-m", name: "San Diego M", short: "San Diego M", div: "M", contacts: ["sdthc.contact@gmail.com"] },
  { id: "sd-w", name: "San Diego W", short: "San Diego W", div: "W", contacts: ["sdthc.contact@gmail.com"] },
  { id: "seattle", name: "Seattle HC", short: "Seattle", div: "M", contacts: ["tavramov@gmail.com", "fschwock@gmail.com"], jersey: { home: "green", away: "White" } },
  { id: "ch-blue", name: "SF Calheat U21", short: "Calheat U21", div: "M", contacts: [] },
];
const roster = (n = 14, o = {}) => ({
  players: Array.from({ length: n }, (_, i) => ({ n: String(i + 1), first: "First" + (i + 1), last: "Last" + (i + 1), pos: i === 0 ? "GK" : "LB" })),
  officials: [{ role: "A", first: "Head", last: "Coach", email: "coach@team.org", phone: "555 1234" }, { role: "B", first: "Assist", last: "Ant", email: "", phone: "" }], colors: { home: "Navy", away: "White" }, ...o });
async function signIn(email) {
  NOW += 60 * 1000; const n = mails.length;
  const c = await call("code", { body: { email } }); if (!c.j.ok) return { c };
  const code = (mails[n].subject.match(/(\d{6})/) || [])[1];
  const v = await call("verify", { body: { email, code } });
  return { c, v, token: v.j.token };
}

// ---------- validation (pure) ----------
let v = M.validateRoster(roster(14)); t("valid roster passes", v.ok, v.problems);
v = M.validateRoster(roster(17)); t("17 players refused", !v.ok && v.problems.some((p) => /at most 16/.test(p)), v.problems);
v = M.validateRoster(roster(5)); t("5 players refused", !v.ok && v.problems.some((p) => /at least 7/.test(p)), v.problems);
let r0 = roster(10); r0.players[3].n = "2"; v = M.validateRoster(r0); t("duplicate number refused", !v.ok && v.problems.some((p) => /used twice/.test(p)), v.problems);
r0 = roster(10); r0.players[3].n = ""; v = M.validateRoster(r0); t("missing number refused", !v.ok && v.problems.some((p) => /jersey number/.test(p)), v.problems);
r0 = roster(10); r0.players[3].n = "100"; v = M.validateRoster(r0); t("number over 99 refused", !v.ok, v.problems);
r0 = roster(10); r0.players[0].pos = "LB"; v = M.validateRoster(r0); t("no goalkeeper refused", !v.ok && v.problems.some((p) => /goalkeeper/.test(p)), v.problems);
r0 = roster(10); r0.players[2].pos = ""; v = M.validateRoster(r0); t("missing position refused", !v.ok && v.problems.some((p) => /position/.test(p)), v.problems);
r0 = roster(10); r0.players[2].last = " "; v = M.validateRoster(r0); t("missing last name refused", !v.ok, v.problems);
r0 = roster(10); r0.officials[0].email = ""; v = M.validateRoster(r0); t("head coach email required", !v.ok && v.problems.some((p) => /Official A.*email/.test(p)), v.problems);
r0 = roster(10); r0.officials = []; v = M.validateRoster(r0); t("head coach required", !v.ok, v.problems);
r0 = roster(10); r0.officials[1] = { role: "B", first: "", last: "", email: "x@y.org" }; v = M.validateRoster(r0); t("partial official B refused", !v.ok, v.problems);
r0 = roster(10); r0.officials[0].email = "not-an-email"; v = M.validateRoster(r0); t("bad email refused", !v.ok, v.problems);
r0 = roster(10); r0.players.push({ n: "", first: "", last: "", pos: "" }); v = M.validateRoster(r0); t("blank lines ignored", v.ok && v.players.length === 10, v.problems);
r0 = roster(8); r0.players[1].first = "<b>Zoë</b>"; v = M.validateRoster(r0); t("names cleaned, accents kept", v.ok && v.players.find((p) => p.n === 2).first === "b Zoë /b", v.players);
v = M.validateRoster(roster(9)); t("players sorted by number, numbers as integers", v.players.every((p, i) => p.n === i + 1));
r0 = roster(10, { colors: { home: "", away: "White" } }); v = M.validateRoster(r0); t("main jersey color required", !v.ok && v.problems.some((p) => /Main jersey color/.test(p)), v.problems);
r0 = roster(10, { colors: undefined }); delete r0.colors; v = M.validateRoster(r0); t("both jersey colors required", !v.ok && v.problems.some((p) => /Second jersey color/.test(p)), v.problems);
r0 = roster(10, { colors: { home: "Red", away: "red" } }); v = M.validateRoster(r0); t("two different jersey colors required", !v.ok && v.problems.some((p) => /must be different/.test(p)), v.problems);
r0 = roster(10, { colors: { home: "Fuchsia", away: "White" } }); v = M.validateRoster(r0); t("unknown jersey color refused", !v.ok, v.problems);
r0 = roster(10, { colors: { home: " light blue ", away: "BLACK" } }); v = M.validateRoster(r0); t("jersey colors normalized to the workbook names", v.ok && v.colors.home === "Light Blue" && v.colors.away === "Black", v.colors);
t("parseEmails handles names and brackets", JSON.stringify(M.parseEmails("tavramov@gmail.com, Felix Schwock<fschwock@gmail.com>; x")) === '["tavramov@gmail.com","fschwock@gmail.com"]', M.parseEmails("tavramov@gmail.com, Felix Schwock<fschwock@gmail.com>; x"));

// ---------- sync ----------
let r = await call("sync", { body: { teams }, headers: { "x-sync-token": "no" } }); t("sync: wrong token refused", r.s === 401, r);
r = await call("sync", { body: { teams }, headers: syn }); t("sync: teams stored", r.j.ok && r.j.teams === 4, r);
r = await call("status"); t("status: deadline and open", Date.parse(r.j.deadline) === Date.parse("2027-01-25T02:00:00Z") && r.j.closed === false, r);

// ---------- sign in ----------
r = await call("code", { body: { email: "stranger@x.org" } }); t("sign in: unknown email refused, no mail", r.s === 404 && mails.length === 0, r);
let si = await signIn(" SDTHC.contact@gmail.com "); t("sign in: contact signs in, case ignored", !!si.token, si);
const tokSD = si.token;
r = await call("me", { token: tokSD }); t("me: contact of two teams sees both", r.j.ok && r.j.teams.map((x) => x.id).join() === "sd-m,sd-w" && r.j.teams[0].live === null, r);
t("me: AI off without key", r.j.aiOn === false, r);
r = await call("me", { token: "bogus" }); t("me: bad token refused", r.s === 401, r);
NOW += 60000; r = await call("code", { body: { email: "fschwock@gmail.com" } }); NOW += 10000; r = await call("code", { body: { email: "fschwock@gmail.com" } });
t("sign in: second code within 45 s refused", r.s === 429, r);
const sentFS = mails[mails.length - 1]; const codeFS = sentFS.subject.match(/(\d{6})/)[1];
for (let i = 0; i < 5; i++) await call("verify", { body: { email: "fschwock@gmail.com", code: "000000" } });
r = await call("verify", { body: { email: "fschwock@gmail.com", code: codeFS } }); t("sign in: locked after 5 wrong codes", r.s === 429, r);
si = await signIn("tavramov@gmail.com"); const tokSEA = si.token;
r = await call("me", { token: tokSEA }); t("me: jersey colors on file from the workbook, normalized", r.j.teams[0].jersey && r.j.teams[0].jersey.home === "Green" && r.j.teams[0].jersey.away === "White" && r.j.colors.length === 14, r.j.teams[0]);
r = await call("verify", { body: { email: "tavramov@gmail.com", code: "123456" } }); t("sign in: code single use", r.s === 400, r);

// ---------- save before the deadline ----------
r = await call("save", { method: "PUT", token: tokSD, body: { team: "seattle", ...roster() } }); t("save: other team refused", r.s === 403, r);
r = await call("save", { method: "PUT", token: tokSD, body: { team: "sd-m", ...roster(17) } }); t("save: invalid roster refused with list", r.s === 400 && r.j.problems.length >= 1, r);
let n0 = mails.length;
r = await call("save", { method: "PUT", token: tokSD, body: { team: "sd-m", ...roster(14) } }); t("save: accepted before the deadline", r.j.ok && r.j.state === "accepted" && r.j.live.version === 1 && r.j.live.players.length === 14, r);
t("save: receipt emailed to the submitter", mails.length === n0 + 1 && mails[n0].to[0] === "sdthc.contact@gmail.com" && /#1 First1 Last1 \(GK\)/.test(mails[n0].text), mails[n0]);
r = await call("save", { method: "PUT", token: tokSD, body: { team: "sd-m", ...roster(15) } }); t("save: edit before the deadline accepted, version 2", r.j.live.version === 2 && r.j.live.players.length === 15 && !r.j.pending, r);
// the head coach on the roster can now sign in
si = await signIn("coach@team.org"); t("sign in: Official A email of an accepted roster", !!si.token, si);
r = await call("me", { token: si.token }); t("me: head coach sees only their team", r.j.teams.length === 1 && r.j.teams[0].id === "sd-m", r);

// ---------- export and workbook confirmation ----------
r = await call("export", { headers: { "x-sync-token": "no" } }); t("export: token needed", r.s === 401, r);
r = await call("export", { headers: syn }); t("export: jersey colors exported with the roster", r.j.rosters["sd-m"] && r.j.rosters["sd-m"].colors && r.j.rosters["sd-m"].colors.home === "Navy" && r.j.rosters["sd-m"].colors.away === "White", r.j.rosters["sd-m"]);
r = await call("export", { headers: syn }); t("export: accepted rosters only", Object.keys(r.j.rosters).join() === "sd-m" && r.j.rosters["sd-m"].version === 2 && r.j.rosters["sd-m"].written === 0, r);
r = await call("written", { body: { versions: { "sd-m": 1 } }, headers: syn }); t("written: stale version ignored", r.j.updated === 0, r);
r = await call("written", { body: { versions: { "sd-m": 2 } }, headers: syn }); t("written: current version recorded", r.j.updated === 1, r);
r = await call("export", { headers: syn }); t("export: written version reported", r.j.rosters["sd-m"].written === 2, r);

// ---------- organizer ----------
r = await call("admin", { headers: { "x-admin-token": "no" } }); t("admin: token needed", r.s === 401, r);
r = await call("admin", { headers: adm }); t("admin: status per team", r.j.teams.find((x) => x.id === "sd-m").status === "accepted" && r.j.teams.find((x) => x.id === "seattle").status === "missing", r);
r = await call("code", { body: { email: "u21coach@calheat.com" } }); t("contacts: unknown before being added", r.s === 404, r);
r = await call("contacts", { method: "PUT", headers: adm, body: { team: "ch-blue", extra: "u21coach@calheat.com, junk" } }); t("contacts: organizer adds an email", r.j.extra.join() === "u21coach@calheat.com", r);
si = await signIn("u21coach@calheat.com"); t("contacts: added email can sign in", !!si.token, si);
r = await call("adminsave", { method: "PUT", headers: adm, body: { team: "seattle", ...roster(12) } }); t("adminsave: organizer roster accepted", r.j.ok && r.j.live.by === "organizers" && r.j.live.version === 1, r);
r = await call("adminsave", { method: "PUT", headers: adm, body: { team: "seattle", ...roster(20) } }); t("adminsave: still validated", r.s === 400, r);

// ---------- after the deadline ----------
NOW = Date.parse("2027-01-25T02:00:00Z");
r = await call("status"); t("status: closed at Sunday 6 PM PT", r.j.closed === true, r);
n0 = mails.length;
r = await call("save", { method: "PUT", token: tokSD, body: { team: "sd-m", ...roster(16) } });
t("late save: waits for approval, accepted roster unchanged", r.j.state === "pending" && r.j.live.players.length === 15 && r.j.pending.players.length === 16, r);
t("late save: organizer notified", mails.length === n0 + 1 && mails[n0].to[0] === "thomas@calheat.com" && /approval/.test(mails[n0].text) && /roster-admin/.test(mails[n0].text), mails[n0]);
r = await call("export", { headers: syn }); t("late save: export still has the accepted roster", r.j.rosters["sd-m"].players.length === 15, r);
r = await call("withdraw", { method: "POST", token: tokSD, body: { team: "sd-m" } }); t("withdraw: pending removed", r.j.ok && !r.j.pending, r);
r = await call("withdraw", { method: "POST", token: tokSD, body: { team: "sd-m" } }); t("withdraw: nothing left", r.s === 409, r);
await call("save", { method: "PUT", token: tokSD, body: { team: "sd-m", ...roster(16) } });
r = await call("decide", { method: "POST", headers: adm, body: { team: "sd-m", approve: false, note: "Player 16 not registered" } }); t("decline: accepted roster kept", r.j.live.players.length === 15 && !r.j.pending, r);
r = await call("me", { token: tokSD }); t("decline: note shown to the team", r.j.teams[0].lastDecision && r.j.teams[0].lastDecision.approve === false && /not registered/.test(r.j.teams[0].lastDecision.note), r.j.teams[0]);
await call("save", { method: "PUT", token: tokSD, body: { team: "sd-m", ...roster(16) } });
r = await call("decide", { method: "POST", headers: adm, body: { team: "sd-m", approve: true } }); t("approve: becomes the accepted roster, new version", r.j.live.players.length === 16 && r.j.live.version === 3 && r.j.live.by === "sdthc.contact@gmail.com", r);
r = await call("export", { headers: syn }); t("approve: export shows a version not yet written", r.j.rosters["sd-m"].version === 3 && r.j.rosters["sd-m"].written === 2, r);
r = await call("decide", { method: "POST", headers: adm, body: { team: "sd-m", approve: true } }); t("decide: nothing pending", r.s === 409, r);
r = await call("adminsave", { method: "PUT", headers: adm, body: { team: "sd-w", ...roster(9) } }); t("adminsave after the deadline: accepted at once", r.j.live && r.j.live.version === 1 && !r.j.pending, r);
r = await call("save", { method: "PUT", token: tokSD, body: { team: "sd-w", ...roster(10) } }); t("late first roster also waits for approval", r.j.state === "pending", r);

// ---------- prefill ----------
NOW = Date.parse("2027-01-10T18:00:00Z");
r = await call("prefill", { method: "POST", token: tokSEA, body: { team: "seattle", kind: "text", text: "7 Anna Smith LB" } }); t("prefill: off without API key", r.s === 503 && r.j.error === "no_ai", r);
process.env.ANTHROPIC_API_KEY = "test";
let sent = null;
ai = (b) => { sent = b; return { ok: true, status: 200, json: async () => ({ content: [{ type: "tool_use", name: "roster", input: {
  players: [{ n: "7", first: "Anna", last: "Smith", pos: "LB" }, { n: "#12", first: "Maria", last: "López", pos: "gk" }, { n: "", first: "No", last: "Number", pos: "Wing" }],
  officials: [{ role: "A", first: "Coach", last: "Name", email: "Coach@X.org" }], notes: "Number missing for one player" } }] }) }; };
r = await call("prefill", { method: "POST", token: tokSEA, body: { team: "seattle", kind: "text", text: "7 Anna Smith LB\n12 Maria López GK" } });
t("prefill: list read and cleaned", r.j.ok && r.j.players.length === 3 && r.j.players[1].n === "12" && r.j.players[1].pos === "GK" && r.j.players[1].last === "López" && r.j.players[2].pos === "" && r.j.officials[0].email === "coach@x.org", r);
t("prefill: forced tool call, pasted text sent", sent.tool_choice.name === "roster" && /Maria/.test(JSON.stringify(sent.messages)), sent && sent.tool_choice);
r = await call("prefill", { method: "POST", token: tokSEA, body: { team: "seattle", kind: "image", mediaType: "image/jpeg", data: "AAAA" } }); t("prefill: photo sent as image", r.j.ok && sent.messages[0].content[0].type === "image", sent.messages[0].content[0]);
r = await call("prefill", { method: "POST", token: tokSEA, body: { team: "seattle", kind: "pdf", data: "AAAA" } }); t("prefill: PDF sent as document", r.j.ok && sent.messages[0].content[0].type === "document", sent.messages[0].content[0]);
r = await call("prefill", { method: "POST", token: tokSEA, body: { team: "seattle", kind: "image", mediaType: "image/tiff", data: "AAAA" } }); t("prefill: unsupported image refused", r.s === 400, r);
r = await call("prefill", { method: "POST", token: tokSEA, body: { team: "seattle", kind: "pdf", data: "A".repeat(6e6) } }); t("prefill: oversized file refused", r.s === 400 && r.j.error === "too_big", r);
r = await call("prefill", { method: "POST", token: tokSEA, body: { team: "sd-m", kind: "text", text: "xxxxxx" } }); t("prefill: other team refused", r.s === 403, r);
ai = () => ({ ok: false, status: 529 });
r = await call("prefill", { method: "POST", token: tokSEA, body: { team: "seattle", kind: "text", text: "7 Anna Smith" } }); t("prefill: API failure gives a plain message", r.s === 400 && /Type or paste/.test(r.j.message), r);
for (let i = 0; i < 12; i++) await call("prefill", { method: "POST", token: tokSEA, body: { team: "seattle", kind: "text", text: "7 Anna Smith" } });
r = await call("prefill", { method: "POST", token: tokSEA, body: { team: "seattle", kind: "text", text: "7 Anna Smith" } }); t("prefill: 15 reads an hour", r.s === 429, r);
NOW += 3601 * 1000;
ai = (b) => ({ ok: true, status: 200, json: async () => ({ content: [{ type: "tool_use", input: { players: [], officials: [], notes: "" } }] }) });
r = await call("prefill", { method: "POST", token: tokSEA, body: { team: "seattle", kind: "text", text: "7 Anna Smith" } }); t("prefill: limit resets after an hour", r.j.ok, r);

// ---------- test team delete, logout ----------
r = await call("reset", { method: "POST", headers: adm, body: { team: "seattle", confirm: "nope" } }); t("reset: confirmation needed", r.s === 400, r);
r = await call("reset", { method: "POST", headers: adm, body: { team: "seattle", confirm: "DELETE" } }); t("reset: roster deleted", r.j.ok, r);
r = await call("admin", { headers: adm }); t("reset: team back to missing", r.j.teams.find((x) => x.id === "seattle").status === "missing", r);
r = await call("logout", { method: "POST", token: tokSEA }); r = await call("me", { token: tokSEA }); t("logout: session ended", r.s === 401, r);

// ---------- Test Team ----------
r = await call("testteam", { method: "POST", headers: adm, body: { on: true, email: "tester@calheat.com" } }); t("test team: added", r.j.on === true, r);
si = await signIn("tester@calheat.com"); r = await call("me", { token: si.token }); t("test team: tester signs in to it only", r.j.teams.length === 1 && r.j.teams[0].id === "test-team", r);
r = await call("save", { method: "PUT", token: si.token, body: { team: "test-team", ...roster(8) } }); t("test team: roster saved", r.j.ok, r);
r = await call("export", { headers: syn }); t("test team: never exported to the workbook", !r.j.rosters["test-team"], Object.keys(r.j.rosters));
r = await call("testteam", { method: "POST", headers: adm, body: { on: false } });
r = await call("admin", { headers: adm }); t("test team: removed with its roster", !r.j.testOn && !r.j.teams.some((x) => x.id === "test-team"), r.j.testOn);
r = await call("me", { token: si.token }); t("test team: tester locked out after removal", r.s === 403, r);

console.log(pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
