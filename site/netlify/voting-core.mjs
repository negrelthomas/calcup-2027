// Shared voting logic for the vote and vote-reminders functions.
import { getStore } from "@netlify/blobs";
import { createHash, timingSafeEqual } from "node:crypto";

export const CATS = [
  { id: "mvp-m", label: "MVP Men", div: "M", gk: false, award: "Steve Goss Award" },
  { id: "mvp-w", label: "MVP Women", div: "W", gk: false, award: "Steve Goss Award" },
  { id: "mvg-m", label: "MVG Men", div: "M", gk: true, award: "Mark Ragatz Award" },
  { id: "mvg-w", label: "MVG Women", div: "W", gk: true, award: "Mark Ragatz Award" }
];
const POINTS = [3, 2, 1];

export const store = () => getStore({ name: "calcup-voting", consistency: "strong" });
export const sha = (s) => createHash("sha256").update(String(s)).digest("hex");
export const normEmail = (e) => String(e || "").trim().toLowerCase();
export function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
export const err = (status, code, message) => json({ error: code, message }, status);
export function safeEq(a, b) {
  const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || ""));
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

export async function loadRoster(st) { return (await st.get("roster", { type: "json" })) || null; }
export function deadlineOf(roster) {
  // A rehearsal carries its own times; the env overrides only apply to the real vote.
  const d = (roster && roster.rehearsal) ? roster.deadline : (process.env.VOTE_DEADLINE || (roster && roster.deadline));
  const t = d ? Date.parse(d) : NaN;
  return isFinite(t) ? t : null;
}
export const isClosed = (roster, now = Date.now()) => { const d = deadlineOf(roster); return d != null && now >= d; };

// Eligible players for one category and one voter: right division, GK or field,
// and not on any team the voter coaches.
export function eligible(roster, person, cat) {
  const c = CATS.find((x) => x.id === cat); if (!c) return [];
  const ex = new Set(person.exclude || []);
  return (roster.players || []).filter((p) => p.div === c.div && !!p.gk === c.gk && !ex.has(p.team));
}

// Branded HTML version of every app email (CalCup navy #0C2138 and orange #F47920); the plain text stays as the text part.
const escH = (x) => String(x).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export function brandHtml(subject, text) {
  const site = "https://calcup-2027.netlify.app";
  const m = /code is (\d{6})/.exec(text);
  const body = String(text).replace(/\r/g, "").split(/\n{2,}/).map((para) => {
    let h = escH(para).replace(/https?:\/\/[^\s<]+/g, (u) => '<a href="' + u + '" style="color:#0c2138;font-weight:bold" target="_blank">' + u + "</a>");
    if (m) h = h.replace(m[1], '<strong style="color:#0c2138">' + m[1] + "</strong>");
    return '<p style="margin:0 0 14px 0">' + h.replace(/\n/g, "<br>") + "</p>";
  }).join("");
  const codeBox = m ? '<tr><td align="center" style="padding:6px 36px 18px 36px"><div style="display:inline-block;background-color:#f7f9fb;border-top:3px solid #f47920;padding:14px 28px;font-family:Arial Black,Arial,sans-serif;font-size:32px;letter-spacing:8px;color:#0c2138">' + m[1] + "</div></td></tr>" : "";
  const title = escH(String(subject).replace(/:\s*\d{6}$/, "").replace(/^TEST: /, ""));
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#eceff2"><tr><td align="center" style="padding:24px 12px">' +
    '<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:100%;background-color:#ffffff;border-radius:10px;overflow:hidden">' +
    '<tr><td align="center" style="background-color:#0c2138;padding:22px 32px 26px 32px"><div style="font-family:Arial Black,Arial,sans-serif;font-size:28px;letter-spacing:3px;line-height:1"><span style="color:#f47920">CAL</span><span style="color:#ffffff">CUP</span> <span style="color:#f47920">XX</span></div>' +
    '<div style="font-family:Arial,sans-serif;font-size:15px;color:#ffffff;padding-top:12px">' + title + '</div><div style="font-family:Arial,sans-serif;font-size:12px;color:#b7c6d6;padding-top:6px;letter-spacing:1px">Jan 29 to 31, 2027 · Centerville Middle School · Fremont, CA</div></td></tr>' +
    codeBox.replace("padding:6px", "padding:24px") +
    '<tr><td style="padding:' + (m ? "6px" : "28px") + ' 36px 14px 36px;font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#333333">' + body + "</td></tr>" +
    '<tr><td align="center" style="background-color:#0c2138;padding:18px 32px;font-family:Arial,sans-serif;font-size:12px;color:#b7c6d6;line-height:1.7">San Francisco CalHeat · 501(c)(3) · Hosting CalCup since 2007<br><a href="' + site + '" style="color:#f47920;text-decoration:none">calcup-2027.netlify.app</a> · <a href="mailto:calcup@calheat.com" style="color:#f47920;text-decoration:none">calcup@calheat.com</a></td></tr>' +
    "</table></td></tr></table>";
}

