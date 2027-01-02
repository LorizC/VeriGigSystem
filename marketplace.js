const mongoose = require("mongoose");
const { descriptionProblem, titleProblem, tasksProblem } = require("./public/listing-rules");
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
  // A booking request the freelancer asked to change, and when the client last edited it.
  changeRequest: { _id: false, note: String, at: Date }, edited: Date,
  // Each milestone can list its tasks and a deadline in days after the hire (dueDays).
  milestones: [{ title: String, budget: Number, tasks: [String], dueDays: Number }], materialized: Boolean,
  // On a milestone's own record: its task checklist (the freelancer ticks tasks off) and its deadline.
  tasks: [{ _id: false, text: String, done: Boolean, doneAt: Date }], due: Date,
  // Escrow prefunding: the first milestone's deposit, committed when the listing is posted.
  // Held while open, Applied when hiring funds the first milestone, Refunded if it ends unfilled.
  prefund: { _id: false, amount: Number, at: Date, state: { type: String, enum: ["Held", "Applied", "Refunded"] },
    settledAt: Date, contract: String },
  reviewDue: Date, disputeDue: Date, resolutionDue: Date, reminded: Boolean, claimedBy: String,
  state: { type: String, default: "Open" },
  // A proposal: cover letter, the freelancer's offered amount and delivery time, and attachment ids.
  // A client may reject a proposal (status "Rejected", with a reason) or send a counter-offer that the
  // freelancer accepts or declines; hiring after an accepted offer uses its amount in escrow.
  applications: [{ _id: false, applicant: String, pitch: String, bid: Number, timeline: String, files: [String],
    status: String, reason: String, message: String, decidedAt: Date,
    offer: { amount: Number, timeline: String, note: String, at: Date, state: String, answeredAt: Date } }],
  // Files the client attached to a booking request.
  files: [String],
  worker: String, delivery: String, revision: String,
  // A milestone submission's work link, files and time, beside the summary in `delivery`.
  deliveryLink: String, deliveryFiles: [String], deliveredAt: Date,
  hiredAt: Date,
  // Dropping accepted work by mutual agreement (see drop.js): who asked, why, and when both agreed.
  // On a multi-milestone project it sits on the posting; each unfinished milestone becomes "Dropped".
  drop: { _id: false, requestedBy: String, reason: String, at: Date, agreedAt: Date, agreedBy: String, consentTx: String }, droppedFrom: String,
  // Sepolia escrow (chain-escrow.js): set at hire when ESCROW_MODE=testnet. `network` marks the job as
  // on-chain; the two wallets are the parties' addresses at hire, which every transaction must come from;
  // `dealId` is the contract's id for this milestone's deal. Jobs without `network` use the local simulation.
  network: String, clientWallet: String, workerWallet: String, dealId: String,
  chain: [{ _id: false, action: String, role: String, at: Date, hash: String, raw: String,
    blockHash: String, block: Number, address: String, locked: Number, released: Number, refunded: Number, feePaid: Number, feePercent: Number,
    network: String, dealId: String, sentAt: Date, synced: Boolean }],
  dispute: { reason: String, openedBy: String, openedAt: Date, editedAt: Date, from: String, closedBy: String, closedNote: String, closedAt: Date,
    clientEvidence: String, workerEvidence: String, clientFiles: [String], workerFiles: [String],
    clientEvidenceAt: Date, workerEvidenceAt: Date,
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
const learning = require("./skill-learning");
const { execute } = require("./escrow-chain");

// A selected multi-milestone posting remains the application record. Each milestone
// gets its own independently funded contract. Stable IDs allow a retry after interruption.
async function createMilestones(job) {
  const onchain = job.network ? { network: job.network, clientWallet: job.clientWallet, workerWallet: job.workerWallet } : {};
  const start = job.hiredAt ? new Date(job.hiredAt) : new Date();
  for (const step of job.milestones) {
    const plan = { tasks: (step.tasks || []).map(text => ({ text, done: false })),
      ...(step.dueDays && { due: new Date(start.getTime() + step.dueDays * day) }) };
    await Job.updateOne({ _id: step._id }, { $setOnInsert: { owner: job.owner, worker: job.worker, ...onchain, ...plan,
      parent: String(job._id), state: "Awaiting deposit", budget: step.budget, currency: job.currency,
      category: job.category, skills: job.skills, fee: job.fee, brief: job.brief, title: job.title + " · " + step.title } },
      { upsert: true, timestamps: false });
  }
  await Job.updateOne({ _id: job._id }, { $set: { materialized: true } });
}

// Hiring moves a held prefund into the first milestone's escrow with the same test transaction
// a manual deposit records. If that can't happen, the prefund is refunded and the client funds it.
// Sepolia hires can't use a prefund (the contract needs the freelancer first), so it is refunded.
async function applyPrefund(posting, config) {
  if (posting.network) {
    await Job.updateOne({ _id: posting._id, "prefund.state": "Held" }, { $set: { "prefund.state": "Refunded", "prefund.settledAt": new Date() } });
    return false;
  }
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

// The skills Find Projects matches on: the profile's skill tags plus the tags of the freelancer's
// live skill offerings (offerings.js). Paused offerings don't count.
async function matchSkills(user) {
  const offerings = await require("./offerings").Offering.find({ owner: user.id, state: "Live", skills: { $nin: [null, ""] } })
    .sort({ createdAt: 1 }).select("title skills category description").lean();
  const fromOfferings = [...new Set(offerings.flatMap(o => skillsOf(o.skills)))];
  // Matching uses the freelancer's profile skill tags (Edit Profile) plus the tags of their live offerings.
  const seen = new Set(fromOfferings.map(s => s.toLowerCase()));
  const skills = [...fromOfferings, ...skillsOf(user.jobSkills || "").filter(s => !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()))];
  return { skills, fromOfferings, offerings: offerings.map(o => ({ title: o.title, skills: skillsOf(o.skills), category: o.category, description: o.description })) };
}

// Every open job that clears the minimum score, best first. Cached per skill set and settings.
// Each row also names the live offering whose tags fit the job best (fit), when one fits at all.
async function scoreList(user, config) {
  const { skills, offerings } = await matchSkills(user);
  if ((!skills.length && !user.city) || !config.recommendations) return [];
  const credentialSkills = (await require("./credentials").verifiedSkills([user.id])).get(String(user.id)) || [];
  const signature = JSON.stringify([version(), 2, skills, offerings, credentialSkills, require("./semantic-match").status() === "unavailable",
    user.city, config.skillWeight, config.ratingWeight, config.experienceWeight, config.semanticWeight, config.credentialWeight, config.minScore, config.matchCount]);
  const cache = user.matchCache;
  let scores;
  if (cache?.signature === signature && cache.at > Date.now() - config.refreshHours * 3600000) scores = cache.scores;
  else {
    const [history] = await Job.aggregate([{ $match: { worker: user.id, $or: [{ state: "Completed" }, { rating: { $gte: 1 } }] } },
      { $group: { _id: null, count: { $sum: { $cond: [{ $eq: ["$state", "Completed"] }, 1, 0] } }, rating: { $avg: "$rating" } } }]);
    const jobs = await Job.find({ state: "Open", owner: { $ne: user.id } }).sort({ createdAt: -1 }).limit(500).select("title category brief skills city").lean();
    const total = config.skillWeight + config.experienceWeight + config.ratingWeight;
    const listings = jobs.map(job => skillsOf(job.skills || ""));
    // TESTING ONLY, NOT FINAL: related skills earn partial credit (see skill-match.js).
    const similarity = skillMatcher(skills, listings, { related: true });
    const perOffering = offerings.map(o => ({ title: o.title, score: skillMatcher(o.skills, listings, { related: true }) }));
    // Meaning (semantic-match.js) and verified credentials join the skill tags in the AI Match (ai-match.js).
    const aiMatch = require("./ai-match");
    const meanings = await aiMatch.meanings(jobs, offerings);
    scores = jobs.map((job, index) => {
      const meaning = meanings[index];
      const credential = aiMatch.credentialPart(credentialSkills, listings[index]);
      const parts = { skill: similarity(listings[index]), meaning: meaning ? meaning.score : null, credential: credential.score, shown: credential.shown };
      const match = aiMatch.combine(parts, config);
      let fit = null, best = 0;
      for (const o of perOffering) { const value = o.score(listings[index]); if (value > best) { best = value; fit = o.title; } }
      // No offering shares enough tags, but one describes the same kind of work.
      if (!(fit && best >= 0.25) && meaning && meaning.score >= 0.5) { fit = offerings[meaning.index].title; best = 1; }
      const score = Math.round(100 * (match * config.skillWeight +
        Math.min((history?.count || 0) / 10, 1) * config.experienceWeight +
        (history?.rating || 0) / 5 * config.ratingWeight) / total);
      const local = !!user.city && bookings.cityKey(user.city) === bookings.cityKey(job.city);
      return { id: String(job._id), local, score: Math.min(100, score + (local ? 15 : 0)), ...(fit && best >= 0.25 && { fit }),
        parts: { skill: Math.round(parts.skill * 100) / 100, meaning: parts.meaning == null ? null : Math.round(parts.meaning * 100) / 100,
          credential: Math.round(parts.credential * 100) / 100, shown: parts.shown } };
    }).filter(row => (skills.length || offerings.length || row.local) && row.score > 0 && row.score >= config.minScore).sort((a,b) => b.score - a.score || Number(b.local) - Number(a.local));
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
  if (["preferences","book","editBooking","reviseBooking","acceptBooking","declineBooking","withdrawBooking"].includes(action))
    return bookings.submit(Job, req, res, done);
  if (action === "skills" && freelancer) {
    if (typeof req.body.skills !== "string" || req.body.skills.length > 250) return res.sendStatus(400);
    await mongoose.model("User").updateOne({ _id: id }, { $set: { jobSkills: req.body.skills.trim() }, $unset: { matchCache: 1 } });
    return done(req.body.source === "overview" ? "overview#skills" : "board", "Matching skills saved.");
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
      const taskLists = many(req.body.stepTasks), dues = many(req.body.stepDue);
      rows = titles.map((title, i) => ({ title: title.trim(), amount: (amounts[i] || "").trim(),
        tasks: (taskLists[i] || "").split(/\r?\n/).map(t => t.trim()).filter(Boolean), due: (dues[i] || "").trim() }))
        .filter(row => row.title || row.amount);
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
    // Tasks: up to 8 a milestone, 3-120 characters each, with the same characters as titles.
    for (const [i, row] of rows.entries()) {
      row.tasks = row.tasks || [];
      const problem = tasksProblem(row.tasks.join("\n"));
      if (problem) return { error: `Milestone ${i + 1}: ${problem}` };
    }
    // Deadlines: days after the hire, 1-365, each no earlier than the one before.
    const dueDays = rows.map(row => row.due ? (/^[1-9]\d{0,2}$/.test(row.due) && +row.due <= 365 ? +row.due : NaN) : null);
    if (dueDays.some(Number.isNaN)) return { error: "Milestone deadlines must be whole days from 1 to 365." };
    const set = dueDays.filter(Boolean);
    if (set.some((value, i) => i && value < set[i - 1])) return { error: "Each milestone's deadline must be on or after the one before it." };
    return { milestones: rows.map((row, i) => ({ title: row.title, budget: amounts[i], tasks: row.tasks, ...(dueDays[i] && { dueDays: dueDays[i] }) })) };
  }
  // Prefunding stays on the local simulation, so it is off while new hires go on the Sepolia escrow.
  const wantsPrefund = req.body.prefund === "1" && !require("./chain-escrow").enabled();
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
      await learning.forget("job", removed._id);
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
    await learning.learn(config, "job", changed._id, { owner: id, title: changed.title, text: changed.brief, skills: changed.skills });
    await learning.feedback(config, req.body, changed.skills);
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
    const created = await Job.create({ owner: id, ...input.fields, budget: input.budget, currency: config.currency,
      fee: config.fee, milestones: input.milestones, expires: config.listingDays ? new Date(Date.now() + config.listingDays * day) : null,
      ...(wantsPrefund && { prefund: { amount: firstDeposit(input), at: new Date(), state: "Held" } }) });
    // TESTING ONLY, NOT FINAL: the post teaches the AI skill suggestions and match (skill-learning.js).
    await learning.learn(config, "job", created._id, { owner: id, title, text: input.fields.brief, skills });
    await learning.feedback(config, req.body, skills);
    if (config.jobAlerts && config.recommendations) {
      // Alerts go to freelancers whose live skill offerings share a tag with the posting.
      const { Offering, skillTags } = require("./offerings");
      const owners = await Offering.distinct("owner", { state: "Live", skills: { $nin: [null, ""] } });
      const active = await mongoose.model("User").find({ _id: { $in: owners.filter(validId) }, role: "freelancer", suspended: { $ne: true } }).select("_id").lean();
      const tags = await skillTags(active.map(person => String(person._id)));
      for (const [person, own] of tags) if (skillsOf(skills).some(skill => skillsOf(own).includes(skill)))
        req.notify(person, "jobAlerts", "A new posting matches your skills. Check the job board.");
    }
    return done("postings", wantsPrefund ? "Published and prefunded. Freelancers see it as Escrow Prefunded." : "Published on the freelancer job board.");
  }
  if (!validId(job)) return res.sendStatus(400);
  if (require("./drop").actions.includes(action)) return require("./drop").submit(Job, req, res, done);
  if (["deliver", "deliverDetails"].includes(action) && role === "freelancer" && req.body.form === "submission") {
    // The submission popup: a summary under the listing rules, an optional https link and files.
    const problem = require("./public/listing-rules").descriptionProblem(req.body.note || "", { min: 20, max: 1000 });
    if (problem) return res.status(400).send("Work summary: " + problem);
    const link = typeof req.body.link === "string" ? req.body.link.trim() : "";
    let url = null;
    try { url = link ? new URL(link) : null; } catch { return res.status(400).send("Work link: enter a full address starting with https://"); }
    if (url && (url.protocol !== "https:" || link.length > 300)) return res.status(400).send("Work link: enter a full address starting with https://");
    if (action === "deliver" && req.body.confirm !== "on") return res.status(400).send("Confirm the delivery meets the milestone's acceptance criteria.");
    const attachments = require("./attachments");
    const files = attachments.ids(req.body.files);
    if (!files || !await attachments.unclaimed(id, files)) return res.status(400).send("Attach the files again: one of them is no longer available.");
    // Also allowed once Submitted when the Sepolia sync recorded the step first (escrow-sync.js) and
    // the details still have to be saved: the confirming pass of this submission, or Add work details.
    const sync = require("./escrow-sync");
    const ready = action === "deliverDetails" || req.body.tx
      ? { $or: [{ state: { $in: ["In progress", "Revision requested"] } }, { state: "Submitted", delivery: sync.offchain }] }
      : { state: { $in: ["In progress", "Revision requested"] } };
    if (!validId(job) || !await Job.exists({ _id: job, worker: id, ...ready })) return res.status(409).send("This milestone can't be submitted right now. Refresh the page.");
    // A Sepolia prepare pass (escrow.js) saves nothing, so the files are claimed on the confirming pass.
    if (!req.body.prepare) await attachments.claim(id, files, job);
    req.delivery = { link: url ? url.href : "", files };
  }
  if (["evidence", "editDispute"].includes(action) && req.body.form === "dispute") {
    // The evidence and edit-dispute popups: text under the listing rules, evidence files optional.
    const problem = require("./public/listing-rules").descriptionProblem(req.body.note || "", { min: 20, max: 1000 });
    if (problem) return res.status(400).send((action === "evidence" ? "Evidence: " : "What went wrong: ") + problem);
    if (action === "evidence") {
      const attachments = require("./attachments");
      const side = role === "client" ? "clientFiles" : "workerFiles";
      const current = validId(job) ? (await Job.findOne({ _id: job, [role === "client" ? "owner" : "worker"]: id }).select("dispute").lean())?.dispute?.[side] || [] : [];
      const files = attachments.ids(req.body.files);
      // Files kept from the previous evidence are already claimed; only new ones need claiming.
      const fresh = (files || []).filter(f => !current.includes(f));
      if (!files || !await attachments.unclaimed(id, fresh)) return res.status(400).send("Attach the files again: one of them is no longer available.");
      if (!validId(job) || !await Job.exists({ _id: job, [role === "client" ? "owner" : "worker"]: id, state: "Disputed" })) return res.status(409).send("This dispute changed. Refresh the page.");
      await attachments.claim(id, fresh, job);
      req.evidenceFiles = files;
    }
  }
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
    Object.assign(filter, { owner: id, state: "Open", applications: { $elemMatch: { applicant: worker, status: { $ne: "Rejected" } } },
      $or: [{ expires: null }, { expires: { $gt: new Date() } }] });
    const posting = await Job.findOne(filter).select("milestones budget applications");
    if (!posting) return res.sendStatus(409);
    const wallets = await require("./chain-escrow").hireWallets(id, worker);
    if (wallets.problem) return res.status(409).send(wallets.problem);
    update = { $set: { worker, hiredAt: new Date(), state: posting.milestones.length ? "Assigned" : "Awaiting deposit", ...wallets.set } };
    // An accepted counter-offer sets the escrow amount, split across the milestones in the same proportions.
    const agreed = posting.applications.find(a => a.applicant === worker)?.offer;
    if (agreed?.state === "Accepted" && agreed.amount && agreed.amount !== posting.budget) {
      update.$set.budget = agreed.amount;
      if (posting.milestones.length) {
        let left = agreed.amount;
        update.$set.milestones = posting.milestones.map((step, index, all) => {
          const share = index === all.length - 1 ? left : Math.round(agreed.amount * step.budget / posting.budget);
          left -= share;
          return { _id: step._id, title: step.title, budget: share, tasks: step.tasks || [], ...(step.dueDays && { dueDays: step.dueDays }) };
        });
      }
    }
    message = "Freelancer selected. Fund the milestone with test credits to begin.";
  } else if (client && ["rejectProposal", "offerProposal"].includes(action)) {
    const worker = req.body.worker;
    if (!validId(worker)) return res.sendStatus(400);
    Object.assign(filter, { owner: id, state: "Open", applications: { $elemMatch: { applicant: worker, status: { $ne: "Rejected" } } } });
    page = "applicants";
    if (action === "rejectProposal") {
      if (!rejectReasons.includes(req.body.reason)) return res.status(400).send("Choose a reason for rejecting this proposal.");
      const text = clean(req.body.message, 300);
      if (text && /[^\p{L}\p{M}0-9\s.!@^~,'’&/]/u.test(text)) return res.status(400).send("Message: use letters, numbers, spaces and . ! @ ^ ~ , ' & / only.");
      update = { $set: { "applications.$.status": "Rejected", "applications.$.reason": req.body.reason, "applications.$.message": text || "",
        "applications.$.decidedAt": new Date() } };
      message = "Proposal rejected. The freelancer has been told.";
    } else {
      const posting = await Job.findOne(filter).select("milestones").lean();
      if (!posting) return res.status(409).send("This proposal is no longer open.");
      const steps = Math.max(1, posting.milestones?.length || 0);
      const floor = Math.max(1, config.minBudget, (config.minimumDeposit || 0) * steps);
      const amount = Number(req.body.amount);
      if (!Number.isInteger(amount) || amount < floor || amount > config.maxBudget)
        return res.status(400).send(`Offer a whole amount from ${floor.toLocaleString("en-PH")} to ${config.maxBudget.toLocaleString("en-PH")}.`);
      if (!require("./offerings").deliveries.includes(req.body.timeline)) return res.status(400).send("Choose a delivery time.");
      const problem = descriptionProblem(typeof req.body.note === "string" ? req.body.note.trim() : "", { min: 10, max: 600 });
      if (problem) return res.status(400).send("Message: " + problem);
      update = { $set: { "applications.$.offer": { amount, timeline: req.body.timeline, note: req.body.note.trim(), at: new Date(), state: "Pending" } } };
      message = "Offer sent. You can hire once the freelancer accepts it.";
    }
  } else if (freelancer && action === "answerOffer" && ["accept", "decline"].includes(req.body.decision)) {
    Object.assign(filter, { state: "Open", applications: { $elemMatch: { applicant: id, status: { $ne: "Rejected" }, "offer.state": "Pending" } } });
    const accept = req.body.decision === "accept";
    const posting = accept ? await Job.findOne(filter).select("applications").lean() : null;
    const offer = posting?.applications.find(a => a.applicant === id)?.offer;
    update = { $set: { "applications.$.offer.state": accept ? "Accepted" : "Declined", "applications.$.offer.answeredAt": new Date(),
      ...(accept && offer && { "applications.$.bid": offer.amount, "applications.$.timeline": offer.timeline }) } };
    page = "applications";
    message = accept ? "Offer accepted. If the client hires you, escrow uses the agreed amount." : "Offer declined. Your original proposal still stands.";
  } else if ((client || freelancer) && action === "rate" && /^[1-5]$/.test(req.body.rating) && typeof req.body.rating === "string") {
    const field = client ? "rating" : "clientRating";
    // A multi-milestone project is rated once, on the project, after all its milestones finish or it
    // was dropped; its milestones aren't rated on their own (see drop.js).
    // An ended booking (expired, declined or withdrawn) has no worker yet, only the invited freelancer.
    const { ended } = require("./drop");
    const side = client ? { owner: id } : { $or: [{ worker: id }, { worker: null, invited: id, bookingType: { $exists: true }, state: { $in: ended } }] };
    const target = await Job.findOne({ _id: job, ...side, [field]: null }).select("state parent bookingType invited worker").lean();
    if (!await require("./drop").rateable(Job, target)) return res.status(409).send("You can rate this project once it is completed or dropped.");
    // Check the sender's slot in the same write so simultaneous submissions cannot overwrite it.
    Object.assign(filter, { ...side, state: target.state, parent: null, [field]: null });
    update = { $set: { [field]: +req.body.rating } };
    // Recording the freelancer lets the rating count on their profile, like any other rated work.
    if (!target.worker && target.invited) update.$set.worker = target.invited;
    const review = client ? clean(req.body.review, 300) : "";
    if (review) update.$set.review = review;
    message = "Rating submitted and locked. Your work is complete.";
    const tab = ended.includes(target.state) ? (client ? "closed" : "cancelled") : "completed";
    page = workspaceOn() ? (client ? "postings" : "projects") + "?status=" + tab + "#rating-" + job : "contracts?stage=finished#rating-" + job;
    if (req.body.from === "dashboard") page = "";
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
  // TESTING ONLY, NOT FINAL: the client's decisions teach the AI match which freelancer skills
  // fit which project skills (skill-learning.js): counter-offer +3, hire +5, skill-based reject −2.
  if (action === "select") { await learning.recordHire(config, result, result.worker); await learning.vote(config, result, result.worker, "hire"); }
  if (action === "offerProposal") await learning.vote(config, result, req.body.worker, "offer");
  if (action === "rejectProposal") await learning.vote(config, result, req.body.worker, "reject", req.body.reason);
  if (action === "apply") await attachments.claim(id, files, result._id);
  if (action === "rejectProposal") await req.notify(req.body.worker, "jobAlerts", "Your proposal for " + result.title + " wasn't selected");
  if (action === "offerProposal") await req.notify(req.body.worker, "jobAlerts", "New offer for " + result.title + ": " + Number(req.body.amount).toLocaleString("en-PH"));
  if (action === "answerOffer") await req.notify(result.owner, "jobAlerts", (req.body.decision === "accept" ? "Offer accepted for " : "Offer declined for ") + result.title);
  if (action === "apply") await req.notify(result.owner, "jobAlerts", "New proposal for " + result.title);
  return done(page, message);
}

const rejectReasons = ["Budget doesn't fit", "Timeline doesn't fit", "Skills don't match the project", "Chose another freelancer", "Project changed or paused", "Other"];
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
    else if (workspaceOn()) member.public = await require("./client-pages").publicData(Job, member, user, config);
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
    // Review Proposals lists every open project (also those still waiting for their first proposal) in its left filter.
    applicants: { owner: id, state: "Open" },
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
  const meaningSearch = section === "board" && !client;
  const search = section === "board" && !meaningSearch || section === "contracts" && !escrowOnly ? work.searchFilter(filter, query.q, ["title","skills"])
    : meaningSearch && typeof query.q === "string" ? query.q.trim().slice(0, 60) : "";
  const board = section === "board" && !client ? await boardFilters(filter, user, query, config) : null;
  // Find Client Projects searches by words and by meaning (semantic-match.js): projects naming the
  // search come first, then ones whose title and description relate to it, marked as related.
  let ordered = null;
  if (meaningSearch && search) {
    const found = await searchByMeaning(filter, search);
    ordered = found.ids;
    if (board) board.related = found.related;
  }
  // Find Client Projects lists the highest AI Match first (projects without a score last, newest first).
  // With a search, word matches still come before related ones, each group highest AI Match first.
  if (board) {
    const ai = id => board.scores.get(id) || 0;
    if (ordered) {
      const at = new Map(ordered.map((id, i) => [id, i]));
      ordered = [...ordered].sort((a, b) => Number(board.related?.has(a)) - Number(board.related?.has(b)) || ai(b) - ai(a) || at.get(a) - at.get(b));
    } else {
      const all = await Job.find(filter).select("_id").sort({ createdAt: -1, _id: -1 }).limit(500).lean();
      ordered = all.map(row => String(row._id)).map((id, i) => [id, i]).sort((a, b) => ai(b[0]) - ai(a[0]) || a[1] - b[1]).map(([id]) => id);
    }
  }
  const page = typeof query.page === "string" && /^[1-9]\d{0,4}$/.test(query.page) ? Number(query.page) : 1;
  const sort = ["rate", "finished"].includes(stage) ? { updatedAt: -1, _id: -1 } : { createdAt: -1, _id: -1 };
  // The Escrow page (freelancer and client) groups every active milestone into projects and pages between projects itself,
  // so it takes all of them (newest activity first) instead of one page of ten.
  const grouped = escrowOnly;
  let rows;
  if (ordered) {
    const slice = ordered.slice((page - 1) * 10, page * 10 + 1);
    const found = new Map((await Job.find({ _id: { $in: slice } }).select("-chain.raw").lean()).map(row => [String(row._id), row]));
    rows = slice.map(id => found.get(id)).filter(Boolean);
  } else rows = grouped
    ? await Job.find(filter).select("-chain.raw").sort({ updatedAt: -1, _id: -1 }).limit(200).lean()
    : await Job.find(filter).select("-chain.raw").sort(sort).skip((page - 1) * 10).limit(11).lean();
  const more = !grouped && rows.length > 10;
  if (more) rows.pop();
  const ids = rows.flatMap(row => [row.owner, row.worker, ...(section === "applicants" ? row.applications.map(a => a.applicant) : [])]).filter(Boolean);
  const profiles = await privacy.profiles(Job, user, ids);
  const people = section === "project-reports" ?
    await mongoose.model("User").find({ _id: { $in: ids }, role: { $ne: "deleted" } }).select("name").lean() : [];
  const suggestions = section === "board" && config.recommendations ? await matches(user, config) : [];
  const files = section === "contracts" ? new Map((await require("./attachments").describe(rows.flatMap(r => [...(r.deliveryFiles || []), ...(r.dispute?.clientFiles || []), ...(r.dispute?.workerFiles || [])]))).map(f => [f.id, f])) : null;
  return { rows, suggestions, profiles, names: new Map(people.map(p => [String(p._id), p.name])), more, page, search, pending, stage, board, escrowOnly, files };
}

// A Find Projects search: the ids of matching open projects, best first. Projects whose title, skills,
// category or description contain the words come first (newest first), then projects related by meaning
// (closest first). `related` holds the ones found by meaning only.
async function searchByMeaning(filter, text) {
  const candidates = await Job.find(filter).select("title category brief skills").sort({ createdAt: -1, _id: -1 }).limit(500).lean();
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = job => [job.title, job.skills, job.category, job.brief].join(" ").toLowerCase();
  const hits = candidates.filter(job => words.every(word => hay(job).includes(word)));
  const semantic = require("./semantic-match");
  const meaning = await semantic.related(text, candidates.map(semantic.jobText));
  const hitIds = new Set(hits.map(job => String(job._id)));
  const near = meaning ? candidates.map((job, index) => ({ id: String(job._id), score: meaning.scores[index], keep: meaning.keep[index] }))
    .filter(row => row.keep && !hitIds.has(row.id)).sort((a, b) => b.score - a.score) : [];
  return { ids: [...hitIds, ...near.map(row => row.id)], related: new Set(near.map(row => row.id)) };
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
  const { fromOfferings } = await matchSkills(user);
  return { category, match, ranges, saved, prefunded, milestoned, scores: scoreMap, local: new Set(scores.filter(s => s.local).map(s => s.id)), matched: scores.length,
    fits: new Map(scores.filter(s => s.fit).map(s => [s.id, s.fit])), parts: new Map(scores.filter(s => s.parts).map(s => [s.id, s.parts])), fromOfferings };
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
  // What the freelancer handed in: summary, work link and files, with when it was sent.
  const submission = job => {
    // Recorded by the Sepolia sync before the browser saved the details (escrow-sync.js).
    if (job.delivery === require("./escrow-sync").offchain) {
      const mine = !client && job.state === "Submitted";
      return `<div class="vg-submission is-missing"><b>${job.state === "Submitted" ? "Submitted work" : "Last submission"}</b>
        <div class="vg-submission-row"><small>${mine ? "Recorded on Sepolia. Add the work summary, link and files so the client can review it."
          : "Recorded on Sepolia. The freelancer still needs to add the work details."}</small>
        ${mine ? `<button type="button" class="vg-btn small" data-dialog="details-${job._id}">Add work details</button>` : ""}</div></div>
        ${mine ? deliverDialog(job, true) : ""}`;
    }
    const sent = job.deliveredAt || job.chain?.filter(tx => tx.action === "deliver").at(-1)?.at;
    const when = sent ? new Date(sent).toLocaleString(config.language, { timeZone: config.zone, dateStyle: "medium", timeStyle: "short" }) : "";
    const files = require("./attachments").links((job.deliveryFiles || []).map(id => market.files?.get(String(id))).filter(Boolean), esc, { from: client ? "Freelancer" : "You", about: job.title });
    const title = job.state === "Submitted" ? "Submitted work" : "Last submission";
    // What the client asked to change: its own button beside View, opening a popup.
    const changes = job.revision ? `<dialog class="vg-modal vg-card-form vg-deliver vg-changes-card" id="changes-${job._id}" aria-labelledby="changes-${job._id}-title">
      <div class="vg-form-head"><div><small>${client ? "You asked for changes" : "Changes the client asked for"}</small><h2 id="changes-${job._id}-title">${esc(job.title)}</h2></div>
        <button type="button" class="vg-x" data-dismiss aria-label="Close">×</button></div>
      <div class="vg-work"><section class="vg-hist-block is-gold"><p>${esc(job.revision)}</p></section></div>
      <div class="vg-form-actions"><button type="button" class="vg-btn" data-dismiss>Close</button></div>
    </dialog>` : "";
    return `<div class="vg-submission"><b>${title}</b>
      <div class="vg-submission-row"><small>${when ? "Sent " + when : "Sent earlier"}</small>
        <span class="vg-submission-buttons">${changes ? `<button type="button" class="vg-btn light small vg-changes-btn" data-dialog="changes-${job._id}">${client ? "Your requested changes" : "Requested changes"}</button>` : ""}
        <button type="button" class="vg-btn light small" data-dialog="work-${job._id}">View</button></span></div></div>
    ${changes}
    <dialog class="vg-modal vg-card-form vg-deliver vg-changes-card vg-work-card" id="work-${job._id}" aria-labelledby="work-${job._id}-title">
      <div class="vg-form-head"><div><small>${title}</small><h2 id="work-${job._id}-title">${esc(job.title)}</h2>${when ? `<p>Sent ${when}</p>` : ""}</div>
        <button type="button" class="vg-x" data-dismiss aria-label="Close">×</button></div>
      <div class="vg-work">
        <section class="vg-hist-block"><h3>Work summary</h3><p>${esc(job.delivery)}</p></section>
        ${job.deliveryLink ? `<section class="vg-hist-block"><h3>Work link</h3><a class="vg-work-link" href="${esc(job.deliveryLink)}" target="_blank" rel="noopener noreferrer nofollow" title="${esc(job.deliveryLink)}">
          <span aria-hidden="true">↗</span><span>${esc(job.deliveryLink.replace(/^https:\/\//, ""))}</span></a></section>` : ""}
        ${files ? `<section class="vg-hist-block"><h3>Files</h3>${files}</section>` : ""}
      </div>
      <div class="vg-form-actions"><button type="button" class="vg-btn" data-dismiss>Close</button></div>
    </dialog>`;
  };
  // The dispute on a milestone card: a compact box with View; the parties' evidence opens in a popup
  // form with files, and the party who opened the dispute can edit or withdraw it.
  function disputeBox(job) {
    const d = job.dispute || {};
    const mine = client ? "client" : "worker";
    const other = client ? "worker" : "client";
    const opener = d.openedBy === "client" ? (client ? "You" : "The client") : (client ? "The freelancer" : "You");
    const stamp = date => date ? new Date(date).toLocaleString(config.language, { timeZone: config.zone, dateStyle: "medium", timeStyle: "short" }) : "";
    const filesOf = list => (list || []).map(f => market.files?.get(String(f))).filter(Boolean);
    const links = (list, from) => require("./attachments").links(filesOf(list), esc, { from, about: job.title });
    const open = job.state === "Disputed";
    const ownsDispute = d.openedBy === (client ? "client" : "freelancer");
    const fields = hidden("csrf", csrf) + hidden("job", job._id) + hidden("block", job.chain?.length || 0) + hidden("version", d.version ?? 0);
    const evidence = (side, label, from) => d[side + "Evidence"] ? `<div class="vg-work-block"><b>${label}${d[side + "EvidenceAt"] ? `<small>Saved ${stamp(d[side + "EvidenceAt"])}</small>` : ""}</b>
        <p>${esc(d[side + "Evidence"])}</p>${links(d[side + "Files"], from)}</div>` : `<div class="vg-work-block"><b>${label}</b><p class="vg-hint">None yet.</p></div>`;
    const id = job._id;
    const view = `<dialog class="vg-modal vg-card-form vg-dispute-view" id="dispute-view-${id}" aria-labelledby="dispute-view-${id}-title">
      <div class="vg-form-head"><div><small>${job.state === "Resolved" ? "Settled dispute" : "Open dispute"}</small><h2 id="dispute-view-${id}-title">${esc(job.title)}</h2>
        <p>Opened by ${opener.toLowerCase() === "you" ? "you" : opener.replace("The ", "the ")}${d.openedAt ? " · " + stamp(d.openedAt) : ""}${d.editedAt ? " · edited " + stamp(d.editedAt) : ""}</p></div>
        <button type="button" class="vg-x" data-dismiss aria-label="Close">×</button></div>
      <div class="vg-work-block"><b>What went wrong</b><p>${esc(d.reason || "")}</p></div>
      ${evidence(mine, "Your evidence", "You")}
      ${evidence(other, client ? "Freelancer’s evidence" : "Client’s evidence", client ? "Freelancer" : "Client")}
      ${d.recommendation ? `<div class="vg-work-block"><b>${job.state === "Resolved" ? "Authorized settlement" : "Moderator recommendation"}</b><p>${esc(d.recommendation)}</p></div>` : ""}
      <div class="vg-form-actions"><button type="button" class="vg-btn light" data-dismiss>Close</button></div></dialog>`;
    const hasEvidence = !!d[mine + "Evidence"];
    const evidenceForm = open ? `<dialog class="vg-modal vg-card-form vg-deliver" id="evidence-${id}" aria-labelledby="evidence-${id}-title">
      <div class="vg-form-head"><div><small>Dispute evidence</small><h2 id="evidence-${id}-title">${hasEvidence ? "Edit your evidence" : "Upload evidence"}</h2>
        <p>Shared with the other party and the moderators reviewing this dispute. Saving replaces your previous evidence and clears any recommendation.</p></div>
        <button type="button" class="vg-x" data-dismiss aria-label="Close">×</button></div>
      <form class="vg-form" method="post" action="/dashboard/jobs" data-attach-form>${fields}${hidden("action", "evidence")}${hidden("form", "dispute")}
        <label>Your side of the dispute<textarea name="note" rows="5" maxlength="1000" required data-listing-rules data-min="20" data-max="1000"
          placeholder="What happened, what was agreed, and what you're asking for.">${esc(d[mine + "Evidence"] || "")}</textarea></label>
        ${require("./attachments").picker(esc, "Evidence files (optional)", "screenshots, messages or documents", filesOf(d[mine + "Files"]))}
        <div class="vg-form-actions"><button type="button" class="vg-btn light" data-dismiss>Cancel</button><button class="vg-btn">Save evidence →</button></div>
      </form></dialog>` : "";
    const editForm = open && ownsDispute ? `<dialog class="vg-modal vg-card-form" id="dispute-edit-${id}" aria-labelledby="dispute-edit-${id}-title">
      <div class="vg-form-head"><div><small>Your dispute</small><h2 id="dispute-edit-${id}-title">Edit dispute</h2>
        <p>Update what went wrong. The other party is notified and any recommendation is cleared.</p></div>
        <button type="button" class="vg-x" data-dismiss aria-label="Close">×</button></div>
      <form class="vg-form" method="post" action="/dashboard/jobs">${fields}${hidden("action", "editDispute")}${hidden("form", "dispute")}
        <label>What went wrong<textarea name="note" rows="5" maxlength="1000" required data-listing-rules data-min="20" data-max="1000">${esc(d.reason || "")}</textarea></label>
        <div class="vg-form-actions"><button type="button" class="vg-btn light" data-dismiss>Cancel</button><button class="vg-btn">Save changes</button></div>
      </form></dialog>` : "";
    const post = (action, label, cls, confirm) => `<form method="post" action="/dashboard/jobs">${fields}${hidden("action", action)}
      <button class="vg-btn ${cls}" data-confirm="${esc(confirm)}">${label}</button></form>`;
    const buttons = open ? [
      ownsDispute ? post("withdrawDispute", "Withdraw dispute", "light danger", "Withdraw this dispute? The milestone goes back to where it was and the payment stays locked in escrow.") : "",
      ownsDispute ? `<button type="button" class="vg-btn light" data-dialog="dispute-edit-${id}">Edit dispute</button>` : "",
      hasEvidence ? post("removeEvidence", "Remove evidence", "light", "Remove your evidence and its files from this dispute?") : "",
      `<button type="button" class="vg-btn" data-dialog="evidence-${id}">${hasEvidence ? "Edit evidence" : "Upload evidence"} →</button>`].filter(Boolean) : [];
    return `<div class="vg-submission vg-dispute-box"><div class="vg-submission-row"><div><b>${job.state === "Resolved" ? "Dispute settled" : "Dispute opened"}</b>
        <small>${opener} · ${d.openedAt ? stamp(d.openedAt) : "earlier"}${hasEvidence ? " · your evidence saved" : open ? " · no evidence from you yet" : ""}</small></div>
        <button type="button" class="vg-btn light small" data-dialog="dispute-view-${id}">View</button></div></div>
      ${buttons.length ? `<div class="vg-ms-actions">${buttons.join("")}</div>` : ""}${view}${evidenceForm}${editForm}`;
  }

  // A short popup form for Request changes and Open a dispute.
  const actionDialog = (job, action, title, text, label, placeholder, submit, danger = false) => `<dialog class="vg-modal vg-card-form vg-deliver" id="${action}-${job._id}" aria-labelledby="${action}-${job._id}-title">
    <div class="vg-form-head"><div><small>${esc(title)}</small><h2 id="${action}-${job._id}-title">${esc(job.title)}</h2><p>${text}</p></div>
      <button type="button" class="vg-x" data-dismiss aria-label="Close">×</button></div>
    <form method="post" action="/dashboard/jobs" class="vg-form">
      ${hidden("csrf", csrf)}${hidden("job", job._id)}${hidden("block", job.chain?.length || 0)}${hidden("action", action)}${hidden("return", "/dashboard/contracts")}
      <label>${esc(label)}<textarea name="note" rows="5" required maxlength="1000" placeholder="${esc(placeholder)}"></textarea></label>
      <div class="vg-form-actions"><button type="button" class="vg-btn light" data-dismiss>Cancel</button><button type="submit" class="vg-btn${danger ? " danger" : ""}">${esc(submit)}</button></div>
    </form></dialog>`;
  // The submission popup for a milestone in progress.
  const deliverDialog = (job, details = false) => {
    const amount = new Intl.NumberFormat("en-PH", { style: "currency", currency: job.currency || config.currency || "PHP", maximumFractionDigits: 0 }).format(job.budget || 0);
    const key = (details ? "details-" : "deliver-") + job._id;
    return `<dialog class="vg-modal vg-card-form vg-deliver" id="${key}" aria-labelledby="${key}-title">
    <div class="vg-form-head"><div><small>${details ? "Add work details" : `${job.state === "Revision requested" ? "Upload revised work" : "Upload deliverable"} &amp; request payout`}</small><h2 id="${key}-title">${esc(job.title)}</h2>
      <p>${details ? "Your submission was recorded on Sepolia, but its summary, link and files didn't reach VeriGig. Add them so the client can review your work." : "The client reviews it, then approves to release the payment or asks for changes."}</p></div>
      <button type="button" class="vg-x" data-dismiss aria-label="Close">×</button></div>
    <div class="vg-deal">
      <div><small>Locked in escrow</small><b>${esc(amount)}</b></div>
      <div><small>Client review</small><b>${config.reviewDays} ${config.reviewDays === 1 ? "day" : "days"}</b></div>
      <div><small>Dispute window</small><b>${config.disputeDays} ${config.disputeDays === 1 ? "day" : "days"}</b></div>
    </div>
    ${job.brief ? `<p class="vg-deal-brief">${esc(job.brief)}</p>` : ""}
    ${job.revision ? `<div class="vg-offer-state gold"><b>Changes the client asked for</b><small>${esc(job.revision)}</small></div>` : ""}
    <form method="post" action="/dashboard/jobs" class="vg-form">
      ${hidden("csrf", csrf)}${hidden("job", job._id)}${hidden("block", job.chain?.length || 0)}${hidden("action", details ? "deliverDetails" : "deliver")}${hidden("form", "submission")}${hidden("return", "/dashboard/contracts")}
      <label>Work summary<textarea name="note" rows="5" required maxlength="1000" data-listing-rules data-min="20" data-max="1000"
        placeholder="What you delivered, how it meets the milestone, and anything the client should check."></textarea></label>
      <label>Work link (optional)<input type="url" name="link" maxlength="300" pattern="https://.+" placeholder="https://drive.google.com/… or a live preview link"></label>
      ${require("./attachments").picker(esc, "Deliverable files (optional)", "screenshots, exports or documents")}
      ${details ? "" : `<label class="vg-check"><input type="checkbox" name="confirm" required> This delivery meets the milestone's acceptance criteria.</label>`}
      <div class="vg-form-actions"><button type="button" class="vg-btn light" data-dismiss>Cancel</button><button type="submit" class="vg-btn">${details ? "Save work details" : "Request payout →"}</button></div>
    </form></dialog>`;
  };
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
    // One summary row; the transaction history and requested changes open in a popup.
    const facts = [`${job.chain?.length || 0} ${job.chain?.length === 1 ? "transaction" : "transactions"}`,
      job.revision ? (client ? "You asked for changes" : "Changes requested") : ""].filter(Boolean).join(" · ");
    let body = job.chain?.length ? `<div class="work-escrow vg-escrow-sum"><div><b>${escrow.lockedLine(job)}</b><small>${facts}</small></div>
      <button type="button" class="vg-btn light" data-dialog="history-${job._id}">View</button></div>
      <dialog class="vg-modal vg-card-form vg-deliver vg-history" id="history-${job._id}" aria-labelledby="history-${job._id}-title">
        <div class="vg-form-head"><div><small>Escrow history</small><h2 id="history-${job._id}-title">${esc(job.title)}</h2><p>${escrow.lockedLine(job)}</p></div>
          <button type="button" class="vg-x" data-dismiss aria-label="Close">×</button></div>
        <div class="vg-work">
          <section class="vg-hist-block"><h3>Transaction history <small>· ${job.chain.length}</small></h3>
            ${job.chain.at(-1)?.address ? `<p class="vg-hint">Contract <code title="${esc(job.chain.at(-1).address)}">${esc(job.chain.at(-1).address.slice(0, 10))}…${esc(job.chain.at(-1).address.slice(-6))}</code></p>` : ""}
            <ol class="vg-timeline">${escrow.timeline(job)}</ol></section>
        </div>
        <div class="vg-form-actions vg-hist-actions"><!--dispute--><button type="button" class="vg-btn" data-dismiss>Close</button></div>
      </dialog>` : `<div class="work-escrow"><p>No test deposit recorded.</p></div>`;
    // The submitted work stays on the card, below the locked amount, with its own View.
    if (job.delivery) body += submission(job);
    if (config.pauseEscrow) body += "<p>Escrow is paused. Disputes and evidence remain available.</p>";
    // Sepolia jobs: public/escrow-wallet.js finds this marker and sends the job's forms through MetaMask.
    const onchain = Boolean(job.network);
    if (onchain) body += `<i hidden data-chain-job="${job._id}"></i>`;
    if (onchain && job.state === "Awaiting deposit" && job.chain?.length <= 1) {
      // Two steps on the contract: Create records the terms (Created), Deposit locks the credits (Funded).
      if (config.pauseEscrow) return body;
      const created = job.chain?.[0]?.action === "create";
      if (!client) return body + `<p>${created ? "The escrow contract is created. Waiting for the client's deposit." : "Waiting for the client to create the escrow contract on Sepolia."}</p>`;
      return body + (created
        ? form(job, "fund", "Deposit " + job.budget.toLocaleString(config.language) + " vCRD test credits") +
          '<p class="vg-hint">MetaMask asks twice: once to allow the escrow to take the credits, then to deposit them.</p>'
        : form(job, "create", "Create escrow contract on Sepolia") +
          '<p class="vg-hint">Records this milestone\'s amount and freelancer on the Sepolia contract. Nothing is paid yet.</p>');
    }
    if (!job.chain?.length) {
      if (job.state === "Completed") return body + "<p>Completed before test escrow was enabled.</p>";
      if (config.pauseEscrow) return body;
      return body + (client ? form(job, "fund", "Deposit " + job.budget.toLocaleString(config.language) + " test credits",
        job.state === "Submitted" ? "<p>Funding this earlier job requires another submission.</p>" : "") :
        "<p>Waiting for the client to fund the milestone.</p>");
    }
    if (job.state === "Refunded") return body + `<p>${client ? "The freelancer refunded this milestone to you." : "You refunded this milestone to the client."}</p>`;
    // The freelancer can hand the deposit back at any time before it is settled, even during a dispute.
    const refundForm = () => onchain && !client && !config.pauseEscrow && ["In progress", "Submitted", "Revision requested", "Disputed"].includes(job.state)
      ? `<form method="post" action="/dashboard/jobs">${hidden("csrf", csrf)}${hidden("job", job._id)}${hidden("block", job.chain.length)}${hidden("action", "refundByFreelancer")}
        <button class="vg-btn light danger vg-ms-refund" data-confirm="Return the full ${esc(job.budget.toLocaleString(config.language))} vCRD deposit to the client? You won't be paid for this milestone, and this can't be undone.">↩ Refund the client</button></form>` : "";
    if (["Disputed", "Resolved"].includes(job.state)) return body + disputeBox(job) + (job.state === "Disputed" && refundForm() ? `<div class="vg-ms-actions">${refundForm()}</div>` : "");
    // One row of actions; the longer ones open a popup form.
    const buttons = [], dialogs = [];
    const amount = new Intl.NumberFormat("en-PH", { style: "currency", currency: job.currency || config.currency || "PHP", maximumFractionDigits: 0 }).format(job.budget || 0);
    if (!config.pauseEscrow && client && job.state === "Submitted") {
      buttons.push(`<button type="button" class="vg-btn light" data-dialog="revise-${job._id}">Request changes</button>`);
      buttons.push(`<form method="post" action="/dashboard/jobs">${hidden("csrf", csrf)}${hidden("job", job._id)}${hidden("block", job.chain?.length || 0)}${hidden("action", "accept")}
        <button class="vg-btn" data-confirm="Approve this milestone and release ${esc(amount)} to the freelancer? This can't be undone.">✓ Approve &amp; release ${esc(amount)}</button></form>`);
      dialogs.push(actionDialog(job, "revise", "Request changes", "Tell the freelancer what to change. The milestone goes back to them, and the payment stays locked.",
        "What should change", "List the changes needed so the delivery meets the milestone.", "Send to freelancer"));
    }
    if (!config.pauseEscrow && !client && ["In progress", "Revision requested"].includes(job.state)) {
      buttons.push(`<button type="button" class="vg-btn" data-dialog="deliver-${job._id}">${job.state === "Revision requested" ? "Upload Revised Work &amp; Request Payout" : "Upload Deliverable &amp; Request Payout"} →</button>`);
      dialogs.push(deliverDialog(job));
    }
    // Sepolia: once the review window passes without an answer, the contract lets the freelancer collect.
    if (onchain && !config.pauseEscrow && !client && job.state === "Submitted" && job.reviewDue && job.reviewDue <= new Date())
      buttons.push(`<form method="post" action="/dashboard/jobs">${hidden("csrf", csrf)}${hidden("job", job._id)}${hidden("block", job.chain.length)}${hidden("action", "claimAfterReview")}
        <button class="vg-btn" data-confirm="The client didn't respond within the review window. Collect ${esc(amount)} from escrow now?">Claim payment</button></form>`);
    // Refund sits on the left with Open a dispute; the main action stays on the right.
    const refund = refundForm();
    if (refund) buttons.unshift(refund);
    if (job.state !== "Completed") {
      // Open a dispute lives in the View (escrow history) popup, not the action row.
      body = body.replace("<!--dispute-->", `<button type="button" class="vg-btn light danger" data-dialog="dispute-${job._id}" data-dispute>Open a dispute</button>`);
      dialogs.push(actionDialog(job, "dispute", "Open a dispute", `This freezes the ${esc(amount)} in escrow until a moderator settles it. Try messaging the other party first.`,
        "What went wrong", "Explain the issue for the other party and moderators.", "Freeze payment and open dispute", true));
    }
    if (buttons.length) body += `<div class="vg-ms-actions">${buttons.join("")}</div>`;
    body += dialogs.join("");
    return body;
  }
  if (section === "contracts") {
    let { filters, pagination } = work.toolbar(section, market, esc);
    if (market.escrowOnly) filters = "";
    const ratingStep = job => {
      // Milestones of a multi-milestone project are rated once, on the project (see drop.js).
      if (!["Completed", "Dropped"].includes(job.state) || job.parent) return "";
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

module.exports = { rejectReasons, submit, load, render, matches, scoreList, matchSkills, budgets, activeStates };
