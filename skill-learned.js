// TESTING ONLY, NOT FINAL: what VeriGig has learned from its own saved projects and offerings
// (skill-learning.js), kept in memory so skill-match.js can read it without waiting on the database.
// The trained models (skill-weights.json, skill-related.json) stay fixed; these counts sit on top
// of them and gain influence only as examples build up.
//   docs    learned examples (projects + offerings)
//   skills  examples per skill
//   pairs   examples per pair of skills, key "a|b" with a < b
const state = { docs: 0, skills: new Map(), pairs: new Map(), epoch: 0 };

// Replaces the snapshot; epoch changes only when the counts did, so cached match scores keyed by
// the model version are recomputed only then.
function set(next) {
  const same = next.docs === state.docs && next.skills.size === state.skills.size && next.pairs.size === state.pairs.size &&
    [...next.skills].every(([k, v]) => state.skills.get(k) === v) && [...next.pairs].every(([k, v]) => state.pairs.get(k) === v);
  Object.assign(state, next);
  if (!same) state.epoch++;
}

const pairKey = (a, b) => a < b ? a + "|" + b : b + "|" + a;
module.exports = { state, set, pairKey };
