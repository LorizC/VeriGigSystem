// TESTING ONLY, NOT FINAL: VeriGig learns from its own saved projects, offerings and hires.
//
// Every saved project post and skill offering pairs a title and description with skill tags a
// person chose: the same kind of example the trained models were built from. Each save updates
// counts in MongoDB right away:
//   - examples per skill and per pair of skills, which skill-match.js blends into the trained
//     skill weights and related skills (skill-learned.js holds a copy in memory);
//   - which words appear with which skills, a small naive Bayes model blended into the trained
//     skill tagger's suggestions (suggest() below).
// The trained files never change. The learned part starts with almost no influence and gains more
// as examples build up, so a handful of posts can't outweigh the 55,000 training listings.
//
// Safeguards: only accounts that aren't suspended; a text posted twice counts once; each account
// counts for at most PER_ACCOUNT examples; deleting a post or an account removes what it taught.
// Only words and tags are stored, never names or contact details. Admins can turn learning off
// (Settings > Recommendations) or reset it.
//
// It also measures, without learning from it: how many AI suggestions people added and kept, and
// for each hire, where the hired freelancer ranked among the applicants by AI match.
const crypto = require("node:crypto");
const mongoose = require("mongoose");
const learned = require("./skill-learned");
const tagger = require("./skill-tagger");

const PER_ACCOUNT = 50;   // Most examples one account can teach.
const MIN_WORDS = 3;      // Shorter texts teach nothing.
const MAX_WORDS = 200;    // Distinct words kept per example.
const MAX_SKILLS = 15;
const MIN_SKILL = 3;      // Learned examples a skill needs before the learned suggester uses it.
const SUGGEST_TRUST = 500; // Learned suggestions get docs / (docs + 500) of the say, at most half.

const model = (name, schema) => mongoose.models[name] || mongoose.model(name, new mongoose.Schema(schema, { versionKey: false }));
// One per saved project or offering: what it taught, so an edit or delete can take it back.
const Example = model("SkillExample", {
  _id: String, source: String, ref: String, owner: { type: String, index: true }, hash: { type: String, index: true },
  skills: [String], words: [String], active: Boolean, at: Date,
});
// Counters: "docs", "s:<skill>", "p:<a>|<b>", and the suggestion feedback "fb:*".
const Count = model("SkillCount", { _id: String, n: Number });
// Per word: examples containing it (n) and, per skill, examples tagged with that skill (s).
const Word = model("SkillWord", { _id: String, n: Number, s: { type: Map, of: Number } });
// One per hire: for project hires, the hired freelancer's AI match and rank among the applicants;
// for bookings, just the booking. Work outcomes are read from the job when the stats are shown.
const Hire = model("SkillHire", { _id: String, kind: String, worker: String, score: Number, rank: Number, applicants: Number, at: Date });
// One per (project, applicant) a client decided on: the decision's weight and the skill pairs it
// voted for, so a later decision replaces it.
const Vote = model("SkillVote", { _id: String, client: { type: String, index: true }, level: String, weight: Number, pairs: [String], at: Date });
// Counter-offer = interested (VeriGig has no separate shortlist), hire = chosen, and a rejection
// counts against only when the client's reason is the skills.
const VOTES = { offer: 3, hire: 5, reject: -2 };
const SKILL_REJECTION = "Skills don't match the project";
const PER_CLIENT_VOTES = 200, MAX_TAGS = 20, MAX_NEED = 10;

const stopWords = new Set(require("./skill-tagger.json").stopWords);
const TOKEN = /[\p{L}\p{N}_]{2,30}/gu;
const wordsOf = text => [...new Set((String(text).toLowerCase().match(TOKEN) || []).filter(w => !stopWords.has(w) && !/^\d+$/.test(w)))].slice(0, MAX_WORDS);
const skillsOf = list => [...new Set((Array.isArray(list) ? list : String(list || "").split(","))
  .map(s => String(s).trim().toLowerCase()).filter(s => s && s.length <= 40))].slice(0, MAX_SKILLS);
// Mongo treats "." in a field path as nesting, so skill names like "node.js" are escaped in Word.s.
const field = skill => encodeURIComponent(skill).replace(/\./g, "%2E");

