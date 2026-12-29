// CalCup 2027 table duty sign up (Netlify Function + Netlify Blobs, store "calcup-duty").
//
// CalHeat players and members sign in with an email code and take a seat at the scoring table.
// Rules in ../duty-core.mjs; games come from data.js, so the sheet follows the published schedule.
//
// Routes (/.netlify/functions/duty?op=...):
//   GET  op=sheet                    games and seats; names for signed in people, and for everyone from DUTY_NAMES_AT
//   POST op=code     {email}         emails a 6 digit sign in code
//   POST op=verify   {email,code}    returns a session token
//   PUT  op=me       Bearer {name, phone, teams[], trained}  name, WhatsApp number, CalHeat teams, USATH course done
//   POST op=take     Bearer {no, seat}
//   POST op=release  Bearer {no, seat}   until the lock (DUTY_LOCK, default Wed Jan 27, 2027, 6 PM Pacific)
//   POST op=logout   Bearer
//   GET  op=admin    x-admin-token   every seat with contacts and warnings, everyone who signed in, club list, change history
//   POST op=assign   x-admin-token   {no, seat, name, email, phone, teams[], notify, who}  who = the organizer, for the history
//   POST op=clear    x-admin-token   {no, seat}   opens the seat, also one held by Wei
//   POST op=restore  x-admin-token   {no, seat}   back to the default pattern
//   POST op=wa       x-admin-token   {id, who, undo}  marks a prepared WhatsApp reminder as sent (or not)
//   GET  op=export   x-sync-token    names per game for data.js and Games Schedule
//   POST op=written  x-sync-token    {written:{"12-tk":"Name"}}  names the GitHub Action put in the workbook
//   POST op=members  x-sync-token    {members:[{name,email,phone}]}  club list, from Volunteer Master List
//
// Environment: VOTE_ADMIN_TOKEN, VOTE_SYNC_TOKEN, RESEND_API_KEY, VOTE_FROM (shared with voting),
//   DUTY_NAMES_AT (names public from, default Mon Jan 4, 2027, 10 AM Pacific), DUTY_NOTIFY (who is told of a
//   released spot, default ROSTER_NOTIFY, then thomas@calheat.com), DUTY_LEAD_PHONE (Wei's WhatsApp number, for her reminders), DUTY_EMAILS_ON and DUTY_LEAD_EMAIL (see
//   duty-reminders.mjs), DUTY_LOCK (optional), DUTY_DEV_CODES=1 testing only: returns the sign in code instead of emailing it.
import { randomBytes, randomInt } from "node:crypto";
import { sha, normEmail, json, err, safeEq, sendEmail } from "../voting-core.mjs";
import { SEATS, LEAD, CLUB_TEAMS, throwOff, leadGames, thanksGames, finals, conflict, BLOCKED, effective, normPhone, samePerson, rosterTeams, allTeams, shifts } from "../duty-core.mjs";
import { store, games, groupOf, teamName, update, seatsOf, profile, line, mine, mailText, thanksCount, SITE, waReminders, rostersOf } from "../duty-shared.mjs";

const CODE_TTL = 10 * 60 * 1000, SESSION_TTL = 60 * 24 * 3600 * 1000;
const EMAIL_RE = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/;
const lockAt = () => { const t = Date.parse(process.env.DUTY_LOCK || ""); return isFinite(t) ? t : Date.parse("2027-01-27T18:00:00-08:00"); };
// From this moment the page shows the volunteers' names to everyone, like the game schedule once the site is live.
const namesAt = () => { const t = Date.parse(process.env.DUTY_NAMES_AT || ""); return isFinite(t) ? t : Date.parse("2027-01-04T10:00:00-08:00"); };
const clean = (s, max) => String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max || 60);

const cleanTeams = (a) => (Array.isArray(a) ? a : []).filter((t, i, x) => CLUB_TEAMS[t] && x.indexOf(t) === i);

async function session(req, st) {
  const h = req.headers.get("authorization") || "", tok = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  if (!tok) return null;
  const key = "sess/" + sha(tok), s = await st.get(key, { type: "json" });
  return s && s.exp > Date.now() ? { email: s.email, key } : null;
}

