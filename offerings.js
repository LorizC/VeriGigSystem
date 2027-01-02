const mongoose = require("mongoose");
const { list } = require("./system-settings");

// A skill offering is a freelancer's published service. Clients book it through the
// existing booking and escrow flow, so an offering never holds funds itself.
const Offering = mongoose.models.Offering || mongoose.model("Offering", new mongoose.Schema({
  owner: { type: String, index: true }, title: String, category: String, price: Number,
  delivery: String, milestones: Number, description: String, credential: String,
  skills: String,   // comma list of skill tags; Find Projects matches on these (marketplace.js scoreList)
  state: { type: String, enum: ["Live", "Paused"], default: "Live" }, views: { type: Number, default: 0 },
}, { timestamps: true }));

const deliveries = ["1–3 Days", "3–5 Days", "5–7 Days", "7–10 Days", "2–3 Weeks", "1 Month+"];
const plans = { 1: "1 Milestone (100%)", 2: "2 Milestones (50% / 50%)", 3: "3 Milestones (30% / 40% / 30%)" };
const limit = 10;
const validId = id => typeof id === "string" && /^[a-f0-9]{24}$/.test(id);
// Service description rules, shared with the browser (public/listing-rules.js).
const { descriptionProblem: rule, titleProblem } = require("./public/listing-rules");
const descriptionRules = { min: 10, max: 600 };
const descriptionProblem = value => rule(value, descriptionRules);
const text = (value, max) => typeof value === "string" && value.trim().length <= max ? value.trim() : null;

function own(owner, filter = {}) {
  return Offering.find({ owner, ...filter }).sort({ state: 1, createdAt: -1 }).lean();
}

// A freelancer's skill tags are the tags of their live skill offerings (profile skill tags are no
// longer used). Returns owner id → "Tag, Tag" with each tag once, in the order first used.
async function skillTags(owners) {
  const ids = [...new Set(owners.map(String))];
  const result = new Map(ids.map(id => [id, ""]));
  if (!ids.length) return result;
  const rows = await Offering.find({ owner: { $in: ids }, state: "Live", skills: { $nin: [null, ""] } })
    .select("owner skills").sort({ createdAt: -1 }).lean();
  const seen = new Map();
  for (const row of rows) {
    const tags = seen.get(row.owner) || seen.set(row.owner, new Map()).get(row.owner);
    for (const tag of list(row.skills || "")) if (!tags.has(tag.toLowerCase())) tags.set(tag.toLowerCase(), tag);
  }
  // Profile skill tags (Edit Profile, "used for AI recommendation") join the offering tags.
  const people = await mongoose.model("User").find({ _id: { $in: ids.filter(id => mongoose.isValidObjectId(id)) }, jobSkills: { $nin: [null, ""] } })
    .select("jobSkills").lean();
  for (const person of people) {
    const owner = String(person._id);
    const tags = seen.get(owner) || seen.set(owner, new Map()).get(owner);
    for (const tag of list(person.jobSkills || "")) if (!tags.has(tag.toLowerCase())) tags.set(tag.toLowerCase(), tag);
  }
  for (const [owner, tags] of seen) result.set(owner, [...tags.values()].join(", "));
  return result;
}

// Bookings record the offering they came from. A hire is a booking the freelancer accepted.
async function hires(Job, ids) {
  if (!ids.length) return new Map();
  const rows = await Job.aggregate([
    { $match: { offering: { $in: ids }, worker: { $type: "string" } } },
    { $group: { _id: "$offering", count: { $sum: 1 } } },
  ]);
  return new Map(rows.map(row => [row._id, row.count]));
}

