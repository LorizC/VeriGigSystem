// Freelancer workspace pages: profile, public preview, skill offerings, Find Projects,
// escrow and analytics. Payouts are simulated test credits. A linked MetaMask wallet is
// shown wherever payouts appear but never receives funds.
const mongoose = require("mongoose");
const { list } = require("./system-settings");
const { pretty } = require("./skill-catalog");
const offerings = require("./offerings");
const privacy = require("./market-privacy");
const profile = require("./profile");
const { short } = require("./wallet");
const { phonePattern } = require("./input-rules");

const availabilities = ["Available for new projects", "Limited availability", "Not taking new projects"];
const zone = "Asia/Manila";
const namePattern = /^\p{L}[\p{L}\p{M}]*(?:[ ’'-]\p{L}[\p{L}\p{M}]*)*$/u;
const finished = ["Completed", "Resolved"];

function money(value, currency = "PHP") {
  return Number(value || 0).toLocaleString("en-PH", { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 0 });
}
// Escrow records amounts in hundredths of a credit. One credit equals one unit of the budget currency.
const credits = (value, currency) => money((value || 0) / 100, currency);
const date = value => value ? new Date(value).toLocaleDateString("en-PH", { dateStyle: "medium", timeZone: zone }) : "";
const shortDate = value => value ? new Date(value).toLocaleDateString("en-PH", { month: "short", day: "numeric", timeZone: zone }) : "";
const firstName = name => (name || "").trim().split(/\s+/)[0] || "this freelancer";
function ago(value) {
  const minutes = Math.max(1, Math.round((Date.now() - new Date(value)) / 60000));
  if (minutes < 60) return minutes + "m ago";
  if (minutes < 1440) return Math.round(minutes / 60) + "h ago";
  const days = Math.round(minutes / 1440);
  return days < 30 ? days + "d ago" : date(value);
}

// ---------- Data ----------

// Previous / Next for a card's list, a few items per page; public/freelancer.js switches pages
// without reloading ([data-pager] on the card). Without that script every item shows.
function pager(count, size, label) {
  return `<nav class="vg-offer-pages" aria-label="${label}">
    <button type="button" class="vg-btn light small" data-page-prev>← Previous</button>
    <span data-page-label>Page 1 of ${Math.ceil(count / size)}</span>
    <button type="button" class="vg-btn light small" data-page-next>Next →</button></nav>`;
}

async function credentialsOf(owner) {
  const { Credential } = require("./credentials");
  const docs = await require("./credentials").withSkills(await Credential.find({ owner }).select("title kind format status expires badge skills createdAt updatedAt").sort({ createdAt: -1 }).limit(30).lean());
  // A verified credential is shown by the badge title its moderator chose; the freelancer's own
  // document name stays in `submitted` for their own lists.
  return docs.map(doc => ({ ...doc, id: String(doc._id), submitted: doc.title || doc.kind || "Document",
    skills: doc.status === "Verified" ? require("./credentials").shownSkills(doc.skills) : [],
    title: (doc.status === "Verified" && doc.badge) || doc.title || doc.kind || "Document",
    status: doc.status === "Verified" && doc.expires && doc.expires <= new Date() ? "Expired" : doc.status }));
}

async function trust(Job, worker) {
  const [row = {}] = await Job.aggregate([
    { $match: { worker } },
    { $project: { state: 1, disputed: { $cond: [{ $ifNull: ["$dispute.reason", false] }, 1, 0] },
      funded: { $cond: [{ $gt: [{ $size: { $ifNull: ["$chain", []] } }, 0] }, 1, 0] },
      paid: { $cond: [{ $gt: [{ $ifNull: [{ $arrayElemAt: ["$chain.released", -1] }, 0] }, 0] }, 1, 0] } } },
    { $group: { _id: null,
      completed: { $sum: { $cond: [{ $eq: ["$state", "Completed"] }, 1, 0] } },
      escrowCompleted: { $sum: { $cond: [{ $and: [{ $eq: ["$state", "Completed"] }, { $eq: ["$funded", 1] }] }, 1, 0] } },
      finished: { $sum: { $cond: [{ $in: ["$state", finished] }, 1, 0] } },
      disputes: { $sum: "$disputed" }, funded: { $sum: "$funded" }, paid: { $sum: "$paid" } } },
  ]);
  const done = row.finished || 0;
  return { completed: row.completed || 0, escrowCompleted: row.escrowCompleted || 0, disputes: row.disputes || 0,
    funded: row.funded || 0, paid: row.paid || 0, disputeFree: done ? Math.round((row.completed || 0) / done * 100) : null };
}

async function reviews(Job, worker, count) {
  return Job.find({ worker, rating: { $gte: 1, $lte: 5 } })
    .select("title rating review owner updatedAt").sort({ updatedAt: -1 }).limit(count).lean();
}

// Released amounts are final when the last escrow event pays out. Grouped by Manila month.
async function monthly(Job, worker, months) {
  const now = new Date(Date.now() + 8 * 3600000);
  const keys = Array.from({ length: months }, (_, index) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1 - index), 1));
    return d.toISOString().slice(0, 7);
  });
  const since = new Date(Date.parse(keys[0] + "-01T00:00:00+08:00"));
  const rows = await Job.aggregate([
    { $match: { worker, "chain.0": { $exists: true } } },
    { $project: { last: { $arrayElemAt: ["$chain", -1] } } },
    { $match: { "last.released": { $gt: 0 }, "last.at": { $gte: since } } },
    { $group: { _id: { $dateToString: { date: "$last.at", format: "%Y-%m", timezone: zone } }, total: { $sum: "$last.released" } } },
  ]);
  const totals = new Map(rows.map(row => [row._id, row.total]));
  return keys.map(key => ({ key, total: totals.get(key) || 0,
    label: new Date(key + "-15T00:00:00Z").toLocaleDateString("en-PH", { month: "short", timeZone: "UTC" }) }));
}

// `onchain` keeps only payouts sent by a real Sepolia transaction (entries carry `network`).
async function payouts(Job, worker, count, onchain = false) {
  return Job.aggregate([
    { $match: { worker, "chain.0": { $exists: true } } },
    { $project: { title: 1, owner: 1, last: { $arrayElemAt: ["$chain", -1] } } },
    { $match: { "last.released": { $gt: 0 }, ...(onchain ? { "last.network": { $exists: true, $ne: null } } : {}) } },
    { $sort: { "last.at": -1, _id: -1 } },
    ...(count ? [{ $limit: count }] : []),
  ]);
}

async function liveOfferings(Job, owner, filter) {
  const rows = await offerings.own(owner, filter);
  const hired = await offerings.hires(Job, rows.map(row => String(row._id)));
  return rows.map(row => ({ ...row, id: String(row._id), hires: hired.get(String(row._id)) || 0 }));
}

function credentialTitles(rows, docs) {
  const titles = new Map(docs.map(doc => [doc.id, doc]));
  for (const row of rows) row.linked = titles.get(row.credential);
  return rows;
}

// What a client on the marketplace sees when it opens this freelancer's profile.
function selfView(user) {
  const prefs = privacy.preferences(user, "freelancer");
  const handle = "";  // usernames are no longer used
  return {
    id: user.id, side: "freelancer", bookable: !!user.bookable, audience: prefs.audience,
    name: prefs.name ? user.name : handle || "Freelancer", handle: prefs.name ? handle : "",
    city: prefs.city ? user.city : "", jobSkills: "",
    showRating: !!prefs.rating, showHistory: prefs.history === true, showCredentials: prefs.credentials !== false,
    photo: prefs.photo ? user.profilePhoto : "", headline: user.headline || "", bio: user.bio || "",
    availability: user.availability || "", rate: user.rate || 0,
  };
}

async function publicData(Job, view, session) {
  const docs = await credentialsOf(view.id);
  const verified = docs.filter(doc => doc.status === "Verified");
  const [items, stats, recent, reputation] = await Promise.all([
    liveOfferings(Job, view.id, { state: "Live" }), trust(Job, view.id),
    view.showRating ? reviews(Job, view.id, 3) : [],
    view.showRating ? require("./bookings").reputation(Job, view.id, false) : null,
  ]);
  // Count one view per client session and freelancer.
  if (session && items.length) {
    const seen = session.viewedProfiles ||= [];
    if (!seen.includes(view.id)) {
      seen.push(view.id);
      if (seen.length > 100) seen.shift();
      await offerings.Offering.updateMany({ owner: view.id, state: "Live" }, { $inc: { views: 1 } });
    }
  }
  return { offerings: credentialTitles(items, docs), verified: verified.length > 0,
    credentials: view.showCredentials ? verified : [], trust: stats, reviews: recent, reputation };
}

async function load({ Job, user, section, query, config, market, session }) {
  if (user.role !== "freelancer") return null;
  const { Credential } = require("./credentials");
  const counts = await Credential.aggregate([{ $match: { owner: user.id } }, { $group: { _id: "$status", count: { $sum: 1 } } }]);
  const docCount = counts.reduce((sum, row) => sum + row.count, 0);
  const verified = await require("./credentials").verified(user.id);
  const base = { docCount, verified: !!verified };
  if (section === "wallet") return { ...base, wallet: await require("./wallet-page").load(Job, user, 200, config) };
  if (section === "applications") {
    const mine = (market?.rows || []).flatMap(job => job.applications.filter(a => a.applicant === user.id).flatMap(a => a.files || []));
    return { ...base, files: new Map((await attachments.describe(mine)).map(f => [f.id, f])) };
  }
  if (section === "overview") {
    const [items, months] = await Promise.all([liveOfferings(Job, user.id), monthly(Job, user.id, 2)]);
    return { ...base, offerings: items, months };
  }
  if (section === "skills") {
    const docs = await credentialsOf(user.id);
    const items = credentialTitles(await liveOfferings(Job, user.id), docs);
    const editing = offerings.validId(query.edit) ? items.find(item => item.id === query.edit) : null;
    return { ...base, offerings: items, credentials: docs.filter(doc => doc.status === "Verified"), editing };
  }
  if (section === "edit-profile") return { ...base, credentials: await credentialsOf(user.id) };
  if (section === "account") {
    const docs = await credentialsOf(user.id);
    const [items, recent] = await Promise.all([liveOfferings(Job, user.id), reviews(Job, user.id, 3)]);
    const names = await privacy.profiles(Job, user, recent.map(row => row.owner));
    return { ...base, credentials: docs, offerings: credentialTitles(items, docs), reviews: recent, names };
  }
  if (section === "preview") {
    const view = selfView(user);
    view.jobSkills = (await offerings.skillTags([user.id])).get(String(user.id)) || "";
    const [pub, history] = await Promise.all([publicData(Job, view, null),
      view.showHistory ? require("./bookings").workHistory(Job, user.id, false, query.historyPage, view.showRating) : null]);
    return { ...base, view, pub, history };
  }
  if (section === "earnings") {
    const months = query.months === "12" ? 12 : 6;
    const [series, recent, items, stats, latest, reputation] = await Promise.all([
      monthly(Job, user.id, Math.max(months, 2)), payouts(Job, user.id, 5, true), liveOfferings(Job, user.id),
      trust(Job, user.id), reviews(Job, user.id, 1), require("./bookings").reputation(Job, user.id, false)]);
    const names = await privacy.profiles(Job, user, [...recent.map(row => row.owner), ...latest.map(row => row.owner)]);
    return { ...base, months, series: series.slice(-months), allSeries: series, payouts: recent, offerings: items, trust: stats, latest: latest[0], reputation, names };
  }
  if (section === "contracts") {
    const [[sums = {}], recent, stats] = await Promise.all([
      Job.aggregate([{ $match: { worker: user.id, state: { $ne: "Assigned" } } },
        { $project: { state: 1, budget: 1, parent: 1, last: { $arrayElemAt: ["$chain", -1] } } },
        { $group: { _id: null, locked: { $sum: "$last.locked" }, released: { $sum: "$last.released" },
          waiting: { $sum: { $cond: [{ $eq: ["$state", "Submitted"] }, "$budget", 0] } },
          submitted: { $sum: { $cond: [{ $eq: ["$state", "Submitted"] }, 1, 0] } },
          projects: { $addToSet: { $cond: [{ $gt: ["$last.locked", 0] }, { $ifNull: ["$parent", "$_id"] }, null] } } } }]),
      payouts(Job, user.id, 3, true), trust(Job, user.id)]);
    const groups = await escrowProjects(Job, user, market?.rows || []);
    const names = await privacy.profiles(Job, user, [...recent.map(row => row.owner), ...groups.map(g => g.owner)]);
    const project = groups.find(g => g.key === query.project) || groups[0] || null;
    return { ...base, escrow: { ...sums, projects: (sums.projects || []).filter(Boolean).length }, payouts: recent, trust: stats, names,
      groups, project };
  }
  return base;
}

// Active escrow work grouped by project: a multi-milestone posting and all its milestone contracts
// (paid, in progress and upcoming), or a single-milestone project or booking on its own.
// A milestone's deadline and task checklist on the Escrow page. The freelancer ticks tasks off
// while the milestone is funded or being revised (POST /dashboard/gigs action=task); the client
// sees the progress. Deadlines are set in days after the hire when the client posts the job.
function milestonePlan(m, { client, done, esc, csrf }) {
  const tasks = m.tasks || [];
  if (!tasks.length && !m.due) return "";
  const finished = tasks.filter(t => t.done).length;
  let due = "";
  if (m.due) {
    const left = Math.ceil((new Date(m.due) - Date.now()) / 86400000);
    const when = new Date(m.due).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" });
    const late = !done && left < 0;
    due = `<span class="vg-ms-deadline${late ? " is-late" : !done && left <= 2 ? " is-soon" : ""}">Due ${when}${done ? "" : late ? ` · ${-left} day${left === -1 ? "" : "s"} overdue` : left === 0 ? " · today" : ` · ${left} day${left === 1 ? "" : "s"} left`}</span>`;
  }
  const canTick = !client && ["In progress", "Revision requested"].includes(m.state);
  const item = (t, index) => canTick
    ? `<li><form method="post" action="/dashboard/milestone-task"><input type="hidden" name="csrf" value="${esc(csrf)}">
        <input type="hidden" name="job" value="${m._id}"><input type="hidden" name="task" value="${index}"><input type="hidden" name="done" value="${t.done ? "0" : "1"}">
        <button class="vg-task${t.done ? " is-done" : ""}" aria-pressed="${!!t.done}" title="${t.done ? "Mark as not done" : "Mark as done"}"><i aria-hidden="true"></i><span>${esc(t.text)}</span></button></form></li>`
    : `<li><span class="vg-task${t.done ? " is-done" : ""}"><i aria-hidden="true"></i><span>${esc(t.text)}</span><span class="sk-say">${t.done ? " (done)" : " (not done)"}</span></span></li>`;
  return `<div class="vg-ms-plan-view">
    <div class="vg-rowline vg-between">${tasks.length ? `<b>Tasks · ${finished} of ${tasks.length} done</b>` : "<b>Deadline</b>"}${due}</div>
    ${tasks.length ? `<div class="vg-task-bar" aria-hidden="true"><span style="width:${Math.round(100 * finished / tasks.length)}%"></span></div>
    <ul class="vg-tasks">${tasks.map(item).join("")}</ul>` : ""}
  </div>`;
}

