// CalCup live scoring API (Netlify Function + Netlify Blobs).
//
// Routes (all on /.netlify/functions/live?op=...):
//   GET  op=game&no=N          public   meta and full event log of one game
//   GET  op=all                public   score, phase and clock of every game that has a log
//   POST op=login  {pin,name}           returns a session token for the scorer app (5 days)
//   POST op=setup  Bearer      {no, meta, dev, takeover}  opens a game on this device
//   POST op=push   Bearer      {no, dev, clientNow, events[]}  appends events (safe to resend)
//   POST op=reset  Bearer admin {no}    deletes the log of one game (any scorer for practice slots P1 to P3)
//   Game sheet (Dec 23, 2026): "sign" and "note" entries carry the signatures and remarks of the game sheet.
//   Entries other than these are refused for the table crew once 5 minutes have passed since Full time
//   (returned in "rejected"); organizers can still correct.
//   GET  op=finals  x-sync-token        games at full time and the scores already written to the workbook
//   POST op=written x-sync-token {written:{no:{a,b}}}  scores the GitHub Action wrote to Games Schedule
//
// Live scores to the site (Dec 23, 2026): when a game reaches Full time, or its score changes after
// Full time, this function asks GitHub to run the deploy workflow at once (repository_dispatch
// "game-final"). The workflow reads op=finals, writes the score into Games Schedule, reads back the
// standings and publishes data.js and the score card. A failed or missing dispatch only delays the
// update to the next scheduled run, which reads the same finals. Pushes are never blocked by it.
//
// One device scores a game at a time. Another device can take over with takeover=true,
// for example when the phone runs out of battery. Events are never edited: a correction is a
// "void" event that cancels an earlier one, so every change stays visible in the log.
//
// Public reads are cached at the Netlify CDN for a few seconds, so hundreds of viewers polling
// the match center cost about one function call per game every few seconds.
//
// Environment (Netlify > Site configuration > Environment variables):
//   SCORER_PIN        code given to the table crews to open the scorer app (at least 6 characters).
//                     One code for every game. Changing it signs every scorer out; their unsent entries
//                     stay on their phones and go out after they sign in with the new code.
//   VOTE_ADMIN_TOKEN  also opens the scorer app, with reset rights
//   VOTE_SYNC_TOKEN   shared with the GitHub Action, protects op=finals and op=written
//   LIVE_OPEN         when real games open for scoring: a date, or "now". Default: REAL_OPEN in live-core.js
//                     (Friday Jan 29, 2027, noon Pacific). Before it only practice games P1 to P3 work.
//   LIVE_TEST_GAME    one game number an organizer may score before the opening, for a test. Empty otherwise.
//   GITHUB_DISPATCH_TOKEN  fine grained GitHub token, repository calcup-2027 only, Contents read and
//                     write. Without it nothing is dispatched and the scheduled run picks finals up.
import { getStore } from "@netlify/blobs";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import core from "../../assets/live-core.js";

const SESSION_TTL = 5 * 24 * 3600 * 1000;
const LOCK_IDLE = 3 * 60 * 1000; // a device that sent nothing for 3 minutes no longer holds the game
const MAX_EVENTS = 1500;
const GAME_RE = /^(?:[0-9]{1,3}|P[0-9])$/;

const store = () => getStore({ name: "calcup-live", consistency: "strong" });
const sha = (s) => createHash("sha256").update(String(s)).digest("hex");
function safeEq(a, b) {
  const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || ""));
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}
function json(data, status = 200, cdn = 0) {
  const h = { "Content-Type": "application/json", "Cache-Control": "no-store" };
  if (cdn) { h["Cache-Control"] = "public, max-age=0, must-revalidate"; h["Netlify-CDN-Cache-Control"] = `public, s-maxage=${cdn}, stale-while-revalidate=${cdn * 3}`; }
  return new Response(JSON.stringify(data), { status, headers: h });
}
const err = (status, code, message) => json({ error: code, message }, status);
const str = (s, n) => String(s == null ? "" : s).replace(/[<>]/g, "").trim().slice(0, n);

async function session(req, st) {
  const h = req.headers.get("authorization") || "";
  const tok = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  if (!tok) return null;
  const s = await st.get("sess/" + sha(tok), { type: "json" });
  if (!s || s.exp < Date.now()) return null;
  // a session only lives as long as the code it was opened with: changing SCORER_PIN in Netlify
  // signs every scorer out at once (same for VOTE_ADMIN_TOKEN and organizer sessions)
  const code = s.role === "admin" ? process.env.VOTE_ADMIN_TOKEN : process.env.SCORER_PIN;
  return code && s.code === sha(code) ? s : null;
}

