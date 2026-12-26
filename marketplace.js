const mongoose = require("mongoose");
const { descriptionProblem, titleProblem } = require("./public/listing-rules");
const attachments = require("./attachments");
const escrow = require("./escrow");
const bookings = require("./bookings");
const work = require("./work-ui");
const privacy = require("./market-privacy");
const { list, day } = require("./system-settings");

const schema = new mongoose.Schema({
  owner: String, title: String, brief: String, skills: String, budget: Number,
  city: String, invited: String, starts: Date, bookingType: String, clientRating: Number,
  currency: String, category: String, fee: Number, expires: Date, rating: Number, parent: String,
  offering: String, review: String,
  milestones: [{ title: String, budget: Number }], materialized: Boolean,
  // Escrow prefunding: the first milestone's deposit, committed when the listing is posted.
  // Held while open, Applied when hiring funds the first milestone, Refunded if it ends unfilled.
  prefund: { _id: false, amount: Number, at: Date, state: { type: String, enum: ["Held", "Applied", "Refunded"] },
    settledAt: Date, contract: String },
  reviewDue: Date, disputeDue: Date, resolutionDue: Date, reminded: Boolean, claimedBy: String,
  state: { type: String, default: "Open" },
  // A proposal: cover letter, the freelancer's offered amount and delivery time, and attachment ids.
  applications: [{ _id: false, applicant: String, pitch: String, bid: Number, timeline: String, files: [String] }],
  // Files the client attached to a booking request.
  files: [String],
  worker: String, delivery: String, revision: String,
  chain: [{ _id: false, action: String, role: String, at: Date, hash: String, raw: String,
    blockHash: String, block: Number, address: String, locked: Number, released: Number, refunded: Number, feePaid: Number, feePercent: Number }],
  dispute: { reason: String, openedBy: String, clientEvidence: String, workerEvidence: String,
    recommendation: String, percent: Number, recommendedBy: String, authorizedBy: String, version: Number },
  reports: [{ reporter: String, reason: String, outcome: String, reviewer: String, reviewedAt: Date }],
}, { timestamps: true });
schema.index({ owner: 1, createdAt: -1 });
schema.index({ state: 1, createdAt: -1 });
schema.index({ "applications.applicant": 1 });
schema.index({ worker: 1 });
schema.index({ worker: 1, starts: 1 }, { unique: true,
  partialFilterExpression: { worker: { $type: "string" }, starts: { $type: "date" } } });
const Job = mongoose.model("Job", schema);
const clean = (value, max) => typeof value === "string" && value.trim().length <= max ? value.trim() : "";
const validId = id => typeof id === "string" && /^[a-f0-9]{24}$/.test(id);
const reviewOptions = ["Dismissed", "Needs investigation"];
const skillsOf = text => list(text.toLowerCase());
const { skillMatcher, version } = require("./skill-match");
const { execute } = require("./escrow-chain");

// A selected multi-milestone posting remains the application record. Each milestone
// gets its own independently funded contract. Stable IDs allow a retry after interruption.
async function createMilestones(job) {
  for (const step of job.milestones) {
    await Job.updateOne({ _id: step._id }, { $setOnInsert: { owner: job.owner, worker: job.worker,
      parent: String(job._id), state: "Awaiting deposit", budget: step.budget, currency: job.currency,
      category: job.category, skills: job.skills, fee: job.fee, brief: job.brief, title: job.title + " · " + step.title } },
      { upsert: true, timestamps: false });
  }
  await Job.updateOne({ _id: job._id }, { $set: { materialized: true } });
}

// Hiring moves a held prefund into the first milestone's escrow with the same test transaction
// a manual deposit records. If that can't happen, the prefund is refunded and the client funds it.
async function applyPrefund(posting, config) {
  const target = posting.milestones?.length
    ? await Job.findOne({ parent: String(posting._id) }).sort({ _id: 1 }).lean()
    : await Job.findById(posting._id).lean();
  const settle = (state, contract) => Job.updateOne({ _id: posting._id, "prefund.state": "Held" },
    { $set: { "prefund.state": state, "prefund.settledAt": new Date(), ...(contract && { "prefund.contract": contract }) } });
  if (!target || config.pauseEscrow || target.state !== "Awaiting deposit" || target.chain?.length ||
      target.budget !== posting.prefund.amount) return settle("Refunded"), false;
  try {
    const block = await execute(target, "fund", "client");
    const funded = await Job.updateOne({ _id: target._id, state: "Awaiting deposit", "chain.0": { $exists: false } },
      { $set: { state: "In progress" }, $push: { chain: block } });
    if (!funded.modifiedCount) return settle("Refunded"), false;
  } catch {
    return settle("Refunded"), false;
  }
  await settle("Applied", String(target._id));
  return true;
}
// Listings that close or expire unfilled release their prefund.
const releasePrefunds = filter => Job.updateMany({ ...filter, "prefund.state": "Held" },
  { $set: { "prefund.state": "Refunded", "prefund.settledAt": new Date() } });

