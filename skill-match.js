const weights = require("./skill-weights.json");
// TESTING ONLY, NOT FINAL: related skills learned by train_related_skills.py (experimental).
const relatedData = require("./skill-related.json");
// TESTING ONLY, NOT FINAL: counts learned from VeriGig's own saved projects and offerings.
const learned = require("./skill-learned");
const base = require("node:crypto").createHash("sha256")
  .update(JSON.stringify([weights, relatedData.related])).digest("hex");
// Changes when the trained files change or the learned counts do; Find Projects caches scores by it.
const version = () => base + ":" + learned.state.epoch;
// Give site-specific skills a typical weight until they've been seen often enough.
const sorted = Object.values(weights).sort((a, b) => a - b);
const fallback = sorted[Math.floor(sorted.length / 2)];
// skill-weights.json holds scikit-learn's smoothed IDF, ln((1 + N) / (1 + df)) + 1, over the
// training listings. Learned examples simply count as more listings: the same formula over both.
const N0 = relatedData.listings || 0;
const df0 = skill => Object.hasOwn(weights, skill) ? Math.max(0, (1 + N0) / Math.exp(weights[skill] - 1) - 1) : 0;
const MIN_NEW = 3; // A skill the training data doesn't know needs this many learned examples.
function weight(skill) {
  const { docs, skills } = learned.state;
  const seen = skills.get(skill) || 0;
  if (!Object.hasOwn(weights, skill)) return seen >= MIN_NEW ? Math.log((1 + N0 + docs) / (1 + seen)) + 1 : fallback;
  return docs ? Math.log((1 + N0 + docs) / (1 + df0(skill) + seen)) + 1 : weights[skill];
}
const square = skill => weight(skill) ** 2;
const norm = skills => Math.sqrt([...skills].reduce((sum, skill) => sum + square(skill), 0));
// How related two skills are, from 0 to relatedData.maxCredit (0.5). Each skill keeps only its
// strongest neighbours, so check both directions.
// Learned pairs: how often two skills are tagged together on VeriGig (cosine of their counts),
// trusted more as the pair is seen more often (c / (c + 10)), and never above maxCredit.
// Clients' decisions then nudge it: offers and hires of freelancers with skill a for projects
// needing skill b add credit, skill-based rejections take it away, by maxCredit * v / (|v| + 20).
const PAIR_MIN = 2, PAIR_TRUST = 10, VOTE_TRUST = 20;
function relation(a, b) {
  let credit = Math.max(relatedData.related[a]?.[b] || 0, relatedData.related[b]?.[a] || 0);
  const { skills, pairs, votes } = learned.state;
  const key = learned.pairKey(a, b);
  const together = pairs.get(key) || 0;
  if (together >= PAIR_MIN) {
    const similar = together / Math.sqrt((skills.get(a) || 1) * (skills.get(b) || 1));
    const trust = together / (together + PAIR_TRUST);
    credit = (1 - trust) * credit + trust * relatedData.maxCredit * Math.min(1, similar);
  }
  const v = votes.get(key) || 0;
  if (v) credit += relatedData.maxCredit * v / (Math.abs(v) + VOTE_TRUST);
  return Math.max(0, Math.min(relatedData.maxCredit, credit));
}

// Binary term frequencies: each skill can contribute only once per listing.
// With related: true (TESTING ONLY, NOT FINAL), a required skill the freelancer lacks still earns
// partial credit from their most related skill, so React partly matches a JavaScript job.
// An exact skill always counts for more than a related one.
function skillMatcher(profile, listings, { related = false } = {}) {
  const vocabulary = new Set([...Object.keys(weights), ...learned.state.skills.keys(), ...listings.flat()]);
  const query = new Set(profile.filter(skill => vocabulary.has(skill)));
  const length = norm(query);
  return skills => {
    const required = new Set(skills);
    if (!length || !required.size) return 0;
    let dot = 0;
    for (const skill of required) {
      if (query.has(skill)) { dot += square(skill); continue; }
      if (!related) continue;
      let best = 0;
      for (const own of query) best = Math.max(best, relation(own, skill) * weight(own) * weight(skill));
      dot += best;
    }
    return Math.min(1, dot / (length * norm(required)));
  };
}

// For explaining a score: which of the freelancer's skills partly covers each missing skill.
function relatedTo(profile, skills) {
  const own = new Set(profile);
  return [...new Set(skills)].filter(skill => !own.has(skill)).flatMap(skill => {
    const match = [...own].map(o => [o, relation(o, skill)]).sort((a, b) => b[1] - a[1])[0];
    return match?.[1] ? [{ skill, via: match[0] }] : [];
  });
}

// How much of what's needed a set of skills covers, from 0 to 1, each needed skill counted by its
// weight. Extra skills don't lower it. A missing skill earns partial credit from the most related
// skill on hand (at most relatedData.maxCredit of its weight).
function coverage(have, need) {
  const own = new Set(have), wanted = [...new Set(need)];
  const total = wanted.reduce((sum, skill) => sum + square(skill), 0);
  if (!own.size || !total) return 0;
  const got = wanted.reduce((sum, skill) => sum + square(skill) *
    (own.has(skill) ? 1 : Math.max(0, ...[...own].map(o => relation(o, skill)))), 0);
  return Math.min(1, got / total);
}

module.exports = { skillMatcher, relatedTo, coverage, version, relatedStatus: relatedData.status };
