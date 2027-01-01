// Live skill offerings for the public landing page. Anyone can call it, signed in or not, so it
// returns only what a freelancer already shows on the marketplace: offerings that are Live, from
// active freelancers whose profile audience is "market", with a still-verified linked credential.
// Names, cities and ratings follow the freelancer's privacy choices; no email, phone or photo
// leaves the server.
const mongoose = require("mongoose");
const { list } = require("./system-settings");
const { Offering } = require("./offerings");
const privacy = require("./market-privacy");
const bookings = require("./bookings");
const { coverage } = require("./skill-match");
const known = Object.keys(require("./skill-weights.json"));

// AI match: how much of what the visitor is looking for an offering's skills cover, weighted by the
// trained skill data the other matches use (related skills earn partial credit).
const tags = text => [...new Set(list(text || "").map(tag => tag.toLowerCase()))];
const pattern = skill => new RegExp(`(^|[^a-z0-9])${skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`, "i");
const patterns = new Map(known.map(skill => [skill, pattern(skill)]));
// Skills named in free text, such as a search ("react website") or an offering title.
const skillsIn = text => known.filter(skill => patterns.get(skill).test(text));
const score = (need, have) => Math.round(coverage(have, need) * 100);

const initials = name => String(name || "").split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join("") || "VG";
const days = { "1–3 Days": 3, "3–5 Days": 5, "5–7 Days": 7, "7–10 Days": 10, "2–3 Weeks": 21, "1 Month+": 30 };

