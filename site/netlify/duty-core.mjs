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
// Thank you for the early games (Thomas, Dec 28, 2026): the first two games of Saturday and of Sunday give each
// volunteer one CalCup T-shirt and one drink voucher per game. Follows the schedule, not fixed game numbers.
export const THANKS = { days: ["Sat", "Sun"], games: 2 };
export function thanksGames(games) {
  return THANKS.days.flatMap((d) => sorted(games).filter((g) => g.day === d).slice(0, THANKS.games).map((g) => g.no));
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

// What a game means for someone who plays or coaches with `teams`. The most serious one is returned:
//   plays       their team is on court                                    blocked
//   next        their team plays the next game that day                   blocked
//   maybe       playoff game whose teams depend on the results, and their team could be in it   flagged
//   nextmaybe   the same for the next game that day                       flagged
//   before      their team plays the game just before, that day           flagged
//   beforemaybe the same when that depends on the results                 flagged
export const BLOCKED = { plays: "Your team plays this game.", next: "Your team plays the next game." };
export function conflict(games, no, teams, groupOf) {
  const list = sorted(games), i = list.findIndex((g) => g.no === Number(no)); if (i < 0) return "";
  const has = (g) => !!g && (teams.indexOf(g.teamA) >= 0 || teams.indexOf(g.teamB) >= 0);
  const could = (g) => !!g && [g.teamA, g.teamB].some((x) => { const m = /^tbd-([a-z])\d/i.exec(x || ""); return m && teams.some((t) => (groupOf[t] || "").toLowerCase() === m[1].toLowerCase()); });
  const g = list[i], day = (x) => (x && x.day === g.day ? x : null), nx = day(list[i + 1]), pv = day(list[i - 1]);
  if (has(g)) return "plays";
  if (has(nx)) return "next";
  if (could(g)) return "maybe";
  if (could(nx)) return "nextmaybe";
  if (has(pv)) return "before";
  return could(pv) ? "beforemaybe" : "";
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

// Mobile number in international form (+14155550100), "" when it does not look like one. Ten digits are read as US.
export function normPhone(v) {
  const t = String(v == null ? "" : v).trim(), d = t.replace(/\D/g, "");
  if (/[^\d\s().+\-]/.test(t)) return "";
  if (/^\+/.test(t)) return /^1/.test(d) ? (d.length === 11 ? "+" + d : "") : d.length >= 8 && d.length <= 15 ? "+" + d : "";
  if (d.length === 10) return "+1" + d;
  return d.length === 11 && d[0] === "1" ? "+" + d : "";
}

// Club list (Volunteer Master List of the workbook). Same person: same email, or same first and last word of
// the name without accents, capitals or anything in brackets.
export function nameKey(n) {
  const w = String(n || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z\s-]/g, "").trim().split(/\s+/).filter(Boolean);
  return w.length > 1 ? w[0] + " " + w[w.length - 1] : w[0] || "";
}
export const samePerson = (a, b) => !!((a.email && a.email === b.email) || (nameKey(a.name) && nameKey(a.name) === nameKey(b.name)));

// Teams whose submitted roster names this person (player, or official by name or email). `rosters` = { teamId: roster }.
export function rosterTeams(rosters, p) {
  const key = nameKey(p.name), on = (x) => { const k = nameKey((x.first || "") + " " + (x.last || "") + (x.name ? " " + x.name : "")); return (!!key && key.includes(" ") && k === key) || !!(p.email && x.email && String(x.email).trim().toLowerCase() === p.email); };
  return Object.keys(rosters || {}).filter((id) => { const r = rosters[id] || {}; return [...(r.players || []), ...(r.officials || [])].some((x) => x && on(x)); });
}
// Teams that count for the game schedule: the ones the person gave and the ones their name is on.
export const allTeams = (rosters, p) => [...new Set([...(p.teams || []), ...rosterTeams(rosters, p)])];

// Shifts: one person's spots in a row on the same day (the next game in the schedule, or both seats of one
// game) form one shift, so a WhatsApp reminder goes only before the first game of each shift. `eff` maps
// "no-seat" to { name, email, phone, lead }. Wei is one person for all her seats.
export function shifts(games, eff) {
  const list = sorted(games), idx = {}, people = {}, out = [];
  list.forEach((g, i) => (idx[g.no] = i));
  list.forEach((g) => Object.keys(SEATS).forEach((seat) => {
    const v = (eff || {})[g.no + "-" + seat]; if (!v || !v.name) return;
    const key = v.lead ? "lead" : v.email || nameKey(v.name); if (!key) return;
    const p = (people[key] = people[key] || { key, name: v.name, phone: "", lead: !!v.lead, spots: [] });
    if (!p.phone && v.phone) p.phone = v.phone;
    p.spots.push({ no: g.no, seat, i: idx[g.no], day: g.day, at: throwOff(g) });
  }));
  Object.values(people).forEach((p) => {
    let cur = null;
    p.spots.sort((a, b) => a.i - b.i || (a.seat === "tk" ? -1 : 1)).forEach((x) => {
      if (cur && cur.last.day === x.day && x.i - cur.last.i <= 1) { cur.spots.push(x); cur.last = x; return; }
      cur = { key: p.key, name: p.name, phone: p.phone, lead: p.lead, start: x.at, spots: [x], last: x }; out.push(cur);
    });
  });
  return out.map(({ last, ...sh }) => ({ ...sh, spots: sh.spots.map((x) => ({ no: x.no, seat: x.seat })) })).sort((a, b) => (a.start || 0) - (b.start || 0));
}
