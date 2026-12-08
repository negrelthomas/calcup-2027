// CalCup 2027 referee quiz API (Netlify Function + Netlify Blobs).
//
// The server holds the question bank (../quiz-bank.json), draws each round, times every
// question on its own clock and scores the answers. The browser never sees the correct
// answers before it has answered, and never reports its own score.
//
// Anyone can play. Only players who verified their email with a 6 digit code, and declared
// they are not a certified referee, go on the leaderboard. The board keeps each player's
// best round (score, then fastest total time). Players are keyed by a canonical email
// (lower case, "+tag" removed, dots removed in Gmail names), so one person has one entry.
//
// Routes (all on /.netlify/functions/refquiz?op=...):
//   GET  op=board                     public top 15 and closing time
//   POST op=code    {email}           emails a sign in code
//   POST op=verify  {email,code,name,notReferee,news,round?}   returns a session token; "round" is a finished
//                   round played without signing in, added to the board when the player joins
//   GET  op=me      Bearer            nickname, best, rank, who passed you since your last visit
//   POST op=start   Bearer optional   new round, first question
//   POST op=answer  {round,picks[]}   scores the current question, returns the explanation
//   POST op=next    {round}           next question (its clock starts now)
//   POST op=google  {credential,name?,notReferee?,news?,round?}   sign in with a Google ID token instead of an
//                   email code; answers {need:"profile"} until a nickname and the referee declaration are given
//   POST op=logout  Bearer
//   GET  op=unsub   ?u=&s=            stops rank emails for one player
//   GET  op=admin   x-admin-token     full board with emails, declarations, consent, timing flags
//   POST op=reset   x-admin-token     {confirm:"RESET", board:"all"|"practice"|"prize"} clears a board (players keep their sign in)
//   POST op=dq      x-admin-token     {id, on, reason} removes a player from both boards, or restores them
//   POST op=deskcode x-admin-token    {email} creates a sign in code without emailing it (organizers read it to the player)
//
// Two boards. Before the prize board opens (court time of the first game, from Games Schedule,
// or QUIZ_OPEN), every signed in round goes on the practice board, which never counts for the
// prize. The prize board ("board") starts empty when it opens and closes at the voting deadline.
//
// Environment (Netlify > Site configuration > Environment variables):
//   VOTE_ADMIN_TOKEN   reused as the quiz admin token (same organizing committee)
//   RESEND_API_KEY     email sender, shared with voting; QUIZ_FROM optional sender override
//   QUIZ_OPEN          optional ISO override of the prize board opening; default is the first game
//                      of the tournament, then Friday Jan 29, 2027 at noon Pacific
//   QUIZ_CLOSE         optional ISO override of the closing time; default is the voting deadline
//                      (court time of the first final), then Sunday Jan 31, 2027 at noon Pacific
//   QUIZ_EMAILS_ON=1   turns on the "X took your rank" emails and the final call email
//   QUIZ_DEV_CODES=1   testing only: returns the code in the response instead of emailing it
//   GOOGLE_CLIENT_ID   optional: turns on "Continue with Google" (OAuth web client ID, Google Cloud console).
//                      Not a secret. Without it the quiz offers email codes only.
import { randomBytes, randomInt, createHmac, createPublicKey, verify as rsaVerify } from "node:crypto";
import { getStore } from "@netlify/blobs";
import bank from "../quiz-bank.json";
import { sha, json, err, safeEq, loadRoster, deadlineOf, ackDeadlineOf, store as voteStore } from "../voting-core.mjs";

// TOPIC_CAP and MAX_MULTI keep a round varied without favouring small rule topics: every question in
// the bank has close to the same chance (2.5% to 4.5%) of being drawn in a round.
// MIN_MS: each answer is credited at least 3 seconds, so answering faster than a person can read
// the question gains nothing on the time tiebreak.
export const ROUND = 15, MAX_MULTI = 9, TOPIC_CAP = 4, GRACE_MS = 2500, MIN_MS = 3000, BOARD_SHOW = 15;
const CODE_TTL = 30 * 60 * 1000, SESSION_TTL = 60 * 24 * 3600 * 1000, ROUND_TTL = 3 * 3600 * 1000;
const DEFAULT_CLOSE = "2027-01-31T12:00:00-08:00", DEFAULT_OPEN = "2027-01-29T12:00:00-08:00";
const QS = bank.questions;

export const qstore = () => getStore({ name: "calcup-refquiz", consistency: "strong" });