// Adds (sign 1) or removes (sign -1) one example's counts.
async function apply(example, sign) {
  const { skills, words } = example;
  const counts = [["docs", sign], ...skills.map(s => ["s:" + s, sign])];
  for (let i = 0; i < skills.length; i++)
    for (let j = i + 1; j < skills.length; j++) counts.push(["p:" + learned.pairKey(skills[i], skills[j]), sign]);
  await Count.bulkWrite(counts.map(([_id, n]) => ({ updateOne: { filter: { _id }, update: { $inc: { n } }, upsert: sign > 0 } })), { ordered: false });
  if (words.length) await Word.bulkWrite(words.map(w => ({ updateOne: { filter: { _id: w },
    update: { $inc: { n: sign, ...Object.fromEntries(skills.map(s => ["s." + field(s), sign])) } }, upsert: sign > 0 } })), { ordered: false });
  later();
}

// Learn from a saved project ("job") or skill offering ("offering"). Never throws: learning must
// not get in the way of saving.
async function learn(config, source, ref, { owner, title, text, skills }) {
  try {
    if (!config?.skillLearning) return;
    const id = source + ":" + ref;
    const prev = await Example.findById(id).lean();
    const example = { skills: skillsOf(skills), words: wordsOf(title + " " + text) };
    const hash = crypto.createHash("sha256").update(String(title).trim().toLowerCase() + "\n" + String(text).trim().toLowerCase()).digest("hex");
    const trusted = await mongoose.model("User").exists({ _id: owner, suspended: { $ne: true } });
    const [repeat, count] = await Promise.all([
      Example.exists({ hash, active: true, _id: { $ne: id } }),
      Example.countDocuments({ owner, active: true, _id: { $ne: id } }),
    ]);
    const active = !!trusted && !repeat && count < PER_ACCOUNT && example.skills.length > 0 && example.words.length >= MIN_WORDS;
    await Example.updateOne({ _id: id }, { $set: { source, ref: String(ref), owner, hash, ...example, active, at: new Date() } }, { upsert: true });
    if (prev?.active) await apply(prev, -1);
    if (active) await apply(example, 1);
  } catch (err) { console.error("Skill learning failed", err.name); }
}

async function forget(source, ref) {
  try {
    const gone = await Example.findOneAndDelete({ _id: source + ":" + ref }).lean();
    if (gone?.active) await apply(gone, -1);
  } catch (err) { console.error("Skill learning removal failed", err.name); }
}

// Account deleted or suspended: take back everything it taught.
async function forgetOwner(owner) {
  try {
    for (const gone of await Example.find({ owner: String(owner) }).lean()) {
      await Example.deleteOne({ _id: gone._id });
      if (gone.active) await apply(gone, -1);
    }
    for (const gone of await Vote.find({ client: String(owner) }).lean()) {
      await Vote.deleteOne({ _id: gone._id });
      await shift(gone.pairs, -gone.weight);
    }
  } catch (err) { console.error("Skill learning removal failed", err.name); }
}

// The form reports which AI suggestions it showed and which were clicked; the saved tags say which
// of those were kept. Measured only; nothing is learned from it.
async function feedback(config, body, finalSkills) {
  try {
    if (!config?.skillLearning) return;
    const shown = skillsOf(typeof body.aiShown === "string" ? body.aiShown.slice(0, 600) : "");
    if (!shown.length) return;
    const picked = skillsOf(typeof body.aiPicked === "string" ? body.aiPicked.slice(0, 600) : "").filter(s => shown.includes(s));
    const final = new Set(skillsOf(finalSkills));
    const kept = picked.filter(s => final.has(s));
    await Count.bulkWrite([["fb:forms", 1], ["fb:shown", shown.length], ["fb:picked", picked.length], ["fb:kept", kept.length]]
      .map(([_id, n]) => ({ updateOne: { filter: { _id }, update: { $inc: { n } }, upsert: true } })), { ordered: false });
  } catch (err) { console.error("Suggestion feedback failed", err.name); }
}