export async function sendEmail(to, subject, text) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, reason: "no_sender" };
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.VOTE_FROM || "CalCup 2027 <calcup@calheat.com>", to: [to], subject, text, html: brandHtml(subject, text),
      reply_to: process.env.VOTE_REPLY_TO || "calcup@calheat.com" })
  });
  return { ok: r.ok, reason: r.ok ? null : ("resend_" + r.status) };
}

export function tally(roster, ballots) {
  const byId = {}; (roster.players || []).forEach((p) => (byId[p.id] = p));
  const roles = new Set(); (roster.voters || []).forEach((v) => v.roles.forEach((r) => roles.add(r.id)));
  const out = {};
  CATS.forEach((c) => {
    const rows = {};
    Object.keys(ballots).forEach((rid) => {
      if (!roles.has(rid)) return; // ballot of a role no longer in the workbook
      const picks = ((ballots[rid].cats || {})[c.id] || {}).picks || [];
      picks.forEach((pid, i) => {
        const p = byId[pid]; if (!p) return;
        const r = rows[pid] || (rows[pid] = { id: pid, name: p.name, team: p.team, n: p.n, v: [0, 0, 0], pts: 0 });
        r.v[i]++; r.pts += POINTS[i];
      });
    });
    // Points, then number of 1st place votes (workbook tiebreak), then 2nd place votes.
    out[c.id] = Object.values(rows).sort((a, b) => b.pts - a.pts || b.v[0] - a.v[0] || b.v[1] - a.v[1] || a.name.localeCompare(b.name));
  });
  return out;
}

export async function allBallots(st) {
  const { blobs } = await st.list({ prefix: "ballot/" });
  const out = {};
  for (const b of blobs) { const v = await st.get(b.key, { type: "json" }); if (v) out[b.key.slice(7)] = v; }
  return out;
}


// ===== Technical document acknowledgment (head coaches) =====
// Version string shown to coaches and stored with each acknowledgment. Change it when the
// document changes materially (Netlify env TECH_DOC_VERSION); acknowledgments of an older
// version then show as "old version" on the admin page.
export const TECH_DOC = {
  url: "assets/docs/CalCup_2027_Technical_Document.pdf",
  title: "2027 California Cup technical document"
};
export const techDocVersion = () => process.env.TECH_DOC_VERSION || "v3 (Dec 2026)";
// Deadline: court time of the first game of the tournament (from Games Schedule), or env ACK_DEADLINE.
export function ackDeadlineOf(roster) {
  const d = (roster && roster.rehearsal) ? roster.firstGame : (process.env.ACK_DEADLINE || (roster && roster.firstGame));
  const t = d ? Date.parse(d) : NaN;
  return isFinite(t) ? t : null;
}
export const coachRoles = (person) => (person.roles || []).filter((r) => r.type === "coach");