// ---------- helpers ----------
export function normEmail(e) { return String(e || "").trim().toLowerCase(); }
export function validEmail(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 200; }
export function canonEmail(e) {
  e = normEmail(e); const at = e.lastIndexOf("@"); if (at < 1) return e;
  let local = e.slice(0, at), dom = e.slice(at + 1);
  local = local.split("+")[0];
  if (dom === "gmail.com" || dom === "googlemail.com") { local = local.replace(/\./g, ""); dom = "gmail.com"; }
  return local + "@" + dom;
}
export const cleanName = (n) => String(n || "").replace(/[<>&"\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 18);
// Nickname filter. The site rules list the categories; this list is not exhaustive and the
// organizers can still remove any nickname from refquiz-admin.html. Text is lower cased, common
// look alike characters are mapped back to letters and everything else is stripped before the check.
// STEMS match anywhere in the name; WORDS only as a whole word (so "Cassidy" or "Dickson" pass).
const LEET = { "0": "o", "1": "i", "!": "i", "3": "e", "4": "a", "@": "a", "5": "s", "$": "s", "7": "t", "8": "b", "9": "g" };
const STEMS = ["fuck", "fuk", "fck", "fvck", "phuck", "fock", "shit", "cunt", "bitch", "biatch", "whore", "slut", "nigg", "nigr", "fagg", "faggot", "retard", "rapist",
  "pussy", "penis", "vagina", "dildo", "porn", "boob", "jizz", "wank", "bastard", "asshole", "arsehole", "motherf", "nazi", "hitler",
  "kkk", "jihad", "terroris", "pedo", "paedo", "molest", "incest", "cocaine", "murder", "suicide", "tranny", "chink", "gook", "kike",
  "wetback", "beaner", "towelhead", "cripple", "spaz", "lesbo", "sexy", "horny", "nude", "naked", "milf", "onlyfans", "http", "www", "dotcom"];
const WORDS = ["ass", "arse", "dick", "cock", "tit", "tits", "fag", "hoe", "ho", "sex", "anal", "piss", "crap", "damn", "hell", "jerk", "idiot",
  "moron", "loser", "stupid", "dumb", "suck", "sucks", "nut", "nuts", "balls", "butt", "poop", "turd", "drug", "drugs", "gun", "bomb", "88", "1488", "14", "666",
  "rape", "raped", "kill", "killer", "cum", "gay", "spic", "heroin", "isis", "heil", "meth", "crack", "weed", "homo", "mong", "dyke",
  "admin", "calcup", "calheat", "organizer", "organiser", "official", "referee", "ref", "ihf", "usath", "nrc", "moderator", "staff"];
function nameProblem(name) {
  const low = String(name || "").toLowerCase();
  if (/@|https?:|www\.|\.(com|net|org|io)\b|\d{6,}/.test(low)) return true; // contact details, links, phone numbers
  const mapped = low.replace(/[0-9!@$]/g, (c) => LEET[c] || c);
  const squashed = mapped.replace(/[^a-z]/g, "").replace(/(.)\1{2,}/g, "$1$1");
  if (STEMS.some((w) => squashed.indexOf(w) >= 0 || squashed.replace(/(.)\1+/g, "$1").indexOf(w) >= 0)) return true;
  const words = low.split(/[^a-z0-9]+/).filter(Boolean).concat(mapped.split(/[^a-z]+/).filter(Boolean));
  return words.some((w) => WORDS.indexOf(w) >= 0);
}
export { nameProblem };
const pid = (email) => sha("p:" + canonEmail(email)).slice(0, 24);
const secret = () => process.env.QUIZ_SECRET || process.env.VOTE_ADMIN_TOKEN || "calcup-dev";
export const unsubSig = (id) => createHmac("sha256", secret()).update("unsub:" + id).digest("hex").slice(0, 32);
export function rankCmp(a, b) { return (b.score - a.score) || (a.ms - b.ms) || (a.at - b.at); }

export async function closeAt() {
  const env = process.env.QUIZ_CLOSE && Date.parse(process.env.QUIZ_CLOSE);
  if (env && isFinite(env)) return env;
  try { const d = deadlineOf(await loadRoster(voteStore())); if (d) return d; } catch (e) { /* voting store not available */ }
  return Date.parse(DEFAULT_CLOSE);
}

export async function openAt() {
  const env = process.env.QUIZ_OPEN && Date.parse(process.env.QUIZ_OPEN);
  if (env && isFinite(env)) return env;
  try { const d = ackDeadlineOf(await loadRoster(voteStore())); if (d) return d; } catch (e) { /* voting store not available */ }
  return Date.parse(DEFAULT_OPEN);
}
// "practice" before the prize board opens, "prize" while it is open, "closed" after.
export async function phaseNow(now = Date.now()) {
  const [open, close] = await Promise.all([openAt(), closeAt()]);
  return { open, close, phase: now < open ? "practice" : now < close ? "prize" : "closed" };
}

function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = randomInt(0, i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// Flat draw: walk the whole bank in random order and keep a question unless its rule topic already
// has TOPIC_CAP questions in the round or the round already has MAX_MULTI "select all" questions.
export function drawRound(pool = QS) {
  const per = {}, chosen = []; let multi = 0;
  for (const q of shuffle(pool)) {
    if (chosen.length >= ROUND) break;
    if ((per[q.topic] || 0) >= TOPIC_CAP) continue;
    if (q.cs && multi >= MAX_MULTI) continue;
    per[q.topic] = (per[q.topic] || 0) + 1; if (q.cs) multi++;
    chosen.push(q);
  }
  return chosen.map((q) => ({ id: q.id, perm: shuffle(q.a.map((_, i) => i)) }));
}
const correctSet = (q) => (q.cs ? q.cs.slice() : [q.c]);
// Question as the player sees it: options in the round's shuffled order, no answer.
function publicQ(r, i) {
  const it = r.items[i], q = QS[it.id];
  return { n: i + 1, of: r.items.length, q: q.q, a: it.perm.map((k) => q.a[k]), multi: !!q.cs, t: q.t };
}

async function session(req, st) {
  const h = req.headers.get("authorization") || "";
  const tok = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  if (!tok) return null;
  const s = await st.get("sess/" + sha(tok), { type: "json" });
  if (!s || s.exp < Date.now()) return null;
  const p = await st.get("p/" + s.pid, { type: "json" });
  return p ? { tokKey: "sess/" + sha(tok), p } : null;
}

export async function sendMail(to, subject, text) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, reason: "no_sender" };
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.QUIZ_FROM || process.env.VOTE_FROM || "CalCup 2027 <calcup@calheat.com>", to: [to], subject, text,
      reply_to: "calcup@calheat.com" })
  });
  return { ok: r.ok, reason: r.ok ? null : "resend_" + r.status };
}

