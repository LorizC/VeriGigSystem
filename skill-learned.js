// TESTING ONLY, NOT FINAL: what VeriGig has learned from its own saved projects and offerings
// (skill-learning.js), kept in memory so skill-match.js can read it without waiting on the database.
// The trained models (skill-weights.json, skill-related.json) stay fixed; these counts sit on top
// of them and gain influence only as examples build up.
//   docs    learned examples (projects + offerings)
//   skills  examples per skill
//   pairs   examples per pair of skills, key "a|b" with a < b
//   votes   clients' decisions on applicants, per (freelancer skill, project skill) pair: net
//           weight, negative when skill-based rejections outweigh offers and hires
const state = { docs: 0, skills: new Map(), pairs: new Map(), votes: new Map(), epoch: 0 };

// Replaces the snapshot; epoch changes only when the counts did, so cached match scores keyed by
// the model version are recomputed only then.
function set(next) {
  const equal = (a, b) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);
  const same = next.docs === state.docs && equal(next.skills, state.skills) && equal(next.pairs, state.pairs) && equal(next.votes, state.votes);
  Object.assign(state, next);
  if (!same) state.epoch++;
}

const pairKey = (a, b) => a < b ? a + "|" + b : b + "|" + a;
module.exports = { state, set, pairKey };
