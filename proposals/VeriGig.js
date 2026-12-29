const pages = {
  gigs: ["Find gigs", "search"], projects: ["My projects", "Projects"],
  earnings: ["Earnings", "wallet"], credentials: ["Credentials", "shield"],
  skills: ["My Skills", "list"], "edit-profile": ["Edit Freelancer Profile", "profile"], preview: ["Public Preview", "profile"],
  wallet: ["Payout Wallet", "wallet"],
};
// Pages drawn by freelancer-pages.js from its own data.
const custom = ["skills", "edit-profile", "preview", "wallet"];

const open = id => ({ owner: { $ne: id }, state: "Open",
  $or: [{ expires: null }, { expires: { $gt: new Date() } }] });

async function load(Job, user, section, query, config) {
  const page = /^[1-9]\d{0,4}$/.test(String(query.page)) ? Number(query.page) : 1;
  const saved = (user.savedGigs || []).filter(id => /^[a-f0-9]{24}$/.test(id));
  const scope = { worker: user.id, state: { $ne: "Assigned" } };
  if (section === "credentials" || custom.includes(section)) return {};
  if (section === "overview") return require("../freelancer-home").load(Job, user, config, open(user.id));
  if (section === "projects") return projects(Job, user, query, page);
  const filter = section === "gigs" ? open(user.id) : scope;
  if (section === "gigs" && query.saved === "1") filter._id = { $in: saved };
  if (section === "earnings") filter["chain.0"] = { $exists: true };
  const fields = section === "earnings" ? "title state chain.released chain.locked" : "title state skills currency budget";
  const rows = await Job.find(filter).select(fields).sort({ createdAt: -1, _id: -1 }).skip((page-1)*10).limit(11).lean();
  const [stats] = section === "earnings" ? await require("../freelancer-home").summary(Job, user.id) : [];
  return { stats, page, rows: rows.slice(0,10), more: rows.length > 10 };
}

const projectGroups = {
  progress: ["Awaiting deposit", "In progress", "Revision requested", "Submitted", "Disputed"],
  completed: ["Completed", "Resolved"],
  dropped: ["Dropped"],
  cancelled: ["Withdrawn", "Declined", "Expired", "Closed"],
};

async function projects(Job, user, query, page) {
  const status = Object.hasOwn(projectGroups, query.status) ? query.status : "";
  // Bookings that ended before they started (expired, declined, withdrawn) are listed too, so they can be rated.
  const scope = { $and: [{ $or: [{ worker: user.id }, { invited: user.id, bookingType: { $exists: true }, state: { $in: require("../drop").ended } }] }],
    state: { $nin: ["Assigned", "Requested"] } };
  const filter = { ...scope };
  if (status) filter.state = { $in: projectGroups[status] };
  const search = require("../work-ui").searchFilter(filter, query.q, ["title", "skills"]);
  const [rows, states] = await Promise.all([
    Job.find(filter).select("title state skills currency budget category city owner brief milestones bookingType parent clientRating chain createdAt updatedAt invited worker")
      .sort({ updatedAt: -1, _id: -1 }).skip((page - 1) * 10).limit(11).lean(),
    Job.aggregate([{ $match: scope }, { $group: { _id: "$state", n: { $sum: 1 } } }]),
  ]);
  const counts = { all: 0 };
  for (const { _id, n } of states) {
    counts.all += n;
    const group = Object.keys(projectGroups).find(key => projectGroups[key].includes(_id));
    if (group) counts[group] = (counts[group] || 0) + n;
  }
  const profiles = await require("../market-privacy").profiles(Job, user, rows.map(r => r.owner).filter(Boolean));
  // Milestones are rated once, on their project, after every milestone finishes or it was dropped.
  // The project's rating button appears on its most recent milestone in this list.
  const parents = [...new Set(rows.slice(0, 10).map(r => r.parent).filter(Boolean))];
  const drop = require("../drop");
  const heads = parents.length ? await Job.find({ _id: { $in: parents }, worker: user.id }).select("title state parent clientRating drop").lean() : [];
  for (const head of heads) {
    const row = rows.find(r => r.parent === String(head._id));
    row.project = { _id: head._id, title: head.title, clientRating: head.clientRating,
      dropped: !!head.drop?.agreedAt, rateable: head.clientRating == null && await drop.rateable(Job, head) };
  }
  const history = await require("../project-history").load(Job, rows.slice(0, 10));
  return { page, rows: rows.slice(0, 10), more: rows.length > 10, status, search, counts, profiles, history };
}