// Read, change, write with a version check, retried if another write landed in between.
async function update(st, key, fn) {
  for (let i = 0; i < 5; i++) {
    const cur = await st.getWithMetadata(key, { type: "json" });
    const res = fn(cur ? cur.data : null);
    if (res.error) return res;
    const opt = cur && cur.etag ? { onlyIfMatch: cur.etag } : { onlyIfNew: true };
    const w = await st.setJSON(key, res.value, opt);
    if (!w || w.modified !== false) return res;
  }
  return { error: [409, "busy", "Too many changes at once, try again."] };
}

async function saveSummary(st, no, game) {
  const line = { ...core.summary(game.meta, game.events, Date.now()), teamA: game.meta.teamA, teamB: game.meta.teamB, practice: !!game.meta.practice, at: Date.now() };
  if (line.phase === "end") line.sg = sha(JSON.stringify(core.leaders(game.meta, game.events))).slice(0, 12); // scorers and goalkeepers
  let prev = null;
  await update(st, "summary", (cur) => { prev = (cur && cur[no]) || null; return { value: { ...(cur || {}), [no]: line } }; });
  return { prev, line };
}

// Signatures and remarks stay possible after the correction window, and so does removing one of them.
function closedOk(e, byId) {
  if (e.type === "sign" || e.type === "note") return true;
  if (e.type === "void") { const r = byId[e.ref]; return !!r && (r.type === "sign" || r.type === "note"); }
  return false;
}

// A game that just reached Full time, or whose score, scorers or goalkeeper figures changed after Full time.
export function turnedFinal(prev, line) {
  if (!line || line.practice || line.phase !== "end") return false;
  return !prev || prev.phase !== "end" || prev.a !== line.a || prev.b !== line.b || prev.sg !== line.sg;
}

// Real games take no entry before the opening time, not even from an organizer. Practice games always do.
export function realOpenAt() {
  const v = String(process.env.LIVE_OPEN || "").trim();
  if (/^now$/i.test(v)) return 0;
  const t = Date.parse(v);
  return isFinite(t) ? t : Date.parse(core.REAL_OPEN);
}

// Test of the final score path before the tournament: LIVE_TEST_GAME (one game number) opens that game
// for an organizer session only. Empty or absent the rest of the time.
export function testOpen(no, me) {
  const t = String(process.env.LIVE_TEST_GAME || "").trim();
  return !!t && t === no && !!me && me.role === "admin";
}