function sheet(stored, me) {
  const pub = Date.now() >= namesAt(), eff = effective(games(), stored), g0 = groupOf(), fin = finals(games()), thanks = thanksGames(games());
  let open = 0;
  const list = games().map((g) => {
    const seats = {};
    Object.keys(SEATS).forEach((s) => {
      const v = eff[g.no + "-" + s]; if (!v) open++;
      seats[s] = v ? { taken: true, name: me || pub || v.lead ? v.name : "", lead: !!v.lead, mine: !!(me && v.email && v.email === me.email) } : { taken: false };
    });
    const t = throwOff(g);
    return { no: g.no, day: g.day, time: g.time, at: t, division: g.division, teamA: g.teamA, teamB: g.teamB, nameA: teamName(g.teamA), nameB: teamName(g.teamB), final: fin.indexOf(g.no) >= 0, thanks: thanks.indexOf(g.no) >= 0,
      seats, conflict: me ? conflict(games(), g.no, (me.teams || []).concat(me.roster || []), g0) : "" };
  });
  return { ok: true, games: list, open, total: list.length * Object.keys(SEATS).length, lock: lockAt(), locked: Date.now() >= lockAt(), clubTeams: CLUB_TEAMS, seatNames: SEATS,
    me: me ? { email: me.email, name: me.name, teams: me.teams, trained: !!me.trained, phone: me.phone || "", noTeam: !!me.noTeam, roster: (me.roster || []).filter((t) => (me.teams || []).indexOf(t) < 0).map(teamName) } : null };
}
// Who changed what and when. Kept apart from the seats, and never a reason to refuse a change.
async function logIt(st, e) { try { await update(st, "log", (cur) => ({ value: (cur || []).concat({ at: new Date().toISOString(), ...e }).slice(-2000) })); } catch (x) { console.warn("duty log", x && x.message); } }
const organizer = () => process.env.DUTY_NOTIFY || process.env.ROSTER_NOTIFY || "thomas@calheat.com";