// ---------- Google sign in ----------
// The page gets an ID token from Google Identity Services and posts it here. It is accepted only if Google
// signed it (RS256, Google's published keys), it was issued for our client ID, it has not expired and
// Google says the email is verified. The email then identifies the player exactly as an email code would.
let gKeys = null, gKeysAt = 0;
async function googleKeys(force) {
  if (!gKeys || force || Date.now() - gKeysAt > 6 * 3600 * 1000) {
    const r = await fetch("https://www.googleapis.com/oauth2/v3/certs");
    if (r.ok) { gKeys = (await r.json()).keys || []; gKeysAt = Date.now(); }
  }
  return gKeys || [];
}
const b64u = (x) => Buffer.from(String(x).replace(/-/g, "+").replace(/_/g, "/"), "base64");
export async function googleIdentity(jwt, clientId) {
  try {
    const parts = String(jwt || "").split("."); if (parts.length !== 3 || !clientId) return null;
    const head = JSON.parse(b64u(parts[0]).toString("utf8")), pl = JSON.parse(b64u(parts[1]).toString("utf8"));
    if (head.alg !== "RS256" || !head.kid) return null;
    let jwk = (await googleKeys()).find((k) => k.kid === head.kid);
    if (!jwk) jwk = (await googleKeys(true)).find((k) => k.kid === head.kid);
    if (!jwk || (jwk.kty && jwk.kty !== "RSA")) return null;
    if (!rsaVerify("RSA-SHA256", Buffer.from(parts[0] + "." + parts[1]), createPublicKey({ key: jwk, format: "jwk" }), b64u(parts[2]))) return null;
    const now = Date.now() / 1000;
    if (pl.aud !== clientId) return null;
    if (pl.iss !== "accounts.google.com" && pl.iss !== "https://accounts.google.com") return null;
    if (!(Number(pl.exp) > now) || Number(pl.iat) > now + 300) return null;
    if (pl.email_verified !== true && pl.email_verified !== "true") return null;
    const email = normEmail(pl.email);
    return validEmail(email) ? { email } : null;
  } catch (e) { return null; }
}

