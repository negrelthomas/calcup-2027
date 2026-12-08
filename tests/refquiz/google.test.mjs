// Google sign in checks: tokens signed with a local RSA key, Google's key endpoint stubbed.
import { generateKeyPairSync, createSign } from "node:crypto";
const mk = () => generateKeyPairSync("rsa", { modulusLength: 2048 });
const good = mk(), other = mk();
const jwk = Object.assign(good.publicKey.export({ format: "jwk" }), { kid: "k1", alg: "RS256", use: "sig" });
const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
function token(claims, opt = {}) {
  const head = Object.assign({ alg: "RS256", kid: "k1", typ: "JWT" }, opt.head || {});
  const now = Math.floor(Date.now() / 1000);
  const body = Object.assign({ iss: "https://accounts.google.com", aud: "cid.apps.googleusercontent.com", sub: "1", email: "gina@gmail.com", email_verified: true, iat: now, exp: now + 3600 }, claims);
  const data = b64(head) + "." + b64(body);
  const sig = createSign("RSA-SHA256").update(data).sign((opt.key || good).privateKey).toString("base64url");
  return data + "." + sig;
}
process.env.VOTE_ADMIN_TOKEN = "adm"; process.env.RESEND_API_KEY = "k";
let certCalls = 0; const mails = [];
globalThis.fetch = async (u, o) => { if (String(u).includes("googleapis.com/oauth2/v3/certs")) { certCalls++; return { ok: true, json: async () => ({ keys: [jwk] }) }; } mails.push(JSON.parse(o.body)); return { ok: true, status: 200 }; };
const { default: h } = await import(process.argv[2]);
const call = async (op, body, hd) => { const r = await h(new Request("http://x/f?op=" + op, { method: body ? "POST" : "GET", headers: Object.assign(body ? { "content-type": "application/json" } : {}, hd || {}), body: body ? JSON.stringify(body) : undefined })); let j = null; try { j = await r.json(); } catch (e) {} return { s: r.status, j }; };
let pass = 0, fail = 0; const t = (n, c, x) => { if (c) pass++; else { fail++; console.log("FAIL", n, x === undefined ? "" : JSON.stringify(x)); } };
const adm = { "x-admin-token": "adm" };

let r = await call("board"); t("google off by default", r.j.google === null, r.j);
r = await call("google", { credential: token({}) }); t("op refused when off", r.s === 404 && r.j.error === "google_off", r);
process.env.GOOGLE_CLIENT_ID = "cid.apps.googleusercontent.com";
r = await call("board"); t("board exposes client id", r.j.google === "cid.apps.googleusercontent.com", r.j);
// rejected tokens
const bad = { "wrong audience": token({ aud: "someone-else" }), "expired": token({ exp: Math.floor(Date.now() / 1000) - 10 }), "wrong issuer": token({ iss: "https://evil.example" }),
  "email not verified": token({ email_verified: false }), "signed by another key": token({}, { key: other }), "alg none": token({}, { head: { alg: "none" } }),
  "unknown key id": token({}, { head: { kid: "zzz" } }), "issued in the future": token({ iat: Math.floor(Date.now() / 1000) + 3600 }), "garbage": "abc", "empty": "" };
for (const [n, tok] of Object.entries(bad)) { r = await call("google", { credential: tok, name: "X", notReferee: true }); t("rejects: " + n, r.s === 400 && r.j.error === "google_invalid", r); }
{ const p = token({}).split("."); const pl = JSON.parse(Buffer.from(p[1], "base64url")); pl.email = "attacker@gmail.com"; r = await call("google", { credential: p[0] + "." + b64(pl) + "." + p[2] }); t("rejects: tampered payload", r.s === 400, r); }
// new player
r = await call("google", { credential: token({}) }); t("new player asked for profile", r.s === 200 && r.j.need === "profile" && r.j.email === "gina@gmail.com" && !r.j.token, r);
r = await call("google", { credential: token({}), name: "Gina" }); t("declaration still required", r.j.need === "profile", r);
r = await call("google", { credential: token({}), name: "Referee", notReferee: true }); t("nickname filter applies", r.j.error === "name_not_accepted", r);
r = await call("google", { credential: token({}), name: "Gina", notReferee: true, news: true }); t("joins", r.s === 200 && r.j.token && r.j.name === "Gina", r); const tok = r.j.token;
r = await call("me", null, { authorization: "Bearer " + tok }); t("session works", r.s === 200 && r.j.name === "Gina", r);
// returning player: no form
r = await call("google", { credential: token({}) }); t("returning player signs straight in", r.s === 200 && r.j.token && r.j.name === "Gina", r);
// same person through an email code lands on the same record (gmail dots ignored)
r = await call("code", { email: "g.ina@gmail.com" }); const code = (mails[mails.length - 1].subject.match(/(\d{6})/) || [])[1];
r = await call("verify", { email: "g.ina@gmail.com", code, notReferee: true }); t("email code reaches the same player", r.s === 200 && r.j.name === "Gina", r);
let a = (await call("admin", null, adm)).j; t("one player record, news kept, google on", a.players.length === 1 && a.googleOn === true, a.players);
// guest round claimed through Google
const st = await call("start", {}); for (let i = 0; i < 15; i++) { await call("answer", { round: st.j.round, picks: [] }); if (i < 14) await call("next", { round: st.j.round }); }
r = await call("google", { credential: token({ email: "hugo@gmail.com" }), name: "Hugo", notReferee: true, round: st.j.round }); t("guest round added through Google", r.j.claimed && r.j.claimed.rank === 1 && r.j.claimed.which === "practice", r);
// nickname taken
r = await call("google", { credential: token({ email: "ines@gmail.com" }), name: "hugo", notReferee: true }); t("nickname taken", r.s === 409 && r.j.error === "name_taken", r);
a = (await call("admin", null, adm)).j; const d = a.stats.days[0];
t("counters", d.google === 3 && d.googleFailed === 11 && d.verified === 1 && d.claimed === 1, d);
t("keys fetched once, plus one refresh for the unknown key", certCalls === 2, certCalls);
console.log(`${pass} passed, ${fail} failed`);
