// TESTING ONLY, NOT FINAL: tests for the experimental ML skill tagger (skill-tagger.js).
const test = require("node:test");
const assert = require("node:assert/strict");
const tagger = require("./skill-tagger");
const model = require("./skill-tagger.json");

test("JavaScript scores match the Python training snapshot", () => {
  for (const { text, scores } of model.fixtures)
    tagger.scores(text).forEach((s, i) => assert.ok(Math.abs(s - scores[i]) < 1e-5, `${text}: ${model.skills[i].skill}`));
});

test("suggests relevant skills, best first, within the limit", () => {
  const result = tagger.suggest("Build a responsive WordPress website with PHP and HTML");
  assert.ok(result.length > 0 && result.length <= model.topK);
  assert.ok(result.some(s => ["php", "html", "wordpress"].includes(s.skill)));
  assert.deepEqual(result.map(s => s.score), result.map(s => s.score).sort((a, b) => b - a));
});

test("respects the allowed list and skips skills already chosen", () => {
  const text = "Edit a YouTube video and add motion graphics";
  assert.ok(tagger.suggest(text, { allowed: ["video editing"] }).every(s => s.skill === "video editing"));
  assert.ok(!tagger.suggest(text, { exclude: ["video editing"] }).some(s => s.skill === "video editing"));
});

test("returns nothing for short or empty text", () => {
  assert.deepEqual(tagger.suggest(""), []);
  assert.deepEqual(tagger.suggest("logo"), []);
  assert.deepEqual(tagger.suggest(null), []);
});

test("the model is marked as a test version", () => {
  assert.match(model.status, /TESTING ONLY/);
});