// ===== Rehearsal and reset (organizer testing) =====
// A rehearsal replaces the voter list with a handful of testers and its own opening and closing
// times, so the whole path (sign in codes, reminders, ballots, results) can be tried on the live
// site before the tournament. While it runs, the workbook sync is parked in "roster-real" and
// emails only go to the testers, because nobody else is on the list. Reset wipes everything a
// test produced and puts the workbook list back.
export const TEST_PREFIXES = ["ballot/", "notes/", "ack/", "remind/", "remindack/", "code/", "sess/"];
export async function wipeTestData(st) {
  const counts = {};
  for (const p of TEST_PREFIXES) {
    const { blobs } = await st.list({ prefix: p });
    for (const b of blobs) await st.delete(b.key);
    counts[p.slice(0, -1)] = blobs.length;
  }
  return counts;
}
// Subject prefix and page link used in rehearsal emails (the page is still behind the preview gate).
export const subjectOf = (roster, subject) => (roster && roster.rehearsal ? "TEST: " : "") + subject;
export function voteUrl(roster) {
  const u = process.env.VOTE_URL || "https://calcup-2027.netlify.app/vote.html";
  return roster && roster.rehearsal && u.indexOf("preview=vote") < 0 ? u + (u.indexOf("?") < 0 ? "?" : "&") + "preview=vote" : u;
}
const FIRST = ["Alex", "Sam", "Jordan", "Robin", "Charlie", "Morgan", "Casey", "Jamie", "Taylor", "Riley", "Quinn", "Avery", "Dana", "Elliot"];
const LAST = ["Sample", "Tester", "Demo", "Trial", "Example", "Mock", "Placeholder", "Dryrun", "Pilot", "Proof", "Draft", "Check", "Probe", "Model"];
// Builds the rehearsal list from the real one: same teams, real players where the workbook
// has them, invented players (12 field players and 2 goalkeepers) for teams without a roster.
export function buildRehearsal(real, body, now = Date.now()) {
  const fail = (m) => { const e = new Error(m); e.bad = true; throw e; };
  const first = Date.parse(body && body.firstGame), dl = Date.parse(body && body.deadline);
  if (!isFinite(first) || !isFinite(dl)) fail("Give an opening and a closing time.");
  if (dl <= first) fail("The closing time must be after the opening time.");
  if (dl <= now) fail("The closing time must be in the future.");
  const all = (real && real.teams) || [];
  const reg = (real && real.registeredTeams) || [];
  const teams = reg.length ? all.filter((t) => reg.indexOf(t.id) >= 0) : all;
  if (!teams.length) fail("No teams yet. The workbook has to be synced once before a rehearsal.");
  const players = [];
  teams.forEach((t, ti) => {
    const own = ((real && real.players) || []).filter((p) => p.team === t.id);
    if (own.length) { own.forEach((p) => players.push(p)); return; }
    for (let i = 0; i < 14; i++) {
      const gk = i >= 12;
      players.push({ id: "test-" + t.id + "-" + (i + 1), team: t.id, n: gk ? (i === 12 ? 1 : 16) : i + 2,
        name: FIRST[(i + ti) % FIRST.length] + " " + LAST[(i * 3 + ti) % LAST.length], div: t.div, gk, test: true });
    }
  });
  const find = (x) => { const k = String(x || "").trim().toLowerCase(); return teams.find((t) => t.id.toLowerCase() === k || String(t.name).toLowerCase() === k); };
  const testers = Array.isArray(body.testers) ? body.testers : [];
  if (!testers.length) fail("Add at least one tester.");
  const seen = {}, taken = {}; let refs = 0;
  const voters = testers.map((x) => {
    const name = String((x && x.name) || "").trim(), email = normEmail(x && x.email);
    if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail("Each tester needs a name and an email address: " + (name || email || "empty line"));
    if (seen[email]) fail("This email is listed twice: " + email);
    seen[email] = 1;
    const p = { id: "v" + sha("test:" + email).slice(0, 10), name, email, roles: [], exclude: [] };
    const roles = Array.isArray(x.roles) ? x.roles : [];
    if (!roles.length) fail(name + " has no role. Use referee or a team name.");
    roles.forEach((r) => {
      if (/^ref(eree)?$/i.test(String(r).trim())) {
        if (!p.roles.some((q) => q.type === "ref")) p.roles.push({ id: "ref-t" + (++refs), type: "ref", team: null, label: "Referee", voterTeam: "Referee Crew" });
        return;
      }
      const t = find(r);
      if (!t) fail("Unknown team for " + name + ": " + r);
      if (taken[t.id]) fail(t.name + " already has a head coach in this rehearsal.");
      taken[t.id] = 1;
      p.roles.push({ id: "coach-" + t.id, type: "coach", team: t.id, label: "Head coach, " + t.name, voterTeam: t.name });
      p.exclude.push(t.id);
    });
    return p;
  });
  return { rehearsal: true, startedAt: new Date(now).toISOString(), firstGame: new Date(first).toISOString(), deadline: new Date(dl).toISOString(),
    finalGame: null, voters, players, teams: all, registeredTeams: teams.map((t) => t.id), missingEmail: [], sheetOrder: [] };
}