// A client hired a freelancer from a project's applicants: record the freelancer's AI match (the
// same score Find Projects uses: their live offering tags against the project's skills) and their
// rank among all applicants not rejected. Measured only.
async function recordHire(config, job, worker) {
  try {
    if (!config?.skillLearning) return;
    const { skillMatcher } = require("./skill-match");
    const need = skillsOf(job.skills);
    const applicants = [...new Set((job.applications || []).filter(a => a.status !== "Rejected" || a.applicant === worker).map(a => a.applicant))];
    if (!need.length || !applicants.includes(worker)) return;
    const tags = await offeringTags(applicants);
    const score = a => Math.round(100 * skillMatcher(tags.get(a), [need], { related: true })(need));
    const mine = score(worker);
    const rank = 1 + applicants.filter(a => a !== worker && score(a) > mine).length;
    await Hire.updateOne({ _id: String(job._id) }, { $set: { kind: "project", worker, score: mine, rank, applicants: applicants.length, at: new Date() } }, { upsert: true });
  } catch (err) { console.error("Hire measurement failed", err.name); }
}

// Each freelancer's skills as Find Projects matches them: the tags of their live offerings.
async function offeringTags(owners) {
  const rows = await require("./offerings").Offering.find({ owner: { $in: owners }, state: "Live", skills: { $nin: [null, ""] } })
    .select("owner skills").lean();
  const tags = new Map(owners.map(o => [o, new Set()]));
  for (const row of rows) for (const s of skillsOf(row.skills)) tags.get(row.owner)?.add(s);
  return new Map([...tags].map(([o, set]) => [o, [...set].slice(0, MAX_TAGS)]));
}

// A client's decision on an applicant ("offer", "hire" or "reject") votes for or against every
// pair of (freelancer skill, project skill) that differ: exact matches already get full credit.
// Each (project, applicant) counts once, at its latest decision; a hire is final.
async function vote(config, job, worker, level, reason) {
  try {
    if (!config?.skillLearning || !Object.hasOwn(VOTES, level) || (level === "reject" && reason !== SKILL_REJECTION)) return;
    const id = String(job._id) + ":" + worker, client = String(job.owner);
    const prev = await Vote.findById(id).lean();
    if (prev?.level === "hire" || prev?.level === level) return;
    if (!await mongoose.model("User").exists({ _id: client, suspended: { $ne: true } })) return;
    if (!prev && await Vote.countDocuments({ client }) >= PER_CLIENT_VOTES) return;
    const need = skillsOf(job.skills).slice(0, MAX_NEED), have = (await offeringTags([worker])).get(worker);
    const pairs = [...new Set(have.flatMap(a => need.filter(b => b !== a).map(b => learned.pairKey(a, b))))];
    await Vote.updateOne({ _id: id }, { $set: { client, level, weight: VOTES[level], pairs, at: new Date() } }, { upsert: true });
    await shift(prev?.pairs || [], -(prev?.weight || 0));
    await shift(pairs, VOTES[level]);
  } catch (err) { console.error("Skill vote failed", err.name); }
}
async function shift(pairs, weight) {
  if (!pairs.length || !weight) return;
  await Count.bulkWrite(pairs.map(p => ({ updateOne: { filter: { _id: "v:" + p }, update: { $inc: { n: weight } }, upsert: true } })), { ordered: false });
  later();
}

// An accepted booking: the client's request text teaches the booked offering's tags, like a post,
// and the booking is recorded for the work-outcome measurements.
async function booked(config, job) {
  try {
    if (!config?.skillLearning || !job.offering) return;
    const offering = await require("./offerings").Offering.findById(job.offering).select("skills").lean();
    if (offering?.skills) await learn(config, "booking", job._id, { owner: String(job.owner), title: job.title, text: job.brief || "", skills: offering.skills });
    await Hire.updateOne({ _id: String(job._id) }, { $set: { kind: "booking", worker: String(job.worker || job.invited), at: new Date() } }, { upsert: true });
  } catch (err) { console.error("Booking learning failed", err.name); }
}

