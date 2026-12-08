import fs from "node:fs";
const bank = JSON.parse(fs.readFileSync(new URL("../../site/netlify/quiz-bank.json", import.meta.url), "utf8")).questions;
const byQ = new Map(bank.map((q) => [q.q, q]));
process.env.VOTE_ADMIN_TOKEN = "adm"; process.env.RESEND_API_KEY = "k";
let mailOk = true, mails = [];
globalThis.fetch = async (u, o) => { const b = JSON.parse(o.body); mails.push(b); return mailOk ? { ok: true, status: 200 } : { ok: false, status: 429 }; };
let skew = 0; const realNow = Date.now; Date.now = () => realNow() + skew;
const { default: h } = await import(process.argv[2]);
const call = async (op, body, hd) => { const r = await h(new Request("http://x/f?op=" + op, { method: body ? "POST" : "GET", headers: Object.assign(body ? { "content-type": "application/json" } : {}, hd || {}), body: body ? JSON.stringify(body) : undefined })); let j = null; try { j = await r.json(); } catch (e) {} return { s: r.status, j }; };
const adm = { "x-admin-token": "adm" };
let pass = 0, fail = 0; const t = (name, cond, extra) => { if (cond) pass++; else { fail++; console.log("FAIL", name, extra === undefined ? "" : JSON.stringify(extra)); } };
const lastCode = () => { const m = mails[mails.length - 1]; return (m.subject.match(/(\d{6})/) || [])[1]; };
async function play(tok, right) { // right = number of questions answered correctly
  const hd = tok ? { authorization: "Bearer " + tok } : {};
  const st = await call("start", {}, hd); let q = st.j.question, out;
  for (let i = 0; i < 15; i++) {
    const b = byQ.get(q.q); const want = (b.cs ? b.cs : [b.c]).map((k) => b.a[k]);
    const picks = i < right ? q.a.map((x, k) => (want.includes(x) ? k : -1)).filter((k) => k >= 0) : [];
    out = await call("answer", { round: st.j.round, picks });
    if (i < 14) q = (await call("next", { round: st.j.round })).j.question;
  }
  return { round: st.j.round, out: out.j };
}
const stats = async () => (await call("admin", null, adm)).j.stats;
const today = async () => (await stats()).days[0] || {};