// ---------- board ----------
// "board" holds one entry per player who has a best round: {id,name,score,total,ms,at}.
// Player records ("p/<id>") are the source of truth; the board is rebuilt from them if it is lost.
// "board" is the prize board (also read by refquiz-final); "board-practice" is the practice board.
const boardKey = (which) => (which === "practice" ? "board-practice" : "board");
export const bestField = (which) => (which === "practice" ? "pbest" : "best");
export async function loadBoard(st, which = "prize") { return (await st.get(boardKey(which), { type: "json" })) || []; }
export async function dropEntry(st, id, which) {
  const b = (await loadBoard(st, which)).filter((e) => e.id !== id);
  await st.setJSON(boardKey(which), b); return b;
}
export async function putEntry(st, entry, which = "prize") {
  for (let k = 0; k < 4; k++) {
    const b = (await loadBoard(st, which)).filter((e) => e.id !== entry.id);
    b.push(entry); b.sort(rankCmp);
    await st.setJSON(boardKey(which), b);
    const check = await loadBoard(st, which);
    const mine = check.find((e) => e.id === entry.id);
    if (mine && mine.at === entry.at) return check;
  }
  return loadBoard(st, which);
}
const pub = (b) => b.slice(0, BOARD_SHOW).map((e, i) => ({ rank: i + 1, name: e.name, score: e.score, total: e.total, ms: e.ms }));

// ---------- sign in counters ----------
// "stats" keeps one line per Pacific day: codes sent, sends that failed, sign ins verified, wrong codes,
// codes created by the organizers, and guest rounds added at sign in. Shown on refquiz-admin.html so a
// delivery problem is visible while it happens. Counts are best effort (no lock).
const H = 3600 * 1000;
const dayKey = (t = Date.now()) => new Date(t - 8 * H).toISOString().slice(0, 10);
export async function bump(st, field, last) {
  try {
    const s = (await st.get("stats", { type: "json" })) || { days: {} };
    const d = dayKey(); s.days[d] = s.days[d] || {};
    s.days[d][field] = (s.days[d][field] || 0) + 1;
    if (last) s.last = Object.assign(s.last || {}, last);
    const keys = Object.keys(s.days).sort(); while (keys.length > 60) delete s.days[keys.shift()];
    await st.setJSON("stats", s);
  } catch (e) { /* counters never block a sign in */ }
}

// Puts a finished round on a player's record and on the board when it beats their best.
async function recordResult(st, p, res, which, close) {
  const f = bestField(which);
  p.plays = (p.plays || 0) + 1;
  const cand = { score: res.score, total: res.total, ms: res.ms, at: Date.now() };
  const better = !p[f] || rankCmp(cand, p[f]) < 0;
  if (better) {
    p[f] = cand;
    if (which === "prize") p.bestSecsPerQ = Math.round(res.ms / res.total / 100) / 10;
    await st.setJSON("p/" + p.id, p);
    const before = (await loadBoard(st, which)).map((e) => e.id);
    const b = await putEntry(st, { id: p.id, name: p.name, score: cand.score, total: res.total, ms: cand.ms, at: cand.at }, which);
    if (which === "prize") await notifyPassed(st, b, { id: p.id, name: p.name }, before, close).catch(() => 0);
  } else await st.setJSON("p/" + p.id, p);
  const b = await loadBoard(st, which);
  return { rank: b.findIndex((e) => e.id === p.id) + 1, improved: better, best: p[f] };
}