async function escrowProjects(Job, user, rows, side = "worker") {
  const keys = [...new Set(rows.map(job => job.parent || String(job._id)))];
  const chain = "chain.action chain.role chain.at chain.hash chain.block chain.address chain.locked chain.released chain.refunded";
  const [heads, steps] = await Promise.all([
    Job.find({ _id: { $in: keys.filter(id => /^[a-f0-9]{24}$/.test(id)) }, [side]: user.id }).select("title owner worker milestones budget currency bookingType parent state drop").lean(),
    Job.find({ parent: { $in: keys }, [side]: user.id }).select("title owner worker state budget currency parent updatedAt tasks due " + chain).lean()]);
  const active = new Map(rows.map(job => [String(job._id), job]));
  return keys.map(key => {
    const head = heads.find(job => String(job._id) === key) || active.get(key);
    if (!head) return null;
    const own = steps.filter(step => step.parent === key);
    const order = (head.milestones || []).map(step => String(step._id));
    const milestones = own.length
      ? own.sort((a, b) => order.indexOf(String(a._id)) - order.indexOf(String(b._id))).map((step, index) => ({
        ...(active.get(String(step._id)) || step), name: head.milestones?.[order.indexOf(String(step._id))]?.title || step.title, index }))
      : [{ ...(active.get(key) || head), name: head.bookingType ? "Booking" : "Full project", index: 0 }];
    return { key, title: head.title, owner: head.owner, worker: head.worker || milestones.find(m => m.worker)?.worker,
      currency: head.currency, booking: !!head.bookingType, milestones, head };
  }).filter(Boolean);
}

// Fields from the Edit Freelancer Profile form. Returns an error message or the update.
// First and last name, checked the same way for freelancer and client profiles.
function nameFields(body) {
  const text = (value, max) => typeof value === "string" && value.trim().length <= max ? value.trim() : null;
  const first = text(body.firstName, 50), last = text(body.lastName, 50);
  if (!first || !last || first.length < 2 || last.length < 2 || !namePattern.test(first) || !namePattern.test(last))
    return "Enter your first and last name using 2–50 letters each.";
  return { firstName: first, lastName: last, name: first + " " + last };
}