// Every open job that clears the minimum score, best first. Cached per skill set and settings.
async function scoreList(user, config) {
  const skills = skillsOf(user.jobSkills || "");
  if ((!skills.length && !user.city) || !config.recommendations) return [];
  const signature = JSON.stringify([version, skills, user.city, config.skillWeight, config.ratingWeight, config.experienceWeight, config.minScore, config.matchCount]);
  const cache = user.matchCache;
  let scores;
  if (cache?.signature === signature && cache.at > Date.now() - config.refreshHours * 3600000) scores = cache.scores;
  else {
    const [history] = await Job.aggregate([{ $match: { worker: user.id, state: "Completed" } },
      { $group: { _id: null, count: { $sum: 1 }, rating: { $avg: "$rating" } } }]);
    const jobs = await Job.find({ state: "Open", owner: { $ne: user.id } }).sort({ createdAt: -1 }).limit(500).select("skills city").lean();
    const total = config.skillWeight + config.experienceWeight + config.ratingWeight;
    const listings = jobs.map(job => skillsOf(job.skills || ""));
    // TESTING ONLY, NOT FINAL: related skills earn partial credit (see skill-match.js).
    const similarity = skillMatcher(skills, listings, { related: true });
    scores = jobs.map((job, index) => {
      const match = similarity(listings[index]);
      const score = Math.round(100 * (match * config.skillWeight +
        Math.min((history?.count || 0) / 10, 1) * config.experienceWeight +
        (history?.rating || 0) / 5 * config.ratingWeight) / total);
      const local = !!user.city && bookings.cityKey(user.city) === bookings.cityKey(job.city);
      return { id: String(job._id), local, score: Math.min(100, score + (local ? 15 : 0)) };
    }).filter(row => (skills.length || row.local) && row.score > 0 && row.score >= config.minScore).sort((a,b) => b.score - a.score || Number(b.local) - Number(a.local));
    if (config.refreshHours) await mongoose.model("User").updateOne({ _id: user.id },
      { $set: { matchCache: { signature, at: Date.now(), scores } } });
  }
  return scores;
}

async function matches(user, config) {
  const scores = await scoreList(user, config);
  if (!scores.length) return [];
  const current = await Job.find({ _id: { $in: scores.map(s => s.id) }, state: "Open",
    "applications.applicant": { $ne: user.id } }).select("title").lean();
  const titles = new Map(current.map(row => [String(row._id), row.title]));
  return scores.filter(s => titles.has(s.id)).slice(0, config.matchCount).map(s => ({ ...s, title: titles.get(s.id) }));
}