// ---- In-memory snapshot for skill-match.js --------------------------------------------------
let loading = null, timer = null;
async function refresh() {
  const rows = await Count.find({ _id: /^(docs$|s:|p:|v:)/ }).lean();
  const next = { docs: 0, skills: new Map(), pairs: new Map(), votes: new Map() };
  for (const { _id, n } of rows) {
    if (_id.startsWith("v:")) { if (n) next.votes.set(_id.slice(2), n); continue; }
    if (!(n > 0)) continue;
    if (_id === "docs") next.docs = n;
    else if (_id.startsWith("s:")) next.skills.set(_id.slice(2), n);
    else next.pairs.set(_id.slice(2), n);
  }
  learned.set(next);
}
const reload = () => (loading ||= refresh().catch(err => console.error("Skill learning load failed", err.name)).finally(() => { loading = null; }));
// Picks up a save a few seconds later, so a burst of saves reloads once.
function later() { clearTimeout(timer); timer = setTimeout(reload, 3000); timer.unref?.(); }
function schedule() { reload(); setInterval(reload, 5 * 60000).unref(); }

// ---- Skill suggestions: the trained tagger blended with what VeriGig has learned -------------
// Learned suggester: naive Bayes per skill over the words present in the text (Bernoulli). Word
// rates are smoothed toward how common the word is across the 55,000 training listings (recovered
// from the trained tagger's IDF), so a word VeriGig has seen only a few times isn't overrated.
// Each word's evidence is capped so one word can't decide alone.
const trained = require("./skill-tagger.json");
const BG_DOCS = trained.listings || 1, PRIOR = 2, OTHER_PRIOR = 50;
const background = word => Object.hasOwn(trained.idf, word)
  ? Math.min(1, Math.max(0, (1 + BG_DOCS) / Math.exp(trained.idf[word] - 1) - 1) / BG_DOCS) : 1 / BG_DOCS;
async function suggest(text, { allowed = [], exclude = [] } = {}) {
  if (typeof text !== "string" || text.trim().length < 15) return [];
  const base = tagger.scores(text), { threshold, topK } = trained;
  const probability = new Map(tagger.skills.map((skill, i) => [skill, base[i]]));
  const { docs, skills } = learned.state;
  if (docs) {
    const words = wordsOf(text);
    const rows = words.length ? await Word.find({ _id: { $in: words } }).lean().catch(() => []) : [];
    const trust = Math.min(0.5, docs / (docs + SUGGEST_TRUST));
    for (const [skill, df] of skills) {
      if (df < MIN_SKILL) continue;
      // The other-skills side carries OTHER_PRIOR pseudo-listings, so a skill on most of a few
      // learned posts isn't suggested by its frequency alone.
      let z = Math.log((df + 1) / (docs - df + OTHER_PRIOR)), evidence = false;
      for (const row of rows) {
        const both = (row.s?.[field(skill)] ?? 0), other = (row.n || 0) - both, q = background(row._id);
        if (both > 0) evidence = true;
        z += Math.max(-3, Math.min(3, Math.log((both + PRIOR * q) / (df + PRIOR)) - Math.log((other + OTHER_PRIOR * q) / (docs - df + OTHER_PRIOR))));
      }
      if (!evidence) continue; // No word of this text was ever tagged with the skill.
      const p = 1 / (1 + Math.exp(-Math.max(-10, Math.min(10, z))));
      // A skill the trained tagger knows: a weighted average. One it doesn't: the learned score,
      // discounted until the skill has been seen often enough.
      probability.set(skill, probability.has(skill) ? (1 - trust) * probability.get(skill) + trust * p : p * df / (df + 10));
    }
  }
  const only = new Set(allowed), skip = new Set(exclude);
  return [...probability].map(([skill, score]) => ({ skill, score }))
    .filter(s => s.score >= threshold && !skip.has(s.skill) && (!only.size || only.has(s.skill)))
    .sort((a, b) => b.score - a.score).slice(0, topK);
}