function render(context, tools = {}) {
  const { user, section, esc, csrf, savedOnly, work } = context;
  if (section === "credentials") return `<article class="panel"><h2>Skills and credentials</h2>
    <p>${esc(user.jobSkills || "No skills added yet.")}</p><a href="/dashboard/board">Manage skills on the job board</a></article>`;
  if (section === "overview") return require("../freelancer-home").render(context);
  const fp = require("../freelancer-pages");
  if (section === "skills") return fp.skills(context);
  if (section === "edit-profile") return fp.editProfile(context);
  if (section === "preview") return fp.preview(context, tools.icon);
  if (section === "wallet" && context.extra?.wallet) return require("../wallet-page").render(context);
  if (section === "earnings") return fp.analytics(context);
  if (section === "projects") return fp.projects(context, projectGroups);
  const gigs = section === "gigs", earnings = section === "earnings";
  const { page, rows, more } = work;
  const link = (n, label) => `<a href="/dashboard/${section}?page=${n}${savedOnly ? "&amp;saved=1" : ""}">${label}</a>`;
  const credits = amount => ((amount || 0) / 100).toLocaleString("en-PH");
  const item = job => {
    const id = String(job._id);
    const last = job.chain?.at(-1);
    const saved = user.savedGigs?.includes(id);
    const vote = user.gigFeedback?.get(id);
    return `<article class="panel"><h2>${esc(job.title)}</h2><p>${esc(job.state)} · ${earnings ?
      "Released " + credits(last?.released) + " · In escrow " + credits(last?.locked) + " test credits" :
      esc(job.currency || "PHP") + " " + job.budget.toLocaleString("en-PH") + " · " + esc(job.skills)}</p>
      ${gigs ? `<a href="/dashboard/board?q=${encodeURIComponent(job.title.slice(0,60))}">View on job board</a>
      <form method="post" class="results" action="/dashboard/gigs">
        <input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="gig" value="${id}">
        <input type="hidden" name="saved" value="${savedOnly ? "1" : "0"}">
        <button name="action" value="${saved ? "remove" : "save"}">${saved ? "Remove from saved" : "Save gig"}</button>
        <span>Good match?</span>${["yes","no"].map(v => `<button name="action" value="${v}" aria-pressed="${vote === v}">${v === "yes" ? "Yes" : "No"}</button>`).join("")}
        ${vote ? '<button name="action" value="clear">Clear rating</button>' : ""}</form>` :
        '<a href="/dashboard/contracts">Work &amp; milestones</a>'}</article>`;
  };
  const analytics = earnings ? '<div class="vg-home">' + require("../freelancer-home").metrics(work.stats || {}) + '</div>' : "";
  return `${analytics}<section class="market"><h2>${earnings ? "Payment history" : pages[section][0]}</h2>
    ${gigs ? '<div class="period"><a href="/dashboard/gigs">Open jobs</a><a href="/dashboard/gigs?saved=1">Saved gigs</a></div>' : ""}
    ${earnings ? "<p>Escrow uses test credits with no cash value.</p>" : ""}
    <div class="market-list">${rows.map(item).join("") || `<article class="panel">No ${gigs ? savedOnly ? "saved gigs" : "open gigs" : earnings ? "payments" : "projects"} yet.</article>`}</div>
    <div class="results">${page > 1 ? link(page-1,"Previous") : ""}${more ? link(page+1,"Next") : ""}</div></section>`;
}

module.exports.freelancer = { pages, load, open, render };