function profileFields(body, config) {
  const text = (value, max) => typeof value === "string" && value.trim().length <= max ? value.trim() : null;
  const names = nameFields(body);
  if (typeof names === "string") return names;
  const { firstName: first, lastName: last } = names;
  const headline = text(body.headline, 80), bio = text(body.bio, 500);
  if (headline === null) return "Keep your headline to 80 characters.";
  if (bio === null) return "Keep your bio to 500 characters.";
  if (body.availability && !availabilities.includes(body.availability)) return "Choose an availability option.";
  const rate = typeof body.rate === "string" ? body.rate.trim() : "";
  if (rate && (!/^[1-9]\d{0,8}$/.test(rate) || +rate > config.maxBudget))
    return `Enter a starting rate in whole ${config.currency} up to ${config.maxBudget.toLocaleString("en-PH")}, or leave it blank.`;
  // Profile skill tags (AI recommendation): 0 to 12, the same allowed list as offerings. Matching
  // adds them to the tags of the freelancer's live offerings.
  const raw = typeof body.jobSkills === "string" ? body.jobSkills : "";
  if (raw.length > 250) return "Keep your skill tags to 250 characters.";
  const tags = raw.split(",").map(s => s.trim()).filter(Boolean)
    .filter((tag, i, all) => all.findIndex(other => other.toLowerCase() === tag.toLowerCase()) === i);
  const allowed = (config.skills || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
  if (tags.length > 12) return "Choose up to 12 skill tags.";
  if (allowed.length && tags.some(tag => !allowed.includes(tag.toLowerCase()))) return "Choose skill tags from the allowed skills.";
  const set = { firstName: first, lastName: last, name: first + " " + last, headline, bio };
  const unset = {};
  if (tags.length) set.jobSkills = tags.join(", "); else unset.jobSkills = 1;
  if (rate) set.rate = +rate; else unset.rate = 1;
  if (body.availability) set.availability = body.availability; else unset.availability = 1;
  return { set, unset };
}

async function exportCsv(Job, user) {
  const rows = await payouts(Job, user.id, 0);
  const cell = value => {
    const textValue = String(value ?? "");
    // Leading formula characters are quoted so spreadsheets treat them as text.
    const safe = /^[=+\-@\t\r]/.test(textValue) ? "'" + textValue : textValue;
    return /[",\n\r]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
  };
  const lines = [["Released (Manila)", "Project", "Released credits", "Transaction hash", "Payout wallet"].join(",")];
  for (const row of rows) lines.push([new Date(row.last.at).toLocaleString("en-PH", { timeZone: zone }), row.title,
    (row.last.released / 100).toFixed(2), row.last.hash, user.wallet?.address || "Not linked"].map(cell).join(","));
  return lines.join("\r\n") + "\r\n";
}

// ---------- Shared pieces ----------

function initials(name) {
  const parts = (name || "?").trim().split(/\s+/);
  return (parts[0][0] + (parts.length > 1 ? parts.at(-1)[0] : "")).toUpperCase();
}
function avatar(photo, name, esc, size = "") {
  return photo ? `<img class="vg-avatar ${size}" src="${esc(photo)}" alt="">` :
    `<span class="vg-avatar ${size}" aria-hidden="true">${esc(initials(name))}</span>`;
}
const pill = (text, tone = "") => `<span class="vg-pill ${tone}">${text}</span>`;
const statusTone = { Verified: "mint", Pending: "gold", Rejected: "red", Expired: "red" };
const statusText = { Verified: "✓ Verified", Pending: "Pending review", Rejected: "Rejected", Expired: "Expired" };
function intro(title, text, badge = "", actions = "") {
  return `<div class="vg-intro"><div><div class="vg-rowline"><h1>${title}</h1>${badge}</div><p>${text}</p></div>
    ${actions ? `<div class="vg-actions">${actions}</div>` : ""}</div>`;
}
const metric = (label, value, detail, tone, href) => `<${href ? `a href="${href}"` : "div"} class="vg-card vg-metric">
  ${label}<strong>${value}</strong>${pill(detail, tone)}</${href ? "a" : "div"}>`;
const stars = value => value ? Number(value).toFixed(1) + " ★" : "—";

// Freelancer cards show no balances or recent activity (those live on the Wallet page); `link`
// adds a pointer there. Client cards keep their balance line.
// One "AI match" panel for Find Client Projects and Find Verified Talent. Scores come from the skill
// model (skill-match.js: IDF-weighted skill similarity, plus the learned related-skills model, which is
// TESTING ONLY, NOT FINAL, hence the Test label). Tags: ✓ exact match, ≈ covered by a related skill
// (named in the tooltip), plain: not covered.
// How the score is made, in the words the site uses wherever it explains AI Match.
const howScored = "AI Match blends three parts: skill tags (compared tag by tag, rarer skills count more, a related skill earns up to half the credit of an exact match), meaning (project and offering descriptions compared by a sentence-embedding model), and the required skills shown on the freelancer's verified credentials.";
function aiMatch({ score, line = "", need = [], have = [], esc, label = "AI match", whose = "your", parts = null, config = null }) {
  const { relatedTo } = require("./skill-match");
  const key = s => s.trim().toLowerCase();
  const own = new Set(have.map(key));
  const wanted = [...new Set(need.map(key))].filter(Boolean);
  const exact = wanted.filter(s => own.has(s));
  const near = new Map(relatedTo([...own], wanted).map(r => [r.skill, r.via]));
  const tag = s => exact.includes(s) ? `<span class="vg-ai-tag is-hit">✓ ${esc(pretty(s))}</span>`
    : near.has(s) ? `<span class="vg-ai-tag is-near" title="Related to ${whose} ${esc(pretty(near.get(s)))} skill">≈ ${esc(pretty(s))}</span>`
    : `<span class="vg-ai-tag">${esc(pretty(s))}</span>`;
  const order = [...exact, ...wanted.filter(s => near.has(s)), ...wanted.filter(s => !exact.includes(s) && !near.has(s))];
  return `<div class="vg-ai">
    <div class="vg-ai-head"><span class="vg-ai-score" title="${howScored}"><span aria-hidden="true">✦</span> ${score}% ${label}</span>
      <span class="vg-pill gold vg-ai-test" title="${howScored} The related-skills model is still being tested: scores may change.">Test</span>
      <small class="vg-ai-note">${exact.length} of ${wanted.length} skills matched${near.size ? ` · ${near.size} related` : ""}</small></div>
    ${line ? `<p class="vg-ai-line">${line}</p>` : ""}
    ${parts ? require("./ai-match").breakdown(parts, config, esc) : ""}
    ${order.length ? `<div class="vg-ai-tags">${order.map(tag).join("")}</div>` : ""}
  </div>`;
}

// The AI match tag: a "✦ N% AI Match" pill for a card's tag row that opens a popup with the match
// details (aiMatch) and a Good match / Not a good match rating. The form posts action=yes|no, or clear
// when the chosen answer is clicked again; `fields` are its hidden inputs (csrf included).
function aiTag({ key, score, need = [], have = [], line = "", whose = "your", esc, vote, action, fields = "", parts = null, config = null,
  hint = "Your answer goes to VeriGig's recommendation feedback, which moderators use to improve matches." }) {
  const id = "match-" + key;
  const choice = (value, label) => `<button class="vg-btn small ${vote === value ? (value === "yes" ? "" : "danger-solid") : "light"}" name="action"
    value="${vote === value ? "clear" : value}" aria-pressed="${vote === value}">${label}</button>`;
  const mark = vote === "yes" ? `<span class="vg-match-vote" title="You rated this a good match">✓</span>`
    : vote === "no" ? `<span class="vg-match-vote is-no" title="You rated this a poor match">✕</span>` : "";
  return {
    tag: `<button type="button" class="vg-pill violet vg-match-tag" data-dialog="${id}" title="See how this score was worked out, and rate it">✦ ${score}% AI Match${mark}</button>`,
    dialog: `<dialog class="vg-modal vg-card-form vg-changes-card vg-match-card" id="${id}" aria-labelledby="${id}-title">
      <div class="vg-form-head"><div><small>AI match</small><h2 id="${id}-title">${score}% match</h2></div>
        <button type="button" class="vg-x" data-dismiss aria-label="Close">×</button></div>
      ${aiMatch({ score, esc, whose, need, have, line, parts, config })}
      ${action ? `<form method="post" action="${action}" class="vg-match-rate">${fields}
        <b>Was this a good match?</b>
        <div class="vg-match-choices">${choice("yes", "✓ Good match")}${choice("no", "✕ Not a good match")}</div>
        <small>${vote ? "Click your answer again to clear it. " : ""}${hint}</small></form>` : ""}
      <div class="vg-form-actions"><button type="button" class="vg-btn" data-dismiss>Close</button></div>
    </dialog>`,
  };
}
// A saved vote from a Map (Mongoose document) or a plain object (lean read).
const voteOf = (map, key) => map instanceof Map ? map.get(key) : map?.[key];

// "Connect wallet" popup form (public/freelancer.js): pick MetaMask, the email wallet or continuing on a
// phone; a progress bar follows Choose → Connect → Sign → Linked. The MetaMask setup guide folds away
// below the choices and ticks itself off as MetaMask is found, unlocked and on the escrow network.
// It sits inside the card (the [data-csrf] element), so the linking script finds the CSRF token.
function connectDialog({ client = false, change = false } = {}) {
  const chain = require("./chain-escrow");
  const onchain = chain.enabled();
  const email = require("./privy").enabled();
  const choice = (attrs, icon, title, text, badge = "") => `<button type="button" class="vg-cw-choice" ${attrs}>
      <span class="vg-cw-icon" aria-hidden="true">${icon}</span>
      <span class="vg-cw-text"><b>${title}${badge}</b><small>${text}</small></span><span class="vg-cw-go" aria-hidden="true">→</span></button>`;
  const step = (key, title, text, action = "") => `<li data-step="${key}"><span class="vg-cs-mark" aria-hidden="true"></span><div><b>${title}</b><p>${text}</p>${action}</div></li>`;
  return `<dialog class="vg-modal vg-cw" data-wallet-dialog data-chain="${onchain ? "0x" + chain.CHAIN_ID.toString(16) : ""}" aria-labelledby="vg-cw-title">
    <form method="dialog" class="vg-cw-form">
      <div class="vg-cw-head"><div><small>${client ? "Funding wallet" : "Payout wallet"}</small><h2 id="vg-cw-title">${change ? "Change wallet" : "Connect your wallet"}</h2></div>
        <button type="submit" class="vg-cw-close" aria-label="Close">×</button></div>
      <ol class="vg-cw-progress" aria-label="Progress">
        <li data-progress="1" class="is-current">Choose</li><li data-progress="2">Connect</li><li data-progress="3">Sign</li><li data-progress="4">Linked</li>
      </ol>
      <p class="vg-cw-lead">${client ? "Escrow deposits come from this wallet." : "Clients' escrow payouts go to this wallet."} Linking is free and never sends a transaction.</p>
      <div class="vg-cw-body">
        <details class="vg-cw-guide" data-connect-guide open><summary>New to MetaMask? Setup guide <span data-cs-count></span></summary>
          <ol class="vg-cs-list">
            ${step("install", "Install MetaMask", "The extension for Chrome, Edge, Firefox or Brave, or the MetaMask app on a phone.",
              '<a class="vg-btn light small" data-cs-install href="https://metamask.io/download/" target="_blank" rel="noopener noreferrer">Get MetaMask ↗</a>')}
            ${step("account", "Create or unlock your account", "Keep your Secret Recovery Phrase offline. Never share it, not even with VeriGig.")}
            ${onchain ? step("network", "Switch to Sepolia", "A free Ethereum test network. Test ETH and credits have no cash value.",
              '<button type="button" class="vg-btn light small" data-cs-network>Switch to Sepolia</button>') : ""}
            ${step("connect", "Choose MetaMask", "Pick MetaMask from the options, approve the connection, then sign the link message. No gas.")}
          </ol>
        </details>
        <div class="vg-cw-side">
        <div class="vg-cw-choices" role="group" aria-label="Choose a wallet">
          ${email ? choice('data-wallet="email"', "✉", "Email wallet", "Powered by Privy. No extension or app: sign in with a code sent to your email.", ' <span class="vg-pill violet">Privy</span> <span class="vg-pill mint">Easiest</span>') : ""}
          ${choice('data-wallet="connect"', "🦊", "MetaMask", "The browser extension, or the MetaMask app on a phone.")}
          ${choice("data-handoff-qr hidden", "📱", "Continue on your phone", "Scan a code to open VeriGig in the MetaMask app, already signed in.")}
        </div>
          <p class="vg-hint vg-cw-status" role="status" data-wallet-status></p>
        </div>
      </div>
    </form>
  </dialog>`;
}

function walletCard(user, csrf, esc, { title = "Payout Wallet", id = "", client = false, actions = "", activity = client, transfers = false, link = true } = {}) {
  const address = user.wallet?.address;
  const kind = user.wallet?.kind === "email" ? "email" : "metamask";
  const escrowChain = require("./chain-escrow");
  const onchain = escrowChain.enabled();
  const email = require("./privy").enabled();
  // Sepolia escrow, once a wallet is linked: a short checklist (public/escrow-wallet.js fills it in) of
  // what's still missing (network, account, gas, and for clients test credits). Before linking, the
  // Connect wallet form is the only step, so no checklist is shown.
  const token = /^0x[0-9a-fA-F]{40}$/.test(process.env.TOKEN_ADDRESS || "") ? process.env.TOKEN_ADDRESS : "";
  const setup = onchain && address ? `<section class="vg-wallet-setup" data-wallet-setup data-chain-id="${escrowChain.CHAIN_ID}" data-linked="${esc(address)}"
      data-token="${token}" data-role="${client ? "client" : "freelancer"}" aria-label="Escrow wallet setup" hidden>
      <h3>Ready for escrow?</h3><ol data-setup-steps></ol></section>` : "";
  const note = onchain ? "Sepolia test network · vCRD test credits, no cash value." : "Simulated escrow · no real funds or gas.";
  return `<article class="vg-card vg-wallet" ${id ? `id="${id}"` : ""} data-csrf="${csrf}">
    <div class="vg-rowline vg-between"><h2>${title}</h2>${address ? pill("Connected", "mint") : pill("Not linked", "gold")}</div>
    ${address ? `<p class="vg-wallet-address"><code title="${esc(address)}">${esc(short(address))}</code><span>${kind === "email" ? "Email wallet · Privy" : "MetaMask"}</span></p>` :
      `<p>${client ? "Link a wallet to fund milestones in escrow." : "Link a wallet to receive escrow payouts."}${email ? " MetaMask or just your email." : ""}</p>`}
    <p class="vg-hint vg-wallet-note">${note}</p>
    ${setup}
    ${address && activity ? `<div class="vg-wallet-activity" data-wallet-activity${transfers ? "" : " data-balances-only"} hidden></div>` : ""}
    ${address && link ? `<a class="vg-wallet-link" href="/dashboard/wallet">
      <span class="vg-wallet-link-icon" aria-hidden="true">⇄</span>
      <span><b>Wallet balances &amp; transactions</b><small>${onchain ? "Sepolia ETH, vCRD test credits and escrow history" : "Escrow deposits, payouts and refunds"}</small></span>
      <span class="vg-wallet-link-go" aria-hidden="true">→</span></a>` : ""}
    <div class="vg-wallet-actions${address ? " is-linked" : ""}">
      <button type="button" class="vg-btn${address ? " light" : ""}" data-wallet-open>${address ? "Change wallet" : "Connect wallet"}</button>
      ${address ? '<button type="button" class="vg-btn light vg-wallet-unlink" data-wallet="unlink">Disconnect</button>' : ""}
    </div>
    <p class="vg-hint vg-wallet-status" role="status" data-wallet-status></p>
    ${actions ? `<div class="vg-wallet-more">${actions}</div>` : ""}
    ${connectDialog({ client, change: !!address })}
  </article>`;
}

// On-chain escrow movements: only Sepolia transactions, each linking to Etherscan.
// `client` lists the client's releases (to freelancers) instead of the freelancer's payouts.
function onchainRows(rows, names, esc, { client = false } = {}) {
  const chain = require("./chain-escrow");
  const amount = cents => ((cents || 0) / 100).toLocaleString("en-PH", { maximumFractionDigits: 2 }) + " vCRD";
  return rows.map(row => {
    const hash = String(row.last.hash || "");
    const link = chain.explorerTx(hash);
    const tx = `${esc(hash.slice(0, 10))}…`;
    const who = client ? names?.get(row.worker)?.name || "Freelancer" : names?.get(row.owner)?.name || "Client";
    return `<div class="vg-line vg-onchain-row">
      <div><b title="${esc(row.title)}">${esc(who)} · ${esc(row.title)}</b>
      <small>${shortDate(row.last.at)} · Sepolia · ${link ? `<a class="vg-link" href="${esc(link)}" target="_blank" rel="noopener">Tx ${tx} ↗</a>` : `Tx ${tx}`}</small></div>
      <strong${client ? "" : ' class="vg-gain"'}>${client ? "−" : "+"}${amount(row.last.released)}</strong></div>`;
  }).join("") || `<p class="vg-empty">${client
    ? "No on-chain releases yet. They appear here once you approve a milestone funded on Sepolia."
    : "No on-chain payouts yet. They appear here once a client releases a Sepolia-funded milestone to your wallet."}</p>`;
}
const payoutRows = (rows, names, esc) => onchainRows(rows, names, esc);

function reviewRows(rows, names, esc, anonymous) {
  return rows.map(row => `<blockquote class="vg-line vg-review">
      <p>${row.review ? "“" + esc(row.review) + "”" : "Rated without a written review."}</p>
      <small>${anonymous ? "Verified escrow client" : esc(names?.get(row.owner)?.name || "Client")} · ${esc(row.title)} · ${row.rating.toFixed(1)} ★</small>
    </blockquote>`).join("");
}

// A skill offering's full details, opened in a popup card by a [data-offer-view] button
// (public/freelancer.js). `book` is the card's Book with Escrow action; `by` the freelancer line.
// With `credentials` (the freelancer shows credentials publicly), a verified linked credential can be
// opened from the card in the file viewer.
function offerDetails(item, { esc, currency, by = "", book = "", profile = "", credentials = false, owner = "" }) {
  const id = String(item.id || item._id);
  const plan = offerings.plans[item.milestones] || `${item.milestones || 1} Escrow Milestones`;
  const facts = [["Starting price", money(item.price, currency)], ["Delivery", esc(item.delivery || "")], ["Escrow milestones", esc(plan)],
    ["Category", esc(item.category || "")], ["Bookings", item.hires != null ? String(item.hires) : ""]].filter(([, value]) => value);
  return `<template id="offer-${id}"><article class="vg-offer-card">
    <div class="vg-offer-head"><div>${item.category ? pill(esc(item.category), "violet") : ""}<h2>${esc(item.title)}</h2>${by ? `<p>${by}</p>` : ""}</div>
      <button type="button" class="vg-offer-x" data-offer-close aria-label="Close">×</button></div>
    <div class="vg-offer-body">
      <div class="vg-offer-price"><small>From</small><strong>${money(item.price, currency)}</strong><span>${esc(item.delivery || "")}</span></div>
      <p class="vg-offer-text">${esc(item.description || "")}</p>
      ${skillTags(item, esc)}
      <dl class="vg-offer-facts">${facts.map(([term, value]) => `<div><dt>${term}</dt><dd>${value}</dd></div>`).join("")}</dl>
      ${item.linked?.status === "Verified" ? `<div class="vg-offer-cred">
        <span class="vg-offer-cred-mark" aria-hidden="true">✓</span>
        <div><small>Verified credential behind this service</small><b>${esc(item.linked.title)}</b>
          <span>${esc(item.linked.format === "VC" ? "Verifiable Credential" : item.linked.format || "")} · Checked by a VeriGig moderator</span></div>
        ${credentials ? `<a class="vg-btn light small" href="/dashboard/documents/${item.linked.id}?view=1" data-file-view data-kind="credential"
          data-name="${esc(item.linked.title)}" data-format="${esc(item.linked.format || "")}" data-from="${esc(owner)}" data-about="${esc(item.title)}" data-skills="${esc((item.linked.skills || []).join("|"))}">View credential</a>` : ""}
      </div>` : ""}
      <p class="vg-hint">Booking opens a card to describe your project. Payment is held in escrow and released milestone by milestone as you approve the work.</p>
    </div>
    <div class="vg-offer-foot"><button type="button" class="vg-btn light" data-offer-close>Close</button>${profile}${book}</div>
  </article></template>`;
}
const offerButton = (item, esc, label) => `<button type="button" class="vg-offer-open" data-offer-view="offer-${String(item.id || item._id)}">${label || esc(item.title)}</button>`;

// An offering's skill tags (offerings.js), shown on the public profile and in the offering details.
function skillTags(item, esc) {
  const tags = list(item.skills || "");
  return tags.length ? `<div class="vg-tags vg-offer-tags" aria-label="Skill tags">${tags.map(skill => pill(esc(skill), "blue")).join("")}</div>` : "";
}

function offeringMeta(item, esc, currency) {
  return [esc(item.delivery), `${item.milestones} Escrow Milestone${item.milestones === 1 ? "" : "s"}`,
    item.linked ? "Linked: " + esc(item.linked.title) : ""].filter(Boolean).join(" · ");
}

// ---------- Pages ----------

function account(ctx, icon) {
  const { user, csrf, esc, market, extra } = ctx;
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.name;
  const rating = market?.reputation;
  const currency = ctx.config.currency;
  const docs = extra.credentials;
  const shortcut = (glyph, path, text) => `<a href="/dashboard/${path}">${icon(glyph)}${text}${icon("chevron")}</a>`;
  const sub = [user.headline && esc(user.headline), user.city && esc(user.city), user.rate && "Starting at " + money(user.rate, currency) + " / project"].filter(Boolean);
  return `<section class="vg-home vg-page">
    <article class="vg-card vg-hero">
      <div class="profile-portrait vg-portrait">${avatar(user.profilePhoto, fullName, esc, "xl")}
        <button type="button" data-edit="photo" aria-haspopup="dialog" aria-controls="profile-dialog" aria-label="Change profile photo">${icon("camera")}</button></div>
      <div class="vg-hero-text">
        <div class="vg-rowline"><h1>${esc(fullName)}</h1>${extra.verified ? pill("✓ Verified Freelancer", "mint") : pill("Credentials not verified yet", "gold")}
          ${rating ? pill(`${rating.stars.toFixed(1)} ★ (${rating.count} ${rating.count === 1 ? "Review" : "Reviews"})`, "gold") : ""}</div>
        <p class="vg-sub">${sub.join(" · ") || '<a href="/dashboard/edit-profile">Add a headline, city and starting rate</a>'}</p>
        ${user.bio ? `<p class="vg-bio">${esc(user.bio)}</p>` : ""}
      </div>
      <div class="vg-actions"><a class="vg-btn light" href="/dashboard/preview">Preview Public Profile</a>
        <a class="vg-btn black" href="/dashboard/edit-profile">Edit Profile</a></div>
    </article>
    <div class="vg-columns">
      <div class="vg-feed">
        <article class="vg-card"><div class="vg-rowline vg-between"><h2>Verified Documents &amp; Credentials</h2>
          <a class="vg-pill blue" href="/credentials">+ Upload Document (${extra.docCount})</a></div>
          ${docs.map(doc => `<div class="vg-line"><div><button type="button" class="vg-doc-title" data-doc-view="/dashboard/documents/${doc.id}?view=1"
              data-format="${esc(doc.format || "")}" title="Open ${esc(doc.title)}">${esc(doc.title)}</button>
              <small>${doc.title !== doc.submitted ? "Your file: " + esc(doc.submitted) + " · " : ""}${esc(doc.format || "Document")} · Uploaded ${date(doc.createdAt)}</small></div>
            ${pill(statusText[doc.status] || esc(doc.status), statusTone[doc.status])}</div>`).join("") ||
            '<p class="vg-empty">No documents yet. Upload a diploma or certificate to earn a Verified badge.</p>'}
        </article>
        <dialog class="vg-modal vg-doc-modal" id="vg-doc-viewer" aria-labelledby="vg-doc-viewer-title">
          <div class="vg-rowline vg-between"><h2 id="vg-doc-viewer-title">Document</h2><button type="button" class="vg-doc-close" data-doc-close aria-label="Close">×</button></div>
          <div class="vg-doc-body" data-doc-body></div></dialog>
        <article class="vg-card"><div class="vg-rowline vg-between"><h2>Published Skill Offerings (${extra.offerings.length})</h2>
          <a class="vg-link" href="/dashboard/skills">Manage in My Skills →</a></div>
          ${extra.offerings.map(item => `<div class="vg-line"><div><b>${esc(item.title)}</b>
            <small>${item.linked ? "Linked: " + esc(item.linked.title) + " · " : ""}${item.views} client views${item.state === "Paused" ? " · Paused" : ""}</small></div>
            <strong class="vg-price">${money(item.price, currency)}+</strong></div>`).join("") ||
            '<p class="vg-empty">No skill offerings yet. <a href="/dashboard/skills">Publish your first service →</a></p>'}
        </article>
        ${profile.historyPanel(market?.history, "freelancer", esc, null, privacy.preferences(user, "freelancer"))}
      </div>
      <div class="vg-side">
        <article class="vg-card"><h2>Account &amp; Payout Settings</h2>
          <div class="vg-line"><div><small>Email Address</small><b>${esc(user.email)}</b></div>${user.emailVerified !== false ? pill("✓ Verified", "mint") : ""}</div>
          <div class="vg-line"><div><small>Contact Number</small><b>${user.contactPhone ? esc(user.contactPhone) : "Not added"}</b></div>
            <button type="button" class="vg-link" data-edit="contactPhone" aria-haspopup="dialog" aria-controls="profile-dialog">${user.contactPhone ? "Edit" : "Add"}</button></div>
          <div class="vg-line"><div><small>${user.wallet?.kind === "email" ? "Email Wallet (Privy)" : user.wallet?.address ? "MetaMask Wallet" : "Wallet"}</small><b>${user.wallet?.address ? esc(short(user.wallet.address)) : "Not linked"}</b></div>
            ${user.wallet?.address ? pill("Connected", "mint") : '<a class="vg-link" href="/dashboard/edit-profile#wallet">Connect</a>'}</div>
        </article>
        <article class="vg-card"><div class="vg-rowline vg-between"><h2>Verified Client Reviews</h2>${rating ? pill(rating.stars.toFixed(1) + " ★ Avg", "gold") : ""}</div>
          ${rating ? reviewRows(extra.reviews, extra.names, esc) : '<p class="vg-empty">No ratings yet. Reviews appear after clients rate your completed milestones.</p>'}
        </article>
        <article class="vg-card profile-social"><div class="vg-rowline vg-between"><h2>Social links</h2>
          <button type="button" class="vg-link" data-edit="facebook" aria-haspopup="dialog" aria-controls="profile-dialog">${user.socialLinks && Object.keys(user.socialLinks).length ? "Edit links" : "Add links"}</button></div>
          ${profile.socialList(user.socialLinks, esc) || '<p class="vg-empty">Add a social profile to show your work.</p>'}
          <p class="vg-hint">Choose who can see your links in <a href="/dashboard/preferences#privacy-freelancer">Privacy settings</a>.</p>
        </article>
        <nav class="vg-card profile-links" aria-label="Account shortcuts">
          ${shortcut("settings", "preferences", "Personal settings")}${shortcut("profile", "preferences#privacy", "Profile privacy")}
          ${shortcut("Calendar", "preferences#location", "Location and bookings")}${shortcut("shield", "preferences#password", "Change password")}
          ${shortcut("clock", "my-log", "My activity")}
        </nav>
      </div>
    </div>
    ${profile.editor(user, csrf, esc, icon, true, esc(initials(fullName)))}
  </section>`;
}

function editProfile(ctx) {
  const { user, csrf, esc, extra, config } = ctx;
  const docs = extra.credentials;
  const verifiedDocs = docs.filter(doc => doc.status === "Verified").length;
  const pending = docs.filter(doc => doc.status === "Pending").length;
  const field = (label, input, hint = "") => `<label>${label}${input}${hint ? `<span class="vg-hint">${hint}</span>` : ""}</label>`;
  return `<section class="vg-home vg-page">
    ${intro("Edit Freelancer Profile", "Keep your name, bio, skill tags and starting rate up to date. AI matching uses these skill tags together with the tags on your skill offerings.", "",
      '<a class="vg-btn light" href="/dashboard/account">← Back to Profile</a>')}
    <div class="vg-columns">
      <form class="vg-card vg-form" id="freelancer-profile" method="post" action="/dashboard/profile">
        <input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="form" value="freelancer">
        <input type="hidden" name="photo"><input type="hidden" name="removePhoto">
        <div class="vg-photo">
          <span class="vg-photo-frame">${avatar(user.profilePhoto, user.name, esc, "xl")}</span>
          <div><h2>Profile Photo</h2>
            <div class="vg-rowline"><button type="button" class="vg-btn black" data-photo="pick">Upload New Photo</button>
              <button type="button" class="vg-btn light" data-photo="remove" ${user.profilePhoto ? "" : "hidden"}>Remove</button></div>
            <span class="vg-hint">JPG, PNG or WebP up to 5 MB. Cropped to a square.</span>
            <input type="file" hidden accept="image/jpeg,image/png,image/webp"></div>
        </div>
        <div class="vg-grid">
          ${field("First Name", `<input name="firstName" required minlength="2" maxlength="50" autocomplete="given-name" value="${esc(user.firstName || firstName(user.name))}">`)}
          ${field("Last Name", `<input name="lastName" required minlength="2" maxlength="50" autocomplete="family-name" value="${esc(user.lastName || user.name.split(/\s+/).slice(1).join(" "))}">`)}
          ${field("Headline / Role", `<input name="headline" maxlength="80" placeholder="e.g. Full-Stack Web Developer & UI Designer" value="${esc(user.headline || "")}">`)}
          ${field("Starting Project Rate", `<span class="vg-affix"><span>${esc(money(0, config.currency).replace(/[\d.,\s]/g, "") || config.currency)}</span><input name="rate" inputmode="numeric" pattern="[1-9][0-9]{0,8}" data-max="${config.maxBudget}" placeholder="15000" value="${user.rate || ""}"><span>/ project</span></span>`)}
          ${field("Location", `<input name="city" maxlength="80" autocomplete="address-level2" placeholder="e.g. Pangasinan, Philippines" value="${esc(user.city || "")}">`)}
          ${field("Availability", `<select name="availability"><option value="">Not shown</option>${availabilities.map(option =>
            `<option ${user.availability === option ? "selected" : ""}>${option}</option>`).join("")}</select>`)}
          ${field("Contact Number", `<input name="contactPhone" type="tel" inputmode="numeric" minlength="11" maxlength="11" pattern="${phonePattern.source}" placeholder="09123456789" value="${esc(user.contactPhone || "")}">`, "Exactly 11 digits. Privacy settings control who sees it.")}
        </div>
        ${field("Short Bio", `<textarea name="bio" rows="3" maxlength="500" placeholder="What do you build, and how do you work with clients?">${esc(user.bio || "")}</textarea>`)}
        ${(picker => field("Skill Tags <small class=\"vg-field-note\">Used for AI recommendation</small>", `<input type="text" name="jobSkills" maxlength="250" value="${esc(user.jobSkills || "")}"
          placeholder="Separate skills with commas, e.g. React, Tailwind CSS" data-skill-options="${esc(JSON.stringify(picker.options))}" ${picker.free ? "data-skill-free" : ""}
          data-skill-placeholder="Choose the skills you want to be matched on">`,
          "Up to 12. Find Client Projects and clients' Recommended Freelancers match you on these and on your live offerings' tags, so you can be matched before you publish an offering."))(require("./skill-catalog").skillOptions(config))}
        <p class="vg-hint" role="status" data-form-status></p>
        <div class="vg-form-actions"><a class="vg-btn light" href="/dashboard/account">Cancel</a><button class="vg-btn">Save Profile Changes</button></div>
      </form>
      <div class="vg-side">
        <article class="vg-card">${extra.verified ? pill("Verified Account", "mint") : pill(pending ? "Review in progress" : "Not verified yet", "gold")}
          <h2>Verified Documents</h2>
          <p>${extra.verified ? `${verifiedDocs} verified ${verifiedDocs === 1 ? "credential" : "credentials"}. Upload new credentials anytime to add more verified badges.` :
            pending ? "A reviewer is checking your documents. You can add more while you wait." : "Upload a diploma or certificate to unlock skill offerings and the Verified badge."}</p>
          <a class="vg-btn light wide" href="/credentials">Manage Credentials (${extra.docCount}) →</a>
        </article>
        ${walletCard(user, csrf, esc, { title: "Email &amp; Wallet", id: "wallet" }).replace('<p class="vg-hint vg-wallet-note">', `<p class="vg-wallet-email">Email: ${esc(user.email)}${user.emailVerified !== false ? " (✓ Verified)" : ""}</p>$&`)}
      </div>
    </div>
  </section>`;
}

function publicProfile({ view, pub, history, esc, icon, csrf, config, preview }) {
  const currency = config.currency;
  const first = firstName(view.name);
  const rating = pub.reputation;
  const t = pub.trust;
  const sub = [view.headline && esc(view.headline), view.city && esc(view.city), view.availability && esc(view.availability)].filter(Boolean);
  const facts = [t.paid ? `${t.paid} escrow-verified ${t.paid === 1 ? "milestone" : "milestones"} completed` : "",
    pub.credentials.length ? "Credentials verified by VeriGig" : ""].filter(Boolean);
  const hire = view.bookable
    ? preview ? '<span class="vg-btn" aria-disabled="true">Hire with Escrow →</span>' : `<button type="button" class="vg-btn" data-open="book-${view.id}">Hire with Escrow →</button>`
    : '<span class="vg-hint">Not taking direct bookings</span>';
  const book = item => !view.bookable ? "" : preview ? '<span class="vg-btn small" aria-disabled="true">Book with Escrow</span>' :
    `<button type="button" class="vg-btn small" data-open="book-${view.id}" data-offering-pick="${item.id}">Book with Escrow</button>`;
  const details = preview ? [] : [["pin", "City or municipality", view.city], ["phone", "Contact number", view.phone], ["mail", "Email", view.email]].filter(([, , value]) => value);
  const social = preview ? "" : profile.socialList(view.socialLinks, esc);
  return `${preview ? `<div class="vg-preview-bar">${pill("Public Preview", "solid")}
      <span>${view.audience === "private" ? "Your profile is private, so clients can’t open it. Change this in <a href=\"/dashboard/preferences#privacy-freelancer\">Privacy settings</a>." :
        "This is how clients see your verified VeriGig profile."}</span>
      <a class="vg-btn light small" href="/dashboard/account">← Back to My Profile</a></div>` : ""}
    <section class="vg-home vg-page vg-public">
    <article class="vg-card vg-hero">
      ${avatar(view.photo, view.name, esc, "xl")}
      <div class="vg-hero-text">
        <div class="vg-rowline"><h1>${esc(view.name)}</h1>${pub.verified ? pill("✓ Verified Freelancer", "mint") : ""}
          ${view.showRating && rating ? pill(`${rating.stars.toFixed(1)} ★ (${rating.count} ${rating.count === 1 ? "Review" : "Reviews"})`, "gold") : ""}</div>
        ${view.handle ? `<p class="vg-sub">${esc(view.handle)}</p>` : ""}
        ${sub.length ? `<p class="vg-sub">${sub.join(" · ")}</p>` : ""}
        ${facts.length ? `<p class="vg-hint">${facts.join(" · ")}</p>` : ""}
        ${view.bio ? `<p class="vg-bio">${esc(view.bio)}</p>` : ""}
      </div>
      <div class="vg-actions">${preview ? "" : `<a class="vg-btn light" href="/dashboard/inbox?with=${view.id}">Message</a>`}${hire}</div>
    </article>
    ${view.bookable && !preview ? bookingCard(view, pub.offerings, { csrf, esc, config, verified: pub.verified }) : ""}
    <div class="vg-columns">
      <div class="vg-feed">
        <article class="vg-card"${pub.offerings.length > 2 ? ' data-pager="2"' : ""}><h2>Skill Offerings by ${esc(first)}</h2>
          ${pub.offerings.map(item => `<div class="vg-offer is-profile">
            <div class="vg-offer-main">${item.category ? `<span class="vg-offer-cat">${esc(item.category)}</span>` : ""}<b>${offerButton(item, esc)}</b><p>${esc(item.description)}</p>${skillTags(item, esc)}</div>
            <div class="vg-offer-price-tag"><small>From</small><strong class="vg-price">${money(item.price, currency)}</strong></div>
            <div class="vg-offer-bar"><small>${offeringMeta(item, esc, currency)}</small>
              <div class="vg-offer-actions">${offerButton(item, esc, '<span class="vg-btn light small">View details</span>')}${book(item)}</div></div></div>
            ${offerDetails(item, { esc, currency, by: `by ${esc(view.name)}${pub.verified ? " · ✓ Verified freelancer" : ""}`,
              credentials: view.showCredentials, owner: view.name,
              book: !view.bookable ? "" : preview ? '<span class="vg-btn" aria-disabled="true">Book with Escrow</span>'
                : `<button type="button" class="vg-btn" data-offer-book="book-${view.id}" data-offering-pick="${item.id}">Book with Escrow</button>` })}`).join("") ||
            `<p class="vg-empty">${preview ? 'No live skill offerings. <a href="/dashboard/skills">Publish one →</a>' : "No skill offerings listed yet."}</p>`}
          ${pub.offerings.length > 2 ? pager(pub.offerings.length, 2, "Skill offering pages") : ""}
          ${pub.offerings.length && !view.bookable ? `<p class="vg-hint">${preview ? 'Turn on direct bookings in <a href="/dashboard/preferences#location">Location and bookings</a> so clients can book these offerings.' : "This freelancer is not accepting direct bookings right now."}</p>` : ""}
        </article>
        ${view.showCredentials ? `<article class="vg-card"><h2>Verified Credentials (Public Badge Summary)</h2>
          <div class="vg-rowline">${pub.credentials.map(doc => `<a class="vg-pill mint vg-badge-link" href="/dashboard/documents/${doc.id}?view=1" data-file-view data-kind="credential"
            data-name="${esc(doc.title)}" data-format="${esc(doc.format || "")}" data-from="${esc(view.name)}" data-skills="${esc((doc.skills || []).join("|"))}" title="View the verified document">✓ ${esc(doc.title)}</a>`).join("") || '<p class="vg-empty">No verified credentials yet.</p>'}</div>
        </article>` : ""}
        ${profile.historyPanel(history, "freelancer", esc, preview ? null : view.id, null, preview ? "/dashboard/preview" : "")}
      </div>
      <div class="vg-side">
        <article class="vg-card vg-dark">${pill("Escrow Protected Freelancer", "mint")}
          <h2>Why Clients Trust ${esc(first)}</h2>
          <div><span>Dispute-free delivery</span><b>${t.disputeFree == null ? "No finished work yet" : t.disputeFree + "%"}</b></div>
          <div><span>Completed escrow projects</span><b>${t.escrowCompleted} ${t.escrowCompleted === 1 ? "Project" : "Projects"}</b></div>
          <div><span>Payment disputes</span><b>${t.disputes} ${t.disputes === 1 ? "Dispute" : "Disputes"}</b></div>
        </article>
        ${view.showRating ? `<article class="vg-card"><h2>Recent Client Reviews</h2>
          ${reviewRows(pub.reviews, null, esc, true) || '<p class="vg-empty">No reviews yet.</p>'}</article>` : ""}
        ${details.length || social ? `<article class="vg-card profile-contact"><h2>Shared details</h2>
          ${details.map(([glyph, title, value]) => `<div class="vg-line"><div><small>${title}</small><b>${esc(value)}</b></div>${icon(glyph)}</div>`).join("")}
          ${social}</article>` : ""}
        ${preview ? "" : `<details class="vg-card member-report"><summary>Report account</summary>
          <form action="/dashboard/account-reports" method="post">
            <input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="account" value="${view.id}">
            <label>Reason for reporting<textarea name="reason" maxlength="500" rows="4" required></textarea></label>
            <button class="vg-btn">Send to moderators</button>
          </form></details>`}
      </div>
    </div>
  </section>`;
}

function skills(ctx) {
  const { user, csrf, esc, extra, config } = ctx;
  const editing = extra.editing;
  const value = key => esc(String(editing?.[key] ?? ""));
  const currency = config.currency;
  const live = extra.offerings.filter(item => item.state === "Live").length;
  const canPublish = extra.credentials.length > 0;
  const picker = require("./skill-catalog").skillOptions(config);
  const select = (name, options, current) => `<select name="${name}" required>${options.map(([key, label]) =>
    `<option value="${esc(String(key))}" ${String(current) === String(key) ? "selected" : ""}>${esc(label)}</option>`).join("")}</select>`;
  const card = item => `<article class="vg-card vg-offering">
    <div class="vg-rowline vg-between">${item.state === "Live" ? pill("Live &amp; Searchable", "mint") : pill("Paused", "gold")}
      <b>${money(item.price, currency)} starting · ${item.milestones} Milestone${item.milestones === 1 ? "" : "s"}</b></div>
    <h3>${esc(item.title)}</h3>
    ${item.skills ? `<div class="vg-tags">${list(item.skills).map(skill => pill(esc(skill), "blue")).join("")}</div>` :
      '<span class="vg-hint">No skill tags yet. Edit to add them so Find Projects can match on this offering.</span>'}
    ${item.linked ? `<a class="vg-link" href="/credentials">Linked: ${esc(item.linked.title)} (${esc(item.linked.status)})</a>` : '<span class="vg-hint">Linked credential no longer verified. Edit to attach another.</span>'}
    <small>${item.views} client ${item.views === 1 ? "view" : "views"} · ${item.hires} ${item.hires === 1 ? "booking" : "bookings"} · ${esc(item.category)} · ${esc(item.delivery)}</small>
    <div class="vg-rowline">
      <a class="vg-btn light small" href="/dashboard/skills?edit=${item.id}#offering-form">Edit Skill</a>
      <form method="post" action="/dashboard/skills"><input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="id" value="${item.id}">
        <button class="vg-btn light small" name="action" value="${item.state === "Live" ? "pause" : "resume"}">${item.state === "Live" ? "Pause Listing" : "Resume Listing"}</button>
        <button class="vg-btn light small danger" name="action" value="delete" data-confirm="Delete “${esc(item.title)}”? Bookings already made keep their agreed terms.">Delete</button></form>
    </div></article>`;
  return `<section class="vg-home vg-page">
    ${intro("My Skill Offerings", "Post what you can offer so clients can discover you via search and AI recommendations.",
      extra.verified ? pill("✓ Credentials Verified", "mint") : pill("Verify a credential to publish", "gold"))}
    ${!user.bookable ? `<p class="vg-notice">Direct bookings are off, so clients can see your offerings but can’t book them. <a href="/dashboard/preferences#location">Turn on bookings →</a></p>` : ""}
    <div class="vg-columns">
      <form class="vg-card vg-form" id="offering-form" method="post" action="/dashboard/skills">
        <h2>${editing ? "Edit Skill Offering" : "Post a New Skill Offering"}</h2>
        <input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="action" value="save">
        ${editing ? `<input type="hidden" name="id" value="${editing.id}">` : ""}
        <label>What can you do? (Skill Title)<input name="title" required maxlength="90" data-listing-rules="title" data-min="5" data-max="90" placeholder="I can build a responsive business website with React and Tailwind" value="${value("title")}"></label>
        <div class="vg-grid">
          <label>Category${select("category", list(config.categories).map(c => [c, c]), editing?.category)}</label>
          <label>Starting Price (${esc(currency)})<input name="price" type="number" required min="${Math.max(1, config.minBudget)}" max="${config.maxBudget}" step="1" placeholder="15000" value="${value("price")}"></label>
          <label>Estimated Delivery${select("delivery", offerings.deliveries.map(d => [d, d]), editing?.delivery || "7–10 Days")}</label>
          <label>Default Escrow Milestones${select("milestones", Object.entries(offerings.plans), editing?.milestones || 2)}</label>
        </div>
        <label>Service Description<textarea name="description" rows="3" required maxlength="600" data-listing-rules data-min="10" data-max="600" placeholder="What’s included, what you need from the client, and what they receive.">${value("description")}</textarea></label>
        <label>Skill Tags<input type="text" name="skills" required maxlength="250" value="${value("skills")}" placeholder="Separate skills with commas, e.g. React, Tailwind CSS"
          data-skill-options="${esc(JSON.stringify(picker.options))}" ${picker.free ? "data-skill-free" : ""} data-skill-suggest data-skill-placeholder="Choose skill tags for this service"></label>
        <p class="vg-hint">AI suggests tags from your title and description. Find Projects matches client projects to the tags of your live offerings.</p>
        <fieldset class="vg-choices"><legend>Attach Verified Credential (Shown to Clients)</legend>
          ${canPublish ? extra.credentials.map((doc, index) => `<label class="vg-choice"><input type="radio" name="credential" value="${doc.id}" required
            ${(editing ? editing.credential === doc.id : index === 0) ? "checked" : ""}><span>✓ ${esc(doc.title)}</span></label>`).join("") :
            `<p class="vg-empty">Only verified freelancers can publish skill offerings. <a href="/credentials">Upload a credential for review →</a></p>`}
        </fieldset>
        <p class="vg-hint">Bookings from an offering start at its price. Milestones are shown to clients as your proposed payment plan; each accepted booking is funded through escrow before work starts.</p>
        <button class="vg-btn wide" ${canPublish ? "" : "disabled"}>${editing ? "Save Changes" : "Publish Skill Offering →"}</button>
        ${editing ? '<a class="vg-link center" href="/dashboard/skills">Cancel editing</a>' : ""}
      </form>
      <div class="vg-side">
        <h2>Your Live Skill Offerings (${live})</h2>
        ${extra.offerings.length ? require("./client-pages").carousel(extra.offerings.map(card),
            Math.max(0, extra.offerings.findIndex(item => item.id === editing?.id)), 2, "Your skill offerings", "offerings") :
          '<article class="vg-card"><h3>No skill offerings yet</h3><p class="vg-empty">Publish your first service so clients can find and book you.</p></article>'}
        <article class="vg-card vg-dark">${pill("Boost AI Match Score", "violet")}
          <h2>Want to rank higher in client searches?</h2>
          <p>Upload additional diplomas, TESDA certificates, or portfolio proof to strengthen your verified profile.</p>
          <a class="vg-btn white" href="/credentials">Upload More Credentials (${extra.docCount}) →</a>
        </article>
      </div>
    </div>
    ${confirmDialog()}
  </section>`;
}

function confirmDialog() {
  // public/freelancer.js fills in the question, and the button label and tone from the button pressed.
  return `<dialog class="vg-modal vg-confirm" id="vg-confirm" aria-labelledby="vg-confirm-title" aria-describedby="vg-confirm-text">
    <button type="button" class="vg-x" data-close aria-label="Close">×</button>
    <span class="vg-confirm-icon" aria-hidden="true" data-confirm-icon>!</span>
    <span class="vg-confirm-label" data-confirm-label>Please confirm</span>
    <h2 id="vg-confirm-title">Are you sure?</h2><p id="vg-confirm-text" data-confirm-text></p>
    <div class="vg-form-actions"><button type="button" class="vg-btn light" data-close>Cancel</button><button type="button" class="vg-btn" data-confirm-ok>Confirm</button></div>
  </dialog>`;
}

function board(ctx, icon) {
  const { user, csrf, esc, config, market } = ctx;
  const b = market.board;
  const currency = config.currency;
  const verifiedRequired = config.requireCredential && !ctx.extra.verified;
  const query = new URLSearchParams();
  if (market.search) query.set("q", market.search);
  if (b.category) query.set("category", b.category);
  if (b.match) query.set("match", b.match);
  for (const range of b.ranges) query.append("budget", range);
  if (b.saved) query.set("saved", "1");
  if (b.prefunded) query.set("prefunded", "1");
  if (b.milestoned) query.set("milestones", "1");
  const back = query.size ? "?" + query : "";
  const link = (page, label) => { const q = new URLSearchParams(query); q.set("page", page); return `<a class="vg-btn light small" href="/dashboard/board?${esc(q.toString())}">${label}</a>`; };
  const symbol = money(0, currency).replace(/[\d.,\s]/g, "") || currency + " ";
  const hidden = (name, value) => `<input type="hidden" name="${name}" value="${esc(String(value))}">`;
  const card = job => {
    const id = String(job._id);
    const score = b.scores.get(id);
    const view = market.profiles.get(job.owner);
    const steps = job.milestones?.length || 1;
    const own = job.applications.some(a => a.applicant === user.id);
    const report = job.reports?.find(r => r.reporter === user.id);
    const saved = user.savedGigs?.includes(id);
    const skills = list(job.skills || "");
    // With an AI score, the project's skills show inside the AI match panel; otherwise in the tag row.
    const ai = score ? aiTag({ key: id, score, esc, need: skills, have: b.fromOfferings || [],
      line: b.fits.has(id) ? `Fits your offering <b>${esc(b.fits.get(id))}</b>` : "Matched on your offering tags", parts: b.parts?.get(id) && { ...b.parts.get(id), ranking: true }, config,
      vote: voteOf(user.gigFeedback, id), action: "/dashboard/gigs", fields: hidden("csrf", csrf) + hidden("gig", id) + hidden("back", back) }) : null;
    const shown = skills.slice(0, 4);
    const applyAction = own ? '<a class="vg-btn light" href="/dashboard/applications">View proposal</a>' : verifiedRequired ? '<a class="vg-btn" href="/credentials">Verify to apply</a>' :
      `<button type="button" class="vg-btn" data-open="apply-${id}">Apply Now</button>`;
    return `<article class="vg-card vg-project">
      <div class="vg-rowline"><div><h2>${esc(job.title)}</h2>
        <p>${view ? privacy.link(view, esc) : "Private client"}${job.category ? " · " + esc(job.category) : ""}${job.city ? " · " + esc(job.city) : " · Remote"} · Posted ${ago(job.createdAt)}</p></div>
        <div class="vg-pill-row">${b.related?.has(id) ? `<span class="vg-pill vg-related" title="Doesn't name your search words, but its title and description are about the same kind of work">≈ Related to your search</span>` : ""}${ai ? ai.tag : ""}${b.local.has(id) ? pill("In your city", "blue") : ""}${job.prefund?.state === "Held" ? pill("✓ Escrow Prefunded", "mint") : ""}${steps > 1 ? pill(`Milestone Protected · ${steps}`, "blue") : ""}${job.prefund?.state !== "Held" && steps < 2 ? `<span class="vg-pill" title="The client deposits into escrow after hiring, before work starts.">Escrow on hire</span>` : ""}</div></div>
      ${ai ? ai.dialog : ""}
      <p class="vg-brief is-short">${esc(job.brief || "")}</p>
      <div class="vg-rowline"><div class="vg-tags">${shown.map(s => pill(esc(s))).join("")}
        <small>${shown.length ? "· " : ""}${job.applications.length} ${job.applications.length === 1 ? "applicant" : "applicants"}</small></div>
        <b>${money(job.budget, job.currency || currency)} · ${steps} Milestone${steps === 1 ? "" : "s"}</b>
        <form method="post" action="/dashboard/gigs">${hidden("csrf", csrf)}${hidden("gig", id)}${hidden("back", back)}
          <button class="vg-btn light" name="action" value="${saved ? "remove" : "save"}" aria-pressed="${!!saved}">${saved ? "Saved" : "Save"}</button></form>
        <button type="button" class="vg-btn light" data-open="view-${id}">View</button>
        ${applyAction}
      </div>
      ${projectCard(job, ctx, view?.name || "Private client", applyAction,
        report ? `<small>Report status · ${esc(report.outcome)}</small>` : `<button type="button" class="vg-btn light danger" data-open="report-${id}">Report listing</button>`)}
      ${own || verifiedRequired ? "" : applyCard(job, ctx, view?.name)}
      ${report ? "" : modal("report-" + id, "Report “" + esc(job.title) + "”", csrf, id, "report", "Send report", "What should a moderator investigate?")}
    </article>`;
  };
  const radio = (name, val, label, current) => `<label class="vg-check"><input type="radio" form="board-filters" name="${name}" value="${val}" ${current === val ? "checked" : ""}>${label}</label>`;
  return `<section class="vg-home vg-page">
    ${intro("Find Client Projects", "Projects posted by clients, ranked by AI Match: your profile and offering skill tags, what your offerings describe, and the skills on your verified credentials.", "",
      b.matched ? "" : `<a class="vg-pill gold" href="/dashboard/skills">Add skill tags to your skill offerings to get AI matches →</a>`)}
    <form class="vg-card vg-search" id="board-filters" action="/dashboard/board" role="search">
      <input type="search" name="q" maxlength="60" aria-label="Search projects" placeholder="Search by skill, title or what you do (e.g. React, online store, logo for a bakery)…" value="${esc(market.search)}">
      <button class="vg-btn">Search with AI</button>
    </form>
    <div class="vg-chips" role="group" aria-label="Category">${[["", "Best AI Match"], ...list(config.categories).map(c => [c, c])].map(([val, label]) =>
      `<label class="vg-chip"><input type="radio" form="board-filters" name="category" value="${esc(val)}" ${b.category === val ? "checked" : ""}>${esc(label)}</label>`).join("")}</div>
    <div class="vg-board">
      <div class="vg-card vg-filters" role="group" aria-label="Filters">
        <div class="vg-rowline vg-between"><h2>Filters</h2><a class="vg-link" href="/dashboard/board">Reset</a></div>
        <fieldset><legend>AI Match Score</legend>${radio("match", "90", "90%+ Best Fit", b.match)}${radio("match", "80", "80%+ Good Fit", b.match)}${radio("match", "", "All Client Posts", b.match)}</fieldset>
        <fieldset><legend>Budget Range</legend>${[["low", `Under ${symbol}10,000`], ["mid", `${symbol}10,000 – ${symbol}30,000`], ["high", `${symbol}30,000+`]].map(([key, label]) =>
          `<label class="vg-check"><input type="checkbox" form="board-filters" name="budget" value="${key}" ${b.ranges.includes(key) ? "checked" : ""}>${label}</label>`).join("")}</fieldset>
        <fieldset><legend>Payment Protection</legend>
          <label class="vg-check" title="The client has already deposited the first milestone into escrow."><input type="checkbox" form="board-filters" name="prefunded" value="1" ${b.prefunded ? "checked" : ""}>Escrow prefunded</label>
          <label class="vg-check" title="The budget is split into milestones, each funded and released on its own."><input type="checkbox" form="board-filters" name="milestones" value="1" ${b.milestoned ? "checked" : ""}>Milestone protected</label></fieldset>
        <fieldset><legend>Shortlist</legend><label class="vg-check"><input type="checkbox" form="board-filters" name="saved" value="1" ${b.saved ? "checked" : ""}>Saved projects only</label></fieldset>
        ${config.requireCredential ? '<p class="vg-hint">A verified credential is required to apply.</p>' : ""}
        <button class="vg-btn light wide" form="board-filters" data-filter-submit>Apply filters</button>
      </div>
      <div class="vg-feed">
        ${market.rows.map(card).join("") || `<article class="vg-card"><h2>No matching projects</h2><p class="vg-empty">${query.size ? 'Try removing a filter. <a href="/dashboard/board">Reset filters</a>' : "No open client projects yet. Check back soon."}</p></article>`}
        ${market.page > 1 || market.more ? `<div class="vg-rowline vg-between">${market.page > 1 ? link(market.page - 1, "← Previous") : "<span></span>"}${market.more ? link(market.page + 1, "Next →") : ""}</div>` : ""}
      </div>
    </div>
  </section>`;
}

// My applications: each proposal the freelancer sent, with its status and the next step.
// One tab per job posting above a list of job cards (Review Proposals, My Applications). Each card
// becomes a tab panel; public/freelancer.js shows one at a time. Without scripts every card shows.
// `badge(job)` returns { text, tone } for the small label on each tab.
function jobTabs(rows, esc, badge, label = "Job postings", side = false) {
  // A side list (Review Proposals' filter) shows even for one project; a tab bar needs two.
  if (rows.length < (side ? 1 : 2)) return { bar: "", panel: () => "" };
  const bar = `<div class="vg-job-tabs${side ? " is-side" : ""}" role="tablist" aria-label="${esc(label)}" data-job-tabs${side ? ' aria-orientation="vertical"' : ""}>
    ${rows.map((job, index) => { const b = badge(job); return `<button type="button" role="tab" id="tab-job-${job._id}" aria-controls="job-${job._id}"
      aria-selected="${index === 0}" tabindex="${index === 0 ? 0 : -1}" title="${esc(job.title)}">
      <span class="vg-job-tab-text"><span class="vg-job-tab-title">${esc(job.title)}</span>${b?.sub ? `<small class="vg-job-tab-sub">${esc(b.sub)}</small>` : ""}</span>${b ? `<span class="vg-job-tab-badge ${b.tone || ""}">${esc(b.text)}</span>` : ""}</button>`; }).join("")}
  </div>`;
  const panel = job => ` id="job-${job._id}" role="tabpanel" aria-labelledby="tab-job-${job._id}" data-job-panel`;
  return { bar, panel };
}

function applications(ctx) {
  const { user, esc, config, market, csrf } = ctx;
  const currency = config.currency;
  const link = (page, label) => `<a class="vg-btn light small" href="/dashboard/applications?page=${page}">${label}</a>`;
  const card = job => {
    const own = job.applications.find(a => a.applicant === user.id);
    const view = market.profiles.get(job.owner);
    const steps = job.milestones?.length || 1;
    const selected = job.worker === user.id;
    const rejected = own?.status === "Rejected";
    const status = selected ? pill("Selected", "mint") : rejected ? pill("Not selected", "red") : job.state === "Open" ? pill("Awaiting selection", "gold") : pill("Closed");
    const offer = own?.offer, cur = job.currency || currency;
    const answer = decision => `<form method="post" action="/dashboard/jobs"><input type="hidden" name="csrf" value="${csrf}">
      <input type="hidden" name="action" value="answerOffer"><input type="hidden" name="job" value="${job._id}"><input type="hidden" name="decision" value="${decision}">
      <input type="hidden" name="return" value="/dashboard/applications">
      <button class="vg-btn ${decision === "accept" ? "" : "light"} small">${decision === "accept" ? "Accept offer" : "Decline"}</button></form>`;
    const notice = rejected ? `<div class="vg-offer-state red"><b>The client didn't select this proposal${own.reason ? " · " + esc(own.reason) : ""}</b>
        ${own.message ? `<small>“${esc(own.message)}”</small>` : "<small>Keep going: new projects that match your skills appear in Find Projects.</small>"}</div>`
      : offer?.state === "Pending" && job.state === "Open" ? `<div class="vg-offer-state gold is-offer"><div><b>The client made an offer · ${money(offer.amount, cur)} · ${esc(offer.timeline)}</b>
        <small>${esc(offer.note || "")}</small><small>If you accept and they hire you, escrow uses this amount.</small></div>
        <div class="vg-rowline">${answer("decline")}${answer("accept")}</div></div>`
      : offer?.state === "Accepted" ? `<div class="vg-offer-state mint"><b>✓ You accepted the client's offer · ${money(offer.amount, cur)} · ${esc(offer.timeline)}</b><small>Waiting for the client to hire.</small></div>`
      : offer?.state === "Declined" ? `<div class="vg-offer-state"><b>You declined the client's offer of ${money(offer.amount, cur)}</b><small>Your original proposal still stands.</small></div>` : "";
    return `<article class="vg-card vg-project vg-application"${tabs.panel(job)}>
      <div class="vg-rowline"><div><h2>${esc(job.title)}</h2>
        <p>${view ? privacy.link(view, esc) : "Private client"}${job.category ? " · " + esc(job.category) : ""}${job.city ? " · " + esc(job.city) : " · Remote"} · Posted ${ago(job.createdAt)}</p></div>
        ${status}</div>
      <div class="vg-proposal"><small>Your proposal</small><p>${esc(own?.pitch || "")}</p>
        ${own?.bid || own?.timeline ? `<div class="vg-offer-terms">${own.bid ? `<span>Your offer <b>${money(own.bid, job.currency || currency)}</b></span>` : ""}${own.timeline ? `<span>Delivery <b>${esc(own.timeline)}</b></span>` : ""}</div>` : ""}
        ${attachments.links((own?.files || []).map(id => ctx.extra?.files?.get(id)).filter(Boolean), esc, { from: "You", about: job.title })}</div>
      ${notice}
      <div class="vg-rowline"><div class="vg-tags">${list(job.skills || "").slice(0, 4).map(s => pill(esc(s))).join("")}
        <small>· ${job.applications.length} ${job.applications.length === 1 ? "applicant" : "applicants"}</small></div>
        <b>${money(job.budget, job.currency || currency)} · ${steps} Milestone${steps === 1 ? "" : "s"}</b>
        ${view ? `<a class="vg-btn light" href="/dashboard/inbox?with=${job.owner}">Message</a>` : ""}${selected ? '<a class="vg-btn" href="/dashboard/contracts">View milestone</a>' : ""}
      </div>
    </article>`;
  };
  const tabs = jobTabs(market.rows, esc, job => {
    const own = job.applications.find(a => a.applicant === user.id);
    return job.worker === user.id ? { text: "Selected", tone: "mint" } : own?.status === "Rejected" ? { text: "Not selected", tone: "red" }
      : own?.offer?.state === "Pending" && job.state === "Open" ? { text: "Offer", tone: "gold" } : job.state === "Open" ? { text: "Pending", tone: "" } : { text: "Closed", tone: "" };
  }, "Your applications", true);
  return `<section class="vg-home vg-page">
    ${intro("My Applications", "Track the proposals you have sent and see which projects you were selected for.", "",
      '<a class="vg-btn" href="/dashboard/board">Find Projects</a>')}
    <div class="vg-apps${tabs.bar ? " has-filter" : ""}">
    ${tabs.bar ? `<div class="vg-apps-filter" role="region" aria-label="Filter by job"><h2>Jobs you applied to <small>${market.rows.length}</small></h2>${tabs.bar}</div>` : ""}
    <div class="vg-feed">
      ${market.rows.map(card).join("") || `<article class="vg-card"><h2>No applications yet</h2><p class="vg-empty">Proposals you send from Find Projects appear here. <a href="/dashboard/board">Browse projects</a></p></article>`}
      ${market.page > 1 || market.more ? `<div class="vg-rowline vg-between">${market.page > 1 ? link(market.page - 1, "← Previous") : "<span></span>"}${market.more ? link(market.page + 1, "Next →") : ""}</div>` : ""}
    </div>
    </div>
  </section>`;
}

// My projects: every project the freelancer was hired for, filtered by status, with search.
function projects(ctx, groups) {
  const seen = new Set();
  const { esc, csrf, config, work } = ctx;
  const currency = config.currency;
  const { status, search, counts } = work;
  const tone = state => groups.completed.includes(state) ? "mint" : [...groups.cancelled, ...groups.dropped].includes(state) ? "" :
    ["Disputed", "Revision requested"].includes(state) ? "red" : state === "Submitted" ? "gold" : "blue";
  const label = state => state === "Dropped" ? "Dropped by agreement" : groups.cancelled.includes(state) ? "Cancelled · " + state : state;
  const url = (key, page = 1) => {
    const q = new URLSearchParams();
    if (key) q.set("status", key);
    if (search) q.set("q", search);
    if (page > 1) q.set("page", page);
    return "/dashboard/projects" + (q.size ? "?" + esc(q.toString()) : "");
  };
  const tabs = [["", "All", counts.all], ["progress", "In progress", counts.progress], ["completed", "Completed", counts.completed], ["dropped", "Dropped", counts.dropped]];
  // A milestone isn't rated on its own: its project is, once (see drop.js).
  const rate = job => job.parent ? (job.project?.clientRating != null ? `<small>Project rating · ★ ${esc(job.project.clientRating)}/5</small>`
      : job.project?.rateable ? rateButton({ ...job.project, title: job.project.title + " · whole project" }) : "")
    : !["Completed", "Dropped"].includes(job.state) && !(job.bookingType && ["Expired", "Declined", "Withdrawn"].includes(job.state)) ? ""
    : job.clientRating != null ? `<small>Your rating · ★ ${esc(job.clientRating)}/5</small>` : rateButton(job);
  const rateButton = job =>
    `<button class="vg-btn light" data-open="rate-${job._id}">Rate client</button>
    <dialog class="vg-modal" id="rate-${job._id}" aria-labelledby="rate-${job._id}-title"><h2 id="rate-${job._id}-title">Rate the client</h2>
      <p>${esc(job.title)}</p>
      <form method="post" action="/dashboard/jobs"><input type="hidden" name="csrf" value="${csrf}">
        <input type="hidden" name="action" value="rate"><input type="hidden" name="job" value="${job._id}"><input type="hidden" name="block" value="${job.chain?.length || 0}">
        <fieldset class="vg-stars"><legend>Your rating</legend>${[1, 2, 3, 4, 5].map(n =>
          `<label><input type="radio" name="rating" value="${n}" required aria-label="${n} out of 5"><span>${n} ★</span></label>`).join("")}</fieldset>
        <p class="vg-hint">You can submit once. Your rating can't be changed afterward.</p>
        <div><button type="button" class="vg-btn light" data-close>Cancel</button><button class="vg-btn">Submit rating</button></div>
      </form></dialog>`;
  const card = job => {
    const view = work.profiles.get(job.owner);
    const steps = job.milestones?.length || 1;
    const kind = job.bookingType ? "Booking" : job.parent ? "Milestone" : "Project";
    const active = groups.progress.includes(job.state);
    return `<article class="vg-card vg-project" id="rating-${job._id}">
      <div class="vg-rowline"><div><h2>${esc(job.title)}</h2>
        <p>${view ? privacy.link(view, esc) : "Private client"} · ${kind}${job.category ? " · " + esc(job.category) : ""}${job.city ? " · " + esc(job.city) : ""} · Updated ${ago(job.updatedAt)}</p></div>
        ${pill(esc(label(job.state)), tone(job.state))}</div>
      ${job.brief ? `<p class="vg-brief">${esc(job.brief)}</p>` : ""}
      <div class="vg-rowline"><div class="vg-tags">${list(job.skills || "").slice(0, 4).map(s => pill(esc(s))).join("")}</div>
        <b>${money(job.budget, job.currency || currency)} · ${steps} Milestone${steps === 1 ? "" : "s"}</b>
        ${view ? `<a class="vg-btn light" href="/dashboard/inbox?with=${job.owner}">Message</a>` : ""}${require("./project-history").view(work.history, job, { esc, client: false, config, seen })}${active ? '<a class="vg-btn" href="/dashboard/contracts">View in Escrow</a>' : rate(job)}
      </div>
    </article>`;
  };
  const filtered = status || search;
  return `<section class="vg-home vg-page">
    ${intro("My Projects", "Every project you've been hired for: in progress, completed and dropped.", "",
      '<a class="vg-btn light" href="/dashboard/contracts">Go to Escrow</a>')}
    <form class="vg-card vg-search" action="/dashboard/projects" role="search">
      ${status ? `<input type="hidden" name="status" value="${status}">` : ""}
      <input type="search" name="q" maxlength="60" aria-label="Search projects" placeholder="Search your projects by title or skill…" value="${esc(search || "")}">
      <button class="vg-btn">Search</button>${search ? `<a class="vg-link" href="${url(status)}">Clear</a>` : ""}
    </form>
    <nav class="vg-chips" aria-label="Project status">${tabs.map(([key, name, n]) =>
      `<a class="vg-chip" href="${url(key)}" ${status === key ? 'aria-current="page"' : ""}>${name} <span>${n || 0}</span></a>`).join("")}</nav>
    <div class="vg-feed">
      ${work.rows.map(card).join("") || `<article class="vg-card"><h2>${filtered ? "No matching projects" : "No projects yet"}</h2>
        <p class="vg-empty">${filtered ? `Try another search or status. <a href="/dashboard/projects">Show all projects</a>` : 'Projects appear here once a client selects you or accepts a booking. <a href="/dashboard/board">Find Projects</a>'}</p></article>`}
      ${work.page > 1 || work.more ? `<div class="vg-rowline vg-between">${work.page > 1 ? `<a class="vg-btn light small" href="${url(status, work.page - 1)}">← Previous</a>` : "<span></span>"}${work.more ? `<a class="vg-btn light small" href="${url(status, work.page + 1)}">Next →</a>` : ""}</div>` : ""}
    </div>
  </section>`;
}

// ---------- Card forms: Apply (freelancer → project) and Book (client → freelancer) ----------

const attachments = require("./attachments");
const manilaDay = date => new Date(+date + 8 * 3600000).toISOString().slice(0, 10);

// Apply Now: the project's deal (budget, milestones, skills) at the top, then the freelancer's cover
// letter, offered amount, delivery time and portfolio files.
// The proposal card form, shared by Find Projects and the dashboard's recommended projects.
// View: the whole project in a popup (description, skills, milestones with their tasks and
// deadlines), so Apply Now's card only holds the proposal form. `action` is the footer button.
function projectCard(job, ctx, client, action = "", report = "") {
  const { esc, config } = ctx;
  const id = String(job._id);
  const currency = job.currency || config.currency;
  const steps = job.milestones?.length ? job.milestones : [{ title: "Full project", budget: job.budget }];
  const skills = list(job.skills || "");
  const count = job.applications?.length || 0;
  return `<dialog class="vg-modal vg-card-form vg-project-view" id="view-${id}" aria-labelledby="view-${id}-title">
    <div class="vg-form-head"><div><small>Project details</small><h2 id="view-${id}-title">${esc(job.title)}</h2>
      <p>${[client ? esc(client) : "", job.category ? esc(job.category) : "", job.city ? esc(job.city) : "Remote", job.createdAt ? "Posted " + ago(job.createdAt) : "",
        `${count} ${count === 1 ? "applicant" : "applicants"}`].filter(Boolean).join(" · ")}</p></div>
      <button type="button" class="vg-x" data-close aria-label="Close">×</button></div>
    <div class="vg-deal">
      <div><small>Posted budget</small><b>${money(job.budget, currency)}</b></div>
      <div><small>Escrow milestones</small><b>${steps.length}</b></div>
      <div><small>Payment</small><b>${job.prefund?.state === "Held" ? "✓ Prefunded" : "Funded on hire"}</b></div>
    </div>
    <section class="vg-pv-section"><h3>Description</h3>
      ${job.brief ? `<p class="vg-pv-brief">${esc(job.brief)}</p>` : '<p class="vg-empty">The client didn’t add a description.</p>'}</section>
    ${skills.length ? `<section class="vg-pv-section"><h3>Required skills</h3><div class="vg-tags">${skills.map(s => pill(esc(s))).join("")}</div></section>` : ""}
    <section class="vg-pv-section"><h3>Milestones</h3>
      <ol class="vg-deal-steps">${steps.map(step => `<li><span>${esc(step.title)}${step.dueDays ? `<small class="vg-deal-due">Due ${step.dueDays} day${step.dueDays === 1 ? "" : "s"} after hire</small>` : ""}${
        step.tasks?.length ? `<ul class="vg-deal-tasks">${step.tasks.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}</span><b>${money(step.budget, currency)}</b></li>`).join("")}</ol></section>
    <div class="vg-form-actions">${report ? `<span class="vg-pv-report">${report}</span>` : ""}<button type="button" class="vg-btn light" data-close>Close</button>${action}</div>
  </dialog>`;
}

function applyCard(job, ctx, client, back = "/dashboard/board") {
  const { csrf, esc, config } = ctx;
  const id = String(job._id);
  const currency = job.currency || config.currency;
  const steps = job.milestones?.length ? job.milestones : [{ title: "Full project", budget: job.budget }];
  return `<dialog class="vg-modal vg-card-form" id="apply-${id}" aria-labelledby="apply-${id}-title">
    <div class="vg-form-head"><div><small>Send a proposal</small><h2 id="apply-${id}-title">${esc(job.title)}</h2>
      <p>${client ? esc(client) + " · " : ""}${job.category ? esc(job.category) + " · " : ""}${job.city ? esc(job.city) : "Remote"}</p></div>
      <button type="button" class="vg-x" data-close aria-label="Close">×</button></div>
    <div class="vg-deal">
      <div><small>Posted budget</small><b>${money(job.budget, currency)}</b></div>
      <div><small>Escrow milestones</small><b>${steps.length}</b></div>
      <div><small>Payment</small><b>${job.prefund?.state === "Held" ? "✓ Prefunded" : "Funded on hire"}</b></div>
    </div>
    <div class="vg-apply-more"><span>Full description, milestones and tasks</span><button type="button" class="vg-link" data-open="view-${id}">View project details →</button></div>
    <form method="post" action="/dashboard/jobs" class="vg-form">
      <input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="action" value="apply">
      <input type="hidden" name="job" value="${id}"><input type="hidden" name="return" value="${esc(back)}">
      <label>Cover letter<textarea name="note" rows="5" required maxlength="1000" data-listing-rules data-min="10" data-max="1000"
        placeholder="How you'll approach it, similar work you've done, and what you need from the client."></textarea></label>
      <div class="vg-grid">
        <label>Your offer (${esc(currency)})<input type="number" name="bid" required step="1" min="${Math.max(1, config.minBudget)}" max="${config.maxBudget}" value="${job.budget}"></label>
        <label>Estimated delivery<select name="timeline">${offerings.deliveries.map(d => `<option${d === "7–10 Days" ? " selected" : ""}>${d}</option>`).join("")}</select></label>
      </div>
      <p class="vg-hint">If you're hired, escrow uses the posted budget and milestones. Your offer tells the client what you'd charge, so agree any change by message first.</p>
      ${attachments.picker(esc, "Portfolio or work samples (optional)")}
      <div class="vg-form-actions"><button type="button" class="vg-btn light" data-close>Cancel</button><button type="submit" class="vg-btn">Send proposal →</button></div>
    </form></dialog>`;
}

// Book with Escrow: pick one of the freelancer's live offerings (or a custom request), describe the
// work, set the budget (at least the offering's price), choose when it starts, and attach files.
function bookingCard(view, items, ctx) {
  const { csrf, esc, config, verified, back = `/dashboard/member?role=freelancer&id=${view.id}` } = ctx;
  const currency = config.currency;
  const min = Math.max(1, config.minBudget, config.minimumDeposit);
  const tomorrow = manilaDay(Date.now() + 86400000);
  // Laid out like the Send Proposal card: who and what at the top, the deal and its escrow
  // milestones (which follow the chosen service and budget), the service description, then the form.
  return `<dialog class="vg-modal vg-card-form" id="book-${view.id}" aria-labelledby="book-${view.id}-title" data-booking-card
    data-currency="${esc(currency)}">
    <div class="vg-form-head"><div><small>Book with escrow</small><h2 id="book-${view.id}-title">Book ${esc(view.name)}</h2>
      <p>${[verified ? "✓ Verified freelancer" : "", view.city ? esc(view.city) : "", "Accepts or declines your request"].filter(Boolean).join(" · ")}</p></div>
      <button type="button" class="vg-x" data-close aria-label="Close">×</button></div>
    <div class="vg-deal">
      <div><small data-deal-label>Your budget</small><b data-deal-price>Set below</b></div>
      <div><small>Delivery</small><b data-deal-delivery>Agree by message</b></div>
      <div><small>Escrow</small><b>After they accept</b></div>
    </div>
    <ol class="vg-deal-steps" data-deal-steps></ol>
    <p class="vg-deal-brief" data-deal-brief hidden></p>
    <form method="post" action="/dashboard/jobs" class="vg-form">
      <input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="action" value="book">
      <input type="hidden" name="worker" value="${view.id}"><input type="hidden" name="return" value="${esc(back)}">
      <label>Service<select name="offering" data-offering>
        <option value="" data-min="${min}" data-milestones="1">Custom request</option>
        ${items.map(item => `<option value="${item.id}" data-min="${Math.max(min, item.price)}" data-title="${esc(item.title)}" data-delivery="${esc(item.delivery)}" data-milestones="${item.milestones}" data-description="${esc(item.description || "")}">${esc(item.title)} · from ${money(item.price, currency)}</option>`).join("")}
      </select></label>
      <label>Project title<input name="title" required maxlength="90" data-listing-rules="title" data-min="5" data-max="90" placeholder="Logo and brand kit for my bakery"></label>
      <label>Project details<textarea name="note" rows="5" required maxlength="1000" data-listing-rules data-min="10" data-max="1000"
        placeholder="What you need, what the freelancer should deliver, and how you'll decide it's done."></textarea></label>
      <div class="vg-grid">
        <label>Your budget (${esc(currency)})<input type="number" name="budget" required step="1" min="${min}" max="${config.maxBudget}" data-budget></label>
        <label>Booking type<select name="mode" data-mode><option value="today">Same day</option><option value="scheduled">Schedule for later</option></select></label>
        <label data-date hidden>Start date<input type="date" name="date" min="${tomorrow}" disabled required></label>
        <label>Start time (Manila)<input type="time" name="time" required></label>
      </div>
      <p class="vg-hint">A booking is one escrow payment. You fund it only after the freelancer accepts, and it's released when you approve the work.${config.fee ? ` Service fee: ${config.fee}% of the freelancer's award, in test credits.` : ""}</p>
      ${attachments.picker(esc, "Reference files (optional)", "briefs, mockups or examples")}
      <div class="vg-form-actions"><button type="button" class="vg-btn light" data-close>Cancel</button><button type="submit" class="vg-btn">Request booking →</button></div>
    </form></dialog>`;
}

function modal(id, title, csrf, job, action, button, label) {
  return `<dialog class="vg-modal" id="${id}" aria-labelledby="${id}-title"><h2 id="${id}-title">${title}</h2>
    <form method="post" action="/dashboard/jobs"><input type="hidden" name="csrf" value="${csrf}">
      <input type="hidden" name="action" value="${action}"><input type="hidden" name="job" value="${job}">
      <label>${label}<textarea name="note" maxlength="1000" rows="5" required></textarea></label>
      <div><button type="button" class="vg-btn light" data-close>Cancel</button><button class="vg-btn">${button}</button></div>
    </form></dialog>`;
}

// Escrow & Payouts: one project at a time. Every project is in the page, so public/motion.js
// switches between them without loading; the links work without it. Each project has a
// card per milestone. Active milestones carry their escrow controls; paid ones their receipt.
// The project switcher, dark project header and milestone cards of the Escrow page. Shared by the
// freelancer page (role "freelancer") and the client page (role "client"); `controls` maps each active
// milestone id to its escrow actions (submit, fund, approve, dispute…). Returns { main, help }.
function escrowBoard(ctx, controls, role = "freelancer") {
  const { esc, extra, config } = ctx;
  const client = role === "client";
  const currency = config.currency;
  const groups = extra.groups || [], project = extra.project;
  const tail = hash => hash ? esc(hash.slice(0, 6) + "…" + hash.slice(-4)) : "";
  const day = date => date ? new Date(date).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric" }) : "";
  // Refunded: a Sepolia milestone the freelancer handed back (refundByFreelancer).
  const done = m => ["Completed", "Resolved", "Refunded"].includes(m.state);
  const names = { fund: "Deposit locked", accept: client ? "Released to freelancer" : "Released to you", resolve: "Settled by moderator", dispute: "Dispute opened",
    withdrawDispute: "Dispute withdrawn", dismiss: "Dispute closed by moderator", migrateClose: "Older escrow contract closed",
    create: "Escrow contract created", deliver: "Work submitted", revise: "Changes requested", claimAfterReview: client ? "Released after the review window" : "Collected after the review window",
    refundByFreelancer: client ? "Refunded to you by the freelancer" : "Refunded to the client",
    migrateFund: "Re-locked in current contract", migrateDeliver: "Submission carried over",
    dropFreeze: "Frozen to drop the project", dropRefund: client ? "Refunded to you (project dropped)" : "Refunded to the client (project dropped)" };
  const pay = m => money(m.budget, m.currency || currency);
  // An Etherscan-style transaction receipt for each escrow step of a milestone, in a popup.
  const roleName = { client: "Client", freelancer: "Freelancer", moderator: "Moderator" };
  const stamp = d => d ? new Date(d).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "medium" }) + " (Manila)" : "";
  const receipt = m => {
    if (!m.chain?.length) return "";
    const id = `receipt-${m._id}`;
    // A refund (drop, freelancer refund, or a 0% settlement) shows what went back to the client.
    const refundTx = tx => tx.action === "dropRefund" || (tx.refunded > 0 && !tx.released);
    const value = tx => ["fund", "migrateFund"].includes(tx.action) ? credits(tx.locked, currency) : refundTx(tx) ? credits(tx.refunded, currency) : tx.released != null ? credits(tx.released, currency) : credits(0, currency);
    const rows = m.chain.map(tx => `<section class="vg-txr-tx">
        <div class="vg-txr-title"><b>${esc(names[tx.action] || tx.action)}</b><span class="vg-txr-ok">✓ Success</span></div>
        <dl>
          <dt>Transaction hash</dt><dd><code>${esc(tx.hash || "")}</code>${require("./chain-escrow").explorerTx(tx.network === "sepolia" && tx.hash) ? ` <a href="${esc(require("./chain-escrow").explorerTx(tx.hash))}" target="_blank" rel="noopener noreferrer">View on Etherscan ↗</a>` : ""}</dd>
          <dt>Block</dt><dd>${esc(String(tx.block ?? ""))}</dd>
          <dt>Timestamp</dt><dd>${esc(stamp(tx.at))}</dd>
          <dt>From</dt><dd>${esc(roleName[tx.role] || tx.role || "")} account</dd>
          <dt>To</dt><dd><code>${esc(tx.address || "")}</code> <small>Escrow contract</small></dd>
          <dt>Value</dt><dd><b>${value(tx)}</b>${["fund", "migrateFund"].includes(tx.action) ? " <small>locked</small>" : refundTx(tx) ? " <small>refunded</small>" : tx.released != null ? " <small>released</small>" : ""}</dd>
        </dl></section>`).join("");
    return `<button type="button" class="vg-btn light small" data-dialog="${id}">View Etherscan Receipt</button>
    <dialog class="vg-modal vg-card-form vg-txr" id="${id}" aria-labelledby="${id}-title">
      <div class="vg-form-head"><div><small>Transaction receipt</small><h2 id="${id}-title">${esc(m.name || m.title || "Milestone")}</h2>
        <p>${m.chain.length} ${m.chain.length === 1 ? "transaction" : "transactions"} on this milestone's escrow contract.</p></div>
        <button type="button" class="vg-x" data-dismiss aria-label="Close">×</button></div>
      ${rows}
      <p class="vg-hint">${m.network === "sepolia" ? "Recorded on the Ethereum Sepolia test network with vCRD test credits, which have no cash value. Each transaction links to its public Etherscan page." :
        "Recorded on VeriGig's local test chain (a simulated Ethereum network) with test credits. It isn't published to Sepolia, so these hashes won't be found on etherscan.io."}</p>
      <div class="vg-form-actions"><button type="button" class="vg-btn" data-dismiss>Close</button></div>
    </dialog>`;
  };
  const waits = (m, previous) => m.state === "Awaiting deposit" && previous && !done(previous);
  const status = (m, previous) => {
    if (m.state === "Completed") return pill(client ? "✓ Released" : "✓ Paid", "mint");
    if (m.state === "Resolved") return pill("Settled by moderator", "mint");
    if (m.state === "Refunded") return pill(client ? "✓ Refunded to you" : "Refunded to client", "blue");
    if (m.state === "Submitted") return pill(client ? "Submitted · Needs your approval" : "Submitted · Waiting for approval", "gold");
    if (m.state === "Revision requested") return pill("Locked · Revision requested", "gold");
    if (m.state === "Disputed") return pill("Disputed · Frozen", "red");
    if (m.state === "In progress") return pill("Locked · In progress", "gold");
    if (m.state === "Awaiting deposit") return pill(waits(m, previous) ? "Upcoming" : client ? "Awaiting your deposit" : "Awaiting client deposit", "blue");
    return pill(esc(m.state));
  };
  const words = m => {
    if (client) return {
      Submitted: `The freelancer submitted this milestone. Review the delivery, then approve to release ${pay(m)} or request changes.`,
      "Revision requested": "You asked for changes. The freelancer will resubmit for your review.",
      Disputed: "This milestone is frozen while a moderator reviews the dispute.",
      "Awaiting deposit": `Deposit ${pay(m)} into escrow so the freelancer can start this milestone.`,
    }[m.state] || `The freelancer is working on this milestone. ${pay(m)} stays locked until you approve the delivery.`;
    return { Submitted: "Your work is with the client for review. Approval releases the payout.",
      Disputed: "This milestone is frozen while a moderator reviews the dispute." }[m.state]
      || `Upload your deliverable link or files so the client can review and release your ${pay(m)} payout.`;
  };
  const milestone = (project, m, i, all) => {
    const previous = all[i - 1], last = m.chain?.at(-1);
    const label = all.length > 1 ? `Milestone ${i + 1} · ${esc(m.name)}` : project.booking ? "Booking" : "Full project payment";
    const amount = `<b>${client ? "Amount" : "Payout"}: ${pay(m)}</b>`;
    let body;
    if (done(m)) body = `<p>${m.state === "Completed" ? (client ? "You approved this" : "Approved by the client") : m.state === "Refunded" ? (client ? "The freelancer refunded this" : "You refunded this") : "Settled by a moderator"}${last?.at ? " on " + day(last.at) : ""}. ${m.state === "Refunded" ? "Refunded " + credits(last?.refunded, currency) : "Released " + credits(last?.released, currency)}${last?.hash ? ` (Tx ${tail(last.hash)})` : ""}.</p>
      <div class="vg-rowline vg-between">${amount}${receipt(m)}</div>`;
    else if (m.state === "Awaiting deposit" && (!client || waits(m, previous))) body = `<p>${waits(m, previous)
        ? `Starts after Milestone ${i}. ${client ? "You deposit it into escrow once that milestone is done." : "The client deposits it into escrow before you begin."}`
        : "The client deposits this milestone into escrow before you begin."}</p>
      <div class="vg-rowline vg-between">${amount}<span class="vg-btn light small" aria-disabled="true">${waits(m, previous) ? `Starts after Milestone ${i}` : "Waiting for deposit"}</span></div>`;
    else body = `<div class="vg-rowline vg-between vg-ms-summary"><p>${words(m)}</p>${amount}</div>
      <div class="vg-ms-controls">${controls.get(String(m._id)) || ""}</div>`;
    // How far the payment has come. motion.js plays the steps reached since the last visit.
    const stage = { "Awaiting deposit": 0, "In progress": 1, "Revision requested": 1, Disputed: 1, Submitted: 2, Completed: 3, Resolved: 3 }[m.state];
    const steps = stage === undefined ? "" : `<ol class="vg-progress" data-steps="${m._id}" data-stage="${stage}" aria-label="Milestone progress">${
      ["Funded", "Submitted", m.state === "Resolved" ? "Settled" : "Released"].map((name, n) => `<li${n < stage ? ' class="is-on"' : ""}>
        <i aria-hidden="true"><svg viewBox="0 0 16 16"><path pathLength="1" d="M4 8.4l2.7 2.7L12 5.6"/></svg></i><span>${name}<span class="sk-say">${n < stage ? " (done)" : " (not yet)"}</span></span></li>`).join("")}</ol>`;
    return `<article class="vg-card vg-milestone ${done(m) ? "is-done" : m.state === "Awaiting deposit" && !(client && !waits(m, previous)) ? "is-upcoming" : "is-active"}" id="ms-${m._id}">
      <div class="vg-rowline vg-between"><h2>${label}</h2>${status(m, previous)}</div>${steps}${milestonePlan(m, { client, done: done(m), esc, csrf: ctx.csrf })}${body}</article>`;
  };
  let main = client
    ? '<article class="vg-card"><h2>No active escrow projects</h2><p class="vg-empty">Projects appear here with their milestones once you hire a freelancer. <a href="/dashboard/job-posting">Post a job</a> or <a href="/dashboard/talent">find talent →</a></p></article>'
    : '<article class="vg-card"><h2>No active escrow projects</h2><p class="vg-empty">Projects you’re hired for appear here with their milestones once the client selects you. <a href="/dashboard/board">Find Projects →</a></p></article>';
  let help = "";
  const link = g => `/dashboard/contracts?project=${g.key}`;
  // One project's header, milestones and drop section. Only the chosen one is shown.
  const panel = g => {
    const all = g.milestones;
    const sums = all.reduce((sum, m) => { const last = m.chain?.at(-1); sum.total += m.budget || 0; sum.paid += (last?.released || 0) / 100; sum.locked += (last?.locked || 0) / 100; return sum; }, { total: 0, paid: 0, locked: 0 });
    const current = all.find(m => !done(m) && m.state !== "Awaiting deposit") || all.find(m => !done(m));
    const contract = (current || all.at(-1))?.chain?.at(-1)?.address;
    const other = client ? `Freelancer: ${esc(extra.names?.get(g.worker)?.name || "Private freelancer")}`
      : `Client: ${esc(extra.names?.get(g.owner)?.name || "Private client")}`;
    const off = g === project ? "" : " hidden";
    if (current && current.state !== "Awaiting deposit" && !done(current))
      help += `<a class="vg-btn light small gold" href="#ms-${current._id}" data-help="ms-${current._id}" data-project="${g.key}"${off}>Need Help / Report Issue</a>`;
    return `<section class="vg-escrow-project" id="project-${g.key}" data-project="${g.key}" aria-label="${esc(g.title)}"${off}><article class="vg-escrow-head">
        <div><h2>${esc(g.title)}</h2><p>${other}${contract ? ` · Escrow contract: <code title="${esc(contract)}">${tail(contract)}</code>` : ""}</p></div>
        <div class="vg-escrow-total"><strong>${money(sums.total, g.currency || currency)} Total Escrow</strong>
          <small>${money(sums.paid, g.currency || currency)} ${client ? "Released" : "Paid"} · ${money(sums.locked, g.currency || currency)} Locked</small></div>
      </article>${all.map((m, i) => milestone(g, m, i, all)).join("")}${require("./drop").panel(g, role, esc, ctx.csrf).replace(' id="drop"', g === project ? ' id="drop"' : "")}</section>`;
  };
  if (project) {
    const at = groups.indexOf(project);
    const step = (g, sign, name) => `<a class="vg-btn light small" ${g ? `href="${link(g)}"` : 'aria-disabled="true"'} aria-label="${name} project">${sign}</a>`;
    const nav = groups.length > 1 ? `<nav class="vg-proj-nav" aria-label="Escrow projects">
      ${step(groups[at - 1], "‹", "Previous")}
      <div class="vg-chips">${groups.map(g => `<a class="vg-chip" href="${link(g)}" aria-controls="project-${g.key}" ${g === project ? 'aria-current="page"' : ""}>${esc(g.title)}</a>`).join("")}</div>
      <small>Project ${at + 1} of ${groups.length}</small>
      ${step(groups[at + 1], "›", "Next")}
    </nav>` : "";
    main = nav + groups.map(panel).join("") + confirmDialog();
  }
  return { main, help };
}