// ---- Admin: what has been learned, and the reset ---------------------------------------------
async function stats() {
  const [counts, sources, hires] = await Promise.all([
    Count.find({ _id: /^(docs$|fb:)/ }).lean(),
    Example.aggregate([{ $group: { _id: { source: "$source", active: "$active" }, n: { $sum: 1 } } }]),
    Hire.find().select("_id kind score rank").lean(),
  ]);
  const c = Object.fromEntries(counts.map(r => [r._id, r.n]));
  const by = (source, active) => sources.find(s => s._id.source === source && s._id.active === active)?.n || 0;
  const known = new Set(tagger.skills);
  const skills = [...learned.state.skills].filter(([, n]) => n > 0);
  const out = await outcomes(hires);
  return {
    examples: c.docs || 0, projects: by("job", true), offerings: by("offering", true),
    skipped: by("job", false) + by("offering", false),
    // Skills the trained suggester never learned (too rare in the training data, or new) that
    // VeriGig's own posts now teach it to suggest.
    skills: skills.length, newSkills: skills.filter(([s, n]) => n >= MIN_SKILL && !known.has(s)).map(([s]) => s),
    pairs: learned.state.pairs.size, trust: Math.round(100 * Math.min(0.5, (c.docs || 0) / ((c.docs || 0) + SUGGEST_TRUST))),
    forms: c["fb:forms"] || 0, shown: c["fb:shown"] || 0, picked: c["fb:picked"] || 0, kept: c["fb:kept"] || 0,
    hires: hires.length, top1: hires.filter(h => h.rank === 1).length, top5: hires.filter(h => h.rank <= 5).length,
    avgScore: (p => p.length ? Math.round(p.reduce((sum, h) => sum + (h.score || 0), 0) / p.length) : 0)(hires.filter(h => h.kind !== "booking")),
    projectHires: hires.filter(h => h.kind !== "booking").length, bookings: hires.filter(h => h.kind === "booking").length,
    votes: Object.fromEntries(await Promise.all(Object.keys(VOTES).map(async l => [l, await Vote.countDocuments({ level: l })]))),
    votePairs: learned.state.votes.size, ...out,
  };
}

// Work outcomes of recorded hires and bookings, read from the jobs (a project's milestones are
// child jobs with parent = the posting). Measurement only: none of this changes the AI.
const BANDS = [[0, 39, "under 40%"], [40, 69, "40–69%"], [70, 100, "70% or more"]];
async function outcomes(hires) {
  const Job = mongoose.model("Job");
  const ids = hires.map(h => h._id).filter(id => mongoose.isObjectIdOrHexString(id));
  const jobs = await Job.find({ $or: [{ _id: { $in: ids } }, { parent: { $in: ids } }] })
    .select("_id parent state rating dispute.openedAt chain.action revision").lean();
  const per = new Map(ids.map(id => [String(id), { done: 0, open: 0, ended: 0, revisions: 0, disputed: false, ratings: [] }]));
  for (const j of jobs) {
    const o = per.get(String(j.parent || j._id));
    if (!o) continue;
    const parentOnly = !j.parent && jobs.some(c => String(c.parent) === String(j._id));
    if (!parentOnly) {
      if (j.state === "Completed") o.done++;
      else if (["Dropped", "Refunded", "Cancelled", "Declined", "Withdrawn", "Expired", "Closed"].includes(j.state)) o.ended++;
      else o.open++;
    }
    o.revisions += (j.chain || []).filter(c => c.action === "revise").length || (j.revision ? 1 : 0);
    if (j.dispute?.openedAt) o.disputed = true;
    if (j.rating >= 1) o.ratings.push(j.rating);
  }
  const rows = hires.map(h => ({ ...per.get(String(h._id)) || {}, score: h.score, kind: h.kind }));
  const finished = rows.filter(r => r.done && !r.open);
  const ratings = rows.flatMap(r => r.ratings || []);
  const success = r => r.done > 0 && !r.disputed;
  return {
    completed: rows.filter(r => r.done > 0).length, finished: finished.length,
    inProgress: rows.filter(r => r.open > 0).length, ended: rows.filter(r => r.ended > 0 && !r.done).length,
    withRevisions: rows.filter(r => r.revisions > 0).length, revisions: rows.reduce((n, r) => n + (r.revisions || 0), 0),
    disputed: rows.filter(r => r.disputed).length,
    rated: ratings.length, avgRating: ratings.length ? Math.round(10 * ratings.reduce((a, b) => a + b, 0) / ratings.length) / 10 : 0,
    // Success = at least one milestone completed with no dispute, by the AI match the hired
    // freelancer had (project hires only; bookings have no match score).
    bands: BANDS.map(([lo, hi, label]) => {
      const inBand = rows.filter(r => r.kind !== "booking" && r.score >= lo && r.score <= hi && (r.done || r.ended || r.disputed));
      return { label, n: inBand.length, ok: inBand.filter(success).length };
    }),
  };
}

