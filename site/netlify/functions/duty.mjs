// CalCup 2027 table duty sign up (Netlify Function + Netlify Blobs, store "calcup-duty").
//
// CalHeat players and members sign in with an email code and take a seat at the scoring table.
// Rules in ../duty-core.mjs; games come from data.js, so the sheet follows the published schedule.
//
// Routes (/.netlify/functions/duty?op=...):
//   GET  op=sheet                    games and seats; names only for signed in people, otherwise "taken"
//   POST op=code     {email}         emails a 6 digit sign in code
//   POST op=verify   {email,code}    returns a session token
//   PUT  op=me       Bearer {name, teams[], trained}  name, CalHeat teams, USATH course done
//   POST op=take     Bearer {no, seat}
//   POST op=release  Bearer {no, seat}   until the lock (DUTY_LOCK, default Wed Jan 27, 2027, 6 PM Pacific)
//   POST op=logout   Bearer
//   GET  op=admin    x-admin-token   every seat with emails and warnings, and everyone who signed in
//   POST op=assign   x-admin-token   {no, seat, name, email, teams[], notify}
//   POST op=clear    x-admin-token   {no, seat}   opens the seat, also one held by Wei
//   POST op=restore  x-admin-token   {no, seat}   back to the default pattern
//   GET  op=export   x-sync-token    names per game for data.js and Games Schedule
//   POST op=written  x-sync-token    {written:{"12-tk":"Name"}}  names the GitHub Action put in the workbook
//
// Environment: VOTE_ADMIN_TOKEN, VOTE_SYNC_TOKEN, RESEND_API_KEY, VOTE_FROM (shared with voting),
//   DUTY_LOCK (optional), DUTY_DEV_CODES=1 testing only: returns the sign in code instead of emailing it.
import { DATA } from "../duty-games.mjs";
import { getStore } from "@netlify/blobs";
import { randomBytes, randomInt } from "node:crypto";
import { sha, normEmail, json, err, safeEq, sendEmail } from "../voting-core.mjs";
import { SEATS, LEAD, CLUB_TEAMS, throwOff, sorted, leadGames, finals, conflict, effective } from "../duty-core.mjs";

const CODE_TTL = 10 * 60 * 1000, SESSION_TTL = 60 * 24 * 3600 * 1000;
const EMAIL_RE = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/;
const store = () => getStore({ name: "calcup-duty", consistency: "strong" });
const lockAt = () => { const t = Date.parse(process.env.DUTY_LOCK || ""); return isFinite(t) ? t : Date.parse("2027-01-27T18:00:00-08:00"); };
const clean = (s, max) => String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max || 60);
const SITE = "https://calcup-2027.netlify.app";

const games = () => sorted(DATA.games);
const groupOf = () => { const o = {}; (DATA.teams || []).forEach((t) => (o[t.id] = t.group)); return o; };
const cleanTeams = (a) => (Array.isArray(a) ? a : []).filter((t, i, x) => CLUB_TEAMS[t] && x.indexOf(t) === i);
function teamName(id) { const t = (DATA.teams || []).find((x) => x.id === id); return t ? t.name : /^tbd-/.test(id || "") ? "TBD " + id.slice(4).toUpperCase() : id || "TBD"; }

// Read, change, write with a version check, so two people tapping the same seat cannot both get it.
async function update(st, key, fn) {
  for (let i = 0; i < 6; i++) {
    const cur = await st.getWithMetadata(key, { type: "json" });
    const res = fn(cur ? cur.data : null);
    if (res.error) return res;
    const w = await st.setJSON(key, res.value, cur && cur.etag ? { onlyIfMatch: cur.etag } : { onlyIfNew: true });
    if (!w || w.modified !== false) return res;
  }
  return { error: [409, "busy", "Too many changes at once. Try again."] };
}
const seatsOf = async (st) => (await st.get("seats", { type: "json" })) || {};
const profile = async (st, email) => (await st.get("person/" + sha(email), { type: "json" })) || { email, name: "", teams: [], trained: false };

async function session(req, st) {
  const h = req.headers.get("authorization") || "", tok = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  if (!tok) return null;
  const key = "sess/" + sha(tok), s = await st.get(key, { type: "json" });
  return s && s.exp > Date.now() ? { email: s.email, key } : null;
}