function contracts(ctx, controls) {
  const { user, csrf, esc, extra, config } = ctx;
  const e = extra.escrow, t = extra.trust;
  const currency = config.currency;
  const { main, help } = escrowBoard(ctx, controls, "freelancer");
  return `<section class="vg-home vg-page">
    ${intro("My Escrow &amp; Payouts", "Milestone payments are locked in simulated escrow before work starts and released when the client approves your work.", pill("Simulated escrow · Test credits", "mint"))}
    <div class="vg-metrics three">
      ${metric("Locked in Escrow", credits(e.locked, currency), `Across ${e.projects} active ${e.projects === 1 ? "project" : "projects"}`, "mint")}
      ${metric("Waiting for Approval", money(e.waiting, currency), `${e.submitted || 0} ${e.submitted === 1 ? "milestone" : "milestones"} submitted for review`, "gold")}
      ${metric("Total Paid Out", credits(e.released, currency), `${t.paid} paid ${t.paid === 1 ? "milestone" : "milestones"} · ${t.disputes} ${t.disputes === 1 ? "dispute" : "disputes"}`, "blue", "/dashboard/earnings")}
    </div>
    <div class="vg-columns">
      <div class="vg-escrow-list">${main}</div>
      <div class="vg-side">
        ${walletCard(user, csrf, esc, { actions: help })}
        <article class="vg-card"><h2>On-chain Payouts</h2>${payoutRows(extra.payouts, extra.names, esc, currency)}</article>
      </div>
    </div>
  </section>`;
}