async function submit(req, res) {
  const { role, id, permissions } = req.user;
  const { action, job, report, outcome } = req.body;
  const note = clean(req.body.note, 1000);
  const client = role === "client";
  const freelancer = role === "freelancer";
  const config = req.config;
  // Listing forms on the Job Posting page return there instead of My Projects.
  const listingPage = req.body.source === "job-posting" ? "job-posting" : "postings";
  function done(page, message) {
    if (page === "postings") page = listingPage;
    req.session.notice = message;
    return res.redirect(303, "/dashboard/" + page);
  }
  if (["preferences","book","acceptBooking","declineBooking","withdrawBooking"].includes(action))
    return bookings.submit(Job, req, res, done);
  if (action === "skills" && freelancer) {
    if (typeof req.body.skills !== "string" || req.body.skills.length > 250) return res.sendStatus(400);
    await mongoose.model("User").updateOne({ _id: id }, { $set: { jobSkills: req.body.skills.trim() }, $unset: { matchCache: 1 } });
    return done(req.body.source === "overview" ? "overview" : "board", "Matching skills saved.");
  }
  // Fields shared by publishing and editing a listing. Returns null when the request is malformed.
  function listing() {
    const title = clean(req.body.title, 90);
    const skills = clean(req.body.skills, 250);
    const budget = clean(req.body.budget, 8);
    if (!title || !skills || !note || !/^[1-9]\d{0,7}$/.test(budget)) return null;
    const titleIssue = titleProblem(title);
    if (titleIssue) return { problem: "Project title: " + titleIssue };
    const problem = descriptionProblem(note, { min: 10, max: 1000 });
    if (problem) return { problem: "Deliverable and acceptance criteria: " + problem };
    const categories = list(config.categories);
    const category = req.body.category ?? categories[0];
    const allowed = skillsOf(config.skills);
    if (!categories.includes(category) || !skillsOf(skills).length ||
        (allowed.length && skillsOf(skills).some(skill => !allowed.includes(skill)))) return null;
    const fields = { title, skills, category, city: clean(req.body.city, 80), brief: note };
    const { milestones, error } = milestonePlan(+budget);
    const range = +budget < config.minBudget || +budget > config.maxBudget;
    return { limits: !error && !range, error: error || (range ? "Check the budget limits." : ""), fields, budget: +budget, milestones };
  }
  // Milestones come as rows (stepTitle[] with stepBudget[]) from the Job Posting form, or one per
  // line in steps. Rows without amounts split the budget evenly; amounts given must add up to it.
  function milestonePlan(budget) {
    const many = value => [value].flat().filter(v => typeof v === "string");
    let rows;
    if (req.body.stepTitle !== undefined) {
      const titles = many(req.body.stepTitle), amounts = many(req.body.stepBudget);
      rows = titles.map((title, i) => ({ title: title.trim(), amount: (amounts[i] || "").trim() })).filter(row => row.title || row.amount);
    } else rows = (typeof req.body.steps === "string" ? req.body.steps.split(/\r?\n/) : []).map(v => ({ title: v.trim(), amount: "" })).filter(row => row.title);
    if (!rows.length) return budget < config.minimumDeposit ? { error: `The budget must be at least ${config.minimumDeposit} credits.` } : { milestones: [] };
    if (rows.length > config.milestones) return { error: `Use at most ${config.milestones} milestones.` };
    if (rows.some(row => !row.title || row.title.length > 90)) return { error: "Give every milestone a name of up to 90 characters." };
    const given = rows.filter(row => row.amount);
    if (given.length && given.length < rows.length) return { error: "Set an amount for every milestone, or leave them all blank to split the budget evenly." };
    if (given.some(row => !/^[1-9]\d{0,7}$/.test(row.amount))) return { error: "Milestone amounts must be whole numbers." };
    const amounts = given.length ? rows.map(row => +row.amount)
      : rows.map((_, i) => Math.floor(budget / rows.length) + (i < budget % rows.length ? 1 : 0));
    if (amounts.reduce((a, b) => a + b, 0) !== budget) return { error: "Milestone amounts must add up to the budget." };
    if (amounts.some(amount => amount < config.minimumDeposit)) return { error: `Each milestone must be at least ${config.minimumDeposit} credits.` };
    return { milestones: rows.map((row, i) => ({ title: row.title, budget: amounts[i] })) };
  }
  const wantsPrefund = req.body.prefund === "1";
  const firstDeposit = input => input.milestones.length ? input.milestones[0].budget : input.budget;
  if (wantsPrefund && config.pauseEscrow && action === "publish")
    return res.status(409).send("Escrow is temporarily paused, so listings can't be prefunded right now. Post it without prefunding.");
  // Owners edit or delete a listing nobody has been hired for. Once freelancers have sent
  // proposals, the budget and milestones they quoted against stay fixed.
  if ((action === "edit" || action === "delete") && client) {
    if (!validId(job)) return res.sendStatus(400);
    const own = { _id: job, owner: id, parent: null, invited: null, worker: { $exists: false }, "chain.0": { $exists: false } };
    if (action === "delete") {
      // Listings with a report still under review stay available to moderators.
      const removed = await Job.findOneAndDelete({ ...own, state: { $in: ["Open", "Closed", "Expired"] },
        reports: { $not: { $elemMatch: { outcome: "Pending" } } } }).lean();
      if (!removed) return res.status(409).send("This listing can't be deleted. Listings with a hired freelancer, escrow history or a report under review stay on record.");
      for (const a of removed.applications) await req.notify(a.applicant, "jobAlerts", "A listing you applied to was removed: " + removed.title);
      return done("postings", "Listing deleted.");
    }
    const input = listing();
    if (!input) return res.sendStatus(400);
    if (input.problem) return res.status(400).send(input.problem);
    const current = await Job.findOne({ ...own, state: "Open" }).select("applications budget milestones prefund").lean();
    if (!current) return res.status(409).send("Only open listings without a hired freelancer can be edited. Refresh the page to check the current status.");
    const quoted = current.applications.length > 0;
    if (!quoted && !input.limits) return res.status(400).send(input.error || "Check budget and milestone limits.");
    const set = { ...input.fields };
    if (!quoted) Object.assign(set, { budget: input.budget, milestones: input.milestones });
    if (!quoted) {
      const held = current.prefund?.state === "Held";
      if (wantsPrefund && !held && config.pauseEscrow)
        return res.status(409).send("Escrow is temporarily paused, so listings can't be prefunded right now. Save it without prefunding.");
      if (wantsPrefund) set.prefund = { amount: firstDeposit(input), at: held ? current.prefund.at : new Date(), state: "Held" };
      else if (held) Object.assign(set, { "prefund.state": "Refunded", "prefund.settledAt": new Date() });
    }
    const changed = await Job.findOneAndUpdate({ ...own, state: "Open", "applications.0": quoted ? { $exists: true } : { $exists: false } },
      { $set: set }, { returnDocument: "after" }).lean();
    if (!changed) return res.status(409).send("This listing changed while you were editing. Refresh the page and try again.");
    for (const a of changed.applications) await req.notify(a.applicant, "jobAlerts", "A listing you applied to was updated: " + changed.title);
    return done("postings", "Listing updated.");
  }
  if (action === "publish" && client) {
    const input = listing();
    if (!input) return res.sendStatus(400);
    if (input.problem) return res.status(400).send(input.problem);
    if (!input.limits) return res.status(400).send(input.error || "Check budget and milestone limits.");
    if (config.maxJobs && await Job.countDocuments({ owner: id, state: "Open" }) >= config.maxJobs)
      return res.status(409).send("Close an existing posting before publishing another.");
    const { title, skills } = input.fields;
    await Job.create({ owner: id, ...input.fields, budget: input.budget, currency: config.currency,
      fee: config.fee, milestones: input.milestones, expires: config.listingDays ? new Date(Date.now() + config.listingDays * day) : null,
      ...(wantsPrefund && { prefund: { amount: firstDeposit(input), at: new Date(), state: "Held" } }) });
    if (config.jobAlerts && config.recommendations) {
      const candidates = await mongoose.model("User").find({ role: "freelancer", suspended: { $ne: true }, jobSkills: { $exists: true } }).select("jobSkills").lean();
      for (const person of candidates) if (skillsOf(skills).some(skill => skillsOf(person.jobSkills).includes(skill)))
        req.notify(String(person._id), "jobAlerts", "A new posting matches your skills. Check the job board.");
    }
    return done("postings", wantsPrefund ? "Published and prefunded. Freelancers see it as Escrow Prefunded." : "Published on the freelancer job board.");
  }
  if (!validId(job)) return res.sendStatus(400);
  if (escrow.actions.includes(action)) return escrow.transition(Job, req, res, note, done);
  // Match role, ownership and current stage in the write to prevent competing transitions.
  const filter = { _id: job };
  let update, page = "contracts", message, files = [];
  if (freelancer && (action === "apply" || action === "report")) {
    if (!note) return res.sendStatus(400);
    Object.assign(filter, { state: "Open", owner: { $ne: id }, $or: [{ expires: null }, { expires: { $gt: new Date() } }] });
    if (action === "apply") {
      if (config.requireCredential && !await require("./credentials").verified(id))
        return res.status(403).send("A verified credential is required. Open Credentials to submit one.");
      filter["applications." + (config.maxProposals - 1)] = { $exists: false };
      filter["applications.applicant"] = { $ne: id };
      const problem = descriptionProblem(note, { min: 10, max: 1000 });
      if (problem) return res.status(400).send("Cover letter: " + problem);
      // The offered amount defaults to the posted budget; delivery is one of the offering choices.
      const bid = req.body.bid === undefined || req.body.bid === "" ? null : Number(req.body.bid);
      if (bid !== null && (!Number.isInteger(bid) || bid < Math.max(1, config.minBudget) || bid > config.maxBudget))
        return res.status(400).send(`Offer a whole amount from ${Math.max(1, config.minBudget).toLocaleString("en-PH")} to ${config.maxBudget.toLocaleString("en-PH")}.`);
      const timeline = req.body.timeline === undefined || req.body.timeline === "" ? "" : req.body.timeline;
      if (timeline && !require("./offerings").deliveries.includes(timeline)) return res.sendStatus(400);
      files = attachments.ids(req.body.files);
      if (!files || !await attachments.unclaimed(id, files)) return res.status(400).send("Attach the files again: one of them is no longer available.");
      update = { $push: { applications: { applicant: id, pitch: note, ...(bid !== null && { bid }), ...(timeline && { timeline }), files } } };
      page = "applications";
      message = "Proposal sent.";
    } else {
      filter["reports.reporter"] = { $ne: id };
      update = { $push: { reports: { reporter: id, reason: note, outcome: "Pending" } } };
      page = "board";
      message = "Report sent for moderation.";
    }
  } else if (client && action === "close") {
    Object.assign(filter, { owner: id, state: "Open" });
    update = { $set: { state: "Closed" } };
    page = "postings";
    message = "Listing closed. Any prefunded deposit is refunded.";
  } else if (client && action === "select") {
    const worker = req.body.worker;
    if (!validId(worker) || worker === id) return res.sendStatus(400);
    if (!await mongoose.model("User").exists({ _id: worker, role: { $in: ["client","freelancer"] }, suspended: { $ne: true } }))
      return res.sendStatus(409);
    Object.assign(filter, { owner: id, state: "Open", "applications.applicant": worker,
      $or: [{ expires: null }, { expires: { $gt: new Date() } }] });
    const posting = await Job.findOne(filter).select("milestones");
    if (!posting) return res.sendStatus(409);
    update = { $set: { worker, state: posting.milestones.length ? "Assigned" : "Awaiting deposit" } };
    message = "Freelancer selected. Fund the milestone with test credits to begin.";
  } else if ((client || freelancer) && action === "rate" && /^[1-5]$/.test(req.body.rating) && typeof req.body.rating === "string") {
    const field = client ? "rating" : "clientRating";
    // Check the sender's slot in the same write so simultaneous submissions cannot overwrite it.
    Object.assign(filter, { [client ? "owner" : "worker"]: id, state: "Completed", [field]: null });
    update = { $set: { [field]: +req.body.rating } };
    const review = client ? clean(req.body.review, 300) : "";
    if (review) update.$set.review = review;
    message = "Rating submitted and locked. Your work is complete.";
    page = workspaceOn() ? (client ? "postings?status=completed#rating-" : "projects?status=completed#rating-") + job : "contracts?stage=finished#rating-" + job;
  } else if (role === "moderator" && permissions.includes("reportedProjects") && action === "review") {
    if (!validId(report) || !reviewOptions.includes(outcome)) return res.sendStatus(400);
    Object.assign(filter, { owner: { $ne: id }, reports: { $elemMatch: {
      _id: report, outcome: "Pending", reporter: { $ne: id },
    } } });
    update = { $set: { "reports.$.outcome": outcome, "reports.$.reviewer": id, "reports.$.reviewedAt": new Date() } };
    page = "project-reports";
    message = "Review recorded. The listing and account are unchanged.";
  } else return res.sendStatus(403);
  const result = await Job.findOneAndUpdate(filter, update, { returnDocument: "after" }).lean();
  if (!result) return res.status(409).send("This action is unavailable. Refresh the page to check the current status.");
  if (action === "select" && result.state === "Assigned") await createMilestones(result);
  if (action === "close") await releasePrefunds({ _id: result._id });
  if (action === "select" && result.prefund?.state === "Held")
    message = await applyPrefund(result, config) ? "Freelancer selected. Your prefunded deposit now funds the first milestone in escrow."
      : "Freelancer selected. The prefunded deposit couldn't be applied and was refunded. Fund the first milestone with test credits to begin.";
  if (action === "select") await req.notify(result.worker, "jobAlerts", "You were selected for " + result.title);
  if (action === "apply") await attachments.claim(id, files, result._id);
  if (action === "apply") await req.notify(result.owner, "jobAlerts", "New proposal for " + result.title);
  return done(page, message);
}