function sheet(stored, me) {
  const eff = effective(games(), stored), g0 = groupOf(), fin = finals(games());
  let open = 0;
  const list = games().map((g) => {
    const seats = {};
    Object.keys(SEATS).forEach((s) => {
      const v = eff[g.no + "-" + s]; if (!v) open++;
      seats[s] = v ? { taken: true, name: me || v.lead ? v.name : "", lead: !!v.lead, mine: !!(me && v.email && v.email === me.email) } : { taken: false };
    });
    const t = throwOff(g);
    return { no: g.no, day: g.day, time: g.time, at: t, division: g.division, teamA: g.teamA, teamB: g.teamB, nameA: teamName(g.teamA), nameB: teamName(g.teamB), final: fin.indexOf(g.no) >= 0,
      seats, conflict: me ? conflict(games(), g.no, me.teams || [], g0) : "" };
  });
  return { ok: true, games: list, open, total: list.length * Object.keys(SEATS).length, lock: lockAt(), locked: Date.now() >= lockAt(), clubTeams: CLUB_TEAMS, seatNames: SEATS,
    me: me ? { email: me.email, name: me.name, teams: me.teams, trained: !!me.trained } : null };
}
const line = (no, seat) => { const g = games().find((x) => x.no === no); return g.day + " " + g.time + ", game " + no + ", " + teamName(g.teamA) + " v " + teamName(g.teamB) + ": " + SEATS[seat]; };
function mine(stored, email) {
  const out = [];
  games().forEach((g) => Object.keys(SEATS).forEach((s) => { const v = stored[g.no + "-" + s]; if (v && v.email === email) out.push(line(g.no, s)); }));
  return out;
}
const RIGHT = "San Francisco CalHeat reserves the right to assign people to table duty, or to move them, based on their game schedule, so that every game is covered.";
function mailText(name, spots) {
  return "Hello " + name + ",\n\n" + (spots.length ? "Your table duty at CalCup 2027 (throw off times):\n" + spots.join("\n") : "You have no table duty at CalCup 2027 at the moment.") +
    "\n\nPlease be at the table 15 minutes before the throw off.\n\n" + RIGHT + "\n\nSee or change your spots, and get ready for the table: " + SITE + "/duty.html\n\nCalCup 2027 organizing committee\ncalcup@calheat.com";
}

