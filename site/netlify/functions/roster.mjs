// CalCup 2027 team rosters (Netlify Function + Netlify Blobs).
//
// Head coaches and team contacts sign in with an email code, upload whatever list they have
// (spreadsheet, PDF, photo or pasted text) to prefill the form, check it and submit.
// Before the roster deadline a submitted roster is accepted at once. After it, the change waits
// for organizer approval and the organizer gets an email. Organizers can edit any roster at any time.
// The daily GitHub Action reads accepted rosters (op=export), writes them into the Rosters Master
// tab of the master workbook and into data.js, then confirms what it wrote (op=written).
//
// Routes (/.netlify/functions/roster?op=...):
//   POST op=sync      x-sync-token  {teams:[{id,name,short,div,contacts[],contactName}]} from Teams Master
//   GET  op=status                  deadline, closed
//   POST op=code      {email}       emails a 6 digit sign in code to a team contact
//   POST op=verify    {email,code}  returns a session token
//   GET  op=me        Bearer        teams this email manages, with live and pending rosters
//   POST op=prefill   Bearer        {team, kind:"image"|"pdf"|"text", mediaType, data|text} AI reads a list
//   PUT  op=save      Bearer        {team, players[], officials[], colors:{home,away}} submit a roster and the two jersey colors
//   POST op=withdraw  Bearer        {team} withdraws a change waiting for approval
//   POST op=logout    Bearer
//   GET  op=admin     x-admin-token every team, status, contacts, rosters
//   PUT  op=adminsave x-admin-token {team, players[], officials[]} organizer edit, accepted at once
//   POST op=decide    x-admin-token {team, approve:true|false, note} on a change waiting for approval
//   PUT  op=contacts  x-admin-token {team, extra:[emails]} contacts added by the organizers
//   POST op=reset     x-admin-token {team, confirm:"DELETE"} deletes one team's roster (test teams)
//   POST op=testteam  x-admin-token {on:true, email} adds "Test Team" for checks on the live site (never exported
//                     to the workbook); {on:false} removes it with its roster
//   GET  op=export    x-sync-token  accepted rosters for the workbook and data.js
//   POST op=written   x-sync-token  {versions:{teamId:version}} rosters written to the workbook
//
// Environment: VOTE_SYNC_TOKEN, VOTE_ADMIN_TOKEN, RESEND_API_KEY, VOTE_FROM (shared with voting),
//   ROSTER_DEADLINE (default 2027-01-24T18:00:00-08:00), ROSTER_NOTIFY (default thomas@calheat.com),
//   ANTHROPIC_API_KEY (prefill), ROSTER_AI_MODEL (default claude-haiku-5-5),
//   ROSTER_DEV_CODES=1 testing only: returns the sign in code instead of emailing it.
import { getStore } from "@netlify/blobs";
import { randomBytes, randomInt } from "node:crypto";
import { sha, normEmail, json, err, safeEq, sendEmail } from "../voting-core.mjs";

export const MAX_PLAYERS = 16, MIN_PLAYERS = 7;
export const POSITIONS = ["GK", "LW", "LB", "CB", "RB", "RW", "PV"];
export const OFFICIAL_ROLES = ["A", "B", "C", "D"];
// Jersey colors, the same names as Team Styles (Teams Master) so the Games Schedule clash rule matches them exactly.
export const JERSEY_COLORS = ["White", "Black", "Navy", "Blue", "Light Blue", "Red", "Maroon", "Green", "Gold", "Yellow", "Orange", "Purple", "Grey", "Pink"];
export const pickColor = (x) => JERSEY_COLORS.find((k) => k.toLowerCase() === String(x == null ? "" : x).trim().toLowerCase()) || "";
const DEFAULT_DEADLINE = "2027-01-24T18:00:00-08:00";
const CODE_TTL = 10 * 60 * 1000, SESSION_TTL = 45 * 24 * 3600 * 1000;
const store = () => getStore({ name: "calcup-rosters", consistency: "strong" });
export const deadline = () => { const t = Date.parse(process.env.ROSTER_DEADLINE || DEFAULT_DEADLINE); return isFinite(t) ? t : Date.parse(DEFAULT_DEADLINE); };
const isClosed = () => Date.now() >= deadline();
const EMAIL_RE = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/;