const activeStates = ["Awaiting deposit", "In progress", "Revision requested", "Submitted", "Disputed"];
const workspaceOn = () => !!require("./dashboard-pages").userWorkspace();

async function load(user, section, query, config, session) {
  if (section === "member") {
    if (!validId(query.id) || query.role !== privacy.other(user.role)) return;
    const profiles = await privacy.profiles(Job, user, [query.id], { detail: true });
    const member = profiles.get(query.id);
    if (!member) return;
    if (member.showRating) member.reputation = await bookings.reputation(Job, member.id, member.side === "client");
    if (member.showHistory) member.history = await bookings.workHistory(Job, member.id, member.side === "client", query.historyPage, member.showRating);
    if (member.side === "freelancer") member.public = await require("./freelancer-pages").publicData(Job, member, session);
    else if (workspaceOn()) member.public = await require("./client-pages").publicData(Job, member, user);
    return { member };
  }
  if (["bookings","account"].includes(section) && ["client","freelancer"].includes(user.role))
    return bookings.load(Job, user, section, query, config);
  if (section === "disputes" || section === "escrow") return escrow.load(Job, user, section, query, config);
  const id = user.id;
  const client = user.role === "client";
  if (["postings", "board", "applications", "applicants"].includes(section) || client && section === "overview")
    await Job.updateMany({ state: "Open", expires: { $lte: new Date() } }, { $set: { state: "Expired" } });
    await releasePrefunds({ state: "Expired" });
  if (section === "contracts") {
    const unfinished = await Job.find({ [client ? "owner" : "worker"]: id, state: "Assigned", materialized: { $ne: true } }).lean();
    for (const job of unfinished) await createMilestones(job);
  }
  if (client && section === "overview") {
    const [summary = {}] = await Job.aggregate([
      { $match: { owner: id } },
      { $group: { _id: null,
        open: { $sum: { $cond: [{ $eq: ["$state", "Open"] }, 1, 0] } },
        applicants: { $sum: { $cond: [{ $eq: ["$state", "Open"] }, { $size: "$applications" }, 0] } },
        submitted: { $sum: { $cond: [{ $eq: ["$state", "Submitted"] }, 1, 0] } },
        completed: { $sum: { $cond: [{ $eq: ["$state", "Completed"] }, 1, 0] } },
      } },
    ]);
    return { summary };
  }
  const filters = {
    postings: { owner: id, parent: null, invited: null },
    applicants: { owner: id, state: "Open", "applications.0": { $exists: true } },
    board: { state: "Open", owner: { $ne: id } },
    applications: { "applications.applicant": id },
    contracts: client ? { owner: id, worker: { $exists: true }, state: { $ne: "Assigned" } } : { worker: id, state: { $ne: "Assigned" } },
    "project-reports": { owner: { $ne: id }, reports: { $elemMatch: { reporter: { $ne: id } } } },
  };
  if (!Object.hasOwn(filters, section)) return;
  const filter = filters[section];
  // In the redesigned workspaces, Escrow lists only projects still in progress. My projects holds the rest.
  const escrowOnly = section === "contracts" && workspaceOn();
  if (escrowOnly) filter.state = { $in: activeStates };
  const pending = section === "project-reports" && query.status === "pending";
  if (pending) filter.reports.$elemMatch.outcome = "Pending";
  const stage = section === "contracts" && !escrowOnly && typeof query.stage === "string" && Object.hasOwn(work.stages, query.stage) ? query.stage : "";
  if (stage) filter.state = { $in: work.stages[stage] };
  if (stage === "rate") filter[client ? "rating" : "clientRating"] = null;
  const search = section === "board" || section === "contracts" && !escrowOnly ? work.searchFilter(filter, query.q, ["title","skills"]) : "";
  const board = section === "board" && !client ? await boardFilters(filter, user, query, config) : null;
  const page = typeof query.page === "string" && /^[1-9]\d{0,4}$/.test(query.page) ? Number(query.page) : 1;
  const sort = ["rate", "finished"].includes(stage) ? { updatedAt: -1, _id: -1 } : { createdAt: -1, _id: -1 };
  // The Escrow page (freelancer and client) groups every active milestone into projects and pages between projects itself,
  // so it takes all of them (newest activity first) instead of one page of ten.
  const grouped = escrowOnly;
  const rows = grouped
    ? await Job.find(filter).select("-chain.raw").sort({ updatedAt: -1, _id: -1 }).limit(200).lean()
    : await Job.find(filter).select("-chain.raw").sort(sort).skip((page - 1) * 10).limit(11).lean();
  const more = !grouped && rows.length > 10;
  if (more) rows.pop();
  const ids = rows.flatMap(row => [row.owner, row.worker, ...(section === "applicants" ? row.applications.map(a => a.applicant) : [])]).filter(Boolean);
  const profiles = await privacy.profiles(Job, user, ids);
  const people = section === "project-reports" ?
    await mongoose.model("User").find({ _id: { $in: ids }, role: { $ne: "deleted" } }).select("name").lean() : [];
  const suggestions = section === "board" && config.recommendations ? await matches(user, config) : [];
  return { rows, suggestions, profiles, names: new Map(people.map(p => [String(p._id), p.name])), more, page, search, pending, stage, board, escrowOnly };
}