function analytics(ctx) {
  const { esc, extra, config, work } = ctx;
  const currency = config.currency;
  const stats = work.stats || {};
  const t = extra.trust, rating = extra.reputation;
  const series = extra.series;
  const [previous, current] = extra.allSeries.slice(-2).map(m => m.total);
  const change = previous ? Math.round((current - previous) / previous * 100) : null;
  const peak = series.reduce((best, m) => m.total > best.total ? m : best, series[0]);
  const max = Math.max(1, ...series.map(m => m.total));
  const total = series.reduce((sum, m) => sum + m.total, 0);
  const span = `${series[0].label} – ${series.at(-1).label} ${series.at(-1).key.slice(0, 4)}`;
  const bars = series.map((m, index) => {
    const last = index === series.length - 1;
    const labelled = m.total && (m === peak || last);
    return `<div class="vg-bar" tabindex="0" aria-label="${m.label}: ${credits(m.total, currency)}">
      <span class="vg-bar-tip" role="tooltip">${m.label}${last ? " (this month)" : ""} · ${credits(m.total, currency)}</span>
      <div class="vg-col">${labelled ? `<small>${credits(m.total, currency)}</small>` : ""}
      <i style="height:${m.total ? Math.max(2, m.total / max * 100) : 0}%"></i></div>
      <span>${m.label}${last ? "<em>Now</em>" : ""}</span></div>`;
  }).join("");
  const latest = extra.latest;
  const payments = (work.rows || []).map(job => {
    const last = job.chain?.at(-1);
    return `<div class="vg-line"><div><b>${esc(job.title)}</b><small>${esc(job.state)}</small></div>
      <span>Released ${credits(last?.released, currency)} · In escrow ${credits(last?.locked, currency)}</span></div>`;
  }).join("");
  const page = (n, label) => `<a class="vg-btn light small" href="/dashboard/earnings?months=${extra.months}&amp;page=${n}">${label}</a>`;
  return `<section class="vg-home vg-page">
    ${intro("Earnings &amp; Performance Analytics", "Track your escrow payouts, skill offering views, dispute-free delivery, and client ratings.", "",
      `<nav class="vg-seg" aria-label="Time range">${[6, 12].map(n => `<a href="/dashboard/earnings?months=${n}" ${extra.months === n ? 'aria-current="page"' : ""}>Last ${n} Months</a>`).join("")}</nav>
      <a class="vg-btn black small" href="/dashboard/earnings/export" download>Export CSV</a>`)}
    <div class="vg-metrics">
      ${metric("Total Earnings", credits(stats.released, currency), change == null ? (current ? "First payouts this month" : "No payouts last month") : `${change >= 0 ? "+" : ""}${change}% vs last month`, change < 0 ? "gold" : "mint")}
      ${metric("Completed Projects", `${t.completed} ${t.completed === 1 ? "Project" : "Projects"}`, `${t.paid} of ${t.funded} funded milestones paid`, "blue", "/dashboard/contracts?stage=finished")}
      ${metric("Dispute-free Delivery", t.disputeFree == null ? "—" : t.disputeFree + "%", `${t.disputes} escrow ${t.disputes === 1 ? "dispute" : "disputes"}`, "violet")}
      ${metric("Average Rating", stars(rating?.stars), rating ? "Boosts AI match rank" : "No ratings yet", "gold")}
    </div>
    <div class="vg-columns">
      <div class="vg-feed">
        <article class="vg-card vg-chart"><div class="vg-rowline vg-between"><h2>Monthly Escrow Earnings (${span})</h2>
          ${peak.total ? pill(`Peak: ${credits(peak.total, currency)} in ${peak.label}`, "mint") : ""}</div>
          ${total ? `<div class="vg-bars" role="img" aria-label="Released test credits per month, ${span}">${bars}</div>
          <details class="vg-table"><summary>Show as table</summary><table><thead><tr><th scope="col">Month</th><th scope="col">Released</th></tr></thead>
            <tbody>${series.map(m => `<tr><td>${m.label} ${m.key.slice(0, 4)}</td><td>${credits(m.total, currency)}</td></tr>`).join("")}</tbody></table></details>` :
            '<p class="vg-empty">No payouts in this period. Released milestones appear here by month.</p>'}
        </article>
        <article class="vg-card"><h2>Skill Offering Discovery</h2>
          ${extra.offerings.map(item => `<div class="vg-line"><div><b>${esc(item.title)}</b>
            <small>${item.views} client ${item.views === 1 ? "view" : "views"}${item.state === "Paused" ? " · Paused" : ""}</small></div>
            ${pill(`${item.hires} ${item.hires === 1 ? "hire" : "hires"}`, "violet")}</div>`).join("") ||
            '<p class="vg-empty">Publish a skill offering to see how many clients view and book it. <a href="/dashboard/skills">Post a Skill →</a></p>'}
        </article>
      </div>
      <div class="vg-side">
        <article class="vg-card"><h2>On-chain Verified Payouts</h2>${payoutRows(extra.payouts, extra.names, esc, currency)}</article>
        ${latest ? `<article class="vg-card vg-dark">${pill(`Latest Client Review · ${latest.rating.toFixed(1)} ★`, "gold")}
          <p class="vg-quote">${latest.review ? "“" + esc(latest.review) + "”" : "Rated without a written review."}</p>
          <small>— ${esc(extra.names.get(latest.owner)?.name || "Client")} · ${esc(latest.title)}</small></article>` : ""}
      </div>
    </div>
    <article class="vg-card vg-history"><h2>Payment history</h2><p class="vg-hint">Escrow uses test credits with no cash value.</p>
      ${payments || '<p class="vg-empty">No payments yet.</p>'}
      ${work.page > 1 || work.more ? `<div class="vg-rowline vg-between">${work.page > 1 ? page(work.page - 1, "← Previous") : "<span></span>"}${work.more ? page(work.page + 1, "Next →") : ""}</div>` : ""}
    </article>
  </section>`;
}

function preview(ctx, icon) {
  const { extra } = ctx;
  return publicProfile({ ...ctx, icon, view: extra.view, pub: extra.pub, history: extra.history, preview: true });
}

function member(ctx, icon) {
  const view = ctx.market.member;
  return publicProfile({ ...ctx, icon, view, pub: view.public, history: view.history, preview: false });
}

module.exports = { projectCard, pager, applyCard, bookingCard, escrowBoard, offerDetails, offerButton, escrowProjects, load, profileFields, nameFields, publicData, exportCsv, account, editProfile, skills, board, applications, projects, contracts, analytics, preview, member,
  walletCard, connectDialog, aiMatch, aiTag, voteOf, onchainRows, jobTabs, money, credits, availabilities, helpers: { pill, intro, metric, avatar, ago, date, shortDate, confirmDialog } };