async function submit(req, res) {
  const { user, config, body } = req;
  if (user.role !== "freelancer") return res.sendStatus(403);
  const done = (message, path = "/dashboard/skills") => {
    req.session.notice = message;
    return res.redirect(303, path);
  };
  const { action, id } = body;
  if (["pause", "resume", "delete"].includes(action)) {
    if (!validId(id)) return res.sendStatus(400);
    const filter = { _id: id, owner: user.id };
    const result = action === "delete" ? await Offering.deleteOne(filter)
      : await Offering.updateOne(filter, { $set: { state: action === "pause" ? "Paused" : "Live" } });
    if (!(result.deletedCount || result.matchedCount)) return res.sendStatus(404);
    if (action === "delete") await require("./skill-learning").forget("offering", id);
    return done(action === "delete" ? "Skill offering deleted. Existing bookings keep their agreed terms." :
      action === "pause" ? "Listing paused. Clients can no longer book it." : "Listing is live again.");
  }
  if (action !== "save") return res.sendStatus(400);
  const title = text(body.title, 90), description = text(body.description, 600);
  const price = Number(body.price);
  const categories = list(config.categories);
  const milestones = Number(body.milestones);
  const titleIssue = title === null ? "Keep the title to 90 characters or fewer." : titleProblem(title);
  if (titleIssue) return done("Skill title: " + titleIssue, "/dashboard/skills" + (validId(id) ? "?edit=" + id : "") + "#offering-form");
  const problem = description === null ? "Keep the description to 600 characters or fewer." : descriptionProblem(description);
  if (title && problem) return done(problem, "/dashboard/skills" + (validId(id) ? "?edit=" + id : "") + "#offering-form");
  if (!title || !description || !categories.includes(body.category) || !deliveries.includes(body.delivery) ||
      !Object.hasOwn(plans, milestones) || !Number.isInteger(price) ||
      price < Math.max(1, config.minBudget) || price > config.maxBudget)
    return done(`Check the offering details. Prices must be whole ${config.currency} amounts from ${Math.max(1, config.minBudget).toLocaleString("en-PH")} to ${config.maxBudget.toLocaleString("en-PH")}.`, "/dashboard/skills" + (validId(id) ? "?edit=" + id : "") + "#offering-form");
  // Skill tags: the same rules as a project's required skills (the admin's allowed list, when set).
  const skills = typeof body.skills === "string" && body.skills.length <= 250
    ? list(body.skills).filter((skill, i, all) => all.findIndex(other => other.toLowerCase() === skill.toLowerCase()) === i) : null;
  const allowed = list(config.skills || "").map(skill => skill.toLowerCase());
  if (!skills?.length || skills.length > 12 || (allowed.length && skills.some(skill => !allowed.includes(skill.toLowerCase()))))
    return done("Add 1 to 12 skill tags to the offering" + (allowed.length ? ", chosen from the allowed skills." : "."),
      "/dashboard/skills" + (validId(id) ? "?edit=" + id : "") + "#offering-form");
  // Only verified freelancers can publish, and each offering points to one of their verified credentials.
  const { Credential } = require("./credentials");
  if (!validId(body.credential) || !await Credential.exists({ _id: body.credential, owner: user.id, status: "Verified",
      $or: [{ expires: null }, { expires: { $gt: new Date() } }] }))
    return done("Attach one of your verified credentials before publishing.", "/dashboard/skills#offering-form");
  const fields = { title, description, price, milestones, category: body.category, delivery: body.delivery, credential: body.credential,
    skills: skills.join(", ") };
  // TESTING ONLY, NOT FINAL: the offering teaches the AI skill suggestions and match (skill-learning.js).
  const teach = async ref => {
    const learning = require("./skill-learning");
    await learning.learn(config, "offering", ref, { owner: user.id, title, text: description, skills });
    await learning.feedback(config, body, skills);
  };
  if (validId(id)) {
    const result = await Offering.updateOne({ _id: id, owner: user.id }, { $set: fields });
    if (!result.matchedCount) return res.sendStatus(404);
    await teach(id);
    return done("Skill offering updated. Bookings already made keep their agreed terms.");
  }
  if (await Offering.countDocuments({ owner: user.id }) >= limit)
    return done(`You can keep up to ${limit} skill offerings. Delete one to publish another.`);
  await teach((await Offering.create({ owner: user.id, ...fields }))._id);
  return done("Skill offering published. It is now live and searchable.");
}

module.exports = { Offering, deliveries, plans, limit, own, hires, skillTags, submit, validId, descriptionProblem, descriptionRules };