// Find Projects filters: category, AI match score, budget ranges and saved projects.
const budgets = { low: [0, 10000], mid: [10000, 30000], high: [30000, Infinity] };
async function boardFilters(filter, user, query, config) {
  const pick = (value, allowed) => typeof value === "string" && allowed.includes(value) ? value : "";
  const category = pick(query.category, list(config.categories));
  const match = pick(query.match, ["90", "80"]);
  const ranges = [query.budget].flat().filter(key => typeof key === "string" && Object.hasOwn(budgets, key));
  const saved = query.saved === "1";
  const prefunded = query.prefunded === "1";
  const milestoned = query.milestones === "1";
  if (prefunded) filter["prefund.state"] = "Held";
  if (milestoned) filter["milestones.1"] = { $exists: true };
  const scores = await scoreList(user, config);
  const scoreMap = new Map(scores.map(s => [s.id, s.score]));
  if (category) filter.category = category;
  if (ranges.length) {
    const or = ranges.map(key => ({ budget: { $gte: budgets[key][0], ...(budgets[key][1] < Infinity && { $lt: budgets[key][1] }) } }));
    filter.$and = [...(filter.$and || []), { $or: or }];
  }
  const ids = [];
  if (match) ids.push(scores.filter(s => s.score >= +match).map(s => s.id));
  if (saved) ids.push((user.savedGigs || []).filter(validId));
  if (ids.length) filter._id = { $in: ids.reduce((a, b) => a.filter(id => b.includes(id))) };
  return { category, match, ranges, saved, prefunded, milestoned, scores: scoreMap, local: new Set(scores.filter(s => s.local).map(s => s.id)), matched: scores.length };
}

