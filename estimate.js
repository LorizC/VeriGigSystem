// Estimated delivery dates from the freelancer's estimated delivery ("5–7 Days", "2–3 Weeks",
// "1 Month+"). The upper end of the range counts from the hire, or the first escrow deposit for
// projects hired before the hire time was saved. Milestones split that time evenly, in order.
const day = 86400000;

function deliveryDays(text) {
  const t = String(text || "").toLowerCase();
  const numbers = (t.match(/\d+/g) || []).map(Number);
  if (!numbers.length) return null;
  return Math.max(...numbers) * (/month/.test(t) ? 30 : /week/.test(t) ? 7 : 1);
}

const firstDeposit = jobs => jobs.flatMap(job => (job.chain || []).filter(tx => tx.action === "fund" && tx.at).map(tx => +new Date(tx.at)))
  .sort((a, b) => a - b)[0];

// The hired freelancer's delivery estimate for a project or booking.
function timeline(job, offerings = new Map()) {
  if (job.bookingType) return offerings.get(String(job.offering))?.delivery || "";
  return job.applications?.find(a => a.applicant === job.worker)?.timeline || "";
}

// { due, text } for the whole project and for each milestone (by position), or null when the
// freelancer gave no estimate. `steps` are the milestone jobs.
function project(job, steps = [], offerings) {
  const text = timeline(job, offerings);
  const days = deliveryDays(text);
  const start = job.bookingType ? +new Date(job.starts) : +new Date(job.hiredAt || firstDeposit([job, ...steps]) || job.updatedAt || Date.now());
  if (!days) return job.bookingType && job.starts ? { due: new Date(start), text: "", starts: true, milestone: () => null } : null;
  const count = Math.max(1, job.milestones?.length || steps.length || 1);
  return { due: new Date(start + days * day), text, milestone: index => new Date(start + Math.ceil(days * (index + 1) / count) * day) };
}

const format = date => date ? new Date(date).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", year: "numeric" }) : "";
// "Est. Jan 5, 2027", plus "· overdue" once the date has passed.
const label = (date, done = false) => date ? `Est. ${format(date)}${!done && +date < Date.now() - day ? " · overdue" : ""}` : "";

module.exports = { deliveryDays, project, timeline, label, format };
