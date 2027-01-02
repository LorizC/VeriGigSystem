// Client workspace pages, in the same design as the freelancer workspace: dashboard,
// Find Talent, My Projects, Proposals, Escrow, Spending and My Profile. They connect to the
// freelancer side: verified credentials, skill offerings, trust stats and ratings decide
// what clients see, and the ratings and reviews clients leave appear on freelancer profiles.
// Escrow stays simulated test credits.
const mongoose = require("mongoose");
const { list } = require("./system-settings");
const privacy = require("./market-privacy");
const profile = require("./profile");
const offerings = require("./offerings");
const { short } = require("./wallet");
const fp = require("./freelancer-pages");
const { money, credits, walletCard } = fp;
const { pill, intro, metric, avatar, ago, date, shortDate, confirmDialog } = fp.helpers;

const zone = "Asia/Manila";
const active = ["Awaiting deposit", "In progress", "Revision requested", "Submitted", "Disputed"];
const groups = {
  open: ["Open", "Requested"],
  progress: ["Assigned", ...active],
  completed: ["Completed", "Resolved"],
  closed: ["Closed", "Withdrawn", "Declined", "Expired"],
  dropped: ["Dropped"],
};
const tabs = [["", "All"], ["open", "Open"], ["progress", "In progress"], ["completed", "Completed"], ["dropped", "Dropped"], ["closed", "Closed"]];

// Skill match between one project and one freelancer, 0-100. It uses the same weighted
// matcher as the freelancer's Find Projects page: cosine similarity of the two skill sets,
// where each skill counts by its IDF weight from skill-weights.json, so rare, specific
// skills count for more than common ones. Skill names must match exactly.
const { skillMatcher } = require("./skill-match");
const tags = text => [...new Set(list(text || "").map(tag => tag.toLowerCase()))];
// The related-skills model (TESTING ONLY, NOT FINAL) gives partial credit for close skills, the same
// as Find Client Projects, so React partly matches a JavaScript project.
function skillScore(need, have) {
  const wanted = tags(need), owned = tags(have);
  if (!wanted.length || !owned.length) return 0;
  return Math.round(skillMatcher(owned, [wanted], { related: true })(wanted) * 100);
}
// The freelancer's best AI Match among the client's open projects (ai-match.js: skill tags, meaning
// and verified credentials), and which of their live offerings fits that project best (via): the one
// sharing the most tags, or the one whose description is closest in meaning.
async function bestMatch(projects, have, offerings = [], credentialSkills = [], config = {}) {
  const aiMatch = require("./ai-match");
  let best = { match: 0, project: null, need: "", via: "", parts: null };
  const meanings = await aiMatch.meanings(projects, offerings);
  projects.forEach((project, index) => {
    const meaning = meanings[index];
    const parts = aiMatch.parts({ need: project.skills, have, meaning: meaning ? meaning.score : null, credentialSkills });
    const match = aiMatch.percent(parts, config);
    if (match > best.match) best = { match, project: { id: String(project._id), title: project.title }, need: project.skills || "", via: "", parts,
      near: meaning && meaning.score >= 0.5 ? offerings[meaning.index]?.title : "" };
  });
  if (best.project) {
    let top = 24;
    for (const o of offerings) { const value = skillScore(best.need, o.skills || ""); if (value > top) { top = value; best.via = o.title; } }
    if (!best.via) best.via = best.near || "";
  }
  return best;
}

// ---------- Data ----------

async function freelancerStats(Job, ids) {
  if (!ids.length) return new Map();
  const { Credential } = require("./credentials");
  const now = new Date();
  const [docs, work, ratings] = await Promise.all([
    Credential.aggregate([{ $match: { owner: { $in: ids }, status: "Verified", $or: [{ expires: null }, { expires: { $gt: now } }] } },
      { $group: { _id: "$owner", count: { $sum: 1 }, titles: { $addToSet: { $ifNull: ["$badge", "$title"] } } } }]),
    Job.aggregate([{ $match: { worker: { $in: ids }, state: { $in: ["Completed", "Resolved"] } } },
      { $group: { _id: "$worker", completed: { $sum: { $cond: [{ $eq: ["$state", "Completed"] }, 1, 0] } }, finished: { $sum: 1 } } }]),
    require("./bookings").ratingRows(Job, ids, false),
  ]);
  const stats = new Map(ids.map(id => [id, { verified: 0, titles: [], completed: 0, disputeFree: null, stars: 0, reviews: 0 }]));
  for (const row of docs) Object.assign(stats.get(row._id), { verified: row.count, titles: row.titles.filter(Boolean).slice(0, 3) });
  for (const row of work) Object.assign(stats.get(row._id), { completed: row.completed, disputeFree: row.finished ? Math.round(row.completed / row.finished * 100) : null });
  for (const row of ratings) Object.assign(stats.get(row._id), { stars: row.stars, reviews: row.count });
  return stats;
}

// Monthly test credits released from this client's escrow, grouped by Manila month.
async function monthly(Job, owner, months) {
  const now = new Date(Date.now() + 8 * 3600000);
  const keys = Array.from({ length: months }, (_, index) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1 - index), 1));
    return d.toISOString().slice(0, 7);
  });
  const since = new Date(Date.parse(keys[0] + "-01T00:00:00+08:00"));
  const rows = await Job.aggregate([
    { $match: { owner, "chain.0": { $exists: true } } },
    { $project: { last: { $arrayElemAt: ["$chain", -1] } } },
    { $match: { "last.released": { $gt: 0 }, "last.at": { $gte: since } } },
    { $group: { _id: { $dateToString: { date: "$last.at", format: "%Y-%m", timezone: zone } }, total: { $sum: "$last.released" } } },
  ]);
  const totals = new Map(rows.map(row => [row._id, row.total]));
  return keys.map(key => ({ key, total: totals.get(key) || 0,
    label: new Date(key + "-15T00:00:00Z").toLocaleDateString("en-PH", { month: "short", timeZone: "UTC" }) }));
}

// `onchain` keeps only releases sent by a real Sepolia transaction (entries carry `network`).
async function releases(Job, owner, count, onchain = false) {
  return Job.aggregate([
    { $match: { owner, "chain.0": { $exists: true } } },
    { $project: { title: 1, worker: 1, category: 1, last: { $arrayElemAt: ["$chain", -1] } } },
    { $match: { "last.released": { $gt: 0 }, ...(onchain ? { "last.network": { $exists: true, $ne: null } } : {}) } },
    { $sort: { "last.at": -1, _id: -1 } },
    ...(count ? [{ $limit: count }] : []),
  ]);
}

async function escrowSums(Job, owner) {
  const [row = {}] = await Job.aggregate([
    { $match: { owner, state: { $ne: "Assigned" } } },
    { $project: { state: 1, budget: 1, worker: 1, parent: 1, last: { $arrayElemAt: ["$chain", -1] } } },
    { $group: { _id: null, locked: { $sum: "$last.locked" }, released: { $sum: "$last.released" },
      waiting: { $sum: { $cond: [{ $eq: ["$state", "Submitted"] }, "$budget", 0] } },
      submitted: { $sum: { $cond: [{ $eq: ["$state", "Submitted"] }, 1, 0] } },
      unfunded: { $sum: { $cond: [{ $eq: ["$state", "Awaiting deposit"] }, 1, 0] } },
      disputes: { $sum: { $cond: [{ $ifNull: ["$dispute.reason", false] }, 1, 0] } },
      hires: { $addToSet: "$worker" },
      projects: { $addToSet: { $cond: [{ $in: ["$state", active] }, { $ifNull: ["$parent", "$_id"] }, null] } } } },
  ]);
  return { locked: row.locked || 0, released: row.released || 0, waiting: row.waiting || 0, submitted: row.submitted || 0,
    unfunded: row.unfunded || 0, disputes: row.disputes || 0,
    hires: (row.hires || []).filter(Boolean).length, projects: (row.projects || []).filter(Boolean).length };
}

// Every top-level project the client owns, with its milestones and a derived status.
async function projects(Job, user) {
  const rows = await Job.find({ owner: user.id, parent: null })
    .select("title state skills currency budget category city brief milestones applications worker invited bookingType starts rating chain prefund createdAt updatedAt hiredAt offering drop clientRating expires")
    .sort({ updatedAt: -1, _id: -1 }).limit(300).lean();
  const parents = rows.filter(row => row.state === "Assigned").map(row => String(row._id));
  const children = parents.length ? await Job.find({ parent: { $in: parents } })
    .select("parent title state budget rating chain tasks due").sort({ _id: 1 }).lean() : [];
  const byParent = new Map();
  for (const child of children) (byParent.get(child.parent) || byParent.set(child.parent, []).get(child.parent)).push(child);
  for (const row of rows) {
    row.steps = byParent.get(String(row._id)) || [];
    let group = Object.keys(groups).find(key => groups[key].includes(row.state)) || "closed";
    let label = row.state;
    if (row.state === "Assigned") {
      const done = row.steps.filter(step => groups.completed.includes(step.state)).length;
      group = row.steps.length && done === row.steps.length ? "completed" : "progress";
      label = group === "completed" ? "Completed" : `In progress · ${done}/${row.steps.length || row.milestones.length} milestones`;
      if (row.drop?.agreedAt) { group = "dropped"; label = `Dropped by agreement · ${done}/${row.steps.length} milestones done`; }
      // Rated once as a whole project, when every milestone is finished or it was dropped.
      row.rateable = row.steps.length > 0 && row.steps.every(step => [...groups.completed, "Dropped"].includes(step.state));
    }
    if (row.state === "Dropped") { label = "Dropped by agreement"; row.rateable = true; }
    if (row.state === "Completed") row.rateable = true;
    if (row.state === "Requested") label = "Booking requested";
    row.group = group;
    row.label = label;
  }
  return rows;
}

