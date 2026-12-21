const weights = require("./skill-weights.json");
const version = require("node:crypto").createHash("sha256").update(JSON.stringify(weights)).digest("hex");
// Give site-specific skills a typical weight until the next model update.
const sorted = Object.values(weights).sort((a, b) => a - b);
const fallback = sorted[Math.floor(sorted.length / 2)];
const square = skill => (Object.hasOwn(weights, skill) ? weights[skill] : fallback) ** 2;
const norm = skills => Math.sqrt([...skills].reduce((sum, skill) => sum + square(skill), 0));

// Binary term frequencies: each skill can contribute only once per listing.
function skillMatcher(profile, listings) {
  const vocabulary = new Set([...Object.keys(weights), ...listings.flat()]);
  const query = new Set(profile.filter(skill => vocabulary.has(skill)));
  const length = norm(query);
  return skills => {
    const required = new Set(skills);
    if (!length || !required.size) return 0;
    let dot = 0;
    for (const skill of required) if (query.has(skill)) dot += square(skill);
    return Math.min(1, dot / (length * norm(required)));
  };
}

module.exports = { skillMatcher, version };