export default async (req) => {
  const op = new URL(req.url).searchParams.get("op") || "", st = store();
  let body = null;
  if (req.method === "POST" || req.method === "PUT") body = await req.json().catch(() => null);
  try {
    const s = req.headers.get("authorization") ? await session(req, st) : null;
    const me = s ? await profile(st, s.email) : null;
    const rosters = me || op === "admin" ? await rostersOf() : {};
    if (me) me.roster = rosterTeams(rosters, me);

    if (op === "sheet" && req.method === "GET") return json(sheet(await seatsOf(st), me));

    if (op === "export" || op === "written" || op === "members") {
      if (!safeEq(req.headers.get("x-sync-token"), process.env.VOTE_SYNC_TOKEN)) return err(401, "unauthorized");
      if (op === "members") {
        const list = ((body && body.members) || []).slice(0, 500).map((m) => ({ name: clean(m && m.name), email: EMAIL_RE.test(normEmail(m && m.email)) ? normEmail(m.email).slice(0, 80) : "", phone: normPhone(m && m.phone) })).filter((m) => m.name.length > 2);
        if (!list.length) return err(400, "empty", "No name in the club list, the previous one is kept.");
        await st.setJSON("members", { at: new Date().toISOString(), list });
        return json({ ok: true, members: list.length });
      }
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

    if (["admin", "assign", "clear", "restore", "wa"].indexOf(op) >= 0) {
      if (!safeEq(req.headers.get("x-admin-token"), process.env.VOTE_ADMIN_TOKEN)) return err(401, "unauthorized");
      if (op === "wa") {
        const id = String((body && body.id) || "").slice(0, 200); if (req.method !== "POST" || !id) return err(400, "bad_id", "Unknown reminder.");
        await update(st, "wa", (cur) => { const v = { ...(cur || {}) }; if (body.undo) delete v[id]; else v[id] = { at: new Date().toISOString(), by: clean(body.who, 40) }; return { value: v }; });
        return json({ ok: true });
      }
      if (op !== "admin") {
        const no = Number(body && body.no), seat = body && body.seat;
        if (req.method !== "POST" || !games().some((g) => g.no === no) || !SEATS[seat]) return err(400, "bad_seat", "Unknown game or seat.");
        const k = no + "-" + seat;
        let rec = null;
        if (op === "assign") {
          const name = clean(body.name), email = normEmail(body.email).slice(0, 80), phone = normPhone(body.phone);
          if (name.length < 3) return err(400, "name_required", "Enter the person's name.");
          if (email && !EMAIL_RE.test(email)) return err(400, "bad_email", "This email address does not look right.");
          if (body.phone && !phone) return err(400, "bad_phone", "This WhatsApp number does not look right. Outside the US, start with + and the country code.");
          const p = email ? await profile(st, email) : null;
          rec = { name, email, phone, teams: body.teams ? cleanTeams(body.teams) : (p && p.teams) || [], trained: !!(p && p.trained), by: "organizers", at: new Date().toISOString() };
        }
        let was = null;
        const res = await update(st, "seats", (cur) => {
          const v = { ...(cur || {}) }; was = effective(games(), v)[k];
          if (op === "restore") delete v[k]; else v[k] = rec || { open: true };
          return { value: v };
        });
        if (res.error) return err(...res.error);
        await logIt(st, { act: op, no, seat, who: op === "assign" ? rec.name : op === "restore" ? LEAD.name : "", was: was ? was.name : "", by: "Organizer" + (clean(body.who, 40) ? ": " + clean(body.who, 40) : "") });
        let mailed = null;
        if (rec && rec.email && body.notify) mailed = (await sendEmail(rec.email, "Your table duty at CalCup 2027", mailText(rec.name, mine(res.value, rec.email), thanksCount(res.value, rec.email)))).ok;
        return json({ ok: true, mailed });
      }
      const stored = await seatsOf(st), eff = effective(games(), stored), g0 = groupOf(), lead = new Set(leadGames(games())), out = sheet(stored, null);
      out.games.forEach((g) => Object.keys(SEATS).forEach((x) => {
        const v = eff[g.no + "-" + x], all = v && !v.lead ? allTeams(rosters, v) : [], c = all.length ? conflict(games(), g.no, all, g0) : "";
        const twice = v && x === "sk" && eff[g.no + "-tk"] && eff[g.no + "-tk"].name === v.name;
        g.seats[x] = v ? { taken: true, name: v.name, email: v.email || "", phone: v.phone || "", teams: v.teams || [], trained: !!v.trained, lead: !!v.lead, by: v.by || "", at: v.at || "", conflict: twice ? "twice" : c } : { taken: false };
        g.seats[x].pattern = x === LEAD.seat && lead.has(g.no); // Wei's seat in the default pattern
      }));
      const ids = (await st.get("people", { type: "json" })) || [];
      const club = (await st.get("members", { type: "json" })) || { at: null, list: [] }, az = (a, b) => a.name.localeCompare(b.name);
      const held = Object.values(eff).filter((v) => v && !v.lead), spots = (p) => held.filter((v) => samePerson(v, p)).length;
      out.people = (await Promise.all(ids.map((e) => profile(st, e)))).map((p) => ({ ...p, phone: p.phone || "", spots: mine(stored, p.email).length, club: club.list.length ? club.list.some((m) => samePerson(m, p)) : null })).sort(az);
      out.games.forEach((g) => Object.keys(SEATS).forEach((x) => { const v = g.seats[x], p = v.email && out.people.find((q) => q.email === v.email); if (p && p.phone) v.phone = p.phone; }));
      // club members without a spot, with the contact they gave at sign in, or else the one on the club list
      out.club = { at: club.at, total: club.list.length, waiting: club.list.filter((m) => !samePerson(m, LEAD) && !spots(m)).map((m) => { const p = out.people.find((q) => samePerson(q, m)) || {}; return { name: m.name, email: p.email || m.email, phone: p.phone || m.phone, signedIn: !!p.email }; }).sort(az) };
      out.log = ((await st.get("log", { type: "json" })) || []).slice(-300).reverse();
      out.reminders = process.env.DUTY_EMAILS_ON === "1";
      // WhatsApp reminders: 60 and 15 minutes before each shift, ready for the organizer to send.
      const leadPhone = normPhone(process.env.DUTY_LEAD_PHONE || ""), effA = {};
      out.games.forEach((g) => Object.keys(SEATS).forEach((x) => { const v = g.seats[x]; if (v.taken) effA[g.no + "-" + x] = { name: v.name, email: v.email, lead: v.lead, phone: v.lead ? leadPhone : v.phone }; }));
      const waSent = (await st.get("wa", { type: "json" })) || {};
      out.wa = waReminders(games(), effA).map((r) => ({ ...r, sent: waSent[r.id] || null }));
      out.waMissing = [...new Set(shifts(games(), effA).filter((sh) => !sh.phone).map((sh) => sh.name))].sort();
      return json(out);
    }

    if (!s) return err(401, "signin", "Sign in again.");
    if (op === "logout") { await st.delete(s.key); return json({ ok: true }); }
    if (op === "me" && req.method === "PUT") {
      const name = clean(body && body.name);
      if (!/^\S+\s+\S+/.test(name)) return err(400, "name_required", "Enter your first and last name.");
      const phone = normPhone(body.phone);
      if (!phone) return err(400, "phone_required", "Enter your WhatsApp number. It is used only for table duty reminders during the tournament. Outside the US, start with + and the country code.");
      const teams = cleanTeams(body.teams);
      if (!teams.length && body.noTeam !== true) return err(400, "team_required", "Tick your team, or tick that you do not play for or coach a CalHeat team.");
      const p = { email: s.email, name, phone, teams, noTeam: !teams.length, trained: !!body.trained, at: new Date().toISOString() };
      await st.setJSON("person/" + sha(s.email), p);
      const r1 = await update(st, "people", (cur) => ({ value: (cur || []).indexOf(s.email) >= 0 ? cur : (cur || []).concat(s.email) }));
      if (r1.error) return err(...r1.error);
      // the name, teams and course shown on seats already taken follow the profile
      const r2 = await update(st, "seats", (cur) => { const v = { ...(cur || {}) }; Object.keys(v).forEach((k) => { if (v[k].email === s.email) v[k] = { ...v[k], name, teams: p.teams, trained: p.trained }; }); return { value: v }; });
      if (r2.error) return err(...r2.error);
      if (me.name && me.name !== name) await logIt(st, { act: "name", who: name, was: me.name, by: name, email: s.email });
      return json(sheet(r2.value, { ...p, roster: rosterTeams(rosters, p) }));
    }
    if ((op === "take" || op === "release") && req.method === "POST") {
      const no = Number(body && body.no), seat = body && body.seat, g = games().find((x) => x.no === no);
      if (!g || !SEATS[seat]) return err(400, "bad_seat", "Unknown game or seat.");
      if (!me.name) return err(400, "name_required", "Enter your name first.");
      if (op === "take" && !me.phone) return err(400, "phone_required", "Add your WhatsApp number first.");
      if (op === "take" && !(me.teams || []).length && !me.noTeam) return err(400, "team_required", "Tell us your team first.");
      const k = no + "-" + seat, t = throwOff(g);
      if (t && Date.now() >= t) return err(409, "started", "This game has started.");
      const res = await update(st, "seats", (cur) => {
        const v = { ...(cur || {}) }, eff = effective(games(), v);
        if (op === "take") {
          if (eff[k]) return { error: [409, "taken", eff[k].email === me.email ? "This spot is already yours." : "Someone just took this spot. Pick another one."] };
          const why = conflict(games(), no, allTeams(rosters, me), groupOf());
          if (BLOCKED[why]) return { error: [409, why, BLOCKED[why]] };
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
      await logIt(st, { act: op, no, seat, who: op === "take" ? me.name : "", was: op === "release" ? me.name : "", by: me.name, email: me.email });
      if (op === "release") await sendEmail(organizer(), "Table duty: " + me.name + " released game " + no, me.name + " (" + me.email + (me.phone ? ", " + me.phone : "") + ") released this spot:\n" + line(no, seat) + "\n\nIt is open again on the table duty page. Organizer page: " + SITE + "/duty-admin.html").catch(() => null);
      const m = await sendEmail(me.email, op === "take" ? "Your table duty at CalCup 2027" : "Table duty spot released", mailText(me.name, mine(res.value, me.email), thanksCount(res.value, me.email))).catch(() => ({ ok: false }));
      return json({ ...sheet(res.value, me), mailed: m.ok });
    }
    return err(404, "unknown_op");
  } catch (e) { console.error("duty", e); return err(500, "server_error", "Something went wrong. Try again."); }
};