const REPO = process.env.GITHUB_REPO || "negrelthomas/calcup-2027";
async function notifyFinal(no, line) {
  const tok = process.env.GITHUB_DISPATCH_TOKEN;
  if (!tok) { console.log(`live: game ${no} at full time ${line.a}-${line.b}, no GITHUB_DISPATCH_TOKEN, the scheduled run picks it up`); return false; }
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/dispatches`, {
      method: "POST", signal: AbortSignal.timeout(4000),
      headers: { Authorization: "Bearer " + tok, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "calcup-live", "Content-Type": "application/json" },
      body: JSON.stringify({ event_type: "game-final", client_payload: { no, a: line.a, b: line.b } })
    });
    if (!r.ok) { console.warn(`live: dispatch for game ${no} refused ${r.status} ${(await r.text()).slice(0, 200)}`); return false; }
    console.log(`live: dispatch sent for game ${no} ${line.a}-${line.b}`);
    return true;
  } catch (e) { console.warn(`live: dispatch for game ${no} failed: ${e && e.message}`); return false; }
}

function cleanMeta(m, no) {
  m = m || {};
  const half = Number(m.halfLen);
  return {
    no, teamA: str(m.teamA, 40), teamB: str(m.teamB, 40), nameA: str(m.nameA, 60), nameB: str(m.nameB, 60),
    division: m.division === "W" ? "W" : "M", label: str(m.label, 60), halfLen: half >= 10 && half <= 30 ? Math.round(half) : 25,
    practice: /^P/.test(no)
  };
}

export default async (req) => {
  const url = new URL(req.url);
  const op = url.searchParams.get("op") || "";
  const st = store();
  let body = null;
  if (req.method === "POST") body = await req.json().catch(() => null);

  try {
    if (op === "game" && req.method === "GET") {
      const no = url.searchParams.get("no") || "";
      if (!GAME_RE.test(no)) return err(400, "bad_game");
      const g = await st.get("game/" + no, { type: "json" });
      if (!g) return json({ no, exists: false, serverNow: Date.now() }, 200, 3);
      // Signatures on the game sheet are shown to signed in table crews and organizers only; the public
      // match center gets the entries without the signature images.
      const me = req.headers.get("authorization") ? await session(req, st) : null;
      const events = me ? g.events : g.events.map((e) => (e.type === "sign" ? { ...e, sig: "" } : e));
      return json({ no, exists: true, meta: g.meta, events, seq: g.seq, serverNow: Date.now(), scorer: g.owner ? g.owner.name : "" }, 200, me ? 0 : 3);
    }

    if (op === "all" && req.method === "GET") {
      const s = (await st.get("summary", { type: "json" })) || {};
      return json({ games: s, serverNow: Date.now(), realOpenAt: realOpenAt() }, 200, 5);
    }

    if (op === "login" && req.method === "POST") {
      const pin = str(body && body.pin, 80), name = str(body && body.name, 40);
      if (!name) return err(400, "name_required", "Enter your name.");
      // wrong codes are counted per connection, so someone guessing cannot lock the table crews out
      const ip = req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for") || "unknown";
      const hour = "fail/" + new Date().toISOString().slice(0, 13) + "/" + sha(ip).slice(0, 16);
      const fails = (await st.get(hour, { type: "json" })) || { n: 0 };
      if (fails.n >= 10) return err(429, "locked", "Too many wrong codes from this connection. Try again in an hour.");
      let role = null;
      if (process.env.VOTE_ADMIN_TOKEN && safeEq(pin, process.env.VOTE_ADMIN_TOKEN)) role = "admin";
      else if (process.env.SCORER_PIN && process.env.SCORER_PIN.length >= 6 && safeEq(pin, process.env.SCORER_PIN)) role = "scorer";
      if (!role) { await st.setJSON(hour, { n: fails.n + 1 }); return err(401, "bad_pin", "This code is not valid."); }
      const tok = randomBytes(24).toString("hex");
      await st.setJSON("sess/" + sha(tok), { role, name, code: sha(pin), exp: Date.now() + SESSION_TTL });
      return json({ token: tok, role, name });
    }

    // The GitHub Action that writes app scores into the workbook
    if (op === "finals" || op === "written") {
      const k = process.env.VOTE_SYNC_TOKEN;
      if (!k || !safeEq(req.headers.get("x-sync-token") || "", k)) return err(401, "unauthorized");
      if (op === "finals" && req.method === "GET") {
        const s = (await st.get("summary", { type: "json" })) || {};
        const games = {};
        for (const [no, x] of Object.entries(s)) if (x && !x.practice && x.phase === "end") games[no] = { a: x.a, b: x.b, phase: x.phase, teamA: x.teamA, teamB: x.teamB, at: x.at };
        // goals per player and saves per goalkeeper, only for games at Full time
        await Promise.all(Object.keys(games).map(async (no) => {
          const g = await st.get("game/" + no, { type: "json" });
          if (g) games[no].stats = core.leaders(g.meta, g.events);
        }));
        const written = (await st.get("written", { type: "json" })) || {};
        const cleared = (await st.get("cleared", { type: "json" })) || {};
        return json({ games, written, cleared, serverNow: Date.now() });
      }
      if (op === "written" && req.method === "POST") {
        const add = {};
        for (const [no, v] of Object.entries((body && body.written) || {})) {
          if (!/^[0-9]{1,3}$/.test(no) || !v || !Number.isInteger(v.a) || !Number.isInteger(v.b)) continue;
          add[no] = { a: v.a, b: v.b, at: Date.now() };
        }
        await update(st, "written", (cur) => ({ value: { ...(cur || {}), ...add } }));
        const gone = Object.keys((body && body.cleared) || {}).filter((n) => GAME_RE.test(n));
        if (gone.length) {
          await update(st, "written", (cur) => { const v = { ...(cur || {}) }; gone.forEach((n) => { delete v[n]; }); return { value: v }; });
          await update(st, "cleared", (cur) => { const v = { ...(cur || {}) }; gone.forEach((n) => { delete v[n]; }); return { value: v }; });
        }
        return json({ ok: true, written: Object.keys(add), cleared: gone });
      }
      return err(405, "method");
    }

    // everything below needs a scorer session
    const me = await session(req, st);
    if (!me) return err(401, "signin", "Sign in again.");
    const no = String((body && body.no) || "");
    if (!GAME_RE.test(no)) return err(400, "bad_game");
    if ((op === "setup" || op === "push") && !/^P/.test(no) && Date.now() < realOpenAt() && !testOpen(no, me)) return err(403, "not_open", "Real games are closed until the tournament. Use a practice game.");
    const dev = str(body && body.dev, 40);
    const key = "game/" + no;

    if (op === "setup" && req.method === "POST") {
      if (!dev) return err(400, "bad_device");
      const res = await update(st, key, (g) => {
        const now = Date.now();
        if (!g) return { value: { meta: cleanMeta(body.meta, no), events: [], seq: 0, owner: { dev, name: me.name, at: now }, created: now } };
        const held = g.owner && g.owner.dev !== dev && now - g.owner.at < LOCK_IDLE;
        if (held && !body.takeover) return { error: [409, "held", `${g.owner.name} is scoring this game on another device.`] };
        const next = { ...g, owner: { dev, name: me.name, at: now } };
        if (!g.events.length && body.meta) next.meta = cleanMeta(body.meta, no); // settings can change until the first event
        return { value: next };
      });
      if (res.error) return err(...res.error);
      return json({ ok: true, meta: res.value.meta, events: res.value.events, seq: res.value.seq, serverNow: Date.now() });
    }

    if (op === "push" && req.method === "POST") {
      const incoming = Array.isArray(body.events) ? body.events.slice(0, 200) : [];
      const offset = Date.now() - (Number(body.clientNow) || Date.now());
      const res = await update(st, key, (g) => {
        if (!g) return { error: [404, "no_game", "Open the game first."] };
        if (g.owner && g.owner.dev !== dev) return { error: [409, "taken", `${g.owner.name} took over this game on another device.`] };
        const seen = new Set(g.events.map((e) => e.id));
        const events = g.events.slice(); let seq = g.seq || 0; const accepted = [], rejected = [];
        const byId = {}; g.events.forEach((e) => { byId[e.id] = e; });
        for (const raw of incoming) {
          const e = core.clean(raw);
          if (!e) continue;
          if (seen.has(e.id)) { accepted.push(e.id); continue; }
          if (events.length >= MAX_EVENTS) break;
          e.w = (e.w || Date.now() - offset) + offset;
          // Corrections close 5 minutes after Full time for the table crew (organizers can still correct).
          // Judged on when the entry was made, so entries queued offline during the game still go in.
          if (me.role !== "admin" && !closedOk(e, byId)) {
            const end = core.endEvent(events);
            if (end && e.w > end.w + core.CORRECTION_MS + 30000) { rejected.push(e.id); continue; }
          }
          e.seq = ++seq; e.by = me.name;
          events.push(e); seen.add(e.id); accepted.push(e.id); byId[e.id] = e;
        }
        return { value: { ...g, events, seq, owner: { dev, name: me.name, at: Date.now() }, updated: Date.now() }, accepted, rejected };
      });
      if (res.error) return err(...res.error);
      const sm = await saveSummary(st, no, res.value);
      if (turnedFinal(sm.prev, sm.line)) await notifyFinal(no, sm.line);
      return json({ ok: true, accepted: res.accepted, rejected: res.rejected, seq: res.value.seq, serverNow: Date.now() });
    }

    if (op === "reset" && req.method === "POST") {
      // Practice slots P1 to P3: any signed in scorer can start one over (Wei, Dec 24). Real games: organizers only.
      if (me.role !== "admin" && !/^P[1-3]$/.test(no)) return err(403, "admin_only", "Only an organizer can reset a game.");
      const line = ((await st.get("summary", { type: "json" })) || {})[no];
      await st.delete(key);
      await update(st, "summary", (cur) => { const v = { ...(cur || {}) }; delete v[no]; return { value: v }; });
      // A score this app already wrote to the master file is taken out by the workflow, which runs at once.
      const wrote = ((await st.get("written", { type: "json" })) || {})[no];
      if (wrote) { await update(st, "cleared", (cur) => ({ value: { ...(cur || {}), [no]: { a: wrote.a, b: wrote.b } } })); await notifyFinal(no, wrote); }
      // Not in the master file (its write was refused or has not run yet): the site can still show the score, so run the workflow too.
      else if (line && line.phase === "end" && !/^P/.test(no)) await notifyFinal(no, line);
      return json({ ok: true, workbook: !!wrote });
    }

    return err(404, "unknown_op");
  } catch (e) {
    return err(500, "server", String(e && e.message || e));
  }
};
