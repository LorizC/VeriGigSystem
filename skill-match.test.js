const test = require("node:test");
const assert = require("node:assert/strict");
const { skillMatcher } = require("./skill-match");

test("cosine similarity matches the scikit-learn snapshot", () => {
  const match = skillMatcher(["python", "machine learning", "sql"], []);
  assert.ok(Math.abs(match(["machine learning", "python"]) - 0.79964273) < 1e-7);
  assert.equal(match([]), 0);
});

test("local skills work and duplicate tags do not increase the score", () => {
  const match = skillMatcher(["custom skill"], [["custom skill"]]);
  assert.equal(match(["custom skill", "custom skill"]), 1);
  assert.equal(match(["sql"]), 0);
});

test("board ranks open listings and excludes zero scores", async t => {
  const market = require("./marketplace");
  const Job = require("mongoose").model("Job");
  t.mock.method(require("./market-privacy"), "profiles", async () => new Map());
  t.mock.method(Job, "updateMany", async () => ({}));
  t.mock.method(Job, "aggregate", async () => []);
  const jobs = ["SQL", "Python, SQL", "Python"].map((skills, i) =>
    ({ _id: String(i), skills, title: skills }));
  t.mock.method(Job, "find", () => ({
    select() { return this; }, sort() { return this; }, skip() { return this; },
    limit() { return this; }, lean: async () => jobs.slice()
  }));
  const result = await market.load({ role: "freelancer", id: "sample", jobSkills: "PYTHON" },
    "board", {}, { recommendations: true, skillWeight: 70, ratingWeight: 10,
      experienceWeight: 20, minScore: 0, matchCount: 5 });
  assert.deepEqual(result.suggestions.map(s => s.title), ["Python", "Python, SQL"]);
  assert.equal(result.suggestions[0].score, 70);
});
