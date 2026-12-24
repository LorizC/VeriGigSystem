// TESTING ONLY, NOT FINAL: experimental ML skill tagger.
// This is a test version. It isn't a finished feature, and its suggestions may be wrong.
// It suggests skill tags from a project title and description. It never applies them:
// the person posting chooses every tag.
// The model is trained in Python by train_skill_tagger.py and saved to skill-tagger.json.
// This file repeats the same text steps (scikit-learn TfidfVectorizer + logistic regression),
// so change the two files together. skill-tagger.test.js checks that their scores match.
const model = require("./skill-tagger.json");

const stopWords = new Set(model.stopWords);
// scikit-learn's default token pattern, (?u)\b\w\w+\b: runs of two or more letters, digits or _.
const token = /[\p{L}\p{N}_]{2,}/gu;

// The probability of each skill in model order, from 0 to 1.
function scores(text) {
  const tokens = (String(text).toLowerCase().match(token) || []).filter(t => !stopWords.has(t));
  const counts = new Map();
  const add = term => counts.set(term, (counts.get(term) || 0) + 1);
  tokens.forEach((t, i) => { add(t); if (i) add(tokens[i - 1] + " " + t); });
  const vector = [];
  let norm = 0;
  for (const [term, n] of counts) {
    if (!Object.hasOwn(model.idf, term)) continue;
    const value = (1 + Math.log(n)) * model.idf[term];
    vector.push([term, value]);
    norm += value * value;
  }
  norm = Math.sqrt(norm) || 1;
  return model.skills.map(skill => {
    let z = skill.bias;
    for (const [term, value] of vector)
      if (Object.hasOwn(skill.weights, term)) z += value / norm * skill.weights[term];
    return 1 / (1 + Math.exp(-z));
  });
}

// Up to topK suggestions above the model's threshold, best first, as { skill, score }.
// allowed: optional list of lower-case skill names (the admin's allowed skills).
function suggest(text, { allowed = [], exclude = [] } = {}) {
  if (typeof text !== "string" || text.trim().length < 15) return [];
  const only = new Set(allowed), skip = new Set(exclude);
  return scores(text)
    .map((score, i) => ({ skill: model.skills[i].skill, score }))
    .filter(s => s.score >= model.threshold && !skip.has(s.skill) && (!only.size || only.has(s.skill)))
    .sort((a, b) => b.score - a.score)
    .slice(0, model.topK);
}

module.exports = { scores, suggest, skills: model.skills.map(s => s.skill), status: model.status };