// ---------- rank emails ----------
export async function notifyPassed(st, board, mover, before, close) {
  if (process.env.QUIZ_EMAILS_ON !== "1") return 0;
  const now = Date.now(); if (now >= close) return 0;
  const weekend = close - now < 3 * 24 * H; // tournament weekend: send when it happens
  const url = process.env.QUIZ_URL || "https://calcup-2027.netlify.app/refquiz.html";
  let sent = 0;
  for (let i = 0; i < Math.min(10, board.length); i++) {
    const e = board[i]; if (e.id === mover.id) continue;
    const was = before.indexOf(e.id); // rank before the move (0 based)
    if (was < 0 || was >= i) continue; // only players this round pushed down
    const p = await st.get("p/" + e.id, { type: "json" });
    if (!p || p.unsub) continue;
    if (p.lastMail && now - p.lastMail < (weekend ? 2 * H : 24 * H)) continue;
    const unsub = (process.env.QUIZ_FN_URL || "https://calcup-2027.netlify.app/.netlify/functions/refquiz") + "?op=unsub&u=" + e.id + "&s=" + unsubSig(e.id);
    const r = await sendMail(p.email, mover.name + " took your " + ord(was + 1) + " place on the CalCup referee quiz",
      "Hello " + p.name + ",\n\n" + mover.name + " just passed you on the CalCup referee quiz leaderboard. You are now " + ord(i + 1) + ".\n\n" +
      "Play again: " + url + "\n\nThe board closes " + when(close) + ".\n\n" +
      "To stop these emails: " + unsub + "\n\nCalCup 2027 organizing committee\ncalcup@calheat.com\n");
    if (r.ok) { p.lastMail = now; await st.setJSON("p/" + e.id, p); sent++; }
  }
  return sent;
}
export function ord(n) { const t = n % 100; if (t >= 11 && t <= 13) return n + "th"; return n + (["th", "st", "nd", "rd"][n % 10] || "th"); }
export function when(ms) {
  return new Date(ms).toLocaleString("en-US", { timeZone: "America/Los_Angeles", weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" }) + " Pacific time";
}

// Last step of a sign in, shared by email codes and Google: nickname checks, player record, boards,
// a guest round to add, session token. "consume" runs once the checks pass (uses up the email code).
async function completeJoin(st, email, body, declared, consume, via) {
      const id = pid(email);
      const prev = await st.get("p/" + id, { type: "json" });
      const name = cleanName(body && body.name) || (prev && prev.name) || "";
      if (!name) return err(400, "name_required", "Choose a nickname for the leaderboard.");
      if (nameProblem(name)) return err(400, "name_not_accepted", "This nickname is not accepted. Choose a family friendly nickname (see the leaderboard rules).");
      if (!declared) return err(400, "declaration_required", "Confirm that you are not a certified referee to join the leaderboard.");
      // Nicknames are unique on the board (case insensitive)
      const boards = (await loadBoard(st, "prize")).concat(await loadBoard(st, "practice"));
      const taken = boards.find((e) => e.id !== id && e.name.toLowerCase() === name.toLowerCase());
      if (taken) return err(409, "name_taken", "This nickname is already on the board. Choose another one.");
      if (consume) await consume();
      const now = Date.now();
      const p = prev || { id, email, canon: canonEmail(email), created: now, plays: 0, best: null };
      p.email = email; p.name = name;
      if (!p.notReferee || (body && body.notReferee === true)) p.notReferee = { at: now, text: "I am not a certified referee in the USA or any other country." };
      if (body && body.news === true) p.news = p.news && p.news.on ? p.news : { on: true, at: now };
      else if (!via || !p.news || (body && body.news === false)) p.news = { on: false, at: now };
      p.verifiedAt = now; if (via) p.via = via;
      await st.setJSON("p/" + id, p);
      if (!p.dq) for (const which of ["prize", "practice"]) {
        const bb = p[bestField(which)];
        if (bb) await putEntry(st, { id, name, score: bb.score, total: bb.total, ms: bb.ms, at: bb.at }, which);
      }
      // A finished round played without signing in (same device) goes on the board now, once.
      let claimed = null;
      const crid = String((body && body.round) || "").replace(/[^a-f0-9]/g, "");
      if (crid && !p.dq) {
        const r = await st.get("r/" + crid, { type: "json" }), close = await closeAt();
        if (r && !r.pid && !r.claimed && r.answered && r.i + 1 >= r.items.length && now - r.created < ROUND_TTL && now < close) {
          const which = r.board || "prize", total = r.items.length;
          r.claimed = id; r.pid = id; await st.setJSON("r/" + crid, r);
          const x = await recordResult(st, p, { score: r.score, total, ms: r.ms }, which, close);
          claimed = { score: r.score, total, ms: r.ms, which, rank: x.rank, improved: x.improved };
          await bump(st, "claimed");
        }
      }
      const tok = randomBytes(32).toString("hex");
      await st.setJSON("sess/" + sha(tok), { pid: id, exp: now + SESSION_TTL });
      await bump(st, via === "google" ? "google" : "verified");
      return json({ ok: true, token: tok, name, claimed });
}

// ---------- handler ----------
export default async (req) => {
  const url = new URL(req.url);
  const op = url.searchParams.get("op") || "board";
  const st = qstore();
  let body = null;
  if (req.method === "POST") body = await req.json().catch(() => null);

  try {
    if (op === "board") {
      const { open, close, phase } = await phaseNow();
      const which = phase === "practice" ? "practice" : "prize";
      return json({ board: pub(await loadBoard(st, which)), phase, opensAt: new Date(open).toISOString(), closesAt: new Date(close).toISOString(),
        closed: phase === "closed", round: ROUND, pool: QS.length, google: process.env.GOOGLE_CLIENT_ID || null });
    }

    // ---------- sign in ----------
    if (op === "code") {
      const email = normEmail(body && body.email);
      if (!validEmail(email)) return err(400, "email_required", "Enter a valid email address.");
      const key = "code/" + sha(canonEmail(email)), now = Date.now();
      const prev = await st.get(key, { type: "json" });
      const sentAt = (prev && prev.sent ? prev.sent : []).filter((t) => now - t < H);
      if (sentAt.length && now - sentAt[sentAt.length - 1] < 45 * 1000) return err(429, "too_soon", "A code was just sent. Wait a minute before asking again.");
      if (sentAt.length >= 6) return err(429, "too_many", "Too many codes requested. Try again in an hour.");
      const code = String(randomInt(0, 1000000)).padStart(6, "0");
      await st.setJSON(key, { h: sha(canonEmail(email) + ":" + code), exp: now + CODE_TTL, tries: 0, sent: sentAt.concat(now) });
      if (process.env.QUIZ_DEV_CODES === "1") { await bump(st, "sent"); return json({ ok: true, devCode: code, minutes: CODE_TTL / 60000 }); }
      const r = await sendMail(email, "Your CalCup referee quiz code: " + code,
        "Your sign in code for the CalCup 2027 referee quiz is " + code + ". It is valid for " + CODE_TTL / 60000 + " minutes.\n\n" +
        "If you did not ask for this code, you can ignore this email.\n\nCalCup 2027 organizing committee\ncalcup@calheat.com\n");
      if (!r.ok) { await bump(st, "failed", { failAt: now, failReason: r.reason }); return err(502, "email_failed", "The code could not be emailed right now."); }
      await bump(st, "sent");
      return json({ ok: true, minutes: CODE_TTL / 60000 });
    }

    if (op === "verify") {
      const email = normEmail(body && body.email), code = String((body && body.code) || "").replace(/\D/g, "");
      const key = "code/" + sha(canonEmail(email));
      const rec = await st.get(key, { type: "json" });
      if (!rec || !rec.h || rec.exp < Date.now()) return err(400, "expired", "This code has expired. Ask for a new one.");
      if (rec.tries >= 5) return err(429, "locked", "Too many attempts. Ask for a new code.");
      if (rec.h !== sha(canonEmail(email) + ":" + code)) { rec.tries++; await st.setJSON(key, rec); await bump(st, "wrong"); return err(400, "wrong_code", "This code is not correct."); }
      return completeJoin(st, email, body, body && body.notReferee === true, () => st.setJSON(key, { sent: rec.sent || [] })); // code is single use
    }

    if (op === "google") {
      const cid = process.env.GOOGLE_CLIENT_ID;
      if (!cid) return err(404, "google_off", "Google sign in is not available. Use an email code.");
      const g = await googleIdentity(body && body.credential, cid);
      if (!g) { await bump(st, "googleFailed"); return err(400, "google_invalid", "Google sign in did not work. Try again, or use an email code."); }
      const prev = await st.get("p/" + pid(g.email), { type: "json" });
      const declared = (body && body.notReferee === true) || !!(prev && prev.notReferee);
      if (!(cleanName(body && body.name) || (prev && prev.name)) || !declared) return json({ need: "profile", email: g.email, name: (prev && prev.name) || "" });
      return completeJoin(st, g.email, body, declared, null, "google");
    }

    if (op === "logout") {
      const s = await session(req, st); if (s) await st.delete(s.tokKey);
      return json({ ok: true });
    }

    if (op === "me") {
      const s = await session(req, st); if (!s) return err(401, "signed_out");
      const p = s.p, { phase } = await phaseNow(), which = phase === "practice" ? "practice" : "prize";
      const b = await loadBoard(st, which);
      const idx = b.findIndex((e) => e.id === p.id);
      const above = idx < 0 ? [] : b.slice(0, idx).map((e) => e.id);
      const passed = idx < 0 || !p.seenAbove ? [] : b.slice(0, idx).filter((e) => p.seenAbove.indexOf(e.id) < 0).map((e) => e.name);
      p.seenAbove = above; await st.setJSON("p/" + p.id, p);
      return json({ name: p.name, best: p[bestField(which)] || null, rank: idx < 0 ? null : idx + 1, passed, unsub: !!p.unsub, phase, removed: !!p.dq });
    }

    if (op === "unsub") {
      const id = url.searchParams.get("u") || "", sig = url.searchParams.get("s") || "";
      if (!safeEq(sig, unsubSig(id))) return new Response("This link is not valid.", { status: 400 });
      const p = await st.get("p/" + id, { type: "json" });
      if (p) { p.unsub = Date.now(); await st.setJSON("p/" + id, p); }
      return new Response("You will no longer receive CalCup referee quiz emails.", { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }

    // ---------- rounds ----------
    if (op === "start") {
      const s = await session(req, st);
      const { phase } = await phaseNow();
      const id = randomBytes(16).toString("hex"), now = Date.now();
      const r = { id, pid: s ? s.p.id : null, items: drawRound(), i: 0, score: 0, ms: 0, issued: now, answered: false, created: now,
        board: phase === "practice" ? "practice" : "prize", ranked: !!s && phase !== "closed" && !s.p.dq };
      await st.setJSON("r/" + id, r);
      return json({ round: id, ranked: r.ranked, phase, question: publicQ(r, 0) });
    }

    if (op === "answer" || op === "next") {
      const rid = String((body && body.round) || "").replace(/[^a-f0-9]/g, "");
      const r = rid && (await st.get("r/" + rid, { type: "json" }));
      if (!r || Date.now() - r.created > ROUND_TTL) return err(404, "no_round", "This round has expired. Start a new one.");

      if (op === "next") {
        if (!r.answered) return err(409, "not_answered");
        if (r.i + 1 >= r.items.length) return err(409, "finished");
        r.i++; r.answered = false; r.issued = Date.now();
        await st.setJSON("r/" + rid, r);
        return json({ question: publicQ(r, r.i) });
      }

      if (r.answered) return err(409, "already_answered");
      const it = r.items[r.i], q = QS[it.id], now = Date.now();
      const elapsed = now - r.issued, limit = q.t * 1000;
      const late = elapsed > limit + GRACE_MS;
      // picks are positions in the shuffled options; map back to the bank's answer indices
      const picks = Array.isArray(body && body.picks) ? [...new Set(body.picks.map((x) => x | 0).filter((x) => x >= 0 && x < it.perm.length))] : [];
      const chosen = picks.map((k) => it.perm[k]).sort();
      const want = correctSet(q).sort();
      const ok = !late && chosen.length === want.length && chosen.every((v, k) => v === want[k]);
      if (ok) r.score++;
      r.ms += Math.min(Math.max(elapsed, MIN_MS), limit);
      r.answered = true;
      const correct = it.perm.map((k, pos) => (want.indexOf(k) >= 0 ? pos : -1)).filter((x) => x >= 0);
      const out = { ok, late, correct, why: q.why, score: r.score, last: r.i + 1 >= r.items.length };

      if (out.last) {
        const total = r.items.length, close = await closeAt(), which = r.board || "prize";
        out.final = { score: r.score, total, ms: r.ms };
        out.which = which;
        const p = r.pid ? await st.get("p/" + r.pid, { type: "json" }) : null;
        if (p && r.ranked && !p.dq && Date.now() < close) {
          const x = await recordResult(st, p, { score: r.score, total, ms: r.ms }, which, close);
          out.rank = x.rank; out.improved = x.improved; out.best = x.best;
        } else out.unranked = !r.pid ? "guest" : p && p.dq ? "removed" : "closed";
        out.board = pub(await loadBoard(st, which));
      }
      await st.setJSON("r/" + rid, r);
      return json(out);
    }

    // ---------- admin ----------
    if (op === "admin" || op === "reset" || op === "dq" || op === "deskcode") {
      if (!safeEq(req.headers.get("x-admin-token"), process.env.VOTE_ADMIN_TOKEN)) return err(401, "unauthorized");
      if (op === "reset") {
        if (!body || body.confirm !== "RESET") return err(400, "confirm_required");
        const which = ["practice", "prize"].indexOf(body.board) >= 0 ? [body.board] : ["practice", "prize"];
        const { blobs } = await st.list({ prefix: "p/" });
        for (const x of blobs) {
          const p = await st.get(x.key, { type: "json" }); if (!p) continue;
          for (const w of which) p[bestField(w)] = null;
          if (which.indexOf("prize") >= 0) { p.plays = 0; p.bestSecsPerQ = null; }
          p.seenAbove = null; await st.setJSON(x.key, p);
        }
        for (const w of which) await st.setJSON(boardKey(w), []);
        if (which.indexOf("prize") >= 0) { try { await getStore("refquiz").setJSON("scores", []); } catch (e) { /* old nickname board */ } }
        return json({ ok: true, reset: true, boards: which, players: blobs.length });
      }
      if (op === "deskcode") {
        // For a player whose email does not arrive: the organizer reads this code to them and they type
        // it in the normal form. Same validity and attempt limit as an emailed code.
        const email = normEmail(body && body.email);
        if (!validEmail(email)) return err(400, "email_required", "Enter a valid email address.");
        const key = "code/" + sha(canonEmail(email)), now = Date.now();
        const prev = await st.get(key, { type: "json" });
        const code = String(randomInt(0, 1000000)).padStart(6, "0");
        await st.setJSON(key, { h: sha(canonEmail(email) + ":" + code), exp: now + CODE_TTL, tries: 0, sent: (prev && prev.sent) || [], desk: now });
        await bump(st, "desk");
        return json({ ok: true, email, code, minutes: CODE_TTL / 60000 });
      }
      if (op === "dq") {
        const id = String((body && body.id) || "").replace(/[^a-f0-9]/g, "");
        const p = id && (await st.get("p/" + id, { type: "json" }));
        if (!p) return err(404, "no_player");
        if (body.on === false) {
          p.dq = null; await st.setJSON("p/" + id, p);
          for (const w of ["prize", "practice"]) { const bb = p[bestField(w)]; if (bb) await putEntry(st, { id, name: p.name, score: bb.score, total: bb.total, ms: bb.ms, at: bb.at }, w); }
        } else {
          p.dq = { at: Date.now(), reason: String(body.reason || "").slice(0, 200) }; await st.setJSON("p/" + id, p);
          for (const w of ["prize", "practice"]) await dropEntry(st, id, w);
        }
        return json({ ok: true, id, removed: !!p.dq });
      }
      const b = await loadBoard(st, "prize"), pb = await loadBoard(st, "practice"), { open, close, phase } = await phaseNow();
      const { blobs } = await st.list({ prefix: "p/" });
      const players = [];
      for (const x of blobs) { const p = await st.get(x.key, { type: "json" }); if (p) players.push(p); }
      const rows = players.map((p) => {
        const rank = b.findIndex((e) => e.id === p.id), prank = pb.findIndex((e) => e.id === p.id);
        return { id: p.id, rank: rank < 0 ? null : rank + 1, practiceRank: prank < 0 ? null : prank + 1, practiceBest: p.pbest || null,
          removed: !!p.dq, removedReason: p.dq ? p.dq.reason : null, name: p.name, email: p.email, canon: p.canon, best: p.best, secsPerQ: p.bestSecsPerQ || null,
          fast: !!(p.bestSecsPerQ && p.bestSecsPerQ < 4), plays: p.plays || 0, notRefereeAt: p.notReferee ? p.notReferee.at : null,
          news: !!(p.news && p.news.on), newsAt: p.news ? p.news.at : null, verifiedAt: p.verifiedAt || null, unsub: !!p.unsub };
      }).sort((a, b2) => ((a.rank || 1e9) - (b2.rank || 1e9)) || ((a.practiceRank || 1e9) - (b2.practiceRank || 1e9)));
      const stats = (await st.get("stats", { type: "json" })) || { days: {} };
      const days = Object.keys(stats.days).sort().slice(-7).reverse().map((d) => Object.assign({ day: d }, stats.days[d]));
      return json({ phase, opensAt: new Date(open).toISOString(), closesAt: new Date(close).toISOString(), emailsOn: process.env.QUIZ_EMAILS_ON === "1", senderReady: !!process.env.RESEND_API_KEY, googleOn: !!process.env.GOOGLE_CLIENT_ID,
        codeMinutes: CODE_TTL / 60000, stats: { days, last: stats.last || null }, players: rows });
    }

    return err(404, "unknown_op");
  } catch (e) {
    return err(500, "server_error", "Something went wrong. Try again.");
  }
};
