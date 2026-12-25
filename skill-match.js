const weights = require("./skill-weights.json");
// TESTING ONLY, NOT FINAL: related skills learned by train_related_skills.py (experimental).
const relatedData = require("./skill-related.json");
const version = require("node:crypto").createHash("sha256")
  .update(JSON.stringify([weights, relatedData.related])).digest("hex");
// Give site-specific skills a typical weight until the next model update.
const sorted = Object.values(weights).sort((a, b) => a - b);
const fallback = sorted[Math.floor(sorted.length / 2)];
const weight = skill => Object.hasOwn(weights, skill) ? weights[skill] : fallback;
const square = skill => weight(skill) ** 2;
const norm = skills => Math.sqrt([...skills].reduce((sum, skill) => sum + square(skill), 0));
// How related two skills are, from 0 to relatedData.maxCredit (0.5). Each skill keeps only its
// strongest neighbours, so check both directions.
const relation = (a, b) => Math.max(relatedData.related[a]?.[b] || 0, relatedData.related[b]?.[a] || 0);

// Binary term frequencies: each skill can contribute only once per listing.
// With related: true (TESTING ONLY, NOT FINAL), a required skill the freelancer lacks still earns
// partial credit from their most related skill, so React partly matches a JavaScript job.
// An exact skill always counts for more than a related one.
function skillMatcher(profile, listings, { related = false } = {}) {
  const vocabulary = new Set([...Object.keys(weights), ...listings.flat()]);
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