// ---------- validation ----------
const clean = (s, max) => String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max || 40);
export function validateRoster(body) {
  const problems = [];
  const inP = Array.isArray(body && body.players) ? body.players : [];
  const players = inP.map((p) => ({ n: String(p && p.n != null ? p.n : "").trim(), first: clean(p && p.first), last: clean(p && p.last), pos: String((p && p.pos) || "").trim().toUpperCase() }))
    .filter((p) => p.n || p.first || p.last || p.pos);
  if (players.length > MAX_PLAYERS) problems.push("A roster has at most " + MAX_PLAYERS + " players. This one has " + players.length + ".");
  if (players.length < MIN_PLAYERS) problems.push("Enter at least " + MIN_PLAYERS + " players.");
  const seen = {};
  players.forEach((p, i) => {
    const who = "Player " + (i + 1) + (p.first || p.last ? " (" + (p.first + " " + p.last).trim() + ")" : "");
    if (!/^\d{1,2}$/.test(p.n) || +p.n < 1 || +p.n > 99) problems.push(who + ": jersey number from 1 to 99 needed.");
    else { p.n = +p.n; if (seen[p.n]) problems.push("Jersey number " + p.n + " is used twice."); seen[p.n] = 1; }
    if (!p.first) problems.push(who + ": first name needed.");
    if (!p.last) problems.push(who + ": last name needed.");
    if (POSITIONS.indexOf(p.pos) < 0) problems.push(who + ": position needed.");
  });
  if (players.length && !players.some((p) => p.pos === "GK")) problems.push("Mark at least one goalkeeper (GK).");
  const inO = Array.isArray(body && body.officials) ? body.officials : [];
  const officials = [];
  OFFICIAL_ROLES.forEach((role) => {
    const o = inO.find((x) => x && String(x.role).toUpperCase() === role) || {};
    const rec = { role, first: clean(o.first), last: clean(o.last), email: normEmail(o.email).slice(0, 80), phone: clean(o.phone, 24) };
    const any = rec.first || rec.last || rec.email || rec.phone;
    if (role === "A" || any) {
      const who = "Official " + role + (role === "A" ? " (head coach)" : "");
      if (!rec.first || !rec.last) problems.push(who + ": first and last name needed.");
      if (role === "A" && !rec.email) problems.push(who + ": email needed. The head coach signs in with it to vote for the MVP awards.");
      if (rec.email && !EMAIL_RE.test(rec.email)) problems.push(who + ": this email address does not look right.");
      officials.push(rec);
    }
  });
  const c = (body && body.colors) || {};
  const colors = { home: pickColor(c.home), away: pickColor(c.away) };
  if (!colors.home) problems.push("Main jersey color needed.");
  if (!colors.away) problems.push("Second jersey color needed.");
  if (colors.home && colors.home === colors.away) problems.push("The two jersey colors must be different, so a team can change when colors clash.");
  players.sort((a, b) => a.n - b.n);
  return { ok: !problems.length, problems, players, officials, colors };
}

// ---------- team list and who can sign in ----------
const TEST_ID = "test-team";
async function teamsOf(st) {
  const T = (await st.get("teams", { type: "json" })) || { teams: [] };
  const tt = await st.get("testteam", { type: "json" });
  if (tt) T.teams = T.teams.concat({ id: TEST_ID, name: "Test Team", short: "Test Team", div: "M", contactName: "", contacts: tt.contacts || [], test: true });
  return T;
}
async function extraOf(st, id) { return (await st.get("extra/" + id, { type: "json" })) || []; }
async function recOf(st, id) { return (await st.get("team/" + id, { type: "json" })) || { live: null, pending: null, history: [], written: 0 }; }
export function parseEmails(s) {
  return String(s || "").split(/[,;\s]+/).map((x) => normEmail(x.replace(/^.*</, "").replace(/>.*$/, ""))).filter((x) => EMAIL_RE.test(x));
}
// Emails allowed per team: Teams Master contacts, organizer additions, officials on the accepted roster.
async function accessMap(st) {
  const T = await teamsOf(st); const map = {};
  for (const t of T.teams) {
    const set = new Set((t.contacts || []).map(normEmail));
    (await extraOf(st, t.id)).forEach((e) => set.add(e));
    const r = await recOf(st, t.id);
    ((r.live && r.live.officials) || []).forEach((o) => { if (o.email) set.add(o.email); });
    map[t.id] = set;
  }
  return { T, map };
}
async function teamsFor(st, email) { const { T, map } = await accessMap(st); return T.teams.filter((t) => map[t.id] && map[t.id].has(email)); }

