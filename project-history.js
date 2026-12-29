// My Projects: a View history popup for each project, for clients and freelancers. It shows every
// milestone (or the single payment / booking) with its status, the submitted work with link and files,
// the changes asked for, any dispute, and the escrow transactions.
const escrow = require("./escrow");
const attachments = require("./attachments");

const fields = "title parent state budget currency brief delivery deliveryLink deliveryFiles deliveredAt revision dispute chain network " +
  "milestones bookingType starts hiredAt createdAt drop droppedFrom";

// rows: the cards on the page (projects, milestones or bookings). Returns a Map: project id → history.
async function load(Job, rows) {
  const ids = [...new Set(rows.map(row => String(row.parent || row._id)))];
  if (!ids.length) return new Map();
  const jobs = await Job.find({ $or: [{ _id: { $in: ids } }, { parent: { $in: ids } }] }).select(fields).sort({ _id: 1 }).lean();
  const files = new Map((await attachments.describe(jobs.flatMap(job => job.deliveryFiles || []))).map(file => [file.id, file]));
  const map = new Map();
  for (const id of ids) {
    const head = jobs.find(job => String(job._id) === id);
    if (!head) continue;
    const parts = jobs.filter(job => job.parent === id);
    map.set(id, { head, parts: parts.length ? parts : [head], files });
  }
  return map;
}

const tones = { Completed: "mint", Resolved: "mint", Submitted: "gold", "Revision requested": "gold", Disputed: "red", Refunded: "blue",
  Dropped: "", Expired: "", Declined: "", Withdrawn: "", Cancelled: "" };

// The button and the popup for one card. `seen` keeps a project's popup from being added twice on a page.
function view(history, row, { esc, client, config, seen }) {
  const id = String(row.parent || row._id);
  const entry = history?.get(id);
  if (!entry) return "";
  const button = `<button type="button" class="vg-btn light" data-dialog="project-${id}">View history</button>`;
  if (seen.has(id)) return button;
  seen.add(id);
  const { head, parts, files } = entry;
  const zone = config?.zone || "Asia/Manila";
  const when = value => value ? new Date(value).toLocaleString("en-PH", { timeZone: zone, dateStyle: "medium", timeStyle: "short" }) : "";
  const money = value => new Intl.NumberFormat("en-PH", { style: "currency", currency: head.currency || config?.currency || "PHP", maximumFractionDigits: 0 }).format(value || 0);
  const multi = parts.length > 1 || parts[0] !== head;
  const section = (job, index) => {
    const name = multi ? `Milestone ${index + 1} · ${esc(head.milestones?.[index]?.title || job.title.split(" · ").slice(1).join(" · ") || job.title)}` : head.bookingType ? "Booking" : "Full project payment";
    const chips = attachments.links((job.deliveryFiles || []).map(f => files.get(String(f))).filter(Boolean), esc, { from: client ? "Freelancer" : "You", about: head.title });
    const placeholder = job.delivery === require("./escrow-sync").offchain;
    return `<section class="vg-ph-step">
      <div class="vg-ph-step-head"><b>${name}</b><span class="vg-pill ${tones[job.state] ?? "blue"}">${esc(job.state)}</span><small>${money(job.budget)}</small></div>
      ${job.delivery && !placeholder ? `<div class="vg-ph-item"><h4>Submitted work${job.deliveredAt ? ` <small>· ${when(job.deliveredAt)}</small>` : ""}</h4>
        <p>${esc(job.delivery)}</p>
        ${job.deliveryLink ? `<a class="vg-work-link" href="${esc(job.deliveryLink)}" target="_blank" rel="noopener noreferrer nofollow" title="${esc(job.deliveryLink)}"><span aria-hidden="true">↗</span><span>${esc(job.deliveryLink.replace(/^https:\/\//, ""))}</span></a>` : ""}
        ${chips}</div>` : placeholder ? `<div class="vg-ph-item"><h4>Submitted work</h4><p>Recorded on Sepolia without its work details.</p></div>` : ""}
      ${job.revision ? `<div class="vg-ph-item is-gold"><h4>Changes asked for</h4><p>${esc(job.revision)}</p></div>` : ""}
      ${job.dispute?.reason ? `<div class="vg-ph-item is-red"><h4>Dispute · opened by the ${esc(job.dispute.openedBy || "")}${job.dispute.openedAt ? ` <small>· ${when(job.dispute.openedAt)}</small>` : ""}</h4>
        <p>${esc(job.dispute.reason)}</p>${job.dispute.closedNote ? `<p class="vg-hint">${esc(job.dispute.closedNote)}</p>` : ""}</div>` : ""}
      ${job.chain?.length ? `<details class="vg-ph-tx"><summary>Escrow transactions · ${job.chain.length}</summary><ol class="vg-timeline">${escrow.timeline(job)}</ol></details>`
        : `<p class="vg-hint">No escrow transactions yet.</p>`}
    </section>`;
  };
  const facts = [head.createdAt && !head.bookingType ? `Posted ${when(head.createdAt)}` : "", head.starts ? `Starts ${when(head.starts)}` : "",
    head.hiredAt ? `Hired ${when(head.hiredAt)}` : "", head.drop?.agreedAt ? `Dropped ${when(head.drop.agreedAt)}` : ""].filter(Boolean).join(" · ");
  return button + `<dialog class="vg-modal vg-card-form vg-deliver vg-project-history" id="project-${id}" aria-labelledby="project-${id}-title">
    <div class="vg-form-head"><div><small>Project history</small><h2 id="project-${id}-title">${esc(head.title)}</h2>${facts ? `<p>${facts}</p>` : ""}</div>
      <button type="button" class="vg-x" data-dismiss aria-label="Close">×</button></div>
    ${head.brief ? `<p class="vg-deal-brief">${esc(head.brief)}</p>` : ""}
    <div class="vg-ph-steps">${parts.map(section).join("")}</div>
    <div class="vg-form-actions"><button type="button" class="vg-btn" data-dismiss>Close</button></div>
  </dialog>`;
}

module.exports = { load, view };