async function load({ Job, user, section, query, config, market }) {
  if (user.role !== "client") return null;
  const base = { verified: user.emailVerified !== false };
  if (section === "wallet") return { ...base, wallet: await require("./wallet-page").load(Job, user, 200, config) };
  if (section === "overview") {
    const [sums, open, submitted, items] = await Promise.all([
      escrowSums(Job, user.id),
      Job.find({ owner: user.id, state: "Open", parent: null }).select("title category brief skills applications createdAt budget currency").sort({ createdAt: -1 }).limit(20).lean(),
      Job.find({ owner: user.id, state: "Submitted" }).select("title worker budget currency delivery updatedAt").sort({ updatedAt: -1 }).limit(3).lean(),
      projects(Job, user),
    ]);
    const proposals = open.reduce((sum, job) => sum + job.applications.length, 0);
    const talent = (await talentList(Job, user, { projects: open, config })).slice(0, 5);
    const names = await privacy.profiles(Job, user, submitted.map(job => job.worker));
    const months = await monthly(Job, user.id, 2);
    const activeProjects = items.filter(item => item.group === "progress").slice(0, 10);
    // Estimated delivery from the hired freelancer's estimate; a booking's comes from its offering.
    const offerIds = activeProjects.filter(job => job.offering).map(job => job.offering);
    const offers = offerIds.length ? new Map((await offerings.Offering.find({ _id: { $in: offerIds } }).select("delivery").lean()).map(o => [String(o._id), o])) : new Map();
    for (const job of activeProjects) {
      const plan = require("./estimate").project(job, job.steps, offers);
      job.estimate = plan;
      const index = job.steps.findIndex(step => !["Completed", "Resolved"].includes(step.state));
      if (plan && index >= 0) job.current = { name: "M" + (index + 1) + (job.milestones?.[index]?.title ? " · " + job.milestones[index].title : ""), due: plan.milestone(index), state: job.steps[index].state };
    }
    // My Projects feed: live work first, then open listings, then the rest.
    const current = items.filter(item => ["progress", "open"].includes(item.group));
    const mine = [...current].sort((a, b) => (a.group === "progress" ? 0 : 1) - (b.group === "progress" ? 0 : 1)).slice(0, 6);
    for (const job of mine) if (!job.estimate && job.group === "progress") {
      const plan = require("./estimate").project(job, job.steps, offers);
      if (plan) job.estimate = plan;
    }
    const workerNames = await privacy.profiles(Job, user, [...mine, ...activeProjects].map(job => job.worker || job.invited).filter(Boolean));
    const toRate = await require("./rate-card").pending(user);
    const rateNames = await privacy.profiles(Job, user, toRate.map(job => job.worker));
    const wallet = await require("./wallet-page").load(Job, user, 5, config);
    return { ...base, sums, open, proposals, submitted, names, talent, months, toRate, rateNames, wallet,
      activeProjects, mine, workerNames, total: current.length,
      counts: countGroups(items) };
  }
  if (section === "talent") {
    const filters = talentFilters(query, config);
    const mine = await Job.find({ owner: user.id, parent: null, state: "Open" }).select("title category brief skills").sort({ createdAt: -1 }).limit(20).lean();
    const all = await talentList(Job, user, { projects: mine, ...filters, config });
    const page = /^[1-9]\d{0,4}$/.test(String(query.page)) ? Number(query.page) : 1;
    return { ...base, filters, total: all.length, rows: all.slice((page - 1) * 10, page * 10), page, more: all.length > page * 10,
      projects: mine };
  }
  if (section === "postings") {
    const status = Object.hasOwn(groups, query.status) ? query.status : "";
    const text = typeof query.q === "string" ? query.q.trim().slice(0, 60) : "";
    const items = await projects(Job, user);
    const counts = countGroups(items);
    const needle = text.toLowerCase();
    const shown = items.filter(item => (!status || item.group === status) &&
      (!needle || item.title.toLowerCase().includes(needle) || (item.skills || "").toLowerCase().includes(needle)));
    const page = /^[1-9]\d{0,4}$/.test(String(query.page)) ? Number(query.page) : 1;
    const rows = shown.slice((page - 1) * 10, page * 10);
    const names = await privacy.profiles(Job, user, rows.flatMap(row => [row.worker, row.invited]).filter(Boolean));
    const history = await require("./project-history").load(Job, rows.filter(row => row.state !== "Open" || row.chain?.length));
    return { ...base, status, search: text, counts, rows, page, more: shown.length > page * 10, names, history };
  }
  if (section === "job-posting") {
    // Listings the client can still manage: open ones, and closed or expired ones nobody was hired for.
    const listings = await Job.find({ owner: user.id, parent: null, state: { $in: ["Open", "Closed", "Expired"] },
      invited: null, worker: { $exists: false }, "chain.0": { $exists: false } })
      .select("title state skills currency budget category city brief milestones applications prefund createdAt")
      .sort({ state: -1, createdAt: -1 }).limit(60).lean();
    const editing = /^[a-f0-9]{24}$/.test(String(query.edit))
      ? listings.find(job => job.state === "Open" && String(job._id) === query.edit) || null : null;
    return { ...base, listings, editing };
  }
  if (section === "applicants") {
    const ids = [...new Set((market?.rows || []).flatMap(job => job.applications.map(a => a.applicant)))].filter(id => /^[a-f0-9]{24}$/.test(id));
    const views = await privacy.profiles(Job, user, ids);
    // Files attached to proposals, described once for the page.
    const files = new Map((await require("./attachments").describe((market?.rows || []).flatMap(job => job.applications.flatMap(a => a.files || []))))
      .map(f => [f.id, f]));
    // With the Sepolia escrow on, both sides need a linked wallet before a hire (chain-escrow.hireWallets).
    const wallets = await require("./chain-escrow").linked([...ids, user.id]);
    // AI Match of each proposal (ai-match.js): the project against the applicant's live offerings and verified credentials.
    const aiMatch = require("./ai-match");
    const [items, credentialSkills] = await Promise.all([
      ids.length ? offerings.Offering.find({ owner: { $in: ids }, state: "Live" }).select("owner title category description skills").lean() : [],
      require("./credentials").verifiedSkills(ids)]);
    const byOwner = new Map();
    for (const item of items) (byOwner.get(item.owner) || byOwner.set(item.owner, []).get(item.owner)).push(item);
    const matches = new Map();
    for (const job of market?.rows || []) for (const a of job.applications) {
      const own = byOwner.get(a.applicant) || [];
      const [meaning] = await aiMatch.meanings([job], own);
      const parts = aiMatch.parts({ need: job.skills, have: views.get(a.applicant)?.jobSkills || "", meaning: meaning ? meaning.score : null,
        credentialSkills: credentialSkills.get(a.applicant) || [] });
      matches.set(String(job._id) + "-" + a.applicant, { match: aiMatch.percent(parts, config), parts });
    }
    return { ...base, stats: await freelancerStats(Job, ids), views, files, wallets, matches };
  }
  if (section === "contracts") {
    const [sums, recent, groups] = await Promise.all([escrowSums(Job, user.id), releases(Job, user.id, 4, true),
      fp.escrowProjects(Job, user, market?.rows || [], "owner")]);
    const names = await privacy.profiles(Job, user, [...recent.map(row => row.worker), ...groups.map(g => g.worker)].filter(Boolean));
    const project = groups.find(g => g.key === query.project) || groups[0] || null;
    return { ...base, sums, releases: recent, names, groups, project };
  }
  if (section === "spending") {
    const months = query.months === "12" ? 12 : 6;
    const [series, recent, sums, all] = await Promise.all([monthly(Job, user.id, Math.max(months, 2)), releases(Job, user.id, 6),
      escrowSums(Job, user.id), releases(Job, user.id, 0)]);
    const byWorker = new Map();
    for (const row of all) byWorker.set(row.worker, (byWorker.get(row.worker) || 0) + row.last.released);
    const top = [...byWorker].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const byCategory = new Map();
    for (const row of all) byCategory.set(row.category || "Other", (byCategory.get(row.category || "Other") || 0) + row.last.released);
    const names = await privacy.profiles(Job, user, [...recent.map(row => row.worker), ...top.map(([id]) => id)]);
    return { ...base, months, series: series.slice(-months), allSeries: series, releases: recent, sums, top, names,
      categories: [...byCategory].sort((a, b) => b[1] - a[1]).slice(0, 5) };
  }
  if (section === "preview") {
    // The profile as freelancers see it, built from the client's own privacy settings.
    const prefs = privacy.preferences(user, "client");
    const handle = "";  // usernames are no longer used
    const view = { id: user.id, side: "client", audience: prefs.audience, name: prefs.name ? user.name : handle || "Client",
      handle: prefs.name ? handle : "", city: prefs.city ? user.city : "", photo: prefs.photo ? user.profilePhoto : "",
      emailVerified: user.emailVerified !== false, showRating: !!prefs.rating, showHistory: prefs.history === true };
    const [pub, reputation, history] = await Promise.all([publicData(Job, view, { id: user.id }),
      view.showRating ? require("./bookings").reputation(Job, user.id, true) : null,
      view.showHistory ? require("./bookings").workHistory(Job, user.id, true, query.historyPage, view.showRating) : null]);
    Object.assign(view, { public: pub, reputation, history });
    return { ...base, view };
  }
  if (section === "account") {
    const [sums, posted, pub] = await Promise.all([escrowSums(Job, user.id), Job.countDocuments({ owner: user.id, parent: null }),
      publicData(Job, { id: user.id }, { id: user.id })]);
    return { ...base, sums, posted, open: pub.open, openCount: pub.openCount };
  }
  return base;
}

function countGroups(items) {
  const counts = { all: items.length };
  for (const item of items) counts[item.group] = (counts[item.group] || 0) + 1;
  return counts;
}

function talentFilters(query, config) {
  const pick = (value, allowed) => typeof value === "string" && allowed.includes(value) ? value : "";
  return {
    q: typeof query.q === "string" ? query.q.trim().slice(0, 60) : "",
    category: pick(query.category, list(config.categories)),
    verifiedOnly: query.verified === "1",
    price: pick(query.price, ["low", "mid", "high"]),
    match: Number(pick(query.match, ["50", "70", "90"])) || 0,
    local: query.local === "1",
  };
}

// Freelancers who accept direct bookings and share their profile with the marketplace,
// with their live skill offerings, verified credentials, rating and a skill match score.
async function talentList(Job, user, { projects = [], q = "", category = "", verifiedOnly = false, price = "", match = 0, local = false, config = {} } = {}) {
  const views = [...(await privacy.profiles(Job, user, [], { directory: true })).values()].filter(view => view.bookable);
  const ids = views.map(view => view.id);
  const [stats, items] = await Promise.all([freelancerStats(Job, ids),
    ids.length ? offerings.Offering.find({ owner: { $in: ids }, state: "Live" }).sort({ price: 1 }).lean() : []]);
  // The verified credential each offering links to, for its details card.
  const linkedIds = [...new Set(items.map(item => item.credential).filter(id => /^[a-f0-9]{24}$/.test(id || "")))];
  const linked = linkedIds.length ? await require("./credentials").Credential.find({ _id: { $in: linkedIds }, status: "Verified",
    $or: [{ expires: null }, { expires: { $gt: new Date() } }] }).select("owner title kind badge format status").lean() : [];
  const docs = new Map(linked.map(doc => [String(doc._id), { id: String(doc._id), owner: doc.owner, format: doc.format, status: doc.status,
    title: doc.badge || doc.title || doc.kind || "Credential" }]));
  const byOwner = new Map();
  for (const item of items) {
    const doc = docs.get(item.credential);
    if (doc && doc.owner === item.owner) item.linked = doc;
    (byOwner.get(item.owner) || byOwner.set(item.owner, []).get(item.owner)).push(item);
  }
  const ranges = { low: [0, 10000], mid: [10000, 30000], high: [30000, Infinity] };
  const needle = q.toLowerCase();
  const city = (user.city || "").trim().toLowerCase();
  const credentialSkills = projects.length ? await require("./credentials").verifiedSkills(ids) : new Map();
  const rows = (await Promise.all(views.map(async view => {
    const own = byOwner.get(view.id) || [];
    const stat = stats.get(view.id);
    const from = own.length ? own[0].price : view.rate || 0;
    const { match, project, need, via, parts } = await bestMatch(projects, view.jobSkills, own, credentialSkills.get(view.id) || [], config);
    return { view, offerings: own, stat, from, match, project, need, via, parts,
      local: !!city && (view.city || "").trim().toLowerCase() === city };
  }))).filter(row => {
    if (verifiedOnly && !row.stat.verified) return false;
    if (category && !row.offerings.some(o => o.category === category)) return false;
    if (price && !(row.from >= ranges[price][0] && row.from < ranges[price][1])) return false;
    if (match && row.match < match) return false;
    if (local && !row.local) return false;
    return true;
  });
  // A search matches by words (name, headline, skills, offering titles and descriptions) and by meaning
  // (semantic-match.js): freelancers whose offerings are about the same kind of work count as related.
  if (needle) {
    const words = needle.split(/\s+/).filter(Boolean);
    const hay = row => [row.view.name, row.view.headline, row.view.jobSkills, ...row.offerings.map(o => [o.title, o.category, o.description, o.skills].join(" "))].join(" ").toLowerCase();
    for (const row of rows) row.hit = words.every(word => hay(row).includes(word));
    const semantic = require("./semantic-match");
    // Each freelancer is compared on their best offering (or their headline, without offerings).
    const texts = rows.map(row => row.offerings.length ? row.offerings.map(semantic.offeringText) : [[row.view.headline, row.view.jobSkills].filter(Boolean).join(". ")]);
    const flat = texts.flat();
    const meaning = await semantic.related(q, flat);
    let at = 0;
    for (const [index, row] of rows.entries()) {
      const mine = texts[index].map((_, i) => at + i); at += texts[index].length;
      row.meaning = meaning ? Math.max(...mine.map(i => meaning.scores[i])) : 0;
      row.related = !row.hit && !!meaning && mine.some(i => meaning.keep[i]);
    }
    // Word matches first, then related ones; each group highest AI Match first. Among equal
    // matches, closeness of meaning, verified credentials and ratings decide.
    const relevance = row => row.meaning + (row.stat.verified ? 0.05 : 0) + (row.stat.stars || 0) / 5 * 0.03;
    return rows.filter(row => row.hit || row.related).sort((a, b) => Number(b.hit) - Number(a.hit) ||
      b.match - a.match || relevance(b) - relevance(a) || b.stat.verified - a.stat.verified || b.stat.stars - a.stat.stars);
  }
  // Best skill match first, then verified, then rating, then local.
  return rows.sort((a, b) => b.match - a.match || b.stat.verified - a.stat.verified || b.stat.stars - a.stat.stars ||
    Number(b.local) - Number(a.local) || a.view.name.localeCompare(b.view.name));
}