async function session(req, st) {
  const h = req.headers.get("authorization") || "";
  const tok = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  if (!tok) return null;
  const s = await st.get("sess/" + sha(tok), { type: "json" });
  if (!s || s.exp < Date.now()) return null;
  return { ...s, key: "sess/" + sha(tok) };
}
const pub = (r) => ({ live: r.live, pending: r.pending, history: (r.history || []).slice(-12) });
const fmtPT = (t) => new Date(t).toLocaleString("en-US", { timeZone: "America/Los_Angeles", weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }) + " PT";
function rosterText(v) {
  return (v.colors ? "Jerseys: main " + v.colors.home + ", second " + v.colors.away + "\n" : "") + v.players.map((p) => "#" + p.n + " " + p.first + " " + p.last + " (" + p.pos + ")").join("\n") + "\n" +
    v.officials.map((o) => "Official " + o.role + ": " + o.first + " " + o.last + (o.email ? ", " + o.email : "")).join("\n");
}

// ---------- AI prefill ----------
const TOOL = {
  name: "roster",
  description: "Return the team roster read from the document.",
  input_schema: {
    type: "object",
    properties: {
      players: { type: "array", items: { type: "object", properties: {
        n: { type: "string", description: "Jersey number, digits only, empty if not given" },
        first: { type: "string" }, last: { type: "string" },
        pos: { type: "string", enum: ["GK", "LW", "LB", "CB", "RB", "RW", "PV", ""], description: "GK goalkeeper, LW left wing, LB left back, CB center back, RB right back, RW right wing, PV pivot or line player; empty if not given" } },
        required: ["n", "first", "last", "pos"] } },
      officials: { type: "array", items: { type: "object", properties: {
        role: { type: "string", enum: ["A", "B", "C", "D"], description: "A is the head coach" },
        first: { type: "string" }, last: { type: "string" }, email: { type: "string" }, phone: { type: "string" } },
        required: ["role", "first", "last"] } },
      notes: { type: "string", description: "Short note on anything unclear or left out, in plain English" }
    },
    required: ["players", "officials", "notes"]
  }
};
const PROMPT = "This is a handball team roster sent by a coach for a tournament. Extract every player with jersey number, first name, last name and position, " +
  "and the team officials (coach, assistant coach, manager, physio) with name, email and phone if shown. The head coach is official A, then B, C, D in the order listed. " +
  "Copy names exactly as written, with accents. Never invent a number, position or email: leave the field empty when the document does not show it. " +
  "Split a single full name into first and last name. Ignore dates of birth and other columns. Use the roster tool.";
async function prefill(body) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return { error: "no_ai", message: "Reading files is not switched on yet. Type or paste the roster below." };
  const kind = body && body.kind;
  let part;
  if (kind === "text") {
    const text = String(body.text || "").slice(0, 30000);
    if (text.trim().length < 5) return { error: "empty", message: "Paste the roster first." };
    part = { type: "text", text: "Roster:\n" + text };
  } else if (kind === "image" || kind === "pdf") {
    const data = String(body.data || "");
    if (!data || data.length > 5.5e6) return { error: "too_big", message: "This file is too large. Use a file under 4 MB, a photo, or paste the list." };
    const mt = kind === "pdf" ? "application/pdf" : String(body.mediaType || "image/jpeg");
    if (kind === "image" && ["image/jpeg", "image/png", "image/webp", "image/gif"].indexOf(mt) < 0) return { error: "bad_type", message: "Use a JPG or PNG photo." };
    part = kind === "pdf" ? { type: "document", source: { type: "base64", media_type: mt, data } } : { type: "image", source: { type: "base64", media_type: mt, data } };
  } else return { error: "bad_kind", message: "Unsupported file." };
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 25000);
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", signal: ctrl.signal,
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: process.env.ROSTER_AI_MODEL || "claude-haiku-5-5", max_tokens: 3000,
        tools: [TOOL], tool_choice: { type: "tool", name: "roster" },
        messages: [{ role: "user", content: [part, { type: "text", text: PROMPT }] }] })
    });
    if (!r.ok) return { error: "ai_failed", message: "The file could not be read. Type or paste the roster below.", status: r.status };
    const j = await r.json();
    const use = (j.content || []).find((c) => c.type === "tool_use");
    if (!use || !use.input) return { error: "ai_failed", message: "Nothing could be read from this file. Type or paste the roster below." };
    const inp = use.input;
    const players = (Array.isArray(inp.players) ? inp.players : []).slice(0, 30).map((p) => ({ n: String(p.n || "").replace(/\D/g, "").slice(0, 2), first: clean(p.first), last: clean(p.last), pos: POSITIONS.indexOf(String(p.pos || "").toUpperCase()) >= 0 ? String(p.pos).toUpperCase() : "" }));
    const officials = (Array.isArray(inp.officials) ? inp.officials : []).slice(0, 4).map((o) => ({ role: OFFICIAL_ROLES.indexOf(String(o.role || "").toUpperCase()) >= 0 ? String(o.role).toUpperCase() : "", first: clean(o.first), last: clean(o.last), email: normEmail(o.email).slice(0, 80), phone: clean(o.phone, 24) }));
    return { ok: true, players, officials, notes: clean(inp.notes, 400) };
  } catch (e) {
    return { error: "ai_failed", message: "Reading the file took too long. Try a smaller file or paste the list." };
  } finally { clearTimeout(timer); }
}