async function reset() {
  await Promise.all([Example.deleteMany({}), Vote.deleteMany({}), Count.deleteMany({ _id: /^(docs$|s:|p:|v:)/ }), Word.deleteMany({})]);
  await refresh();
}

const percent = (a, b) => b ? Math.round(100 * a / b) + "%" : "–";
async function panel(req, esc, token, password) {
  const s = await stats();
  const on = !!req.config.skillLearning;
  const pretty = require("./skill-catalog").pretty;
  return `<article class="panel"><h2>AI learning from VeriGig activity <small>Test · not final</small></h2>
    <p>${on ? "On." : "Off: nothing new is learned or measured."} Posted projects, skill offerings, accepted bookings and clients' hiring decisions teach the AI skill suggestions and AI match;
      the trained models stay unchanged underneath. Turn it on or off with “Learn from saved projects, offerings and hires” above.</p>
    <h3>Learned</h3>
    <p>${s.examples} examples (${s.projects} projects, ${s.offerings} offerings)${s.skipped ? ` · ${s.skipped} skipped as repeats, too short, untagged, or over the per-account limit of ${PER_ACCOUNT}` : ""}</p>
    <p>${s.skills} skills and ${s.pairs} skill pairs seen · learned suggestions have ${s.trust}% of the say (at most 50%)</p>
    <p>Skills the trained suggester didn't know, now learned from VeriGig (${MIN_SKILL}+ examples): ${s.newSkills.length ? s.newSkills.map(k => esc(pretty(k))).join(", ") : "none yet"}</p>
    <h3>AI skill suggestions</h3>
    <p>${s.shown} suggestions shown on ${s.forms} saved forms · ${s.picked} added (${percent(s.picked, s.shown)}) · ${s.kept} kept after saving (${percent(s.kept, s.shown)})</p>
    <h3>AI match at hiring</h3>
    <p>${s.projectHires} project hires · hired freelancer ranked 1st by AI match in ${percent(s.top1, s.projectHires)}, in the top 5 in ${percent(s.top5, s.projectHires)} · average match ${s.projectHires ? s.avgScore + "%" : "–"}</p>
    <h3>Clients' decisions (teach the AI match)</h3>
    <p>${s.votes.offer} counter-offers (+${VOTES.offer}) · ${s.votes.hire} hires (+${VOTES.hire}) · ${s.votes.reject} rejections for “${esc(SKILL_REJECTION)}” (${VOTES.reject}) ·
      ${s.votePairs} freelancer-skill → project-skill pairs adjusted · ${s.bookings} accepted bookings taught their offering's tags</p>
    <h3>Work outcomes <small>measurement only</small></h3>
    <p>${s.hires} hires and bookings tracked · ${s.completed} completed at least one milestone · ${s.inProgress} still in progress · ${s.ended} ended without a completed milestone</p>
    <p>${s.withRevisions} needed revisions (${s.revisions} in all) · ${s.disputed} had a dispute · ${s.rated} client ratings, average ${s.rated ? s.avgRating + " / 5" : "–"}</p>
    <table><thead><tr><th>Hired freelancer's AI match</th><th>Hires with an outcome</th><th>Successful (completed, no dispute)</th></tr></thead>
      <tbody>${s.bands.map(b => `<tr><td>${b.label}</td><td>${b.n}</td><td>${b.n ? b.ok + " (" + percent(b.ok, b.n) + ")" : "–"}</td></tr>`).join("")}</tbody></table>
    <h3>Reset what was learned</h3>
    <p>Deletes the learned examples, decision votes and counts; the trained models and all measurements stay.</p>
    <form class="grant" method="post" action="/dashboard/settings/skill-learning/reset">${token}${password}<button data-confirm="Reset everything the AI learned from VeriGig activity?">Reset learning</button></form>
  </article>`;
}

module.exports = { learn, forget, forgetOwner, feedback, recordHire, vote, booked, suggest, schedule, reload, refresh, stats, reset, panel,
  Example, Count, Word, Hire, Vote, PER_ACCOUNT, VOTES, SKILL_REJECTION };
