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
// good/poor are a client's direct rating of an AI match; they never replace a stronger signal
// (an offer, hire or skill rejection) on the same project and freelancer.
const VOTES = { offer: 3, hire: 5, reject: -2, good: 1, poor: -1 };
const RATINGS = new Set(["good", "poor"]);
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
    if (!config?.skillLearning) return;
    const id = String(job._id) + ":" + worker, client = String(job.owner);
    if (level === "clear") {
      const old = await Vote.findOneAndDelete({ _id: id, level: { $in: [...RATINGS] } }).lean();
      if (old) await shift(old.pairs || [], -(old.weight || 0));
      return;
    }
    if (!Object.hasOwn(VOTES, level) || (level === "reject" && reason !== SKILL_REJECTION)) return;
    const prev = await Vote.findById(id).lean();
    if (prev && RATINGS.has(level) && !RATINGS.has(prev.level)) return;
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
  const matchRatings = await ratings();
  return {
    matchRatings,
    examples: c.docs || 0, projects: by("job", true), offerings: by("offering", true), bookingExamples: by("booking", true),
    skipped: by("job", false) + by("offering", false) + by("booking", false),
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

// AI match ratings from the AI Match tag's popup: clients' (User.matchFeedback, "<project>-<freelancer>")
// and freelancers' (User.gigFeedback, "<project>"). Measurement only here; a client's rating is also
// counted as a small vote by vote() above.
async function ratings() {
  const User = mongoose.model("User"), Job = mongoose.model("Job");
  const each = (field, side, id) => ({ $map: { input: { $objectToArray: { $ifNull: ["$" + field, {}] } }, as: "x",
    in: { side, job: id, v: "$$x.v" } } });
  const groups = await User.aggregate([
    { $match: { role: { $ne: "deleted" }, $or: [{ matchFeedback: { $type: "object" } }, { gigFeedback: { $type: "object" } }] } },
    { $project: { e: { $concatArrays: [each("matchFeedback", "client", { $substrCP: ["$$x.k", 0, 24] }), each("gigFeedback", "freelancer", "$$x.k")] } } },
    { $unwind: "$e" },
    { $match: { "e.job": /^[a-f0-9]{24}$/, "e.v": { $in: ["yes", "no"] } } },
    { $group: { _id: { job: "$e.job", side: "$e.side", v: "$e.v" }, n: { $sum: 1 } } },
  ]);
  const blank = () => ({ yes: 0, no: 0 });
  const sides = { client: blank(), freelancer: blank() }, jobs = new Map();
  for (const { _id: { job, side, v }, n } of groups) {
    sides[side][v] += n;
    const row = jobs.get(job) || jobs.set(job, { client: blank(), freelancer: blank(), n: 0 }).get(job);
    row[side][v] += n; row.n += n;
  }
  // Only projects that still exist are listed and counted; the totals keep every rating.
  const titles = new Map((await Job.find({ _id: { $in: [...jobs.keys()] } }).select("title").lean()).map(j => [String(j._id), j.title]));
  const live = [...jobs].filter(([id]) => titles.has(id)).sort((a, b) => b[1].n - a[1].n);
  return { ...sides, projects: live.length, top: live.slice(0, 8).map(([id, row]) => ({ title: titles.get(id), ...row })) };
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

// Everything the Performance page shows (/dashboard/ai-matching).
async function report() {
  const s = await stats();
  const { skills, pairs, votes } = learned.state;
  const top = (map, n, keep = () => true) => [...map].filter(([k, v]) => keep(k, v)).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, n);
  return { ...s, topSkills: top(skills, 10, (_, v) => v > 0), topPairs: top(pairs, 8, (_, v) => v >= 2), topVotes: top(votes, 10),
    tagger: (() => { const t = require("./skill-tagger.json"); return { listings: t.listings, skills: t.skills.length, threshold: t.threshold, heldOut: t.heldOut, source: t.source }; })(),
    related: (() => { const r = require("./skill-related.json"); return { method: r.method, listings: r.listings, maxCredit: r.maxCredit, heldOut: r.heldOut, skills: Object.keys(r.related).length }; })() };
}

// The page body. cards = the dashboard's KPI-card helper; reset needs the System Admin's password.
function render(r, { esc, cards, csrf, on, owner }) {
  const pretty = require("./skill-catalog").pretty;
  const skill = k => esc(pretty(k));
  const pair = k => k.split("|").map(skill).join(" ↔ ");
  const pct = v => v == null ? "–" : Math.round(100 * v) + "%";
  const table = (head, rows, empty) => rows.length
    ? `<table class="ai-table"><thead><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`
    : `<p>${empty}</p>`;
  const h = r.tagger.heldOut || {}, rel = r.related.heldOut || {};
  return `<div class="ai-perf"><p class="ai-note">All AI models and learning are <b>Test · not final</b>. ${on ? "Learning from VeriGig activity is on." : "Learning from VeriGig activity is <b>off</b>: nothing new is learned or measured."}
    ${owner ? 'Turn it on or off in <a href="/dashboard/settings?tab=recommendations">System settings → Recommendations</a>.' : ""}</p>
  ${cards([
    ["Skill suggestion accuracy (top 1)", pct(h["precision@1"]), "shield"],
    ["Related-skill recall@5", pct(rel[r.related.method]), "search"],
    ["Suggestions added by users", percent(r.picked, r.shown), "plus"],
    ["Hired freelancer in AI top 5", percent(r.top5, r.projectHires), "people"],
    ["Hires completed", percent(r.completed, r.hires), "wallet"],
    ["AI matches rated good", percent(r.matchRatings.client.yes + r.matchRatings.freelancer.yes, r.matchRatings.client.yes + r.matchRatings.client.no + r.matchRatings.freelancer.yes + r.matchRatings.freelancer.no), "check"],
  ])}
  <div class="analytics">
  <article class="panel"><h2>Trained models</h2><p>Trained once, offline, on public freelance job listings. They don't change while the site runs.</p>
    ${table(["Model", "Trained on", "Held-out result"], [
      ["AI skill suggestions<span>TF-IDF + logistic regression</span>", `${r.tagger.listings.toLocaleString("en-PH")} listings · ${r.tagger.skills} skills`,
        `Top suggestion correct ${pct(h["precision@1"])} · top 5 find ${pct(h["recall@5"])} of the right skills · F1 ${h["f1@threshold"] ?? "–"} at ${Math.round(100 * r.tagger.threshold)}% confidence`],
      [`Related skills<span>${esc(r.related.method)}</span>`, `${r.related.listings.toLocaleString("en-PH")} listings · ${r.related.skills} skills`,
        `Recall@5 ${pct(rel[r.related.method])} against ${pct(rel["popular baseline"])} for guessing popular skills · partial credit up to ${pct(r.related.maxCredit)}`],
    ], "")}
    <p class="ai-note">Data: ${esc(r.tagger.source || "")}</p></article>
  <article class="panel"><h2>Learned from VeriGig activity</h2><p>Posted projects, skill offerings and accepted bookings teach the AI; it blends in more as examples build up.</p>
    ${table(["Measure", "Value"], [
      ["Examples learned", `${r.examples} (${r.projects} projects, ${r.offerings} offerings${r.bookingExamples ? ", " + r.bookingExamples + " bookings" : ""})`],
      ["Skipped", `${r.skipped} repeats, too short, untagged or over ${PER_ACCOUNT} per account`],
      ["Skills seen · skill pairs seen", `${r.skills} · ${r.pairs}`],
      ["Say of learned suggestions", `${r.trust}% (at most 50%)`],
      ["New skills learned (" + MIN_SKILL + "+ examples)", r.newSkills.length ? r.newSkills.map(skill).join(", ") : "none yet"],
    ], "")}</article>
  </div>
  <div class="analytics">
  <article class="panel"><h2>AI skill suggestions in use</h2>
    ${table(["Measure", "Value"], [
      ["Saved forms that showed suggestions", r.forms], ["Suggestions shown", r.shown],
      ["Added by a click", `${r.picked} (${percent(r.picked, r.shown)})`], ["Still there after saving", `${r.kept} (${percent(r.kept, r.shown)})`],
    ], "")}</article>
  <article class="panel"><h2>AI match at hiring</h2><p>The hired freelancer's AI match and rank among the project's applicants when the client hired.</p>
    ${table(["Measure", "Value"], [
      ["Project hires", r.projectHires], ["Hired freelancer ranked 1st", `${r.top1} (${percent(r.top1, r.projectHires)})`],
      ["Hired freelancer in the top 5", `${r.top5} (${percent(r.top5, r.projectHires)})`], ["Average AI match of hired freelancers", r.projectHires ? r.avgScore + "%" : "–"],
    ], "")}</article>
  </div>
  <div class="analytics">
  <article class="panel"><h2>Clients' decisions</h2><p>Each decision teaches the AI match which freelancer skills fit which project skills:
      counter-offer +${VOTES.offer}, hire +${VOTES.hire}, rejection for “${esc(SKILL_REJECTION)}” ${VOTES.reject}, match rated good +${VOTES.good} or poor ${VOTES.poor}.</p>
    ${table(["Decision", "Count"], [["Counter-offers", r.votes.offer], ["Hires", r.votes.hire], ["Skill-based rejections", r.votes.reject], ["Rated good matches", r.votes.good || 0], ["Rated poor matches", r.votes.poor || 0], ["Skill pairs adjusted", r.votePairs]], "")}
    <h3>Most adjusted skill pairs</h3>
    ${table(["Freelancer skill ↔ project skill", "Net votes"], r.topVotes.map(([k, v]) => [pair(k), (v > 0 ? "+" : "") + v]), "No decisions counted yet.")}</article>
  <article class="panel"><h2>Work outcomes <small>measurement only</small></h2><p>What happened after ${r.hires} tracked hires and bookings. None of this changes the AI.</p>
    ${table(["Outcome", "Value"], [
      ["Completed at least one milestone", `${r.completed} (${percent(r.completed, r.hires)})`], ["Still in progress", r.inProgress],
      ["Ended without a completed milestone", r.ended], ["Needed revisions", `${r.withRevisions} (${r.revisions} in all)`],
      ["Had a dispute", `${r.disputed} (${percent(r.disputed, r.hires)})`], ["Client ratings", r.rated ? `${r.rated}, average ${r.avgRating} / 5` : "none yet"],
    ], "")}
    <h3>Success by AI match</h3>
    ${table(["Hired freelancer's AI match", "Hires with an outcome", "Completed, no dispute"], r.bands.map(b => [b.label, b.n, b.n ? `${b.ok} (${percent(b.ok, b.n)})` : "–"]), "")}</article>
  </div>
  <div class="analytics">
  <article class="panel"><h2>Match ratings</h2><p>Clients and freelancers rate an AI match from its AI Match tag: Good match or Not a good match.
      A client's rating also adjusts the related-skills model (good +${VOTES.good}, poor ${VOTES.poor}); a freelancer's is feedback only.</p>
    ${table(["Rated by", "Good match", "Not a good match", "Rated good"], [["Clients", r.matchRatings.client], ["Freelancers", r.matchRatings.freelancer]]
      .map(([who, s]) => [who, s.yes, s.no, percent(s.yes, s.yes + s.no)]), "")}
    <p class="ai-note">${r.matchRatings.projects} ${r.matchRatings.projects === 1 ? "project has" : "projects have"} at least one rating. Each account's latest rating counts once.</p></article>
  <article class="panel"><h2>Most rated projects</h2>
    ${table(["Project", "Clients (good · poor)", "Freelancers (good · poor)"], r.matchRatings.top.map(p =>
      [esc(p.title), `${p.client.yes} · ${p.client.no}`, `${p.freelancer.yes} · ${p.freelancer.no}`]), "No ratings yet.")}</article>
  </div>
  <div class="analytics">
  <article class="panel"><h2>Most learned skills</h2>${table(["Skill", "Examples"], r.topSkills.map(([k, v]) => [skill(k), v]), "Nothing learned yet.")}</article>
  <article class="panel"><h2>Skills most often tagged together</h2>${table(["Skill pair", "Examples"], r.topPairs.map(([k, v]) => [pair(k), v]), "No pair seen twice yet.")}</article>
  </div>
  ${owner ? `<article class="panel"><h2>Reset what was learned</h2>
    <p>Deletes the learned examples, decision votes and counts. The trained models and all measurements stay.</p>
    <form class="ai-reset" method="post" action="/dashboard/settings/skill-learning/reset"><input type="hidden" name="csrf" value="${esc(csrf)}">
      <label>Current password<input type="password" name="currentPassword" required autocomplete="current-password" maxlength="50"></label>
      <button data-confirm="Reset everything the AI learned from VeriGig activity?">Reset learning</button></form></article>` : ""}</div>`;
}

module.exports = { learn, forget, forgetOwner, feedback, recordHire, vote, booked, suggest, schedule, reload, refresh, stats, reset, report, render,
  Example, Count, Word, Hire, Vote, PER_ACCOUNT, VOTES, SKILL_REJECTION };