export default async (req) => {
  const url = new URL(req.url);
  const op = url.searchParams.get("op") || "";
  const st = store();
  let body = null;
  if (req.method === "POST" || req.method === "PUT") body = await req.json().catch(() => null);
  const isAdmin = () => safeEq(req.headers.get("x-admin-token"), process.env.VOTE_ADMIN_TOKEN);
  const isSync = () => safeEq(req.headers.get("x-sync-token"), process.env.VOTE_SYNC_TOKEN);
  const now = () => new Date().toISOString();

  try {
    if (op === "status") return json({ deadline: new Date(deadline()).toISOString(), closed: isClosed(), now: Date.now() });

    // ---------- sync from the GitHub Action ----------
    if (op === "sync") {
      if (!isSync()) return err(401, "unauthorized");
      if (!body || !Array.isArray(body.teams)) return err(400, "bad_payload");
      const teams = body.teams.filter((t) => t && t.id && t.name).map((t) => ({ id: String(t.id), name: clean(t.name, 60), short: clean(t.short || t.name, 60), div: t.div === "W" ? "W" : "M",
        contactName: clean(t.contactName, 120), contacts: Array.isArray(t.contacts) ? t.contacts.map(normEmail).filter((e) => EMAIL_RE.test(e)) : parseEmails(t.contacts),
        jersey: t.jersey ? { home: pickColor(t.jersey.home), away: pickColor(t.jersey.away) } : null }));
      await st.setJSON("teams", { teams, syncedAt: now() });
      return json({ ok: true, teams: teams.length });
    }
    if (op === "export") {
      if (!isSync()) return err(401, "unauthorized");
      const T = await teamsOf(st); const out = {};
      for (const t of T.teams) { if (t.test) continue; const r = await recOf(st, t.id); if (r.live) out[t.id] = { name: t.name, short: t.short, version: r.live.version, written: r.written || 0, players: r.live.players, officials: r.live.officials, colors: r.live.colors || null, at: r.live.at }; }
      return json({ ok: true, rosters: out });
    }
    if (op === "written") {
      if (!isSync()) return err(401, "unauthorized");
      const v = (body && body.versions) || {}; let n = 0;
      for (const id of Object.keys(v)) { const r = await recOf(st, id); if (r.live && r.live.version === v[id]) { r.written = v[id]; r.writtenAt = now(); await st.setJSON("team/" + id, r); n++; } }
      return json({ ok: true, updated: n });
    }

    // ---------- sign in ----------
    if (op === "code") {
      const email = normEmail(body && body.email);
      if (!EMAIL_RE.test(email)) return err(400, "email_required", "Enter your email address.");
      const mine = await teamsFor(st, email);
      if (!mine.length) return err(404, "not_listed", "This email is not on file for a registered team. Ask the organizers at calcup@calheat.com to add it.");
      const key = "code/" + sha(email);
      const prev = await st.get(key, { type: "json" });
      const t = Date.now();
      const sent = (prev && prev.sent ? prev.sent : []).filter((x) => t - x < 3600 * 1000);
      if (sent.length && t - sent[sent.length - 1] < 45 * 1000) return err(429, "too_soon", "A code was just sent. Wait a minute before asking again.");
      if (sent.length >= 6) return err(429, "too_many", "Too many codes requested. Try again in an hour.");
      const code = String(randomInt(0, 1000000)).padStart(6, "0");
      await st.setJSON(key, { h: sha(email + ":" + code), exp: t + CODE_TTL, tries: 0, sent: sent.concat(t) });
      if (process.env.ROSTER_DEV_CODES === "1") return json({ ok: true, devCode: code });
      const r = await sendEmail(email, "Your CalCup roster code: " + code,
        "Hello,\n\nYour CalCup 2027 roster sign in code is " + code + ". It expires in 10 minutes.\n\nIf you did not ask for this code, you can ignore this email.\n\nCalCup 2027 organizing committee\ncalcup@calheat.com");
      if (!r.ok) return err(502, "email_failed", "The code could not be emailed. Contact calcup@calheat.com.");
      return json({ ok: true });
    }
    if (op === "verify") {
      const email = normEmail(body && body.email); const code = String((body && body.code) || "").replace(/\D/g, "");
      const key = "code/" + sha(email);
      const rec = await st.get(key, { type: "json" });
      if (!rec || !rec.h || rec.exp < Date.now()) return err(400, "expired", "This code has expired. Ask for a new one.");
      if (rec.tries >= 5) return err(429, "locked", "Too many attempts. Ask for a new code.");
      if (rec.h !== sha(email + ":" + code)) { rec.tries++; await st.setJSON(key, rec); return err(400, "wrong_code", "This code is not correct."); }
      await st.setJSON(key, { sent: rec.sent || [] });
      const tok = randomBytes(32).toString("hex");
      await st.setJSON("sess/" + sha(tok), { email, exp: Date.now() + SESSION_TTL });
      return json({ ok: true, token: tok });
    }

    // ---------- organizer ----------
    if (op === "admin" || op === "adminsave" || op === "decide" || op === "contacts" || op === "reset" || op === "testteam") {
      if (!isAdmin()) return err(401, "unauthorized");
      if (op === "testteam") {
        if (body && body.on) { const e = normEmail(body.email); await st.setJSON("testteam", { contacts: EMAIL_RE.test(e) ? [e] : [], at: now() }); return json({ ok: true, on: true }); }
        await st.delete("testteam"); await st.delete("team/" + TEST_ID); await st.delete("extra/" + TEST_ID);
        return json({ ok: true, on: false });
      }
      if (op === "admin") {
        const T = await teamsOf(st); const items = [];
        for (const t of T.teams) {
          const r = await recOf(st, t.id); const extra = await extraOf(st, t.id);
          items.push({ ...t, extra, live: r.live, pending: r.pending, history: (r.history || []).slice(-20), written: r.written || 0, writtenAt: r.writtenAt || null,
            status: r.pending ? "pending" : r.live ? "accepted" : "missing" });
        }
        return json({ ok: true, deadline: new Date(deadline()).toISOString(), closed: isClosed(), syncedAt: T.syncedAt || null, aiOn: !!process.env.ANTHROPIC_API_KEY,
          testOn: T.teams.some((t) => t.test), teams: items });
      }
      const id = String((body && body.team) || "");
      const T = await teamsOf(st); const team = T.teams.find((t) => t.id === id);
      if (!team) return err(404, "no_team", "Unknown team.");
      const r = await recOf(st, id);
      if (op === "contacts") {
        const extra = Array.from(new Set((Array.isArray(body.extra) ? body.extra : parseEmails(body.extra)).map(normEmail).filter((e) => EMAIL_RE.test(e)))).slice(0, 10);
        await st.setJSON("extra/" + id, extra);
        return json({ ok: true, extra });
      }
      if (op === "reset") {
        if (!body || body.confirm !== "DELETE") return err(400, "confirm", "Type DELETE to confirm.");
        await st.delete("team/" + id);
        return json({ ok: true });
      }
      if (op === "adminsave") {
        const v = validateRoster(body);
        if (!v.ok) return json({ error: "invalid", message: v.problems[0], problems: v.problems }, 400);
        const ver = ((r.live && r.live.version) || 0) + 1;
        r.live = { version: ver, players: v.players, officials: v.officials, colors: v.colors, at: now(), by: "organizers", source: "organizer edit" };
        r.pending = null; r.history = (r.history || []).concat({ at: r.live.at, by: "organizers", action: "edited by the organizers", version: ver }).slice(-50);
        await st.setJSON("team/" + id, r);
        return json({ ok: true, ...pub(r) });
      }
      if (op === "decide") {
        if (!r.pending) return err(409, "nothing_pending", "There is no change waiting for approval.");
        const approve = body && body.approve === true; const note = clean(body && body.note, 300);
        if (approve) {
          const ver = ((r.live && r.live.version) || 0) + 1;
          r.live = { version: ver, players: r.pending.players, officials: r.pending.officials, colors: r.pending.colors || (r.live && r.live.colors) || null, at: now(), by: r.pending.by, source: "approved after the deadline" };
          r.history = (r.history || []).concat({ at: r.live.at, by: "organizers", action: "late change approved", version: ver, note }).slice(-50);
        } else r.history = (r.history || []).concat({ at: now(), by: "organizers", action: "late change declined", note }).slice(-50);
        r.lastDecision = { approve, note, at: now() };
        r.pending = null;
        await st.setJSON("team/" + id, r);
        return json({ ok: true, ...pub(r) });
      }
    }

    // ---------- signed in ----------
    const s = await session(req, st);
    if (!s) return err(401, "signed_out", "Please sign in again.");
    if (op === "logout") { await st.delete(s.key); return json({ ok: true }); }
    const mine = await teamsFor(st, s.email);
    if (!mine.length) return err(403, "not_listed", "This email no longer manages a team. Contact calcup@calheat.com.");

    if (op === "me") {
      const teams = [];
      for (const t of mine) { const r = await recOf(st, t.id); teams.push({ id: t.id, name: t.name, short: t.short, div: t.div, jersey: t.jersey || null, ...pub(r), lastDecision: r.lastDecision || null }); }
      return json({ ok: true, email: s.email, deadline: new Date(deadline()).toISOString(), closed: isClosed(), aiOn: !!process.env.ANTHROPIC_API_KEY,
        limits: { max: MAX_PLAYERS, min: MIN_PLAYERS, positions: POSITIONS }, colors: JERSEY_COLORS, teams });
    }

    const id = String((body && body.team) || "");
    const team = mine.find((t) => t.id === id);
    if (!team) return err(403, "not_your_team", "You do not manage this team.");

    if (op === "prefill" && req.method === "POST") {
      const lk = "ai/" + sha(s.email); const t = Date.now();
      const used = ((await st.get(lk, { type: "json" })) || []).filter((x) => t - x < 3600 * 1000);
      if (used.length >= 15) return err(429, "too_many", "Too many files read in the last hour. Type the roster or try again later.");
      await st.setJSON(lk, used.concat(t));
      const out = await prefill(body);
      if (out.error) return err(out.error === "no_ai" ? 503 : 400, out.error, out.message);
      return json(out);
    }

    if (op === "withdraw" && req.method === "POST") {
      const r = await recOf(st, id);
      if (!r.pending) return err(409, "nothing_pending", "There is no change waiting for approval.");
      r.pending = null; r.history = (r.history || []).concat({ at: now(), by: s.email, action: "late change withdrawn" }).slice(-50);
      await st.setJSON("team/" + id, r);
      return json({ ok: true, ...pub(r) });
    }

    if (op === "save" && req.method === "PUT") {
      const v = validateRoster(body);
      if (!v.ok) return json({ error: "invalid", message: v.problems[0], problems: v.problems }, 400);
      const r = await recOf(st, id); const at = now();
      if (!isClosed()) {
        const ver = ((r.live && r.live.version) || 0) + 1;
        r.live = { version: ver, players: v.players, officials: v.officials, colors: v.colors, at, by: s.email, source: "submitted by the team" };
        r.pending = null; r.history = (r.history || []).concat({ at, by: s.email, action: ver === 1 ? "submitted" : "updated", version: ver }).slice(-50);
        await st.setJSON("team/" + id, r);
        await sendEmail(s.email, "CalCup 2027 roster saved: " + team.name,
          "Hello,\n\nThe roster of " + team.name + " is saved (" + v.players.length + " players). You can change it on the roster page until " + fmtPT(deadline()) + ". Changes after that need the organizers' approval.\n\n" +
          rosterText(r.live) + "\n\nCalCup 2027 organizing committee\ncalcup@calheat.com");
        return json({ ok: true, state: "accepted", ...pub(r) });
      }
      r.pending = { players: v.players, officials: v.officials, colors: v.colors, at, by: s.email };
      r.history = (r.history || []).concat({ at, by: s.email, action: "late change sent for approval" }).slice(-50);
      await st.setJSON("team/" + id, r);
      const site = process.env.ROSTER_URL_BASE || "https://calcup-2027.netlify.app";
      await sendEmail(process.env.ROSTER_NOTIFY || "thomas@calheat.com", "CalCup roster change to approve: " + team.name,
        s.email + " changed the roster of " + team.name + " after the deadline. It is waiting for your approval.\n\n" + rosterText(r.pending) +
        "\n\nApprove or decline: " + site + "/roster-admin.html");
      return json({ ok: true, state: "pending", ...pub(r) });
    }

    return err(404, "unknown_op");
  } catch (e) {
    return err(500, "server_error", "Something went wrong. Try again.");
  }
};
