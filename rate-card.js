// "Rate your freelancer/client" on the dashboard: completed jobs the viewer hasn't rated yet,
// each with a popup to give 1–5 stars (and, for clients, a short review). Uses action=rate.
const mongoose = require("mongoose");

async function pending(user) {
  const Job = mongoose.model("Job");
  const client = user.role === "client";
  const side = client ? "owner" : "worker", field = client ? "rating" : "clientRating";
  // Single projects and bookings once completed or dropped, and multi-milestone projects once,
  // after every milestone is finished or the project was dropped. Milestones aren't rated alone.
  const [singles, heads] = await Promise.all([
    Job.find({ [side]: user.id, parent: null, state: { $in: ["Completed", "Dropped"] }, [field]: null, worker: { $exists: true } })
      .select("title owner worker budget currency state updatedAt").sort({ updatedAt: -1 }).limit(20).lean(),
    Job.find({ [side]: user.id, parent: null, state: "Assigned", [field]: null, worker: { $exists: true } })
      .select("title owner worker budget currency milestones drop updatedAt").sort({ updatedAt: -1 }).limit(60).lean()]);
  const parts = heads.length ? await Job.find({ parent: { $in: heads.map(h => String(h._id)) } }).select("parent state budget updatedAt").lean() : [];
  const ready = heads.flatMap(head => {
    const own = parts.filter(p => p.parent === String(head._id));
    if (!own.length || !own.every(p => ["Completed", "Resolved", "Dropped"].includes(p.state))) return [];
    const done = own.filter(p => p.state !== "Dropped").length;
    return [{ ...head, state: head.drop?.agreedAt ? "Dropped" : "Completed",
      budget: own.reduce((sum, p) => sum + (p.budget || 0), 0),
      updatedAt: new Date(Math.max(...own.map(p => +new Date(p.updatedAt)), +new Date(head.drop?.agreedAt || 0))),
      label: head.title + (head.drop?.agreedAt ? ` · dropped after ${done} of ${own.length} milestones` : ` · ${own.length} milestones`) }];
  });
  return [...singles, ...ready].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 20);
}

function card(rows, { esc, csrf, client, names, money, tab = "" }) {
  if (!rows.length) return "";
  const role = client ? "freelancer" : "client";
  const hidden = (name, value) => `<input type="hidden" name="${name}" value="${esc(String(value))}">`;
  return `<article class="vg-card vg-rate-card"${tab ? ` data-feed-only="${tab}"` : ""}><div class="vg-rowline vg-between"><h2>Rate your ${role}${rows.length > 1 ? "s" : ""}</h2>
      <span class="vg-pill gold">${rows.length >= 20 ? "20+" : rows.length} to rate</span></div>
    <p class="vg-hint">Your rating appears on their public profile. You rate each project once, when it's completed or dropped.</p>
    ${rows.slice(0, 3).map(job => {
      const id = "dash-rate-" + job._id;
      const who = names.get(client ? job.worker : job.owner)?.name || (client ? "Private freelancer" : "Private client");
      return `<div class="vg-line"><div><b title="${esc(job.label || job.title)}">${esc(job.label || job.title)}</b>
          <small>${esc(who)} · ${money(job.budget, job.currency)} · ${job.state === "Dropped" ? "dropped" : "completed"} ${new Date(job.updatedAt).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium" })}</small></div>
        <button type="button" class="vg-btn small" data-dialog="${id}">Rate ${role}</button></div>
      <dialog class="vg-modal vg-card-form" id="${id}" aria-labelledby="${id}-title">
        <div class="vg-form-head"><div><small>Rate the ${role}</small><h2 id="${id}-title">${esc(who)}</h2><p>${esc(job.label || job.title)}</p></div>
          <button type="button" class="vg-x" data-dismiss aria-label="Close">×</button></div>
        <form class="vg-form" method="post" action="/dashboard/jobs">${hidden("csrf", csrf)}${hidden("action", "rate")}${hidden("job", job._id)}${hidden("from", "dashboard")}${hidden("block", 0)}
          <fieldset class="vg-stars"><legend>Your rating</legend>${[1, 2, 3, 4, 5].map(n =>
            `<label><input type="radio" name="rating" value="${n}" required aria-label="${n} out of 5"><span>${n} ★</span></label>`).join("")}</fieldset>
          ${client ? '<label>Short review for the freelancer’s profile (optional)<textarea name="review" maxlength="300" rows="3" placeholder="What went well?"></textarea></label>' : ""}
          <p class="vg-hint">You can submit once. Your rating can't be changed afterward.</p>
          <div class="vg-form-actions"><button type="button" class="vg-btn light" data-dismiss>Cancel</button><button class="vg-btn">Submit rating</button></div>
        </form></dialog>`;
    }).join("")}
    ${rows.length > 3 ? `<a class="vg-link" href="/dashboard/${client ? "postings" : "projects"}?status=completed">See all ${rows.length >= 20 ? "20+" : rows.length} to rate →</a>` : ""}
  </article>`;
}

module.exports = { pending, card };
