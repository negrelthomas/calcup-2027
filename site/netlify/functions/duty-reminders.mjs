// CalCup 2027 table duty reminders by email. Scheduled every 10 minutes; does nothing unless
// DUTY_EMAILS_ON=1 is set in Netlify, so no reminder leaves before Thomas switches it on.
//
// Stages, from the published schedule:
//   week   7 days before the person's first spot: all their spots
//   day    24 hours before their first spot of each day: that day's spots (sent again if they change)
//   soon   2 hours before each throw off
// A stage is skipped when the person took the spot themselves after that moment: the confirmation email
// already told them. A stage missed by its whole window is not sent late. Wei Wang's default seats have
// no email: set DUTY_LEAD_EMAIL to include her.
import { sendEmail } from "../voting-core.mjs";
import { SEATS, effective, throwOff } from "../duty-core.mjs";
import { SITE, SIGN, RIGHT, ARRIVE, PREP, TUTORIAL, store, games, seatsOf, update, line } from "../duty-shared.mjs";

export const config = { schedule: "*/10 * * * *" };
const H = 3600 * 1000, DAY = 24 * H;

export function message(stage, name, spots) {
  const list = spots.map((s) => line(s.no, s.seat)).join("\n"), one = spots.length === 1;
  const head = stage === "week" ? "CalCup 2027 is one week away. Your table duty (throw off times):"
    : stage === "day" ? "A reminder of your table duty tomorrow (throw off times):"
    : "Your table duty starts in less than 2 hours (throw off time):";
  return {
    subject: stage === "week" ? "CalCup 2027: your table duty next week" : stage === "day" ? "CalCup 2027: your table duty tomorrow" : "CalCup 2027: your table duty, game " + spots[0].no,
    text: "Hello " + name + ",\n\n" + head + "\n" + list + "\n\n" + ARRIVE + "\n\n" +
      (stage === "week" ? "If you cannot make it, release " + (one ? "the spot" : "a spot") + " on the page below as soon as possible, so that someone else can take it. Spots can be released until Wednesday, January 27, 6:00 PM.\n\n" + PREP + "\n\nYour spots: " + SITE + "/duty.html\n\n" + RIGHT
        : (stage === "day" ? PREP : "The 6 minute tutorial, if you want a last look: " + TUTORIAL) + "\n\n" + "If something comes up, write to calcup@calheat.com at once so that the game stays covered.\n\n" + SITE + "/duty.html") + SIGN
  };
}

// Everything due at `now`: [{ key, stage, email, name, spots, skip }]
export function due(list, stored, now, leadEmail) {
  const eff = effective(list, stored), people = {}, out = [];
  list.forEach((g) => Object.keys(SEATS).forEach((seat) => {
    const v = eff[g.no + "-" + seat], at = throwOff(g); if (!v || !at) return;
    const email = v.lead ? leadEmail : v.email; if (!email) return;
    (people[email] = people[email] || { name: v.name, spots: [] }).spots.push({ no: g.no, seat, day: g.day, at, self: v.by === "self" ? Date.parse(v.at) : 0 });
  }));
  Object.entries(people).forEach(([email, p]) => {
    const spots = p.spots.sort((a, b) => a.at - b.at), add = (stage, id, s, from, to) => { if (now >= from && now < to) out.push({ key: stage + "|" + email + (id ? "|" + id : ""), stage, email, name: p.name, spots: s, skip: s.every((x) => x.self >= from) }); };
    add("week", "", spots, spots[0].at - 7 * DAY, spots[0].at - DAY);
    [...new Set(spots.map((x) => x.day))].forEach((d) => { const s = spots.filter((x) => x.day === d); add("day", d + " " + s.map((x) => x.no + x.seat).join(","), s, s[0].at - DAY, s[0].at - 2 * H); });
    spots.forEach((x) => add("soon", x.no + "-" + x.seat, [x], x.at - 2 * H, x.at));
  });
  return out;
}

export async function run(st, now = Date.now(), send = sendEmail) {
  if (process.env.DUTY_EMAILS_ON !== "1") return { skipped: "DUTY_EMAILS_ON is not 1" };
  const sent = (await st.get("reminded", { type: "json" })) || {}, log = [];
  for (const d of due(games(), await seatsOf(st), now, String(process.env.DUTY_LEAD_EMAIL || "").trim().toLowerCase())) {
    if (sent[d.key]) continue;
    if (!d.skip) {
      const m = message(d.stage, d.name, d.spots), r = await send(d.email, m.subject, m.text).catch(() => ({ ok: false, reason: "network" }));
      log.push(d.stage + " " + (r.ok ? "sent" : "failed " + r.reason));
      if (!r.ok) continue; // tried again on the next run
    }
    await update(st, "reminded", (cur) => ({ value: { ...(cur || {}), [d.key]: d.skip ? "skipped" : new Date(now).toISOString() } }));
  }
  return { sent: log };
}
export default async () => { const r = await run(store()); console.log("duty reminders", JSON.stringify(r)); return new Response(null, { status: 204 }); };