const { greetingName } = require("./dashboard-pages");

function render({ market, user, section, csrf, esc, config, escrowParts }, cards, icon) {
  if (market.bookings) return bookings.render({ market, user, csrf, esc, config }, icon);
  if (market.ledger) return escrow.render(market, user, csrf, esc, cards);
  const { summary, rows, names, page, more, search } = market;
  if (summary) {
    return `<div class="intro"><div><small>Client workspace</small><h2>Welcome back, ${esc(greetingName(user))}!</h2></div></div>
      ${cards([["Open jobs", summary.open || 0, "Projects"], ["Proposals", summary.applicants || 0, "people"],
        ["Awaiting review", summary.submitted || 0, "clock"], ["Completed", summary.completed || 0, "check"]])}
      <div class="workspace-grid market">
        ${[["postings", "My job postings", "Publish work and manage your listings."],
          ["applicants", "Review applicants", "Compare proposals and select a freelancer."],
          ["contracts", "Review milestones", "Check deliveries, request changes or accept work."]].map(([path, label, text]) =>
          `<article class="panel"><h2><a href="/dashboard/${path}">${label} →</a></h2><p>${text}</p></article>`).join("")}
      </div><p>Fund milestones with local test credits after selecting a freelancer. No real money is transferred.</p>`;
  }
  const client = user.role === "client";
  const name = id => {
    if (id === user.id) return esc(user.name);
    if (section === "project-reports") return esc(names.get(id) || "Unavailable account");
    const view = market.profiles.get(id);
    return view ? privacy.link(view, esc) : (client ? "Private freelancer" : "Private client");
  };
  const hidden = (key, value) => `<input type="hidden" name="${key}" value="${esc(value)}">`;
  const note = label => `<label>${label}<textarea name="note" maxlength="1000" rows="3" required></textarea></label>`;
  const form = (job, action, label, fields = "") => `<form class="grant" method="post" action="/dashboard/jobs">
    ${hidden("csrf", csrf)}${job ? hidden("job", job._id) + hidden("block", job.chain?.length || 0) : ""}${hidden("action", action)}${fields}<button>${label}</button></form>`;
  const expand = (label, content) => `<details><summary>${label}</summary>${content}</details>`;
  const intro = {
    postings: ["Published jobs", "Manage your listings and review proposals. Only open jobs appear on the job board."],
    applicants: ["Compare proposals", "Selecting a freelancer closes applications and opens the listed milestones."],
    board: ["Open jobs", "Search by project title or skill. Clients can read your proposal even if your profile is private."],
    applications: ["My applications", "Track proposals and see which jobs have been awarded."],
  }[section];
  let tools = "";
  if (section === "project-reports") tools = `<div class="period">
    <a href="/dashboard/project-reports" ${market.pending ? "" : 'aria-current="page"'}>All reports</a>
    <a href="/dashboard/project-reports?status=pending" ${market.pending ? 'aria-current="page"' : ""}>Pending review</a></div>`;
  if (section === "postings") tools = `<dialog id="publish-work" aria-labelledby="publish-title">
    <div class="intro"><h2 id="publish-title">Publish Work</h2><button type="button" data-dismiss aria-label="Close">×</button></div>
    <p>Freelancers can see the details you publish here.</p>
    ${form(null, "publish", "Publish Work",
    `<label>Project title<input type="text" name="title" required maxlength="90" autofocus></label>
    <label>Required skills<input type="text" name="skills" required maxlength="120" placeholder="Separate skills with commas"></label>
    <label>Public job city (optional)<input type="text" name="city" maxlength="80" placeholder="Leave blank for remote work"></label>
    <label>Category<select name="category">${list(config.categories).map(s => `<option>${esc(s)}</option>`).join("")}</select></label>
    ${config.skills ? `<p>Allowed skills · ${esc(config.skills)}</p>` : ""}
    <label>Budget in ${config.currency}<input type="number" name="budget" min="${Math.max(config.minBudget, config.minimumDeposit)}" max="${config.maxBudget}" required></label>
    ${config.milestones > 1 ? `<label>Milestone names · One per line, up to ${config.milestones}<textarea name="steps" maxlength="910"></textarea></label>
      <p>Leave blank for a single milestone. The budget is divided evenly in whole units, with any remainder added to the first milestones. Minimum deposit per milestone · ${config.minimumDeposit} credits.</p>` : ""}
    ${config.fee ? `<p>Service fee · ${config.fee}% of the freelancer’s award in test credits</p>` : ""}
    ${note("Deliverable and acceptance criteria")}
    <button type="button" data-dismiss>Cancel</button>`)}</dialog>`;
  if (section === "board") tools = `<form class="search-users" action="/dashboard/board">
    <input type="search" aria-label="Title or skill" placeholder="Title or skill" maxlength="60" name="q" value="${esc(search)}">
    <button>Search</button>${search ? '<a href="/dashboard/board">Clear</a>' : ""}</form>`;
  if (section === "board" && config.recommendations) {
    tools += `<article class="panel"><h2>Recommended jobs</h2><p>Scores combine skill similarity, completed milestones and client ratings. Rarer skills carry more weight. Jobs in your city get 15 extra points, up to 100. <a href="/dashboard/preferences#location">Set city</a></p>
      ${form(null, "skills", "Update matches", `<label>My skills, separated by commas<input type="text" name="skills" maxlength="250" value="${esc(user.jobSkills || "")}"></label>`)}
      ${market.suggestions.map(s => `<p><a href="/dashboard/board?q=${encodeURIComponent(s.title.slice(0, 60))}">${esc(s.title)}</a> · ${s.score}%${s.local ? " · In your city" : ""}</p>`).join("") || "<p>No matches yet. Add skills or browse open jobs below.</p>"}</article>`;
  }
  if (section === "board" && config.requireCredential) tools += '<p>A verified credential is required to apply.</p>';
  function controls(job) {
    const own = job.applications.find(a => a.applicant === user.id);
    const open = job.state === "Open";
    if (section === "postings") return `<p>${job.createdAt ? "Published " + job.createdAt.toLocaleDateString(config.language, {timeZone: config.zone, dateStyle:"medium"}) + " · " : ""}${job.applications.length} ${job.applications.length === 1 ? "proposal" : "proposals"}</p>` +
      (open ? '<a href="/dashboard/applicants">Review applicants →</a>' +
        expand("Close listing", form(job, "close", "Close without selecting anyone")) : "");
    if (section === "applicants") return job.applications.map((a, i) => {
      const view = market.profiles.get(a.applicant);
      return expand(`Applicant ${i+1} · ${view ? esc(view.name) : "Private freelancer"}`,
        (view ? privacy.link(view, esc, "View freelancer profile") : "") + `<p>${esc(a.pitch)}</p>` +
        form(job, "select", "Select this freelancer", hidden("worker", a.applicant)));
    }).join("");
    if (section === "board") {
      const report = job.reports.find(r => r.reporter === user.id);
      return (own ? '<a href="/dashboard/applications">View my proposal →</a>' :
        expand("Apply", form(job, "apply", "Send proposal", note("Describe your approach and timeline")))) +
        (report ? `<p>Report status · ${esc(report.outcome)}</p>` :
          expand("Report listing", form(job, "report", "Send report", note("What should a moderator investigate?"))));
    }
    if (section === "applications") return `<h3>Your proposal</h3><p>${esc(own.pitch)}</p>` +
      (job.worker === user.id ? '<a href="/dashboard/contracts">Selected · View milestone →</a>' :
        `<p>${open ? "Awaiting selection" : "Application closed"}</p>`);
    if (section === "project-reports") return job.reports.filter(r => r.reporter !== user.id && (!market.pending || r.outcome === "Pending")).map(r =>
      `<div class="vg-row"><strong>${esc(r.outcome)}</strong><p>${esc(r.reason)}</p>
      ${r.outcome === "Pending" ? form(job, "review", "Record review",
        hidden("report", r._id) + `<label>Outcome<select name="outcome" required><option value="">Choose outcome</option>
        ${reviewOptions.map(value => `<option>${value}</option>`).join("")}</select></label>`) :
        `<p>Reviewed ${r.reviewedAt.toLocaleString("en-PH", { timeZone: "Asia/Manila" })} (Manila)</p>`}</div>`).join("");
    let body = `<div class="work-escrow">${escrow.history(job)}</div>`;
    if (job.state === "Submitted") {
      for (const [label, date] of [["Review", job.reviewDue], ["Dispute filing", job.disputeDue]]) {
        if (date) body += `<p>${label} target · ${date.toLocaleString(config.language, { timeZone: config.zone })} (${config.zone})${date < new Date() ? " · Overdue" : ""}</p>`;
      }
    }
    if (config.pauseEscrow) body += "<p>Escrow is paused. Disputes and evidence remain available.</p>";
    if (!job.chain?.length) {
      if (job.state === "Completed") return body + "<p>Completed before test escrow was enabled.</p>";
      if (config.pauseEscrow) return body;
      return body + (client ? form(job, "fund", "Deposit " + job.budget.toLocaleString(config.language) + " test credits",
        job.state === "Submitted" ? "<p>Funding this earlier job requires another submission.</p>" : "") :
        "<p>Waiting for the client to fund the milestone.</p>");
    }
    if (["Disputed", "Resolved"].includes(job.state)) {
      body += escrow.details(job, esc, true);
      if (job.state === "Disputed") body += form(job, "evidence", "Save evidence",
        hidden("version", job.dispute.version) + note("Evidence shared with both parties and authorized reviewers. Replaces your previous evidence and resets the recommendation."));
      return body;
    }
    if (job.delivery) body += `<h3>Submission</h3><p>${esc(job.delivery)}</p>`;
    if (job.revision) body += `<h3>Requested changes</h3><p>${esc(job.revision)}</p>`;
    if (!config.pauseEscrow && client && job.state === "Submitted") body += form(job, "accept", "Accept work and release test credits") +
      expand("Request changes", form(job, "revise", "Send request", note("Changes needed")));
    if (!config.pauseEscrow && !client && ["In progress", "Revision requested"].includes(job.state))
      body += form(job, "deliver", "Submit milestone", note("Delivery notes and work reference"));
    if (job.state !== "Completed") body += expand("Open a dispute", form(job, "dispute", "Freeze test credits and open dispute",
      note("Explain the issue for the other party and moderators")));
    return body;
  }
  if (section === "contracts") {
    let { filters, pagination } = work.toolbar(section, market, esc);
    if (market.escrowOnly) filters = "";
    const ratingStep = job => {
      if (job.state !== "Completed") return "";
      const score = client ? job.rating : job.clientRating;
      const role = client ? "freelancer" : "client";
      return `<section class="rating-step" id="rating-${job._id}">${score != null ?
        `<strong>Your rating · ★ ${esc(score)}/5</strong><p>Rating locked. Thank you for your feedback.</p>` :
        form(job, "rate", "Submit rating", `<fieldset><legend>Final step · Rate the ${role}</legend>
          <div class="rating-options">${[1,2,3,4,5].map(n => `<label><input type="radio" name="rating" value="${n}" required aria-label="${n} out of 5">
            <span>${n} ★</span></label>`).join("")}</div></fieldset>
          ${client ? '<label>Short review for the freelancer’s profile (optional)<textarea name="review" maxlength="300" rows="3" placeholder="What went well?"></textarea></label>' : ""}
          <p>You can submit once. Your rating cannot be changed afterward.</p>`)}
      </section>`;
    };
    const card = job => {
      const fee = job.chain?.[0]?.feePercent ?? job.fee;
      const kind = job.bookingType ? "Booking" : job.parent ? "Milestone" : "Project";
      return `<article class="panel work-card">
        ${work.heading(job, kind, esc, config)}
        <div class="work-meta">${icon("profile")}${client ? "Freelancer" : "Client"} · ${name(client ? job.worker : job.owner)}
          ${job.starts ? `<span>${icon("Calendar")}${job.starts.toLocaleString("en-PH", {timeZone:"Asia/Manila", dateStyle:"medium", timeStyle:"short"})} Manila</span>` : ""}</div>
        <p class="work-brief">${esc(job.brief)}</p>
        <div class="work-meta">${[job.category,job.city,job.skills].filter(Boolean).map(s => esc(s)).join(" · ")}${fee ? " · Service fee " + fee + "% of the freelancer’s award" : ""}</div>
        <div class="work-controls">${controls(job)}${ratingStep(job)}</div></article>`;
    };
    // The freelancer Escrow page lays out projects itself and only needs each milestone's controls.
    if (escrowParts) return new Map(rows.map(job => [String(job._id), controls(job) + ratingStep(job)]));
    return `<section class="market work-page">
      ${market.escrowOnly ? "" : `<div class="work-top"><p>${icon("shield")} Escrow uses test credits. No real money is transferred.</p>
      <a href="/dashboard/bookings">Bookings →</a></div>`}
      ${filters}<div class="market-list">${rows.map(card).join("") || work.empty(section,market,client,icon)}</div>${pagination}</section>`;
  }
  const link = (n, label) => `<a href="/dashboard/${section}?page=${n}&amp;q=${encodeURIComponent(search)}${market.pending ? "&amp;status=pending" : ""}">${label}</a>`;
  const heading = section === "project-reports"
    ? "<p>Recording an outcome does not remove a job or suspend an account.</p>"
    : `<small>VeriGig · Live workspace</small>
      <div class="intro"><h2>${intro[0]}</h2>${section === "postings" ? '<button type="button" id="open-publish" aria-haspopup="dialog" aria-controls="publish-work">Publish Work</button>' : ""}</div><p>${intro[1]}</p>`;
  return `<section class="market">${heading}
    ${tools}<div class="market-list">${rows.map(job =>
      `<article class="panel"><div class="intro"><h2>${esc(job.title)}</h2><span class="account-state">${esc(job.state)}</span></div>
      <p>${name(job.owner)} · ${esc(job.currency || "PHP")} ${job.budget.toLocaleString(config.language)} · ${esc(job.skills)}</p>
      ${job.city ? `<p>Location · ${esc(job.city)}</p>` : ""}
      ${job.category ? `<p>${esc(job.category)}${job.expires && job.state === "Open" ? " · Closes " + job.expires.toLocaleString(config.language, {timeZone: config.zone}) + " " + config.zone : ""}</p>` : ""}
      ${(job.chain?.length ? job.chain[0].feePercent : job.fee) ? `<p>Service fee · ${job.chain?.[0]?.feePercent ?? job.fee}% of the freelancer’s award in test credits</p>` : ""}
      ${job.milestones?.map(m => `<p>${esc(m.title)} · ${m.budget} credits</p>`).join("") || ""}
      <p>${esc(job.brief)}</p>${controls(job)}</article>`).join("") ||
        (section === "postings" && page === 1 ? '<article class="panel empty-postings"><h2>No published jobs yet</h2><p>Choose Publish Work to post your first job.</p></article>' : '<article class="panel">No matching projects yet.</article>')}</div>
    <div class="results">${page > 1 ? link(page - 1, "Previous") : ""}${more ? link(page + 1, "Next") : ""}</div></section>`;
}

module.exports = { submit, load, render, matches, scoreList, budgets, activeStates };
