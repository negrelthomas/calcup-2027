// CalCup 2027 table duty: who sits at the scoring table for each game. Pure rules, no storage.
//
// Two seats per game: "tk" timekeeper (clock, time outs, suspensions) and "sk" scorekeeper, who also
// enters the game in the live scoring app.
//
// Wei Wang (USATH certified) holds the scorekeeper seat: every day starts with three games, then one
// game off, and so on. Both finals are always hers: if a schedule change put her break on a final,
// that day is counted back from the finals instead, with the break just before them.
export const SEATS = { tk: "Timekeeper", sk: "Scorekeeper and live scoring" };
export const LEAD = { name: "Wei Wang", seat: "sk", on: 3, off: 1 };
export const CLUB_TEAMS = { "ch-orange": "Calheat", "ch-blue": "Calheat U21", "ch-w": "Calheat W" };
const DATE = { Thu: "2027-01-28", Fri: "2027-01-29", Sat: "2027-01-30", Sun: "2027-01-31" };

export function throwOff(g) {
  const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(String(g.time || "").trim());
  if (!m || !DATE[g.day]) return null;
  const h = (Number(m[1]) % 12) + (/PM/i.test(m[3]) ? 12 : 0);
  return Date.parse(DATE[g.day] + "T" + String(h).padStart(2, "0") + ":" + m[2] + ":00-08:00");
}
export const sorted = (games) => (games || []).slice().sort((a, b) => a.no - b.no);

// The two games of the playoff day that decide first place (both teams ranked 1st or the women's 1 v 2).
export function finals(games) {
  const sun = sorted(games).filter((g) => g.group === "P");
  return sun.slice(-2).map((g) => g.no);
}
export function leadGames(games) {
  const byDay = {}; sorted(games).forEach((g) => (byDay[g.day] = byDay[g.day] || []).push(g.no));
  const fin = finals(games), cycle = LEAD.on + LEAD.off, out = [];
  Object.keys(byDay).forEach((d) => {
    const nos = byDay[d];
    const forward = nos.filter((_, i) => i % cycle < LEAD.on);
    const here = fin.filter((n) => nos.indexOf(n) >= 0);
    if (here.every((n) => forward.indexOf(n) >= 0)) { out.push(...forward); return; }
    const before = nos.length - here.length; // games before the finals, counted back from them
    nos.forEach((n, i) => { if (i >= before || (before - 1 - i) % cycle >= LEAD.off) out.push(n); });
  });
  return out.sort((a, b) => a - b);
}

// What a game means for someone who plays or coaches with `teams`:
//   plays     their team is on court: they cannot take the seat
//   next      their team plays the next game that day
//   maybe     playoff game whose teams depend on the results, and their team could be in it
export function conflict(games, no, teams, groupOf) {
  const list = sorted(games), i = list.findIndex((g) => g.no === Number(no)); if (i < 0) return "";
  const has = (g) => teams.indexOf(g.teamA) >= 0 || teams.indexOf(g.teamB) >= 0;
  const could = (g) => [g.teamA, g.teamB].some((x) => { const m = /^tbd-([a-z])\d/i.exec(x || ""); return m && teams.some((t) => (groupOf[t] || "").toLowerCase() === m[1].toLowerCase()); });
  const g = list[i], nx = list[i + 1];
  if (has(g)) return "plays";
  if (could(g)) return "maybe";
  if (nx && nx.day === g.day && has(nx)) return "next";
  return "";
}

// Stored seats over the default pattern. A stored { open: true } means the organizers opened a seat
// that the pattern gives to Wei.
export function effective(games, stored) {
  const lead = new Set(leadGames(games)), out = {};
  sorted(games).forEach((g) => Object.keys(SEATS).forEach((s) => {
    const k = g.no + "-" + s, v = (stored || {})[k];
    out[k] = v ? (v.open ? null : v) : (s === LEAD.seat && lead.has(g.no) ? { name: LEAD.name, lead: true, teams: [], trained: true } : null);
  }));
  return out;
}
