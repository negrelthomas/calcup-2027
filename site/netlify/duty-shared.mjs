// CalCup 2027 table duty: storage and texts shared by the sign up function (functions/duty.mjs) and the
// reminder emails (functions/duty-reminders.mjs).
import { DATA } from "./duty-games.mjs";
import { getStore } from "@netlify/blobs";
import { sha } from "./voting-core.mjs";
import { SEATS, sorted, shifts, thanksGames } from "./duty-core.mjs";

export const SITE = "https://calcup-2027.netlify.app";
export const store = () => getStore({ name: "calcup-duty", consistency: "strong" });
export const games = () => sorted(DATA.games);
export const groupOf = () => { const o = {}; (DATA.teams || []).forEach((t) => (o[t.id] = t.group)); return o; };
export function teamName(id) { const t = (DATA.teams || []).find((x) => x.id === id); return t ? t.name : /^tbd-/.test(id || "") ? "TBD " + id.slice(4).toUpperCase() : id || "TBD"; }

// Read, change, write with a version check, so two people tapping the same seat cannot both get it.
export async function update(st, key, fn) {
  for (let i = 0; i < 6; i++) {
    const cur = await st.getWithMetadata(key, { type: "json" });
    const res = fn(cur ? cur.data : null);
    if (res.error) return res;
    const w = await st.setJSON(key, res.value, cur && cur.etag ? { onlyIfMatch: cur.etag } : { onlyIfNew: true });
    if (!w || w.modified !== false) return res;
  }
  return { error: [409, "busy", "Too many changes at once. Try again."] };
}
export const seatsOf = async (st) => (await st.get("seats", { type: "json" })) || {};
export const profile = async (st, email) => (await st.get("person/" + sha(email), { type: "json" })) || { email, name: "", teams: [], trained: false };

export const line = (no, seat) => { const g = games().find((x) => x.no === no); return g.day + " " + g.time + ", game " + no + ", " + teamName(g.teamA) + " v " + teamName(g.teamB) + ": " + SEATS[seat]; };
export function mine(stored, email) {
  const out = [];
  games().forEach((g) => Object.keys(SEATS).forEach((s) => { const v = stored[g.no + "-" + s]; if (v && v.email && v.email === email) out.push(line(g.no, s)); }));
  return out;
}
// Early games (first two of Saturday and Sunday) this person holds: one T-shirt and one drink voucher for each.
export const thanksCount = (stored, email) => thanksGames(games()).filter((no) => Object.keys(SEATS).some((s) => { const v = stored[no + "-" + s]; return v && v.email && v.email === email; })).length;
export const thanksText = (n) => "Thank you for taking " + (n > 1 ? n + " early games" : "an early game") + ": you will receive " + (n > 1 ? n + " free CalCup T-shirts (your size, from what is available) and " + n + " free drink vouchers" : "a free CalCup T-shirt (your size, from what is available) and a free drink voucher") + ".";
// When to come to the table: not 15 minutes early, the next teams warm up and the table area gets crowded.
export const TUTORIAL = "https://youtu.be/CsHMnPkzSvs", TABLE_SHEET = SITE + "/assets/docs/CalCup_2027_At_the_table.pdf", SCORING_GUIDE = SITE + "/assets/docs/CalCup_2027_Live_scoring_how_to.pdf";
export const ARRIVE = "Please come to the scoring table when the game before yours shows 5 minutes left on the game clock, not earlier, so the table area does not get crowded. For the first game of a day, come 10 minutes before the throw off.";
export const PREP = "Before your first game, please watch the 6 minute tutorial and read the two sheets:\nTutorial: " + TUTORIAL + "\nTable duties: " + TABLE_SHEET + "\nLive scoring: " + SCORING_GUIDE;
export const firstOfDay = (no) => { const G = games(), g = G.find((x) => x.no === no); return !!g && G.filter((x) => x.day === g.day)[0].no === no; };
export const RIGHT = "San Francisco CalHeat reserves the right to assign people to table duty, or to move them, based on their game schedule, so that every game is covered.";
export const SIGN = "\n\nCalCup 2027 organizing committee\ncalcup@calheat.com";
export function mailText(name, spots, thanks) {
  return "Hello " + name + ",\n\n" + (spots.length ? "Your table duty at CalCup 2027 (throw off times):\n" + spots.join("\n") : "You have no table duty at CalCup 2027 at the moment.") +
    (thanks ? "\n\n" + thanksText(thanks) : "") + "\n\n" + ARRIVE + "\n\n" + PREP + "\n\n" + RIGHT + "\n\nSee or change your spots, and get ready for the table: " + SITE + "/duty.html" + SIGN;
}