export default async (req) => {
  const op = new URL(req.url).searchParams.get("op") || "", st = store();
  let body = null;
  if (req.method === "POST" || req.method === "PUT") body = await req.json().catch(() => null);
  try {
    const s = req.headers.get("authorization") ? await session(req, st) : null;
    const me = s ? await profile(st, s.email) : null;

    if (op === "sheet" && req.method === "GET") return json(sheet(await seatsOf(st), me));

    if (op === "export" || op === "written") {
      if (!safeEq(req.headers.get("x-sync-token"), process.env.VOTE_SYNC_TOKEN)) return err(401, "unauthorized");
      if (op === "written") {
        const add = {};
        Object.entries((body && body.written) || {}).forEach(([k, v]) => { if (/^\d{1,3}-(tk|sk)$/.test(k)) add[k] = clean(v); });
        const res = await update(st, "written", (cur) => ({ value: { ...(cur || {}), ...add } }));
        return res.error ? err(...res.error) : json({ ok: true, written: Object.keys(add).length });
      }
      const eff = effective(games(), await seatsOf(st)), out = {};
      games().forEach((g) => (out[g.no] = { tk: (eff[g.no + "-tk"] || {}).name || "", sk: (eff[g.no + "-sk"] || {}).name || "" }));
      return json({ ok: true, table: out, written: (await st.get("written", { type: "json" })) || {} });
    }

    if (op === "code" && req.method === "POST") {
      const email = normEmail(body && body.email).slice(0, 80);
      if (!EMAIL_RE.test(email)) return err(400, "email_required", "Enter your email address.");
      const t = Date.now();
      // Anyone can ask for a code, so requests are limited per connection as well as per email.
      const ip = req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for") || "unknown";
      const ipk = "ip/" + sha(ip).slice(0, 20), seen = ((await st.get(ipk, { type: "json" })) || []).filter((x) => t - x < 3600 * 1000);
      if (seen.length >= 25) return err(429, "too_many", "Too many codes requested from this connection. Try again in an hour.");
      const key = "code/" + sha(email), prev = await st.get(key, { type: "json" });
      const sent = ((prev && prev.sent) || []).filter((x) => t - x < 3600 * 1000);
      if (sent.length && t - sent[sent.length - 1] < 45 * 1000) return err(429, "too_soon", "A code was just sent. Wait a minute before asking again.");
      if (sent.length >= 6) return err(429, "too_many", "Too many codes requested. Try again in an hour.");
      await st.setJSON(ipk, seen.concat(t));
      const code = String(randomInt(0, 1000000)).padStart(6, "0");
      await st.setJSON(key, { h: sha(email + ":" + code), exp: t + CODE_TTL, tries: 0, sent: sent.concat(t) });
      if (process.env.DUTY_DEV_CODES === "1") return json({ ok: true, devCode: code });
      const r = await sendEmail(email, "Your CalCup table duty code: " + code, "Hello,\n\nYour CalCup 2027 table duty sign in code is " + code + ". It expires in 10 minutes.\n\nIf you did not ask for this code, you can ignore this email.\n\nCalCup 2027 organizing committee\ncalcup@calheat.com");
      return r.ok ? json({ ok: true }) : err(502, "email_failed", "The code could not be emailed. Contact calcup@calheat.com.");
    }
    if (op === "verify" && req.method === "POST") {
      const email = normEmail(body && body.email), code = String((body && body.code) || "").replace(/\D/g, ""), key = "code/" + sha(email);
      const rec = await st.get(key, { type: "json" });
      if (!rec || !rec.h || rec.exp < Date.now()) return err(400, "expired", "This code has expired. Ask for a new one.");
      if (rec.tries >= 5) return err(429, "locked", "Too many attempts. Ask for a new code.");
      if (rec.h !== sha(email + ":" + code)) { rec.tries++; await st.setJSON(key, rec); return err(400, "wrong_code", "This code is not correct."); }
      await st.setJSON(key, { sent: rec.sent || [] });
      const tok = randomBytes(32).toString("hex");
      await st.setJSON("sess/" + sha(tok), { email, exp: Date.now() + SESSION_TTL });
      return json({ ok: true, token: tok });
    }

    if (["admin", "assign", "clear", "restore"].indexOf(op) >= 0) {
      if (!safeEq(req.headers.get("x-admin-token"), process.env.VOTE_ADMIN_TOKEN)) return err(401, "unauthorized");
      if (op !== "admin") {
        const no = Number(body && body.no), seat = body && body.seat;
        if (req.method !== "POST" || !games().some((g) => g.no === no) || !SEATS[seat]) return err(400, "bad_seat", "Unknown game or seat.");
        const k = no + "-" + seat;
        let rec = null;
        if (op === "assign") {
          const name = clean(body.name), email = normEmail(body.email).slice(0, 80);
          if (name.length < 3) return err(400, "name_required", "Enter the person's name.");
          if (email && !EMAIL_RE.test(email)) return err(400, "bad_email", "This email address does not look right.");
          const p = email ? await profile(st, email) : null;
          rec = { name, email, teams: body.teams ? cleanTeams(body.teams) : (p && p.teams) || [], trained: !!(p && p.trained), by: "organizers", at: new Date().toISOString() };
        }
        const res = await update(st, "seats", (cur) => {
          const v = { ...(cur || {}) };
          if (op === "restore") delete v[k]; else v[k] = rec || { open: true };
          return { value: v };
        });
        if (res.error) return err(...res.error);
        let mailed = null;
        if (rec && rec.email && body.notify) mailed = (await sendEmail(rec.email, "Your table duty at CalCup 2027", mailText(rec.name, mine(res.value, rec.email)))).ok;
        return json({ ok: true, mailed });
      }
      const stored = await seatsOf(st), eff = effective(games(), stored), g0 = groupOf(), lead = new Set(leadGames(games())), out = sheet(stored, null);
      out.games.forEach((g) => Object.keys(SEATS).forEach((x) => {
        const v = eff[g.no + "-" + x], c = v && (v.teams || []).length ? conflict(games(), g.no, v.teams, g0) : "";
        const twice = v && x === "sk" && eff[g.no + "-tk"] && eff[g.no + "-tk"].name === v.name;
        g.seats[x] = v ? { taken: true, name: v.name, email: v.email || "", teams: v.teams || [], trained: !!v.trained, lead: !!v.lead, by: v.by || "", at: v.at || "", conflict: twice ? "twice" : c } : { taken: false };
        g.seats[x].pattern = x === LEAD.seat && lead.has(g.no); // Wei's seat in the default pattern
      }));
      const ids = (await st.get("people", { type: "json" })) || [];
      out.people = (await Promise.all(ids.map((e) => profile(st, e)))).map((p) => ({ ...p, spots: mine(stored, p.email).length })).sort((a, b) => a.name.localeCompare(b.name));
      return json(out);
    }

    if (!s) return err(401, "signin", "Sign in again.");
    if (op === "logout") { await st.delete(s.key); return json({ ok: true }); }
    if (op === "me" && req.method === "PUT") {
      const name = clean(body && body.name);
      if (!/^\S+\s+\S+/.test(name)) return err(400, "name_required", "Enter your first and last name.");
      const p = { email: s.email, name, teams: cleanTeams(body.teams), trained: !!body.trained, at: new Date().toISOString() };
      await st.setJSON("person/" + sha(s.email), p);
      const r1 = await update(st, "people", (cur) => ({ value: (cur || []).indexOf(s.email) >= 0 ? cur : (cur || []).concat(s.email) }));
      if (r1.error) return err(...r1.error);
      // the name, teams and course shown on seats already taken follow the profile
      const r2 = await update(st, "seats", (cur) => { const v = { ...(cur || {}) }; Object.keys(v).forEach((k) => { if (v[k].email === s.email) v[k] = { ...v[k], name, teams: p.teams, trained: p.trained }; }); return { value: v }; });
      if (r2.error) return err(...r2.error);
      return json(sheet(r2.value, p));
    }
    if ((op === "take" || op === "release") && req.method === "POST") {
      const no = Number(body && body.no), seat = body && body.seat, g = games().find((x) => x.no === no);
      if (!g || !SEATS[seat]) return err(400, "bad_seat", "Unknown game or seat.");
      if (!me.name) return err(400, "name_required", "Enter your name first.");
      const k = no + "-" + seat, t = throwOff(g);
      if (t && Date.now() >= t) return err(409, "started", "This game has started.");
      const res = await update(st, "seats", (cur) => {
        const v = { ...(cur || {}) }, eff = effective(games(), v);
        if (op === "take") {
          if (eff[k]) return { error: [409, "taken", eff[k].email === me.email ? "This spot is already yours." : "Someone just took this spot. Pick another one."] };
          if (conflict(games(), no, me.teams, groupOf()) === "plays") return { error: [409, "plays", "Your team plays this game."] };
          const other = eff[no + "-" + (seat === "tk" ? "sk" : "tk")];
          if (other && other.email === me.email) return { error: [409, "both", "You already have the other seat for this game."] };
          v[k] = { name: me.name, email: me.email, teams: me.teams, trained: !!me.trained, by: "self", at: new Date().toISOString() };
        } else {
          if (!v[k] || v[k].email !== me.email) return { error: [409, "not_yours", "This spot is not yours."] };
          if (Date.now() >= lockAt()) return { error: [409, "locked", "Spots can no longer be released here. Write to calcup@calheat.com so the game stays covered."] };
          v[k] = { open: true };
        }
        return { value: v };
      });
      if (res.error) return err(...res.error);
      const m = await sendEmail(me.email, op === "take" ? "Your table duty at CalCup 2027" : "Table duty spot released", mailText(me.name, mine(res.value, me.email))).catch(() => ({ ok: false }));
      return json({ ...sheet(res.value, me), mailed: m.ok });
    }
    return err(404, "unknown_op");
  } catch (e) { console.error("duty", e); return err(500, "server_error", "Something went wrong. Try again."); }
};