// --- codes
let r = await call("board"); t("board practice", r.j.phase === "practice" && r.j.board.length === 0, r.j);
r = await call("code", { email: "bad" }); t("bad email", r.s === 400);
r = await call("code", { email: "Ann@Example.com" }); t("code sent", r.s === 200 && r.j.minutes === 30, r);
t("mail text 30 min", /valid for 30 minutes/.test(mails[0].text) && mails[0].to[0] === "ann@example.com", mails[0]);
const annCode = lastCode();
r = await call("code", { email: "ann@example.com" }); t("too soon", r.s === 429 && r.j.error === "too_soon", r);
// --- verify validation
r = await call("verify", { email: "ann@example.com", code: "000000", name: "Ann", notReferee: true }); t("wrong code", r.s === 400 && r.j.error === "wrong_code" || annCode === "000000", r);
r = await call("verify", { email: "ann@example.com", code: annCode, name: "", notReferee: true }); t("name required", r.j.error === "name_required", r);
r = await call("verify", { email: "ann@example.com", code: annCode, name: "Referee", notReferee: true }); t("nickname filter", r.j.error === "name_not_accepted", r);
r = await call("verify", { email: "ann@example.com", code: annCode, name: "Ann" }); t("declaration", r.j.error === "declaration_required", r);
// --- 30 minute validity
skew = 29 * 60000; r = await call("verify", { email: "ann@example.com", code: annCode, name: "Ann", notReferee: true }); t("valid at 29 min", r.s === 200 && r.j.token && r.j.claimed === null, r);
const annTok = r.j.token; skew = 0;
r = await call("verify", { email: "ann@example.com", code: annCode, name: "Ann", notReferee: true }); t("code single use", r.s === 400, r);
r = await call("code", { email: "old@example.com" }); const oldCode = lastCode(); skew = 31 * 60000;
r = await call("verify", { email: "old@example.com", code: oldCode, name: "Old", notReferee: true }); t("expired at 31 min", r.j.error === "expired", r); skew = 0;
// --- signed in round (regression)
let g = await play(annTok, 5); t("signed round ranked", g.out.rank === 1 && g.out.improved === true && g.out.final.score === 5 && g.out.which === "practice", g.out);
g = await play(annTok, 3); t("worse round keeps best", g.out.improved === false && g.out.best.score === 5 && g.out.rank === 1, g.out);
// --- email failure, desk code
mailOk = false; r = await call("code", { email: "bob@example.com" }); t("email failed 502", r.s === 502 && r.j.error === "email_failed", r); mailOk = true;
let s = await stats(); t("failure recorded", s.last && s.last.failReason === "resend_429" && s.days[0].failed === 1, s);
r = await call("deskcode", { email: "bob@example.com" }); t("desk needs token", r.s === 401, r);
r = await call("deskcode", { email: "nope" }, adm); t("desk bad email", r.s === 400, r);
r = await call("deskcode", { email: "bob@example.com" }, adm); t("desk code", r.s === 200 && /^\d{6}$/.test(r.j.code) && r.j.minutes === 30, r); const bobCode = r.j.code;
// --- guest round then claim
const guest = await play(null, 9); t("guest unranked", guest.out.unranked === "guest" && guest.out.final.score === 9, guest.out);
const half = await call("start", {}); // unfinished guest round
r = await call("verify", { email: "bob@example.com", code: bobCode, name: "Bob", notReferee: true, round: guest.round });
t("claim on join", r.s === 200 && r.j.claimed && r.j.claimed.score === 9 && r.j.claimed.rank === 1 && r.j.claimed.which === "practice", r); const bobTok = r.j.token;
r = await call("board"); t("board order", r.j.board.length === 2 && r.j.board[0].name === "Bob" && r.j.board[0].score === 9 && r.j.board[1].name === "Ann", r.j.board);
r = await call("me", null, { authorization: "Bearer " + bobTok }); t("me after claim", r.j.rank === 1 && r.j.best.score === 9, r);
// second claim of the same round by someone else
r = await call("code", { email: "cat@example.com" }); let c = lastCode();
r = await call("verify", { email: "cat@example.com", code: c, name: "Cat", notReferee: true, round: guest.round }); t("round claimed once", r.s === 200 && r.j.claimed === null, r); const catTok = r.j.token;
// unfinished round, signed-in round, garbage id
skew = 50000; r = await call("code", { email: "dan@example.com" }); c = lastCode();
r = await call("verify", { email: "dan@example.com", code: c, name: "Dan", notReferee: true, round: half.j.round }); t("unfinished not claimed", r.j.claimed === null, r);
const annRound = await play(annTok, 12);
r = await call("code", { email: "eve@example.com" }); c = lastCode();
r = await call("verify", { email: "eve@example.com", code: c, name: "Eve", notReferee: true, round: annRound.round }); t("signed round not claimable", r.j.claimed === null, r);
r = await call("code", { email: "fay@example.com" }); c = lastCode();
r = await call("verify", { email: "fay@example.com", code: c, name: "Fay", notReferee: true, round: "zz<script>" }); t("garbage round id", r.s === 200 && r.j.claimed === null, r);
// claim worse than existing best: returning player
const g2 = await play(null, 2); skew += 50000; r = await call("code", { email: "bob@example.com" }); c = lastCode();
r = await call("verify", { email: "bob@example.com", code: c, notReferee: true, round: g2.round }); t("returning player keeps nickname and best", r.s === 200 && r.j.name === "Bob" && r.j.claimed.improved === false && r.j.claimed.rank >= 1, r);
r = await call("board"); t("board after", r.j.board[0].name === "Ann" && r.j.board[0].score === 12 && r.j.board[1].name === "Bob" && r.j.board[1].score === 9 && r.j.board.length === 2, r.j.board);
// expired guest round (3h)
const g3 = await play(null, 15); skew += 3 * 3600000 + 60000; r = await call("code", { email: "gus@example.com" }); c = lastCode();
r = await call("verify", { email: "gus@example.com", code: c, name: "Gus", notReferee: true, round: g3.round }); t("old guest round not claimed", r.j.claimed === null, r);
// removed player cannot claim
const admList = (await call("admin", null, adm)).j.players; const cat = admList.find((p) => p.name === "Cat");
await call("dq", { id: cat.id, on: true, reason: "test" }, adm);
const g4 = await play(null, 15); skew += 50000; r = await call("code", { email: "cat@example.com" }); c = lastCode();
r = await call("verify", { email: "cat@example.com", code: c, notReferee: true, round: g4.round }); t("removed player no claim", r.s === 200 && r.j.claimed === null, r);
r = await call("board"); t("removed not on board", !r.j.board.find((e) => e.name === "Cat"), r.j.board);
// lock after 5 wrong codes
skew += 50000; await call("code", { email: "hal@example.com" }); c = lastCode(); const wrong = c === "111111" ? "222222" : "111111";
for (let i = 0; i < 5; i++) await call("verify", { email: "hal@example.com", code: wrong, name: "Hal", notReferee: true });
r = await call("verify", { email: "hal@example.com", code: c, name: "Hal", notReferee: true }); t("locked after 5", r.s === 429 && r.j.error === "locked", r);
r = await call("deskcode", { email: "hal@example.com" }, adm);
r = await call("verify", { email: "hal@example.com", code: r.j.code, name: "Hal", notReferee: true }); t("desk code unlocks", r.s === 200, r);
// prize phase: guest claim goes to prize board; closed: refused
process.env.QUIZ_OPEN = new Date(Date.now() - 60000).toISOString();
const g5 = await play(null, 7); skew += 50000; await call("code", { email: "ivy@example.com" }); c = lastCode();
r = await call("verify", { email: "ivy@example.com", code: c, name: "Ivy", notReferee: true, round: g5.round }); t("prize phase claim", r.j.claimed && r.j.claimed.which === "prize" && r.j.claimed.rank === 1, r);
r = await call("board"); t("prize board has only Ivy", r.j.phase === "prize" && r.j.board.length === 1 && r.j.board[0].name === "Ivy", r.j);
const g6 = await play(null, 15); process.env.QUIZ_CLOSE = new Date(Date.now() - 1000).toISOString();
skew += 50000; await call("code", { email: "jon@example.com" }); c = lastCode();
r = await call("verify", { email: "jon@example.com", code: c, name: "Jon", notReferee: true, round: g6.round }); t("closed: no claim", r.s === 200 && r.j.claimed === null, r);
delete process.env.QUIZ_CLOSE; delete process.env.QUIZ_OPEN;
// counters and admin
const a = (await call("admin", null, adm)).j; const d = a.stats.days[0];
t("admin stats", a.codeMinutes === 30 && d.sent >= 10 && d.failed === 1 && d.verified >= 9 && d.wrong >= 6 && d.desk === 2 && d.claimed === 3, d);
t("admin no token", (await call("admin")).s === 401);
// dev codes
process.env.QUIZ_DEV_CODES = "1"; const n = mails.length; skew += 50000; r = await call("code", { email: "kim@example.com" }); t("dev code, no email", /^\d{6}$/.test(r.j.devCode) && mails.length === n, r); delete process.env.QUIZ_DEV_CODES;
// reset still works
r = await call("reset", { confirm: "RESET", board: "practice" }, adm); t("reset", r.j.reset === true, r); r = await call("board"); t("practice empty after reset", r.j.board.length === 0, r.j);
console.log(`${pass} passed, ${fail} failed`);