const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// The landing page (no search) is cached for a minute; searches and category filters run in the
// database, so every live offering can be found, not just the most viewed ones.
let cache = { at: 0, body: null };
async function load(config, { q = "", category = "", projects = [] } = {}) {
  const plain = !q && !category && !projects.length;
  if (plain && cache.body && Date.now() - cache.at < 60_000) return cache.body;
  // What to match against: the search, or else the signed-in client's open projects.
  const wanted = q ? [...new Set([...skillsIn(q), ...q.toLowerCase().split(/\s+/).filter(term => known.includes(term))])].map(s => [s])
    : projects.map(p => tags(p.skills)).filter(need => need.length);
  const { Credential } = require("./credentials");
  const now = new Date();
  const filter = { state: "Live" };
  if (category) filter.category = category;
  // A search matches by words (title, description, category, skills or the freelancer's name) and by
  // meaning (semantic-match.js): offerings about the same kind of work count as related.
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
  const named = new Set();
  for (const term of terms) for (const u of await mongoose.model("User").find({ role: "freelancer", name: new RegExp(escape(term), "i") }).select("_id").limit(200).lean())
    named.add(String(u._id) + ":" + term);
  // The plain landing list also counts every listable offering per category, so it reads more rows.
  let rows = await Offering.find(filter).sort({ views: -1, updatedAt: -1 }).limit(plain || q ? 2000 : 240).lean();
  const searched = new Map();
  if (terms.length) {
    const hay = row => [row.title, row.description, row.category, row.skills].join(" ").toLowerCase();
    const semantic = require("./semantic-match");
    const meaning = await semantic.related(q, rows.map(semantic.offeringText));
    rows.forEach((row, index) => {
      const hit = terms.every(term => hay(row).includes(term) || named.has(row.owner + ":" + term));
      const related = !hit && !!meaning?.keep[index];
      if (hit || related) searched.set(row, { hit, related, meaning: meaning ? meaning.scores[index] : null });
    });
    rows = rows.filter(row => searched.has(row));
  }
  const owners = [...new Set(rows.map(r => r.owner))].filter(id => mongoose.isObjectIdOrHexString(id));
  const [people, docs, ratings] = await Promise.all([
    mongoose.model("User").find({ _id: { $in: owners }, role: "freelancer", suspended: { $ne: true } })
      .select("name username city privacy bookable").lean(),
    Credential.find({ _id: { $in: rows.map(r => r.credential).filter(id => mongoose.isObjectIdOrHexString(id)) },
      status: "Verified", $or: [{ expires: null }, { expires: { $gt: now } }] }).select("owner title badge").lean(),
    bookings.ratingRows(mongoose.model("Job"), owners, false),
  ]);
  const byId = new Map(people.map(p => [String(p._id), p]));
  const credentials = new Map(docs.map(d => [String(d._id), d]));
  const stars = new Map(ratings.map(r => [r._id, r]));
  const categories = list(config.categories);
  const offerings = [];
  const counts = {};
  for (const row of rows) {
    const person = byId.get(row.owner);
    const doc = credentials.get(row.credential);
    if (!person || !doc || doc.owner !== row.owner) continue;
    const prefs = privacy.preferences(person, "freelancer");
    if (prefs.audience !== "market") continue;
    const handle = prefs.username && person.username ? "@" + person.username : "";
    const name = prefs.name ? person.name : handle || "Verified freelancer";
    const rating = prefs.rating ? stars.get(row.owner) : null;
    const shown = categories.includes(row.category) ? row.category : "Other";
    counts[shown] = (counts[shown] || 0) + 1;
    // The offering's own skill tags (offerings.js), plus skills named in its text.
    const have = [...new Set([...tags(row.skills), ...skillsIn(row.title + " " + (row.description || ""))])];
    const found = searched.get(row);
    // A search's AI match: the skills it names against the offering's, or how close in meaning it is.
    const near = found?.meaning == null ? null : Math.round(100 * Math.max(0, Math.min(1, (found.meaning - 0.1) / 0.35)));
    const match = q ? Math.max(wanted.length ? score(wanted.flat(), have) : 0, near ?? 0) || (wanted.length ? 0 : null)
      : wanted.length ? Math.max(...wanted.map(need => score(need, have))) : null;
    offerings.push({
      id: String(row._id), owner: row.owner, name, initials: initials(prefs.name ? person.name : ""),
      city: prefs.city ? person.city || "" : "", title: row.title, description: row.description,
      price: row.price, delivery: row.delivery, days: days[row.delivery] || null, milestones: row.milestones,
      category: shown, skills: list(row.skills || ""),
      credential: doc.badge || doc.title || "Verified credential",
      rating: rating ? Math.round(rating.stars * 10) / 10 : null, reviews: rating?.count || 0,
      bookable: !!person.bookable, match, ...(found?.related && { related: true }), ...(found && { hit: found.hit }),
    });
  }
  // A search lists offerings naming its words first, then related ones; otherwise best AI match first,
  // and with nothing to match against, the best rated first.
  offerings.sort((a, b) => (q ? Number(!!b.hit) - Number(!!a.hit) : 0) || (b.match ?? -1) - (a.match ?? -1) || (b.rating ?? 0) - (a.rating ?? 0) || b.reviews - a.reviews);
  for (const o of offerings) delete o.hit;
  offerings.length = Math.min(offerings.length, 60);
  const body = { categories, currency: config.currency, offerings, counts, total: Object.values(counts).reduce((a, b) => a + b, 0),
    matchedOn: q ? "search" : wanted.length ? "projects" : null };
  if (plain) cache = { at: Date.now(), body };
  return body;
}

function install(app) {
  app.get("/api/public-offerings", async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.slice(0, 100) : "";
    const category = typeof req.query.category === "string" ? req.query.category.slice(0, 60) : "";
    // A signed-in client's offerings are matched to their own open projects, so this answer is private.
    const user = req.session?.userId && mongoose.isObjectIdOrHexString(req.session.userId)
      ? await mongoose.model("User").findById(req.session.userId).select("role suspended").lean() : null;
    const projects = user?.role === "client" && !user.suspended && !q
      ? await mongoose.model("Job").find({ owner: String(user._id), state: "Open" }).select("skills").limit(20).lean() : [];
    res.set("Cache-Control", "no-store").json(await load(req.config, { q, category, projects }));
  });
}
module.exports = { install, load };