async function exportCsv(Job, user) {
  const rows = await releases(Job, user.id, 0);
  const names = await privacy.profiles(Job, user, rows.map(row => row.worker));
  const cell = value => {
    const textValue = String(value ?? "");
    const safe = /^[=+\-@\t\r]/.test(textValue) ? "'" + textValue : textValue;
    return /[",\n\r]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
  };
  const lines = [["Released (Manila)", "Project", "Freelancer", "Released credits", "Transaction hash"].join(",")];
  for (const row of rows) lines.push([new Date(row.last.at).toLocaleString("en-PH", { timeZone: zone }), row.title,
    names.get(row.worker)?.name || "Private freelancer", (row.last.released / 100).toFixed(2), row.last.hash].map(cell).join(","));
  return lines.join("\r\n") + "\r\n";
}

// ---------- Shared pieces ----------

const starLine = stat => stat.reviews ? `${stat.stars.toFixed(1)} ★ (${stat.reviews} ${stat.reviews === 1 ? "review" : "reviews"})` : "New on VeriGig";
const hidden = (esc, name, value) => `<input type="hidden" name="${name}" value="${esc(String(value))}">`;

function header({ user, esc, section, notifications, dmUnread = 0 }, avatarHtml, icon, unread) {
  const links = [["overview", "Dashboard"], ["talent", "Find Talent"], ["job-posting", "Job Posting"],
    ["contracts", "Escrow"], ["spending", "Spending"]];
  // Pages opened from the account menu (Bookings, Proposals, My Projects…) aren't top menu pages:
  // they mark the account menu button instead, and their own item inside the menu.
  const current = ({ member: "talent" })[section] || section;
  const fromMenu = !links.some(([id]) => id === current) && !["inbox", "notifications"].includes(section);
  const address = user.wallet?.address;
  return `<header class="vg-top">
    <a class="vg-logo" href="/dashboard"><b>V</b>VeriGig</a>
    <nav aria-label="Main navigation">${links.map(([id, label]) =>
      `<a href="${id === "overview" ? "/dashboard" : "/dashboard/" + id}" data-section="${id}" ${current === id ? 'aria-current="page"' : ""}>${label}</a>`).join("")}</nav>
    <a class="vg-credit ${address ? "" : "off"}" href="/dashboard/wallet"${section === "wallet" ? ' aria-current="page"' : ""} title="${address ? esc(address) : "Link a wallet"}">${address ? (user.wallet?.kind === "email" ? "Privy · " : "MetaMask · ") + esc(short(address)) : "Connect wallet"}</a>
    <a class="vg-msg-link" href="/dashboard/inbox" aria-label="Messages${dmUnread ? `, ${dmUnread} unread` : ""}" ${section === "inbox" ? 'aria-current="page"' : ""}>${icon("chat")}${dmUnread ? `<span class="vg-msg-count" aria-hidden="true">${dmUnread > 9 ? "9+" : dmUnread}</span>` : ""}</a>
    <button popovertarget="notifications" aria-label="Notifications${unread ? ", unread updates" : ""}"${section === "notifications" ? " data-current" : ""} ${unread ? `data-unread="${notifications[0]._id}"` : ""}>${icon("bell")}</button>
    <button id="menu" popovertarget="sidebar" aria-label="Account menu for ${esc(user.name)}" aria-controls="sidebar"${fromMenu ? " data-current" : ""}>${avatarHtml}<span aria-hidden="true">▾</span></button>
  </header>`;
}

function trustLine(stat) {
  return [stat.verified ? `✓ ${stat.verified} verified ${stat.verified === 1 ? "credential" : "credentials"}` : "No verified credentials yet",
    `${stat.completed} completed`, stat.disputeFree != null ? `${stat.disputeFree}% dispute-free` : ""].filter(Boolean).join(" · ");
}

// The client's AI match tag: a pill in the tag row beside Verified. It opens a popup that shows how the
// score was worked out and asks whether it was a good match; the answer (User.matchFeedback, keyed
// "<project>-<freelancer>") is a small vote for the related-skills model. `rate` = { csrf, feedback, back }.
function matchTag({ score, job, worker, need, have, line, esc, rate, parts = null }) {
  const key = `${job}-${worker}`;
  return fp.aiTag({ key, score, need, have, line, esc, whose: "their", vote: fp.voteOf(rate?.feedback, key), parts, config: rate?.config,
    hint: "Your answer helps tune the related-skills model.",
    action: rate?.csrf ? "/dashboard/match-feedback" : "",
    fields: rate?.csrf ? hidden(esc, "csrf", rate.csrf) + hidden(esc, "job", job) + hidden(esc, "worker", worker) + hidden(esc, "back", rate.back || "/dashboard/talent") : "" });
}

// Book with Escrow opens the freelancer's profile with the booking card already showing this offering.
const bookHref = (view, item) => `/dashboard/member?role=freelancer&amp;id=${view.id}&amp;book=${item._id}`;
// `booking` ({ csrf, config }) adds the freelancer's Book with Escrow card, so booking happens on this page.
function talentCard(row, esc, currency, compact = false, booking = null, rate = null) {
  const { view, stat, offerings: own } = row;
  const top = own[0];
  const ai = row.match && row.project ? matchTag({ score: row.match, job: row.project.id, worker: view.id, esc, rate,
    need: list(row.need || ""), have: list(view.jobSkills || ""), parts: row.parts,
    line: `Best match for <b>${esc(row.project.title)}</b>${row.via ? ` · via their offering <b>${esc(row.via)}</b>` : ""}` }) : null;
  return `<article class="vg-card vg-talent">
    <div class="vg-rowline">${avatar("", view.name, esc)}
      <div class="vg-grow"><h2>${privacy.link(view, esc)}</h2>
        <p>${esc(view.headline || (view.jobSkills ? list(view.jobSkills).slice(0, 3).join(" · ") : "Freelancer"))}${view.city ? " · " + esc(view.city) : ""}</p></div>
      <div class="vg-pill-row">${row.related ? `<span class="vg-pill vg-related" title="Doesn't name your search words, but their offerings are about the same kind of work">≈ Related to your search</span>` : ""}${ai ? ai.tag : ""}${stat.verified ? pill("✓ Verified", "mint") : pill("Unverified", "gold")}</div></div>
    ${ai ? ai.dialog : ""}
    <p class="vg-trust">${starLine(stat)} · ${trustLine(stat)}</p>
    ${!compact && view.jobSkills ? `<div class="vg-tags vg-talent-tags">${list(view.jobSkills).slice(0, 6).map(s => pill(esc(s))).join("")}</div>` : ""}
    ${!compact && own.length ? `<div class="vg-offer-list"${own.length > 2 ? ' data-more-list="2" data-more-step="5"' : ""}>${own.map(o => `<div class="vg-offer-mini">
      <div><b>${fp.offerButton(o, esc)}</b><small>${esc(o.category || "")} · ${esc(o.delivery || "")} · ${o.milestones || 1} ${o.milestones === 1 ? "milestone" : "milestones"}</small></div>
      <strong>From ${money(o.price, currency)}</strong>
      ${fp.offerButton(o, esc, '<span class="vg-btn light small">View</span>')}
      <button type="button" class="vg-btn small" data-open="book-${view.id}" data-offering-pick="${o._id}">Book with Escrow</button></div>
      ${fp.offerDetails(o, { esc, currency, by: `by ${esc(view.name)}${stat.verified ? " · ✓ Verified freelancer" : ""}`,
        credentials: view.showCredentials, owner: view.name,
        profile: `<a class="vg-btn light" href="/dashboard/member?role=freelancer&amp;id=${view.id}">View profile</a>`,
        book: `<button type="button" class="vg-btn" data-offer-book="book-${view.id}" data-offering-pick="${o._id}">Book with Escrow</button>` })}`).join("")}
      ${own.length > 2 ? `<button type="button" class="vg-btn light small vg-view-more" data-more-button aria-expanded="false">View more (${own.length - 2})</button>` : ""}</div>` : ""}
    <div class="vg-rowline vg-card-foot">
      <b>${row.from ? "From " + money(row.from, currency) : "Rate on request"}</b>
      <a class="vg-btn light" href="/dashboard/member?role=freelancer&amp;id=${view.id}">View profile</a>
      ${compact ? "" : `<a class="vg-btn light" href="/dashboard/inbox?with=${view.id}">Message</a>`}
      ${compact && top ? `<a class="vg-btn" href="${bookHref(view, top)}">Book</a>` :
        !own.length && !compact ? `<button type="button" class="vg-btn" data-open="book-${view.id}" data-offering-pick="">Request booking</button>` : ""}
    </div>
    ${compact || !booking ? "" : fp.bookingCard(view, own.map(o => ({ ...o, id: String(o._id) })),
      { ...booking, esc, verified: stat.verified, back: "/dashboard/talent" })}
  </article>`;
}

// The Post a Project form on the Job Posting page, or the edit form for an open listing.
// Budget and milestones lock once freelancers have quoted against them.
function listingForm(ctx, job = null) {
  const { csrf, esc, config } = ctx;
  const locked = !!job?.applications.length;
  const value = (key, fallback = "") => esc(String(job?.[key] ?? fallback));
  const skillPicker = require("./skill-catalog").skillOptions(config);
  const lock = locked ? " disabled" : "";
  const back = "/dashboard/job-posting" + (job ? "?edit=" + job._id : "");
  const many = config.milestones > 1;
  return `<form class="vg-card vg-form" id="job-form" method="post" action="/dashboard/jobs">
    <h2>${job ? "Edit Job Posting" : "Post a New Job"}</h2>
    ${hidden(esc, "csrf", csrf)}${hidden(esc, "action", job ? "edit" : "publish")}${job ? hidden(esc, "job", job._id) : ""}
    ${hidden(esc, "source", "job-posting")}${hidden(esc, "return", back)}
    <label>What do you need done? (Project Title)<input type="text" name="title" required maxlength="90" data-listing-rules="title" data-min="5" data-max="90" value="${value("title")}" placeholder="Build a responsive business website with React and Tailwind"></label>
    <div class="vg-grid">
      <label>Category<select name="category">${list(config.categories).map(c => `<option ${job?.category === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
      <label>Budget (${esc(config.currency)})<input type="number" name="budget" min="${Math.max(config.minBudget, config.minimumDeposit)}" max="${config.maxBudget}" step="1" required placeholder="15000" value="${value("budget")}"${lock}></label>
    </div>
    ${locked ? `${hidden(esc, "budget", job.budget)}<p class="vg-notice">Budget and milestones are locked because ${job.applications.length} ${job.applications.length === 1 ? "freelancer has" : "freelancers have"} already sent a proposal.</p>` : ""}
    <label>Required Skills<input type="text" name="skills" required maxlength="250" value="${value("skills")}" placeholder="Separate skills with commas, e.g. React, Tailwind CSS"
      data-skill-options="${esc(JSON.stringify(skillPicker.options))}" ${skillPicker.free ? "data-skill-free" : ""} data-skill-suggest data-skill-placeholder="Select required skills"></label>
    <label>City (optional)<input type="text" name="city" maxlength="80" value="${value("city")}" placeholder="Leave blank for remote work"></label>
    ${many ? milestoneFields(ctx, job, locked) : ""}
    ${(config.pauseEscrow || require("./chain-escrow").enabled()) && !job?.prefund ? "" : `<fieldset class="vg-prefund"><legend>Escrow Prefunding (optional)</legend>
      <label class="vg-check"><input type="checkbox" name="prefund" value="1" ${job?.prefund?.state === "Held" ? "checked" : ""}${lock}>
        <span><b>Prefund the first milestone now</b>
        <small>Deposit the first milestone’s share of the budget in test credits. Freelancers see your listing as <b>Escrow Prefunded</b> and can filter for it. It funds the first milestone automatically when you hire, and is refunded if you close the listing or it expires.</small></span></label>
      ${locked ? `<small class="vg-hint">Prefunding is locked with the budget once freelancers have sent proposals.</small>` : ""}</fieldset>`}
    <label>Deliverable and Acceptance Criteria<textarea name="note" maxlength="1000" rows="4" required data-listing-rules data-min="10" data-max="1000" placeholder="What the freelancer delivers, and how you'll decide each milestone is done.">${value("brief")}</textarea></label>
    <p class="vg-hint">${job ? "Freelancers who already sent a proposal are notified when you save changes. " : "Verified freelancers see this on Find Projects, ranked by how well their skills match. "}${config.fee && !job ? `Service fee · ${config.fee}% of the freelancer’s award in test credits.` : ""}</p>
    <button class="vg-btn wide">${job ? "Save Changes" : "Publish Job Posting →"}</button>
    ${job ? '<a class="vg-link center" href="/dashboard/job-posting">Cancel editing</a>' : ""}
  </form>`;
}

// What happened to a listing's escrow prefund, for the client's own cards.
function prefundLine(job, currency) {
  const p = job.prefund;
  if (!p?.state) return "";
  const amount = money(p.amount, job.currency || currency);
  return `<p class="vg-prefund-line ${p.state.toLowerCase()}">${({
    Held: `✓ Escrow prefunded · ${amount} held for the first milestone`,
    Applied: `✓ Prefund of ${amount} applied to the first milestone`,
    Refunded: `Prefund of ${amount} refunded`,
  })[p.state]}</p>`;
}

// Escrow milestone rows: a name and an amount each. public/freelancer.js adds and removes rows,
// splits the budget and checks the total. Saved milestones are filled in when editing.
function milestoneFields(ctx, job, locked) {
  const { esc, config } = ctx;
  const symbol = money(0, config.currency).replace(/[\d.,\s]/g, "") || config.currency + " ";
  const lock = locked ? " disabled" : "";
  const row = (step = {}, index = 0) => `<div class="vg-ms-row">
      <span class="vg-ms-index" aria-hidden="true">M${index + 1}</span>
      <input name="stepTitle" maxlength="90" placeholder="Milestone name, e.g. Wireframes" aria-label="Milestone ${index + 1} name" value="${esc(step.title || "")}"${lock}>
      <span class="vg-ms-amount"><i aria-hidden="true">${esc(symbol)}</i><input name="stepBudget" type="number" min="${config.minimumDeposit}" step="1" inputmode="numeric" placeholder="Amount" aria-label="Milestone ${index + 1} amount" value="${step.budget || ""}"${lock}></span>
      ${locked ? "" : `<button type="button" class="vg-ms-remove" data-ms-remove aria-label="Remove milestone ${index + 1}">×</button>`}
      <div class="vg-ms-plan">
        <label class="vg-ms-tasks"><span>Tasks <small>one per line · up to 8 · 3-120 characters each</small></span>
          <textarea name="stepTasks" rows="2" maxlength="1000" data-listing-rules="tasks" data-max="8" placeholder="e.g. Homepage layout&#10;Mobile version" aria-label="Milestone ${index + 1} tasks"${lock}>${esc((step.tasks || []).join("\n"))}</textarea></label>
        <label class="vg-ms-due"><span>Deadline <small>optional</small></span>
          <span class="vg-ms-due-field"><input name="stepDue" type="number" min="1" max="365" step="1" inputmode="numeric" placeholder="14" aria-label="Milestone ${index + 1} deadline in days after hire" value="${step.dueDays || ""}"${lock}><i>days after hire</i></span></label>
      </div>
    </div>`;
  const steps = job?.milestones || [];
  return `<fieldset class="vg-milestones" data-milestones data-max="${config.milestones}" data-min="${config.minimumDeposit}" data-symbol="${esc(symbol)}">
    <legend>Escrow Milestones (optional)</legend>
    <p class="vg-hint">Pay in one go, or split the budget into up to ${config.milestones} milestones. Each is funded and approved on its own, so the freelancer is paid as work is delivered. Each milestone must be at least ${money(config.minimumDeposit, config.currency)}. List each milestone's tasks and, if you like, a deadline in days after you hire.</p>
    <div class="vg-ms-rows" data-ms-rows>${steps.map(row).join("")}</div>
    <template data-ms-template>${row()}</template>
    ${locked ? "" : `<div class="vg-ms-tools">
      <button type="button" class="vg-btn light small" data-ms-add>+ Add milestone</button>
      <button type="button" class="vg-link" data-ms-split ${steps.length ? "" : "hidden"}>Split budget evenly</button>
      <span class="vg-ms-total" data-ms-total aria-live="polite"></span>
    </div>`}
    <p class="vg-ms-error" data-ms-error role="alert"></p>
  </fieldset>`;
}

// Listings nobody has been hired for can be edited while open and deleted while open or closed.
const unhired = job => !job.worker && !job.invited && !job.chain?.length;

// Job Posting: the client's counterpart to the freelancer's My Skills page.
// A carousel that shows `size` cards per slide. public/freelancer.js adds the arrows, the count
// and the dots. Without scripts, the slides still scroll sideways and snap one at a time.
// start is the index of the card to open on.
function carousel(cards, start = 0, size = 2, label = "Your job postings", item = "postings") {
  const slides = [];
  for (let i = 0; i < cards.length; i += size) slides.push(cards.slice(i, i + size));
  return `<div class="vg-carousel" data-carousel data-start="${Math.floor(start / size)}" role="region" aria-roledescription="carousel" aria-label="${label}" data-item="${item}">
    <div class="vg-carousel-track" tabindex="0">${slides.map((group, i) =>
      `<div class="vg-carousel-slide" role="group" aria-roledescription="slide" aria-label="${i + 1} of ${slides.length}">${group.join("")}</div>`).join("")}</div>
  </div>`;
}

function jobPosting(ctx) {
  const { esc, csrf, config, extra } = ctx;
  const currency = config.currency;
  const open = extra.listings.filter(job => job.state === "Open");
  const proposals = open.reduce((sum, job) => sum + job.applications.length, 0);
  const full = config.maxJobs && open.length >= config.maxJobs && !extra.editing;
  const form = (action, label, job, confirm, tone = "") => `<form method="post" action="/dashboard/jobs">${hidden(esc, "csrf", csrf)}${hidden(esc, "action", action)}${hidden(esc, "job", job._id)}${hidden(esc, "source", "job-posting")}${hidden(esc, "return", "/dashboard/job-posting")}
      <button class="vg-btn light small${tone}" data-confirm="${confirm}">${label}</button></form>`;
  const card = job => {
    const isOpen = job.state === "Open";
    const count = job.applications.length;
    const steps = job.milestones?.length || 1;
    return `<article class="vg-card vg-offering vg-listing">
      <div class="vg-rowline vg-between">${isOpen ? pill("Open for Proposals", "mint") : pill(esc(job.state), "gold")}
        <b>${money(job.budget, job.currency || currency)} · ${steps} Milestone${steps === 1 ? "" : "s"}</b></div>
      <h3>${esc(job.title)}</h3>
      ${prefundLine(job, currency)}
      ${job.skills ? `<div class="vg-tags">${list(job.skills).slice(0, 4).map(t => pill(esc(t))).join("")}</div>` : ""}
      <small>${count} ${count === 1 ? "proposal" : "proposals"} · ${job.category ? esc(job.category) + " · " : ""}${job.city ? esc(job.city) : "Remote"} · Posted ${ago(job.createdAt)}</small>
      <div class="vg-rowline">
        ${isOpen ? `<a class="vg-btn light small" href="/dashboard/job-posting?edit=${job._id}#job-form">Edit Posting</a>
        ${form("close", "Close Listing", job, `Close “${esc(job.title)}”? Freelancers will no longer see it or send proposals.`)}` : ""}
        ${form("delete", "Delete", job, `Delete “${esc(job.title)}”? ${count ? `The ${count === 1 ? "freelancer who applied is" : count + " freelancers who applied are"} notified and their proposals are removed. ` : ""}This can't be undone.`, " danger")}
        ${isOpen && count ? `<a class="vg-btn small" href="/dashboard/applicants">Review ${count} ${count === 1 ? "proposal" : "proposals"}</a>` : ""}
      </div></article>`;
  };
  return `<section class="vg-home vg-page">
    ${intro("My Job Postings", "Post the work you need done so verified freelancers can find it on Find Projects and send proposals.",
      extra.verified ? pill("✓ Verified Client", "mint") : pill("Verify your email", "gold"))}
    ${full ? `<p class="vg-notice">You have ${open.length} open postings, the most allowed at once. Close one before publishing another.</p>` : ""}
    <div class="vg-columns">
      ${listingForm(ctx, extra.editing)}
      <div class="vg-side">
        <h2>Your Open Job Postings (${open.length})</h2>
        ${extra.listings.length ? carousel(extra.listings.map(card), Math.max(0, extra.listings.indexOf(extra.editing)))
          : '<article class="vg-card"><h3>No job postings yet</h3><p class="vg-empty">Publish your first job so verified freelancers can send proposals.</p></article>'}
        <article class="vg-card vg-dark">${pill(proposals ? proposals + (proposals === 1 ? " proposal waiting" : " proposals waiting") : "Hire faster", "violet")}
          <h2>${proposals ? "Freelancers are waiting on you" : "Want to hire without waiting?"}</h2>
          <p>${proposals ? "Compare verified credentials, ratings and skill match, then hire through escrow." : "Browse verified freelancers and book a skill offering directly with escrow."}</p>
          <a class="vg-btn white" href="${proposals ? "/dashboard/applicants" : "/dashboard/talent"}">${proposals ? "Review Proposals" : "Find Verified Talent"} →</a>
        </article>
      </div>
    </div>
    ${confirmDialog()}
  </section>`;
}

function rateDialog(job, esc, csrf) {
  const id = "rate-" + job._id;
  return `<button class="vg-btn light" data-open="${id}">Rate freelancer</button>
  <dialog class="vg-modal" id="${id}" aria-labelledby="${id}-title"><h2 id="${id}-title">Rate the freelancer</h2>
    <p>${esc(job.title)}</p>
    <form method="post" action="/dashboard/jobs">${hidden(esc, "csrf", csrf)}${hidden(esc, "action", "rate")}${hidden(esc, "job", job._id)}${hidden(esc, "block", job.chain?.length || 0)}
      <fieldset class="vg-stars"><legend>Your rating</legend>${[1, 2, 3, 4, 5].map(n =>
        `<label><input type="radio" name="rating" value="${n}" required aria-label="${n} out of 5"><span>${n} ★</span></label>`).join("")}</fieldset>
      <label>Short review for the freelancer’s profile (optional)<textarea name="review" maxlength="300" rows="3" placeholder="What went well?"></textarea></label>
      <p class="vg-hint">Your rating and review appear on the freelancer’s public profile. You can submit once.</p>
      <div class="vg-form-actions"><button type="button" class="vg-btn light" data-close>Cancel</button><button class="vg-btn">Submit rating</button></div>
    </form></dialog>`;
}
const rated = job => job.rating != null ? `<small class="vg-rated">Your rating · ★ ${job.rating}/5</small>` : "";

// One active project on the dashboard: its milestones listed like the freelancer's Active Milestones.
function activeSlide(job, esc, currency, names) {
  const est = require("./estimate");
  const e = job.estimate;
  const cur = job.currency || currency;
  const who = names.get(job.worker || job.invited)?.name || "Private freelancer";
  const done = ["Completed", "Resolved"];
  const rows = job.steps.length ? job.steps.map((step, i) => {
      const name = "M" + (i + 1) + " · " + (job.milestones?.[i]?.title || step.title.split(" · ").slice(1).join(" · ") || step.title);
      const due = e?.milestone ? e.milestone(i) : null;
      return { name, state: step.state, budget: step.budget, due, locked: step.chain?.at(-1)?.locked };
    }) : [{ name: job.bookingType ? "Booking" : "Full project payment", state: job.state, budget: job.budget, due: e?.due, locked: job.chain?.at(-1)?.locked }];
  const review = rows.some(row => row.state === "Submitted");
  const unfunded = rows.some(row => row.state === "Awaiting deposit");
  return `<article class="vg-card vg-dark vg-slide">
    <span class="vg-pill mint">${rows.some(row => row.locked) ? "Escrow Locked · Simulated" : "Escrow Protected"}</span>
    <h2 title="${esc(job.title)}">${esc(job.title)}</h2>
    <p>Freelancer: ${esc(who)} · ${money(job.budget, cur)} Total</p>
    ${e ? `<p class="vg-due">${e.starts && !e.due ? "Starts " + est.format(e.starts) : "Estimated delivery · <b>" + est.format(e.due) + "</b>" + (e.text ? " · " + esc(e.text) : "")}</p>` : ""}
    ${rows.map(row => `<div><span>${esc(row.name)}${row.due ? `<small>${esc(est.label(row.due, [...done, "Submitted"].includes(row.state)))}</small>` : ""}</span>
      <b data-state="${esc(row.state)}">${esc(row.state)} · ${money(row.budget, cur)}</b></div>`).join("")}
    <a class="vg-btn" href="/dashboard/contracts?project=${esc(String(job._id))}">${review ? "Review Submitted Work" : unfunded ? "Fund Next Milestone" : "Manage milestones"} →</a>
  </article>`;
}

// A project's category and skill tags, as pills: the category first (violet), then up to `max` skills.
function projectTags(job, esc, max = 6) {
  const skills = String(job.skills || "").split(",").map(x => x.trim()).filter(Boolean);
  const more = skills.length > max ? `<small>+${skills.length - max} more</small>` : "";
  return (job.category ? `<span class="vg-pill violet vg-cat-pill">${esc(job.category)}</span>` : "") +
    skills.slice(0, max).map(x => `<span class="vg-pill">${esc(x)}</span>`).join("") + more;
}

// A compact project card for the dashboard's My Projects feed.
function myProject(job, esc, currency, names) {
  const est = require("./estimate");
  const tone = { open: "violet", progress: "blue", completed: "mint", closed: "" }[job.group];
  const who = names.get(job.worker || job.invited)?.name;
  const count = job.milestones?.length || 1;
  const apps = job.applications || [];
  const link = job.state === "Open" ? (apps.length ? [`/dashboard/applicants#job-${job._id}`, `Review ${apps.length} ${apps.length === 1 ? "proposal" : "proposals"}`] : ["/dashboard/postings?status=open", "View listing"])
    : job.group === "progress" ? ["/dashboard/contracts", "View in Escrow"]
    : ["/dashboard/postings" + (job.group ? "?status=" + job.group : ""), "View project"];
  const due = job.estimate ? `<p class="vg-due">${job.estimate.starts && !job.estimate.due ? "Starts " + est.format(job.estimate.starts) : "Est. delivery " + est.format(job.estimate.due)}${job.estimate.text ? " · " + esc(job.estimate.text) : ""}</p>` : "";
  return `<article class="vg-card vg-project vg-my-project">
    <div class="vg-rowline"><div><h2 title="${esc(job.title)}">${esc(job.title)}</h2>
      <p>${who ? "Freelancer: " + esc(who) : job.state === "Open" ? "Open for proposals · posted " + ago(job.createdAt) : "Posted " + ago(job.createdAt)}</p></div>
      ${pill(esc(job.label), tone)}</div>
    ${due}
    ${job.category || job.skills ? `<div class="vg-tags vg-my-tags">${projectTags(job, esc)}</div>` : ""}
    <div class="vg-rowline">
      <b>${money(job.budget, job.currency || currency)} · ${count} Milestone${count === 1 ? "" : "s"}</b>
      <a class="vg-btn${job.group === "progress" || apps.length ? "" : " light"}" href="${link[0]}">${link[1]}</a></div>
  </article>`;
}

// ---------- Pages ----------

function home(ctx) {
  const { user, esc, config, extra } = ctx;
  const currency = config.currency;
  const { sums, open, proposals, submitted, names, talent, months, activeProjects, counts } = extra;
  const [previous, current] = months.map(m => m.total);
  const change = previous ? Math.round((current - previous) / previous * 100) : null;
  const first = (user.firstName || user.name || "").trim().split(/\s+/)[0];
  const reviewRows = open.filter(job => job.applications.length).slice(0, 4).map(job => `<a class="vg-line" href="/dashboard/applicants#job-${job._id}">
      <div><b>${esc(job.title)}</b><small>Posted ${ago(job.createdAt)} · ${money(job.budget, job.currency || currency)}</small></div>
      ${pill(job.applications.length + (job.applications.length === 1 ? " proposal" : " proposals"), "violet")}</a>`).join("");
  return `<section class="vg-home vg-page vg-client">
    ${intro(`Welcome back, ${esc(first)}!`, "Post projects, hire verified freelancers, and release milestone payments from simulated escrow.",
      extra.verified ? pill("✓ Verified Client", "mint") : pill("Verify your email", "gold"),
      '<a class="vg-btn black" href="/dashboard/job-posting"><span aria-hidden="true">+</span> Post a Project</a>')}
    <div class="vg-metrics three">
      ${metric("Active projects", sums.projects + " Active", `${counts.open || 0} open for proposals`, "blue", "/dashboard/postings?status=progress")}
      ${metric("Funded in Escrow", credits(sums.locked, currency), sums.unfunded ? `${sums.unfunded} ${sums.unfunded === 1 ? "milestone" : "milestones"} waiting for your deposit` : "Simulated escrow · Test credits", sums.unfunded ? "gold" : "mint", "/dashboard/contracts")}
      ${metric("Total Spent", credits(sums.released, currency), change == null ? `${sums.hires} ${sums.hires === 1 ? "freelancer" : "freelancers"} hired` : `${change >= 0 ? "+" : ""}${change}% vs last month`, change != null && change < 0 ? "gold" : "violet", "/dashboard/spending")}
    </div>
    <div class="vg-columns">
      <div>
        <div class="vg-rowline vg-between vg-section-head"><div class="vg-tabs">
            <a href="#talent" data-feed="talent">Recommended Freelancers (${talent.length})</a>
            <a href="#projects" data-feed="projects">My Projects (${extra.total})</a></div>
          <a class="vg-pill violet" href="/dashboard/talent" data-feed-link="talent">Matched to your project skills →</a>
          <a class="vg-pill violet" href="/dashboard/postings" data-feed-link="projects" hidden>All projects →</a></div>
        <div class="vg-feed" id="talent" data-feed-panel>${talent.map(row => talentCard(row, esc, currency, true, null, { csrf: ctx.csrf, feedback: ctx.user.matchFeedback, back: "/dashboard", config: ctx.config })).join("") ||
          `<article class="vg-card"><h2>No bookable freelancers yet</h2><p class="vg-empty">Post a project and verified freelancers can send proposals. <a href="/dashboard/talent">Browse talent</a></p></article>`}</div>
        <div class="vg-feed" id="projects" data-feed-panel hidden>${extra.mine.map(job => myProject(job, esc, currency, extra.workerNames)).join("") ||
          `<article class="vg-card"><h2>No open or in-progress projects</h2><p class="vg-empty">Post a project and verified freelancers can send proposals. <a href="/dashboard/job-posting">Post a Project</a></p></article>`}</div>
        ${submitted.length ? `<article class="vg-card vg-attention"><div class="vg-rowline vg-between"><h2>Waiting for your approval</h2>${pill(sums.submitted + " submitted", "gold")}</div>
          ${submitted.map(job => `<div class="vg-line"><div><b>${esc(job.title)}</b>
            <small>${esc(names.get(job.worker)?.name || "Private freelancer")} · submitted ${ago(job.updatedAt)} · ${money(job.budget, job.currency || currency)}</small></div>
            <a class="vg-btn small" href="/dashboard/contracts">Review</a></div>`).join("")}</article>` : ""}
        <article class="vg-card vg-review-card" data-feed-only="talent"><div class="vg-rowline vg-between"><h2>Proposals to Review</h2>${pill(proposals + " waiting", proposals ? "violet" : "")}</div>
          ${reviewRows || `<p class="vg-empty">${open.length ? "No proposals on your open projects yet." : "You have no open projects."} <a href="/dashboard/postings">My Projects</a></p>`}</article>
        ${require("./rate-card").card(extra.toRate, { esc, csrf: ctx.csrf, client: true, names: extra.rateNames, money: (v, c) => money(v, c || currency), tab: "talent" })}
        ${require("./wallet-page").recent(ctx, extra.wallet, "talent")}
      </div>
      <div class="vg-side">
        <h2>Active Projects</h2>
        ${activeProjects.length > 1 ? carousel(activeProjects.map(job => activeSlide(job, esc, currency, extra.workerNames)), 0, 1, "Active projects", "projects").replace("data-carousel ", "data-carousel data-fit ")
          : activeProjects.map(job => activeSlide(job, esc, currency, extra.workerNames)).join("") ||
          `<article class="vg-card vg-dark"><span class="vg-pill mint">Escrow Protected</span><h2>No active projects</h2>
            <p>Projects appear here once you select a freelancer or a booking is accepted.</p>
            <a class="vg-btn" href="/dashboard/postings">My Projects →</a></article>`}
        ${walletCard(user, ctx.csrf, esc, { title: "Funding Wallet", client: true, transfers: false })}
      </div>
    </div>
  </section>`;
}

function talent(ctx) {
  const { esc, config, extra } = ctx;
  const f = extra.filters;
  const query = new URLSearchParams();
  for (const [key, value] of [["q", f.q], ["category", f.category], ["price", f.price], ["match", f.match ? String(f.match) : ""]]) if (value) query.set(key, value);
  if (f.verifiedOnly) query.set("verified", "1");
  if (f.local) query.set("local", "1");
  const link = (page, label) => { const q = new URLSearchParams(query); q.set("page", page); return `<a class="vg-btn light small" href="/dashboard/talent?${esc(q.toString())}">${label}</a>`; };
  const symbol = money(0, config.currency).replace(/[\d.,\s]/g, "") || config.currency + " ";
  return `<section class="vg-home vg-page">
    ${intro("Find Verified Talent", "Freelancers who accept direct bookings, ranked by AI Match against your open projects: required skills, what their offerings describe, and the skills on their verified credentials.", "",
      pill(`${extra.total} ${extra.total === 1 ? "freelancer" : "freelancers"} available`, "violet"))}
    <form class="vg-card vg-search" id="talent-filters" action="/dashboard/talent" role="search">
      <input type="search" name="q" maxlength="60" aria-label="Search talent" placeholder="Search by skill, service, name or what you need (e.g. React, logo for my bakery)…" value="${esc(f.q)}">
      <button class="vg-btn">Search</button>
    </form>
    <div class="vg-chips" role="group" aria-label="Category">${[["", "Best AI Match"], ...list(config.categories).map(c => [c, c])].map(([val, label]) =>
      `<label class="vg-chip"><input type="radio" form="talent-filters" name="category" value="${esc(val)}" ${f.category === val ? "checked" : ""}>${esc(label)}</label>`).join("")}</div>
    <div class="vg-board">
      <div class="vg-card vg-filters" role="group" aria-label="Filters">
        <div class="vg-rowline vg-between"><h2>Filters</h2><a class="vg-link" href="/dashboard/talent">Reset</a></div>
        <fieldset><legend>Trust</legend><label class="vg-check"><input type="checkbox" form="talent-filters" name="verified" value="1" ${f.verifiedOnly ? "checked" : ""}>Verified credentials only</label>
          <label class="vg-check"><input type="checkbox" form="talent-filters" name="local" value="1" ${f.local ? "checked" : ""}>In my city</label></fieldset>
        <fieldset><legend>AI Match score</legend>${[["", "Any match"], ["50", "50% and above"], ["70", "70% and above"], ["90", "90% and above"]].map(([key, label]) =>
          `<label class="vg-check"><input type="radio" form="talent-filters" name="match" value="${key}" ${String(f.match || "") === key ? "checked" : ""}${!extra.projects.length && key ? " disabled" : ""}>${label}</label>`).join("")}
          ${extra.projects.length ? "" : '<small class="vg-hint">Post an open project to filter by AI Match.</small>'}</fieldset>
        <fieldset><legend>Budget</legend>${[["", "Any price"], ["low", `Under ${symbol}10,000`], ["mid", `${symbol}10,000 – ${symbol}30,000`], ["high", `${symbol}30,000+`]].map(([key, label]) =>
          `<label class="vg-check"><input type="radio" form="talent-filters" name="price" value="${key}" ${f.price === key ? "checked" : ""}>${label}</label>`).join("")}</fieldset>
        <div class="vg-match-skills"><small>Matching against your open projects</small>${extra.projects.length ? `<ul>${extra.projects.slice(0, 6).map(job => `<li>${esc(job.title)}</li>`).join("")}</ul>${extra.projects.length > 6 ? `<p>and ${extra.projects.length - 6} more</p>` : ""}` : '<p>Post a project to get skill matches. <a class="vg-link" href="/dashboard/job-posting">Post a Project →</a></p>'}</div>
        <button class="vg-btn light wide" form="talent-filters" data-filter-submit>Apply filters</button>
      </div>
      <div class="vg-feed">
        ${extra.rows.map(row => talentCard(row, esc, config.currency, false, { csrf: ctx.csrf, config }, { csrf: ctx.csrf, feedback: ctx.user.matchFeedback, back: "/dashboard/talent", config })).join("") || `<article class="vg-card"><h2>No freelancers found</h2>
          <p class="vg-empty">${query.size ? 'Try removing a filter. <a href="/dashboard/talent">Reset filters</a>' : "No freelancers accept direct bookings yet. Post a project to receive proposals."}</p></article>`}
        ${extra.page > 1 || extra.more ? `<div class="vg-rowline vg-between">${extra.page > 1 ? link(extra.page - 1, "← Previous") : "<span></span>"}${extra.more ? link(extra.page + 1, "Next →") : ""}</div>` : ""}
      </div>
    </div>
  </section>`;
}

function postings(ctx) {
  const { esc, csrf, config, extra } = ctx;
  const currency = config.currency;
  const { status, search, counts } = extra;
  const url = (key, page = 1) => {
    const q = new URLSearchParams();
    if (key) q.set("status", key);
    if (search) q.set("q", search);
    if (page > 1) q.set("page", page);
    return "/dashboard/postings" + (q.size ? "?" + esc(q.toString()) : "");
  };
  const tone = group => ({ open: "violet", progress: "blue", completed: "mint", closed: "", dropped: "" })[group];
  const person = id => { const view = extra.names.get(id); return view ? privacy.link(view, esc) : "Private freelancer"; };
  const steps = job => job.steps.length ? `<ol class="vg-steps">${job.steps.map((step, index) => `<li>
      <div><b>M${index + 1} · ${esc(step.title.split(" · ").slice(1).join(" · ") || step.title)}</b><small>${money(step.budget, job.currency || currency)}</small></div>
      ${pill(esc(step.state), groups.completed.includes(step.state) ? "mint" : step.state === "Submitted" ? "gold" : step.state === "Disputed" ? "red" : step.state === "Dropped" ? "" : "blue")}
      ${rated(step)}
    </li>`).join("")}</ol>` : "";
  const remove = job => `<form method="post" action="/dashboard/jobs">${hidden(esc, "csrf", csrf)}${hidden(esc, "action", "delete")}${hidden(esc, "job", job._id)}
      <button class="vg-btn light danger" data-confirm="Delete “${esc(job.title)}”? ${job.applications.length ? `The ${job.applications.length === 1 ? "freelancer who applied is" : job.applications.length + " freelancers who applied are"} notified and their proposals are removed. ` : ""}This can't be undone.">Delete</button></form>`;
  const listingTools = job => job.state === "Open" && unhired(job)
    ? `<a class="vg-btn light" href="/dashboard/job-posting?edit=${job._id}#job-form">Edit listing</a>
      <form method="post" action="/dashboard/jobs">${hidden(esc, "csrf", csrf)}${hidden(esc, "action", "close")}${hidden(esc, "job", job._id)}
        <button class="vg-btn light" data-confirm="Close “${esc(job.title)}”? Freelancers will no longer see it or send proposals.">Close listing</button></form>`
    : ["Closed", "Expired"].includes(job.state) && unhired(job) ? remove(job) : "";
  const action = job => {
    if (job.state === "Open") return (unhired(job) ? remove(job) : "") + (job.applications.length
      ? `<a class="vg-btn" href="/dashboard/applicants#job-${job._id}">Review ${job.applications.length} ${job.applications.length === 1 ? "proposal" : "proposals"}</a>` : "");
    if (job.rateable && job.worker) return job.rating != null ? rated(job) : rateDialog(job, esc, csrf);
    // An ended booking can be rated too; the invited freelancer is recorded with the rating.
    if (job.bookingType && ["Expired", "Declined", "Withdrawn"].includes(job.state) && job.invited)
      return job.rating != null ? rated(job) : rateDialog({ ...job, worker: job.invited }, esc, csrf);
    if (job.group === "closed") return listingTools(job);
    if (job.group === "progress" && !job.steps.length) return '<a class="vg-btn" href="/dashboard/contracts">View in Escrow</a>';
    return "";
  };
  // Each milestone in the View popup: its amount, deadline, status once hired, and its task checklist
  // (ticked by the freelancer on the milestone's own record; before the hire, the planned tasks).
  const milestonePlan = (job, cur, when) => {
    const plan = job.milestones || [];
    const count = Math.max(plan.length, job.steps.length);
    if (!count) return "";
    const items = Array.from({ length: count }, (_, i) => {
      const m = plan[i] || {}, step = job.steps[i];
      const title = m.title || step?.title?.split(" · ").slice(1).join(" · ") || step?.title || `Milestone ${i + 1}`;
      const tasks = step?.tasks?.length ? step.tasks : (m.tasks || []).map(text => ({ text, done: false }));
      const done = tasks.filter(t => t.done).length;
      const due = step?.due ? "Due " + when(step.due) : m.dueDays ? `${m.dueDays} ${m.dueDays === 1 ? "day" : "days"} after hire` : "";
      const state = step ? pill(esc(step.state), groups.completed.includes(step.state) ? "mint" : step.state === "Submitted" ? "gold" : step.state === "Disputed" ? "red" : step.state === "Dropped" ? "" : "blue") : "";
      return `<li class="vg-pv-ms">
        <div class="vg-pv-ms-head"><b>M${i + 1} · ${esc(title)}</b><span>${state}<b>${money(step?.budget ?? m.budget ?? 0, cur)}</b></span></div>
        ${due || tasks.length ? `<small>${[due, tasks.length ? `${step?.tasks?.length ? done + "/" : ""}${tasks.length} ${tasks.length === 1 ? "task" : "tasks"}${step?.tasks?.length ? " done" : ""}` : ""].filter(Boolean).join(" · ")}</small>` : ""}
        ${tasks.length ? `<ul class="vg-pv-tasks">${tasks.map(t => `<li class="${t.done ? "is-done" : ""}"><span aria-hidden="true">${t.done ? "✓" : "○"}</span><span class="vg-pv-task">${esc(t.text)}${t.done ? '<span class="vg-sr"> (done)</span>' : ""}</span></li>`).join("")}</ul>` : ""}
      </li>`;
    }).join("");
    return `<section class="vg-pv-section"><h3>Milestones &amp; tasks</h3><ol class="vg-pv-ms-list">${items}</ol></section>`;
  };
  // View: the project's details in a popup, with Edit, Close and Delete inside (public/dashboard.js opens it).
  const details = job => {
    const id = `project-${job._id}`, cur = job.currency || currency, who = job.worker || job.invited;
    const tools = listingTools(job);
    const when = date => date ? new Date(date).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", year: "numeric" }) : "";
    const facts = [
      ["Budget", money(job.budget, cur)],
      ["Milestones", job.bookingType ? "Booking" : String(job.milestones?.length || 1)],
      [job.state === "Open" ? "Proposals" : who ? (job.bookingType ? "Booked with" : "Freelancer") : "Proposals", who ? person(who) : String(job.applications.length)],
    ];
    return `<button type="button" class="vg-btn light" data-open="${id}">View</button>
    <dialog class="vg-modal vg-card-form vg-project-view" id="${id}" aria-labelledby="${id}-title">
      <div class="vg-form-head"><div><small>Project</small><h2 id="${id}-title">${esc(job.title)}</h2>
        <p>${[job.city ? esc(job.city) : "Remote", "Posted " + when(job.createdAt), job.state === "Open" && job.expires ? "Listed until " + when(job.expires) : "",
          job.hiredAt ? (job.bookingType ? "Booked " : "Hired ") + when(job.hiredAt) : "", job.starts ? "Starts " + when(job.starts) : ""].filter(Boolean).join(" · ")}</p></div>
        <div class="vg-pv-status">${pill(esc(job.label), tone(job.group))}<button type="button" class="vg-x" data-close aria-label="Close">×</button></div></div>
      <div class="vg-deal">${facts.map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join("")}</div>
      ${job.category || job.skills ? `<section class="vg-pv-section"><h3>Category &amp; skills</h3><div class="vg-tags vg-compare-tags">${projectTags(job, esc, 12)}</div></section>` : ""}
      ${job.brief ? `<section class="vg-pv-section"><h3>Description</h3><p class="vg-pv-brief">${esc(job.brief)}</p></section>` : ""}
      ${milestonePlan(job, cur, when)}
      ${prefundLine(job, currency)}
      <div class="vg-form-actions vg-pv-actions">${tools ? `<div class="vg-pv-tools">${tools}</div>` : "<span></span>"}
        <button type="button" class="vg-btn" data-close>Done</button></div>
    </dialog>`;
  };
  const seen = new Set();
  const historyView = job => require("./project-history").view(extra.history, job, { esc, client: true, config, seen });
  const card = job => {
    const who = job.worker || job.invited;
    const kind = job.bookingType ? "Booking" : job.milestones?.length ? `${job.milestones.length} milestones` : "1 milestone";
    return `<article class="vg-card vg-project" id="rating-${job._id}">
      <div class="vg-rowline"><div><h2>${esc(job.title)}</h2>
        <p>${who ? (job.bookingType ? "Booked with " : "Hired ") + person(who) + " · " : job.state === "Open" ? `${job.applications.length} ${job.applications.length === 1 ? "proposal" : "proposals"} · ` : ""}${job.city ? esc(job.city) : "Remote"} · ${job.state === "Open" ? "Posted " + ago(job.createdAt) : "Updated " + ago(job.updatedAt)}</p></div>
        ${pill(esc(job.label), tone(job.group))}</div>
      ${prefundLine(job, currency)}
      ${job.brief ? `<p class="vg-brief">${esc(job.brief)}</p>` : ""}
      ${steps(job)}
      ${job.category || job.skills ? `<div class="vg-tags vg-my-tags">${projectTags(job, esc)}</div>` : ""}
      <div class="vg-rowline vg-project-foot"><b>${money(job.budget, job.currency || currency)} · ${kind}</b>
        <div class="vg-project-actions">${["open", "progress"].includes(job.group) ? details(job) : ""}${who && extra.names.get(who) ? `<a class="vg-btn light" href="/dashboard/inbox?with=${who}">Message</a>` : ""}${historyView(job)}${action(job)}</div></div>
    </article>`;
  };
  const filtered = status || search;
  return `<section class="vg-home vg-page">
    ${intro("My Projects", "Every project you've posted or booked: open for proposals, in progress, completed and closed.", "",
      '<a class="vg-btn" href="/dashboard/job-posting">Post a Project</a>')}
    <form class="vg-card vg-search" action="/dashboard/postings" role="search">
      ${status ? `<input type="hidden" name="status" value="${status}">` : ""}
      <input type="search" name="q" maxlength="60" aria-label="Search projects" placeholder="Search your projects by title or skill…" value="${esc(search)}">
      <button class="vg-btn">Search</button>${search ? `<a class="vg-link" href="${url(status)}">Clear</a>` : ""}
    </form>
    <nav class="vg-chips" aria-label="Project status">${tabs.map(([key, name]) =>
      `<a class="vg-chip" href="${url(key)}" ${status === key ? 'aria-current="page"' : ""}>${name} <span>${(key ? counts[key] : counts.all) || 0}</span></a>`).join("")}</nav>
    <div class="vg-feed">
      ${extra.rows.map(card).join("") || `<article class="vg-card"><h2>${filtered ? "No matching projects" : "No published jobs yet"}</h2>
        <p class="vg-empty">${filtered ? 'Try another search or status. <a href="/dashboard/postings">Show all projects</a>' : '<a href="/dashboard/job-posting">Post a project</a> to publish your first job, or book a freelancer from Find Talent.'}</p></article>`}
      ${extra.page > 1 || extra.more ? `<div class="vg-rowline vg-between">${extra.page > 1 ? `<a class="vg-btn light small" href="${url(status, extra.page - 1)}">← Previous</a>` : "<span></span>"}${extra.more ? `<a class="vg-btn light small" href="${url(status, extra.page + 1)}">Next →</a>` : ""}</div>` : ""}
    </div>
    ${confirmDialog()}
  </section>`;
}

// Where a counter-offer stands, shown on the proposal.
function offerStatus(a, job, esc, currency) {
  const o = a.offer;
  if (!o?.state) return "";
  const amount = money(o.amount, job.currency || currency);
  const text = { Pending: ["gold", `Offer sent · ${amount} · ${esc(o.timeline)}`, "Waiting for the freelancer to accept or decline."],
    Accepted: ["mint", `✓ Offer accepted · ${amount} · ${esc(o.timeline)}`, "Hire to open escrow at the agreed amount."],
    Declined: ["red", `Offer declined · ${amount}`, "Their original proposal still stands. You can send another offer."] }[o.state];
  return text ? `<div class="vg-offer-state ${text[0]}"><b>${text[1]}</b><small>${text[2]}</small></div>` : "";
}

// The Reject and Make an offer popups for one proposal.
function proposalDialogs(job, a, view, { esc, csrf, config }) {
  const currency = job.currency || config.currency;
  const name = esc(view?.name || "this freelancer");
  const steps = Math.max(1, job.milestones?.length || 0);
  const floor = Math.max(1, config.minBudget, (config.minimumDeposit || 0) * steps);
  const base = `${hidden(esc, "csrf", csrf)}${hidden(esc, "job", job._id)}${hidden(esc, "worker", a.applicant)}${hidden(esc, "return", "/dashboard/applicants")}`;
  const terms = `<div class="vg-deal">
      <div><small>Posted budget</small><b>${money(job.budget, currency)}</b></div>
      <div><small>Their offer</small><b>${money(a.bid || job.budget, currency)}</b></div>
      <div><small>Their delivery</small><b>${esc(a.timeline || "Not given")}</b></div>
    </div>`;
  const id = `${job._id}-${a.applicant}`;
  const pick = [a.offer?.timeline, a.timeline, "7–10 Days"].find(d => offerings.deliveries.includes(d));
  const deliveries = offerings.deliveries.map(d => `<option${d === pick ? " selected" : ""}>${d}</option>`).join("");
  return `<dialog class="vg-modal vg-card-form" id="reject-${id}" aria-labelledby="reject-${id}-title">
    <div class="vg-form-head"><div><small>Reject proposal</small><h2 id="reject-${id}-title">${name}</h2><p>${esc(job.title)}</p></div>
      <button type="button" class="vg-x" data-close aria-label="Close">×</button></div>
    ${terms}
    <form method="post" action="/dashboard/jobs" class="vg-form">${base}${hidden(esc, "action", "rejectProposal")}
      <label>Reason<select name="reason" required><option value="" disabled selected>Choose a reason</option>
        ${require("./marketplace").rejectReasons.map(r => `<option>${esc(r)}</option>`).join("")}</select></label>
      <label>Message to the freelancer (optional)<textarea name="message" rows="3" maxlength="300" data-listing-rules data-optional data-max="300"
        placeholder="Thank them and, if you like, say what would have made the difference."></textarea></label>
      <p class="vg-hint">${name} is told the proposal wasn't selected, with your reason and message. Rejected proposals can't be hired later.</p>
      <div class="vg-form-actions"><button type="button" class="vg-btn light" data-close>Cancel</button><button type="submit" class="vg-btn danger">Reject proposal</button></div>
    </form></dialog>
  <dialog class="vg-modal vg-card-form" id="offer-${id}" aria-labelledby="offer-${id}-title">
    <div class="vg-form-head"><div><small>Make an offer</small><h2 id="offer-${id}-title">${name}</h2><p>${esc(job.title)}</p></div>
      <button type="button" class="vg-x" data-close aria-label="Close">×</button></div>
    ${terms}
    ${a.offer?.state ? offerStatus(a, job, esc, config.currency) : ""}
    <form method="post" action="/dashboard/jobs" class="vg-form">${base}${hidden(esc, "action", "offerProposal")}
      <div class="vg-grid">
        <label>Your offer (${esc(currency)})<input type="number" name="amount" required step="1" min="${floor}" max="${config.maxBudget}" value="${a.offer?.amount || a.bid || job.budget}"></label>
        <label>Delivery<select name="timeline">${deliveries}</select></label>
      </div>
      <label>Message<textarea name="note" rows="4" required maxlength="600" data-listing-rules data-min="10" data-max="600"
        placeholder="Explain the offer, for example what's included at this price."></textarea></label>
      <p class="vg-hint">${name} can accept or decline. If they accept, hiring opens escrow at this amount${steps > 1 ? `, split across the ${steps} milestones in the same proportions` : ""}.</p>
      <div class="vg-form-actions"><button type="button" class="vg-btn light" data-close>Cancel</button><button type="submit" class="vg-btn">Send offer →</button></div>
    </form></dialog>`;
}

// The Hire button's place when a wallet is missing on the Sepolia escrow: the client is sent to link
// theirs; for a freelancer without one, the button waits. Empty when hiring can go ahead.
function hireBlock(wallets, me, worker, view, esc) {
  if (!wallets) return "";
  if (!wallets.has(String(me))) return '<a class="vg-btn" href="/dashboard/account#wallet">Link a wallet to hire →</a>';
  if (!wallets.has(String(worker))) return `<span class="vg-btn" aria-disabled="true" title="Escrow runs on Sepolia, so the freelancer needs a wallet to be paid">Hire</span>
    <small class="vg-hint">Waiting for ${esc(view?.name || "this freelancer")} to link a wallet. Send them a message to ask.</small>`;
  return "";
}

// View on a proposal: the freelancer, their terms, the whole cover letter and the files they sent,
// in a popup, so the proposal card only shows a short preview. Reject and Make an offer swap to
// their own popups (public/dashboard.js).
function proposalView(job, a, view, stat, { esc, currency, files }) {
  const id = `proposal-${job._id}-${a.applicant}`;
  const cur = job.currency || currency;
  const sent = (a.files || []).map(f => files?.get(f)).filter(Boolean);
  const name = view?.name || "Private freelancer";
  return `<dialog class="vg-modal vg-card-form vg-project-view" id="${id}" aria-labelledby="${id}-title">
    <div class="vg-form-head"><div><small>Proposal</small><h2 id="${id}-title">${esc(name)}</h2>
      <p>${[`for ${esc(job.title)}`, stat?.verified ? "✓ Verified freelancer" : "Unverified", view?.city ? esc(view.city) : "", a.at ? "Sent " + ago(a.at) : ""].filter(Boolean).join(" · ")}</p></div>
      <button type="button" class="vg-x" data-close aria-label="Close">×</button></div>
    <div class="vg-deal">
      <div><small>Their offer</small><b>${money(a.bid || job.budget, cur)}</b></div>
      <div><small>Posted budget</small><b>${money(job.budget, cur)}</b></div>
      <div><small>Delivery</small><b>${esc(a.timeline || "Not given")}</b></div>
    </div>
    ${stat ? `<section class="vg-pv-section"><h3>Track record</h3><p class="vg-trust">${trustLine(stat)}${stat.titles.length ? " · " + stat.titles.map(t => esc(t)).join(", ") : ""}</p></section>` : ""}
    <section class="vg-pv-section"><h3>Cover letter</h3><p class="vg-pv-brief">${esc(a.pitch || "")}</p></section>
    ${sent.length ? `<section class="vg-pv-section"><h3>Files</h3>${require("./attachments").links(sent, esc, { from: name, about: job.title })}</section>` : ""}
    <div class="vg-form-actions"><button type="button" class="vg-btn light" data-close>Close</button>
      <button type="button" class="vg-btn light danger" data-open="reject-${job._id}-${a.applicant}">Reject</button>
      <button type="button" class="vg-btn" data-open="offer-${job._id}-${a.applicant}">${a.offer?.state === "Pending" ? "Change offer" : "Make an offer"}</button></div>
  </dialog>`;
}

function applicants(ctx) {
  const { esc, csrf, config, market, extra } = ctx;
  const currency = config.currency;
  const card = job => {
    const ranked = job.applications.map(a => ({ a, view: extra.views.get(a.applicant), stat: extra.stats.get(a.applicant) }))
      .map(item => ({ ...item, match: extra.matches?.get(String(job._id) + "-" + item.a.applicant)?.match ?? skillScore(job.skills, item.view?.jobSkills || "") }))
      .sort((x, y) => (y.stat?.verified ? 1 : 0) - (x.stat?.verified ? 1 : 0) || y.match - x.match ||
        (y.stat?.stars || 0) - (x.stat?.stars || 0) || (y.stat?.completed || 0) - (x.stat?.completed || 0));
    const open = ranked.filter(item => item.a.status !== "Rejected"), rejected = ranked.filter(item => item.a.status === "Rejected");
    return `<article class="vg-card vg-project vg-compare"${tabs.panel(job)}>
      <div class="vg-rowline"><div><h2>${esc(job.title)}</h2>
        <p>${money(job.budget, job.currency || currency)} · ${job.milestones?.length || 1} ${job.milestones?.length > 1 ? "milestones" : "milestone"} · Posted ${ago(job.createdAt)}</p></div>
        ${pill(open.length + (open.length === 1 ? " proposal" : " proposals") + (rejected.length ? ` · ${rejected.length} rejected` : ""), open.length ? "violet" : "")}</div>
      ${job.category || job.skills ? `<div class="vg-tags vg-compare-tags">${projectTags(job, esc, 8)}</div>` : ""}
      ${open.length ? "" : `<div class="vg-compare-empty"><b>No proposals yet</b>
        <p>Verified freelancers whose skills match see this project on Find Projects. You can also invite someone directly.</p>
        <div class="vg-compare-actions"><a class="vg-btn light small" href="/dashboard/job-posting?edit=${job._id}#job-form">Edit listing</a><a class="vg-btn small" href="/dashboard/talent">Find Verified Talent</a></div></div>`}
      <div class="vg-proposals">${open.map(({ a, view, stat, match }, index) => { const ai = match && view ? matchTag({ score: match, job: String(job._id), worker: view.id, esc,
          need: list(job.skills || ""), have: list(view.jobSkills || ""), line: `Match for <b>${esc(job.title)}</b>`,
          rate: { csrf, feedback: ctx.user.matchFeedback, back: "/dashboard/applicants", config }, parts: extra.matches?.get(String(job._id) + "-" + view.id)?.parts }) : null; return `<div class="vg-proposal-card">
        <div class="vg-rowline">${avatar("", view?.name || "F", esc)}
          <div class="vg-grow"><b>${view ? privacy.link(view, esc) : "Private freelancer"}</b>
            <small>${stat ? starLine(stat) : "New on VeriGig"}${view?.city ? " · " + esc(view.city) : ""}</small></div>
          <div class="vg-pill-row">${ai ? ai.tag : ""}${stat?.verified ? pill("✓ Verified", "mint") : pill("Unverified", "gold")}</div></div>
        ${ai ? ai.dialog : ""}
        ${stat ? `<p class="vg-trust">${trustLine(stat)}${stat.titles.length ? " · " + stat.titles.map(t => esc(t)).join(", ") : ""}</p>` : ""}
        ${a.bid || a.timeline ? `<div class="vg-offer-terms">${a.bid ? `<span>Offer <b>${money(a.bid, job.currency || currency)}</b>${a.bid !== job.budget ? ` <small>(posted ${money(job.budget, job.currency || currency)})</small>` : ""}</span>` : ""}${a.timeline ? `<span>Delivery <b>${esc(a.timeline)}</b></span>` : ""}</div>` : ""}
        <p class="vg-pitch is-short">${esc(a.pitch)}</p>
        ${(a.files || []).length ? `<p class="vg-hint vg-proposal-files">${a.files.length} ${a.files.length === 1 ? "file" : "files"} attached · open View to see ${a.files.length === 1 ? "it" : "them"}</p>` : ""}
        ${offerStatus(a, job, esc, currency)}
        <div class="vg-rowline vg-card-foot">
          <button type="button" class="vg-btn light" data-open="proposal-${job._id}-${a.applicant}">View</button>
          ${view ? `<a class="vg-btn light" href="/dashboard/member?role=freelancer&amp;id=${view.id}">View profile</a><a class="vg-btn light" href="/dashboard/inbox?with=${view.id}">Message</a>` : ""}
          <button type="button" class="vg-btn light danger" data-open="reject-${job._id}-${a.applicant}">Reject</button>
          <button type="button" class="vg-btn light" data-open="offer-${job._id}-${a.applicant}">${a.offer?.state === "Pending" ? "Change offer" : "Make an offer"}</button>
          ${hireBlock(extra.wallets, ctx.user.id, a.applicant, view, esc) || `<form method="post" action="/dashboard/jobs">
            ${hidden(esc, "csrf", csrf)}${hidden(esc, "action", "select")}${hidden(esc, "job", job._id)}${hidden(esc, "block", 0)}${hidden(esc, "worker", a.applicant)}
            <button class="vg-btn" data-confirm="Hire ${esc(view?.name || "this freelancer")} for “${esc(job.title)}”${a.offer?.state === "Accepted" ? ` at the agreed ${money(a.offer.amount, job.currency || currency)}` : ""}? This closes the listing to other proposals and opens its milestones in escrow.">${a.offer?.state === "Accepted" ? "Hire at " + money(a.offer.amount, job.currency || currency) : "Hire"}${index === 0 && open.length > 1 ? " · Top match" : ""}</button></form>`}
        </div>
        ${proposalView(job, a, view, stat, { esc, currency, files: extra.files })}
        ${proposalDialogs(job, a, view, { esc, csrf, config })}</div>`; }).join("")}</div>
      ${rejected.length ? `<details class="vg-rejected"><summary>Rejected proposals (${rejected.length})</summary>
        ${rejected.map(({ a, view }) => `<div class="vg-line"><div><b>${view ? esc(view.name) : "Private freelancer"}</b>
          <small>${esc(a.reason || "Rejected")}${a.decidedAt ? " · " + ago(a.decidedAt) : ""}${a.message ? " · “" + esc(a.message) + "”" : ""}</small></div>
          ${a.bid ? `<strong>${money(a.bid, job.currency || currency)}</strong>` : ""}</div>`).join("")}</details>` : ""}
    </article>`;
  };
  const tabs = fp.jobTabs(market.rows, esc, job => {
    const open = job.applications.filter(a => a.status !== "Rejected").length;
    return { text: String(open), tone: open ? "violet" : "", sub: [job.category, money(job.budget, job.currency || currency)].filter(Boolean).join(" · ") };
  }, "Open projects", true);
  const waiting = market.rows.reduce((n, job) => n + job.applications.filter(a => a.status !== "Rejected").length, 0);
  return `<section class="vg-home vg-page">
    ${intro("Review Proposals", "Compare freelancers by verified credentials, ratings, completed escrow projects and skill match. Hiring opens the project's milestones in escrow.")}
    <div class="vg-apps${tabs.bar ? " has-filter" : ""}">
    ${tabs.bar ? `<div class="vg-apps-filter" role="region" aria-label="Filter by open project">
      <h2>Open projects <small>${market.rows.length}</small></h2>
      <p class="vg-hint">${waiting} ${waiting === 1 ? "proposal" : "proposals"} waiting. Pick a project to see its proposals.</p>
      ${tabs.bar}
      <a class="vg-btn light small" href="/dashboard/job-posting">+ Post a project</a></div>` : ""}
    <div class="vg-feed">
      ${market.rows.map(card).join("") || `<article class="vg-card"><h2>No open projects</h2>
        <p class="vg-empty">Proposals on your open projects appear here. <a href="/dashboard/job-posting">Post a project</a>, or <a href="/dashboard/talent">Find Talent</a> to book someone directly.</p></article>`}
      ${market.page > 1 || market.more ? `<div class="vg-rowline vg-between">${market.page > 1 ? `<a class="vg-btn light small" href="/dashboard/applicants?page=${market.page - 1}">← Previous</a>` : "<span></span>"}${market.more ? `<a class="vg-btn light small" href="/dashboard/applicants?page=${market.page + 1}">Next →</a>` : ""}</div>` : ""}
    </div>
    </div>
    ${confirmDialog()}
  </section>`;
}

function contracts(ctx, controls) {
  const { user, csrf, esc, extra, config } = ctx;
  const s = extra.sums;
  const { main, help } = fp.escrowBoard(ctx, controls, "client");
  const currency = config.currency;
  return `<section class="vg-home vg-page">
    ${intro("Escrow &amp; Milestones", "Fund each milestone before work starts, then approve the delivery to release payment to the freelancer.", pill("Simulated escrow · Test credits", "mint"))}
    <div class="vg-metrics three">
      ${metric("Funded in Escrow", credits(s.locked, currency), `Across ${s.projects} active ${s.projects === 1 ? "project" : "projects"}`, "mint")}
      ${metric("Waiting for Your Approval", money(s.waiting, currency), `${s.submitted} ${s.submitted === 1 ? "milestone" : "milestones"} submitted`, "gold")}
      ${metric("Total Released", credits(s.released, currency), `${s.hires} ${s.hires === 1 ? "freelancer" : "freelancers"} paid · ${s.disputes} ${s.disputes === 1 ? "dispute" : "disputes"}`, "blue", "/dashboard/spending")}
    </div>
    <div class="vg-columns">
      <div class="vg-escrow-list">${main}</div>
      <div class="vg-side">
        ${walletCard(user, csrf, esc, { title: "Funding Wallet", client: true, actions: help })}
        <article class="vg-card"><h2>On-chain Releases</h2>${require("./freelancer-pages").onchainRows(extra.releases, extra.names, esc, { client: true })}</article>
        <article class="vg-card"><h2>How escrow works</h2><ol class="vg-how">
          <li><b>Fund</b> each milestone with test credits.</li><li><b>Review</b> the delivery the freelancer submits.</li>
          <li><b>Approve</b> to release payment, or request changes.</li><li><b>Rate</b> the freelancer in My Projects.</li></ol></article>
      </div>
    </div>
  </section>`;
}

function spending(ctx) {
  const { esc, extra, config } = ctx;
  const currency = config.currency;
  const { series, sums, top, names, categories } = extra;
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
  const catMax = Math.max(1, ...categories.map(([, v]) => v));
  return `<section class="vg-home vg-page">
    ${intro("Spending &amp; Hiring Analytics", "Escrow releases to freelancers by month, in simulated test credits.", "",
      '<a class="vg-btn light" href="/dashboard/spending/export">Export CSV</a>')}
    <div class="vg-metrics">
      ${metric("Total Spent", credits(sums.released, currency), `${sums.hires} ${sums.hires === 1 ? "freelancer" : "freelancers"} hired`, "violet")}
      ${metric("This Month", credits(current, currency), change == null ? "No spend last month" : `${change >= 0 ? "+" : ""}${change}% vs last month`, change != null && change < 0 ? "gold" : "mint")}
      ${metric("Funded in Escrow", credits(sums.locked, currency), `${sums.projects} active ${sums.projects === 1 ? "project" : "projects"}`, "blue", "/dashboard/contracts")}
      ${metric("Payment Disputes", String(sums.disputes), sums.disputes ? "Handled by moderators" : "No disputes", sums.disputes ? "red" : "mint")}
    </div>
    <div class="vg-columns">
      <article class="vg-card vg-chart">
        <div class="vg-rowline vg-between"><div><h2>Monthly Spending</h2><small>${span} · ${credits(total, currency)} released</small></div>
          <nav class="vg-seg" aria-label="Range"><a href="/dashboard/spending" ${extra.months === 6 ? 'aria-current="page"' : ""}>6 months</a><a href="/dashboard/spending?months=12" ${extra.months === 12 ? 'aria-current="page"' : ""}>12 months</a></nav></div>
        <div class="vg-bars" role="img" aria-label="Monthly escrow releases, ${span}">${bars}</div>
        <details class="vg-table"><summary>Show as table</summary><table><thead><tr><th>Month</th><th>Released</th></tr></thead>
          <tbody>${series.map(m => `<tr><td>${m.label} ${m.key.slice(0, 4)}</td><td>${credits(m.total, currency)}</td></tr>`).join("")}</tbody></table></details>
      </article>
      <div class="vg-side">
        <article class="vg-card"><h2>Top Freelancers</h2>${top.map(([id, value]) => {
          const view = names.get(id);
          return `<div class="vg-line"><div><b>${view ? privacy.link(view, esc) : "Private freelancer"}</b></div><strong>${credits(value, currency)}</strong></div>`;
        }).join("") || '<p class="vg-empty">Freelancers you pay appear here.</p>'}</article>
        <article class="vg-card"><h2>By Category</h2>${categories.map(([name, value]) => `<div class="vg-meter-row">
          <div class="vg-rowline vg-between"><span>${esc(name)}</span><b>${credits(value, currency)}</b></div>
          <div class="vg-meter" role="img" aria-label="${esc(name)}: ${credits(value, currency)}"><i style="width:${Math.max(2, value / catMax * 100)}%"></i></div></div>`).join("") ||
          '<p class="vg-empty">No released payments yet.</p>'}</article>
      </div>
    </div>
    <article class="vg-card"><h2>Recent Payments</h2>${extra.releases.map(row => `<div class="vg-line">
      <div><b>${esc(row.title)}</b><small>${esc(names.get(row.worker)?.name || "Private freelancer")} · ${date(row.last.at)} · Tx ${esc(String(row.last.hash || "").slice(0, 10))}…</small></div>
      <strong>${credits(row.last.released, currency)}</strong></div>`).join("") || '<p class="vg-empty">No released payments yet.</p>'}</article>
  </section>`;
}

function account(ctx, icon) {
  const { user, csrf, esc, market, extra, config } = ctx;
  const s = extra.sums;
  const rating = market?.reputation;
  const score = rating ? Math.round(rating.stars * 20) : 0;
  const prefs = privacy.preferences(user, "client");
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.name;
  const parts = fullName.trim().split(/\s+/);
  const initials = esc((parts[0][0] + (parts.length > 1 ? parts.at(-1)[0] : "")).toUpperCase());
  const editLink = anchor => `href="/dashboard/edit-profile#${anchor}"`;
  const shortcut = (glyph, path, text) => `<a href="/dashboard/${path}">${icon(glyph)}${text}${icon("chevron")}</a>`;
  const social = profile.socialList(user.socialLinks, esc);
  const row = (label, value, key, add) => `<div class="vg-line"><div><small>${label}</small><b>${value ? esc(value) : "—"}</b></div>
    <a class="vg-link" ${editLink(key)}>${value ? "Edit" : add}</a></div>`;
  return `<section class="vg-home vg-page">
    ${intro("My Client Profile", "This is what freelancers see when they open your profile from a project, proposal or booking.")}
    <article class="vg-card vg-hero">
      <div class="profile-portrait">${user.profilePhoto ? `<img src="${esc(user.profilePhoto)}" class="vg-avatar xl" alt="">` : `<span class="vg-avatar xl" aria-hidden="true">${initials}</span>`}
        <a ${editLink("photo")} class="vg-photo-edit" aria-label="Change profile photo">${icon("camera")}</a></div>
      <div class="vg-hero-text"><div class="vg-rowline"><h1>${esc(fullName)}</h1>${extra.verified ? pill("✓ Verified Client", "mint") : ""}
        ${rating ? pill(`${rating.stars.toFixed(1)} ★ (${rating.count} ${rating.count === 1 ? "rating" : "ratings"})`, "gold") : ""}</div>
        <p>Client${user.city ? " · " + esc(user.city) : ""}</p>
        <small>${s.hires} ${s.hires === 1 ? "freelancer" : "freelancers"} hired · ${extra.posted} ${extra.posted === 1 ? "project" : "projects"} posted · ${s.disputes} payment ${s.disputes === 1 ? "dispute" : "disputes"}</small></div>
      <div class="vg-actions"><a class="vg-btn light" href="/dashboard/preview">Preview Public Profile</a><a class="vg-btn black" href="/dashboard/edit-profile">Edit Profile</a></div>
    </article>
    <div class="vg-columns">
      <div>
        <article class="vg-card"><h2>Contact information</h2>
          <div class="vg-line"><div><small>Sign-in email</small><b>${esc(user.email)}</b></div>${user.emailVerified !== false ? pill("✓ Verified", "mint") : ""}</div>
          ${row("Contact number", user.contactPhone, "details", "Add phone")}
          ${row("City or municipality", user.city, "details", "Add city")}
          <p class="vg-hint">${prefs.city ? "Your city is shown on your profile." : "Your city is hidden from freelancers."} Your sign-in email can't be changed here.</p></article>
        <section class="vg-card vg-open-projects" aria-labelledby="open-projects-title">
          <div class="vg-rowline vg-between"><h2 id="open-projects-title">Open projects</h2><a class="vg-link" href="/dashboard/postings?status=open">Manage listings →</a></div>
          ${(extra.open || []).map(job => `<div class="vg-line"><div><b>${esc(job.title)}</b><small>${job.count} ${job.count === 1 ? "proposal" : "proposals"} · ${money(job.budget, job.currency || config.currency)} · Posted ${ago(job.createdAt)}</small></div>
            ${job.count ? `<a class="vg-link" href="/dashboard/applicants">Review</a>` : ""}</div>`).join("") ||
            '<p class="vg-empty">No open projects. Listings you post appear here and on your profile, so freelancers can apply from it.</p>'}
          <p class="vg-hint">Freelancers see your open projects on your profile${extra.openCount > 20 ? " (the 20 newest)" : ""}.</p>
        </section>
        ${profile.historyPanel(market?.history, "client", esc, null, prefs)}
      </div>
      <div class="vg-side">
        <article class="vg-card vg-dark"><span class="vg-pill mint">Payment Verified Client</span><h2>Why Freelancers Trust You</h2>
          <div><span>Reputation score</span><b>${rating ? score + "/100" : "No ratings yet"}</b></div>
          <div><span>Escrow released</span><b>${credits(s.released, config.currency)}</b></div>
          <div><span>Freelancers hired</span><b>${s.hires}</b></div>
          <div><span>Payment disputes</span><b>${s.disputes}</b></div></article>
        ${walletCard(user, csrf, esc, { title: "Funding Wallet", id: "wallet", client: true })}
        <article class="vg-card"><div class="vg-rowline vg-between"><h2>Social links</h2><button type="button" class="vg-link" data-open="social-links" aria-haspopup="dialog">${social ? "Edit links" : "Add links"}</button></div>
          ${social || '<p class="vg-empty">Add a company page or social profile so freelancers know who they are working with.</p>'}</article>
        <nav class="vg-card profile-links" aria-label="Account shortcuts">
          ${shortcut("settings", "preferences", "Personal settings")}${shortcut("profile", "preferences#privacy", "Profile privacy")}
          ${shortcut("Calendar", "preferences#location", "Location and bookings")}${shortcut("shield", "preferences#password", "Change password")}
          ${shortcut("clock", "my-log", "My activity")}
        </nav>
      </div>
    </div>
    ${socialDialog(user, csrf, esc, "/dashboard/account")}
  </section>`;
}

// "Edit social links": its own popup, separate from the profile details. It saves only the links
// (form=social) and returns to the page it was opened from.
function socialDialog(user, csrf, esc, back) {
  const { networks } = require("./social-links");
  return `<dialog class="vg-modal vg-card-form vg-social-dialog" id="social-links" aria-labelledby="social-links-title">
    <form method="post" action="/dashboard/profile">
      <input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="form" value="social"><input type="hidden" name="back" value="${back}">
      <div class="vg-form-head"><div><small>Profile</small><h2 id="social-links-title">Edit social links</h2>
        <p>Add a company page or social profile so freelancers know who they are working with. Clear a field to remove it.</p></div>
        <button type="button" class="vg-x" data-close aria-label="Close">×</button></div>
      <div class="vg-social-list">${Object.entries(networks).map(([key, network]) => `<label>${network.label}
        <input type="url" name="${key}" maxlength="500" spellcheck="false" autocapitalize="none" placeholder="https://${network.example}" value="${esc(user.socialLinks?.[key] || "")}"></label>`).join("")}</div>
      <p class="vg-hint">Who can see your links follows your <a href="/dashboard/preferences#privacy">Privacy settings</a>.</p>
      <div class="vg-form-actions"><button type="button" class="vg-btn light" data-close>Cancel</button><button class="vg-btn">Save links</button></div>
    </form>
  </dialog>`;
}

// Edit Client Profile: the same fields as before (photo, name, contact number and city; social links have their own popup), on a full page.
function editProfile(ctx) {
  const { user, csrf, esc, extra } = ctx;
  const { phonePattern } = require("./input-rules");
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.name;
  const parts = fullName.trim().split(/\s+/);
  const field = (label, input, hint = "") => `<label>${label}${input}${hint ? `<span class="vg-hint">${hint}</span>` : ""}</label>`;
  return `<section class="vg-home vg-page">
    ${intro("Edit Client Profile", "Keep your details up to date so freelancers know who they are working with.", "",
      '<a class="vg-btn light" href="/dashboard/account">← Back to Profile</a>')}
    <div class="vg-columns">
      <form class="vg-card vg-form" id="client-profile" method="post" action="/dashboard/profile">
        <input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="form" value="client">
        <input type="hidden" name="photo"><input type="hidden" name="removePhoto">
        <div class="vg-photo" id="photo">
          <span class="vg-photo-frame">${avatar(user.profilePhoto, fullName, esc, "xl")}</span>
          <div><h2>Profile Photo</h2>
            <div class="vg-rowline"><button type="button" class="vg-btn black" data-photo="pick">Upload New Photo</button>
              <button type="button" class="vg-btn light" data-photo="remove" ${user.profilePhoto ? "" : "hidden"}>Remove</button></div>
            <span class="vg-hint">JPG, PNG or WebP up to 5 MB. Cropped to a square.</span>
            <input type="file" hidden accept="image/jpeg,image/png,image/webp"></div>
        </div>
        <div class="vg-grid" id="details">
          ${field("First Name", `<input name="firstName" required minlength="2" maxlength="50" autocomplete="given-name" value="${esc(user.firstName || parts[0])}">`)}
          ${field("Last Name", `<input name="lastName" required minlength="2" maxlength="50" autocomplete="family-name" value="${esc(user.lastName || parts.slice(1).join(" "))}">`)}
          ${field("Contact Number", `<input name="contactPhone" type="tel" inputmode="numeric" minlength="11" maxlength="11" pattern="${phonePattern.source}" placeholder="09123456789" value="${esc(user.contactPhone || "")}">`, "Exactly 11 digits. Privacy settings control who sees it.")}
          ${field("City or Municipality", `<input name="city" maxlength="80" autocomplete="address-level2" placeholder="e.g. Baguio City" value="${esc(user.city || "")}">`, "Optional. Used for local matches.")}
        </div>
        <p class="vg-hint" role="status" data-form-status></p>
        <div class="vg-form-actions"><a class="vg-btn light" href="/dashboard/account">Cancel</a><button class="vg-btn">Save Profile Changes</button></div>
      </form>
      <div class="vg-side">
        <article class="vg-card">${extra.verified ? pill("✓ Verified Client", "mint") : pill("Email not verified", "gold")}
          <h2>Sign-in email</h2>
          <p>${esc(user.email)}</p>
          <p class="vg-hint">Your sign-in email can't be changed here.</p></article>
        ${walletCard(user, csrf, esc, { title: "Funding Wallet", id: "wallet", client: true })}
        <article class="vg-card" id="social"><div class="vg-rowline vg-between"><h2>Social links</h2>
          <button type="button" class="vg-link" data-open="social-links" aria-haspopup="dialog">${profile.socialList(user.socialLinks, esc) ? "Edit links" : "Add links"}</button></div>
          ${profile.socialList(user.socialLinks, esc) || '<p class="vg-empty">No links yet. Add a company page or social profile.</p>'}</article>
        <article class="vg-card"><h2>Who sees these details</h2>
          <p class="vg-hint">Your name, photo, city, contact number and links follow your privacy choices.</p>
          <a class="vg-btn light wide" href="/dashboard/preferences#privacy-client">Profile privacy →</a></article>
      </div>
    </div>
    ${socialDialog(user, csrf, esc, "/dashboard/edit-profile")}
  </section>`;
}

// ---------- Client profile as freelancers see it ----------

// Open listings, escrow record and rating for one client. Open listings are already public on Find Projects.
async function publicData(Job, view, viewer, config = {}) {
  const now = new Date();
  const [sums, posted, open] = await Promise.all([
    escrowSums(Job, view.id),
    Job.countDocuments({ owner: view.id, parent: null, invited: null }),
    Job.find({ owner: view.id, parent: null, invited: null, state: "Open", $or: [{ expires: null }, { expires: { $gt: now } }] })
      .select("title category brief city skills budget currency milestones applications.applicant createdAt").sort({ createdAt: -1 }).limit(20).lean(),
  ]);
  const openCount = open.length < 20 ? open.length : await Job.countDocuments({ owner: view.id, parent: null, invited: null, state: "Open",
    $or: [{ expires: null }, { expires: { $gt: now } }] });
  // The viewing freelancer's skills are the tags of their live skill offerings.
  const mine = (await require("./offerings").skillTags([viewer.id])).get(String(viewer.id)) || "";
  // AI Match (ai-match.js) also reads the viewer's offering descriptions and verified credentials.
  const aiMatch = require("./ai-match");
  const [own, credentialSkills] = await Promise.all([
    require("./offerings").Offering.find({ owner: viewer.id, state: "Live" }).select("title category description skills").lean(),
    require("./credentials").verifiedSkills([viewer.id])]);
  const meanings = await aiMatch.meanings(open, own);
  return { sums, posted, openCount, open: open.map((job, index) => ({ ...job,
    applied: job.applications.some(a => a.applicant === viewer.id), count: job.applications.length,
    match: mine || own.length ? aiMatch.percent(aiMatch.parts({ need: job.skills, have: mine, meaning: meanings[index] ? meanings[index].score : null,
      credentialSkills: credentialSkills.get(String(viewer.id)) || [] }), config) : 0 })) };
}

function publicProfile(ctx, icon, { view = ctx.market.member, preview = false } = {}) {
  const { esc, csrf, config } = ctx;
  const pub = view.public;
  const s = pub.sums;
  const rating = view.reputation;
  const first = view.name.replace(/^@/, "").split(/\s+/)[0];
  const currency = config.currency;
  const sub = [view.handle && esc(view.handle), "Client", view.city && esc(view.city)].filter(Boolean).join(" · ");
  const details = [["pin", "City or municipality", view.city], ["phone", "Contact number", view.phone], ["mail", "Email", view.email]].filter(([, , v]) => v);
  const social = profile.socialList(view.socialLinks, esc);
  const project = job => {
    const steps = job.milestones?.length || 1;
    return `<article class="vg-card vg-project">
      <div class="vg-rowline"><div><h3>${esc(job.title)}</h3>
        <p>${job.category ? esc(job.category) + " · " : ""}${job.city ? esc(job.city) : "Remote"} · Posted ${ago(job.createdAt)} · ${job.count} ${job.count === 1 ? "proposal" : "proposals"}</p></div>
        ${job.applied ? pill("✓ Applied", "mint") : job.match ? pill(job.match + "% Skill Match", "violet") : ""}</div>
      <div class="vg-rowline"><div class="vg-tags">${list(job.skills || "").slice(0, 4).map(t => pill(esc(t))).join("")}</div>
        <b>${money(job.budget, job.currency || currency)} · ${steps} ${steps === 1 ? "Milestone" : "Milestones"}</b>
        ${preview ? '<span class="vg-btn" aria-disabled="true">View &amp; apply</span>' :
          `<a class="vg-btn ${job.applied ? "light" : ""}" href="/dashboard/${job.applied ? "applications" : "board?q=" + encodeURIComponent(job.title.slice(0, 60))}">${job.applied ? "View application" : "View &amp; apply"}</a>`}</div>
    </article>`;
  };
  const bar = preview ? `<div class="vg-preview-bar">${pill("Public Preview", "solid")}
      <span>${view.audience === "private" ? "Your client profile is private, so freelancers can’t open it. Change this in <a href=\"/dashboard/preferences#privacy-client\">Privacy settings</a>." :
        "This is how freelancers see your client profile. Contact details you share appear once you work together."}</span>
      <a class="vg-btn light small" href="/dashboard/account">← Back to My Profile</a></div>` : "";
  const actions = preview ? `<span class="vg-btn light danger" aria-disabled="true">Report account</span><span class="vg-btn" aria-disabled="true">${icon("chat")}Message ${esc(first)}</span>` :
    `<button type="button" class="vg-btn light danger" data-open="report-client">Report account</button>
        <a class="vg-btn" href="/dashboard/inbox?with=${view.id}">${icon("chat")}Message ${esc(first)}</a>`;
  return `${bar}<section class="vg-home vg-page vg-client-public">
    <article class="vg-card vg-hero">
      ${avatar(view.photo, view.name, esc, "xl")}
      <div class="vg-hero-text"><div class="vg-rowline"><h1>${esc(view.name)}</h1>${view.emailVerified !== false ? pill("✓ Verified Client", "mint") : ""}
        ${rating ? pill(`${rating.stars.toFixed(1)} ★ (${rating.count} ${rating.count === 1 ? "rating" : "ratings"})`, "gold") : ""}</div>
        <p>${sub}</p>
        <small>${s.hires} ${s.hires === 1 ? "freelancer" : "freelancers"} hired · ${pub.posted} ${pub.posted === 1 ? "project" : "projects"} posted · ${s.disputes} payment ${s.disputes === 1 ? "dispute" : "disputes"}</small></div>
      <div class="vg-actions">${actions}</div>
    </article>
    <div class="vg-columns">
      <div>
        <section class="vg-card vg-open-projects" aria-labelledby="open-projects-title"${pub.open.length > 2 ? ' data-pager="2"' : ""}>
          <div class="vg-rowline vg-between"><h2 id="open-projects-title">Open projects</h2>${pub.openCount ? pill(pub.openCount + " hiring now", "blue") : ""}</div>
          ${pub.open.map(project).join("") || `<p class="vg-empty">${esc(first)} has no open projects right now. Send a message to ask about upcoming work.</p>`}
          ${pub.open.length > 2 ? require("./freelancer-pages").pager(pub.open.length, 2, "Open project pages") : ""}
          ${pub.openCount > pub.open.length ? `<a class="vg-link" href="/dashboard/board">See all on Find Projects →</a>` : ""}
        </section>
        ${view.history ? profile.historyPanel(view.history, "client", esc, preview ? null : view.id, null, preview ? "/dashboard/preview" : "") : ""}
      </div>
      <div class="vg-side">
        <article class="vg-card vg-dark">${s.released || s.locked ? pill("Payment Verified Client", "mint") : pill("New Client", "gold")}<h2>Why Freelancers Trust ${esc(first)}</h2>
          <div><span>Reputation score</span><b>${rating ? Math.round(rating.stars * 20) + "/100" : view.showRating ? "No ratings yet" : "Private"}</b></div>
          <div><span>Escrow released</span><b>${credits(s.released, currency)}</b></div>
          <div><span>Freelancers hired</span><b>${s.hires}</b></div>
          <div><span>Payment disputes</span><b>${s.disputes}</b></div></article>
        ${details.length ? `<article class="vg-card vg-shared"><h2>Shared details</h2>${details.map(([glyph, label, value]) =>
          `<div class="vg-line"><div>${icon(glyph)}<small>${label}</small><b>${esc(value)}</b></div></div>`).join("")}</article>` : ""}
        ${social ? `<article class="vg-card"><h2>Social links</h2>${social}</article>` : ""}
        <article class="vg-card vg-tip"><h2>Work safely</h2>
          <p>Agree on milestones and keep payments in VeriGig escrow. Funds are released only when you deliver and ${esc(first)} approves.</p></article>
      </div>
    </div>
    ${preview ? "" : `<dialog class="vg-modal" id="report-client" aria-labelledby="report-client-title"><h2 id="report-client-title">Report ${esc(view.name)}</h2>
      <form action="/dashboard/account-reports" method="post"><input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="account" value="${view.id}">
        <label>What should moderators look at?<textarea name="reason" maxlength="500" rows="4" required></textarea></label>
        <div><button type="button" class="vg-btn light" data-close>Cancel</button><button class="vg-btn">Send to moderators</button></div></form></dialog>`}
  </section>`;
}

module.exports = { jobPosting, load, exportCsv, header, home, talent, postings, applicants, contracts, spending, account, editProfile, groups, publicData, publicProfile, carousel };