// WhatsApp reminders the organizers send from their own phone: prepared 60 and 15 minutes before the
// first game of each shift. Nothing is sent by the site; the organizer presses send in WhatsApp.
export const WA_STAGES = [60, 15];
const clock = (t) => new Date(t).toLocaleTimeString("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit" });
export function waText(stage, sh) {
  const G = games(), role = (s) => (s === "tk" ? "timekeeper" : "scorekeeper");
  const desc = sh.spots.map((s) => { const g = G.find((x) => x.no === s.no); return "Game " + s.no + " at " + g.time + ", " + teamName(g.teamA) + " v " + teamName(g.teamB) + " (" + role(s.seat) + ")"; });
  const nos = [...new Set(sh.spots.map((s) => s.no))], hi = "Hi " + String(sh.name || "").split(" ")[0] + ", this is the CalCup 2027 team. ";
  const first = firstOfDay(sh.spots[0].no);
  const come = first ? "Please be at the scoring table at " + clock(sh.start - 10 * 60000) + ", 10 minutes before the throw off."
    : "Please come to the scoring table when the game before yours shows 5 minutes left on the game clock, not earlier, so the table area does not get crowded.";
  if (stage === 60) return hi + "A reminder of your table duty today" + (nos.length > 1 ? ", " + nos.length + " games in a row:\n" : ":\n") + desc.join("\n") +
    "\n" + come + "\n\nIf you have not done it yet, the 6 minute tutorial and the two sheets:\nTutorial: " + TUTORIAL + "\nTable duties: " + TABLE_SHEET + "\nLive scoring: " + SCORING_GUIDE +
    "\n\nIf something comes up, reply here right away so the game stays covered.";
  return hi + "Your table duty starts soon: " + desc[0] + (nos.length > 1 ? ", then " + (nos.length - 1) + " more game" + (nos.length > 2 ? "s" : "") + " in a row" : "") + ". " +
    (first ? "Please come to the scoring table now." : "Please come to the scoring table when the game on court shows 5 minutes left on the game clock.");
}
// [{ id, stage, due, start, name, phone, games, text }] for every shift with a WhatsApp number, soonest first.
// `id` changes when the shift starts with another game, so a moved shift gets a new reminder.
export function waReminders(list, eff) {
  const out = [];
  shifts(list, eff).forEach((sh) => {
    if (!sh.phone || !sh.start) return;
    WA_STAGES.forEach((m) => out.push({ id: m + "|" + sh.key + "|" + sh.spots[0].no, stage: m, due: sh.start - m * 60000, start: sh.start, name: sh.name, phone: sh.phone,
      games: [...new Set(sh.spots.map((s) => s.no))], text: waText(m, sh) }));
  });
  return out.sort((a, b) => a.due - b.due || a.name.localeCompare(b.name));
}

// Accepted rosters of the coaches' roster page, by team. Never a reason to stop the page: without them only the team a person ticked counts.
export async function rostersOf() {
  try {
    const rs = getStore({ name: "calcup-rosters", consistency: "strong" }), ids = Object.keys(groupOf());
    const all = await Promise.all(ids.map((id) => rs.get("team/" + id, { type: "json" })));
    return Object.fromEntries(ids.map((id, i) => [id, all[i] && all[i].live]).filter((x) => x[1]));
  } catch (e) { console.warn("duty rosters", e && e.message); return {}; }
}
