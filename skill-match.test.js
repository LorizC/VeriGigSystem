//test/sample ai ml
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
  const offerings = [];
  t.mock.method(require("./offerings").Offering, "find", () => ({
    sort() { return this; }, select() { return this; }, lean: async () => offerings.slice()
  }));
  const config = { recommendations: true, skillWeight: 70, ratingWeight: 10,
    experienceWeight: 20, minScore: 0, matchCount: 5, categories: "Tech & Web" };
  // Profile skill tags no longer count: with no skill offerings there is nothing to match on.
  const result = await market.load({ role: "freelancer", id: "sample", jobSkills: "PYTHON" }, "board", {}, config);
  assert.deepEqual(result.suggestions, []);
  // A live skill offering's tags are the skills, and the board names the offering each job fits.
  offerings.push({ title: "Python data work", skills: "Python" });
  const withOffering = await market.load({ role: "freelancer", id: "sample", jobSkills: "SQL" }, "board", {}, config);
  assert.deepEqual(withOffering.board.fromOfferings, ["python"]);
  assert.deepEqual(withOffering.suggestions.map(s => s.title), ["Python", "Python, SQL"]);
  assert.equal(withOffering.suggestions[0].score, 70);
  assert.equal(withOffering.board.fits.get("2"), "Python data work");
  assert.ok(!withOffering.suggestions.some(s => s.title === "SQL"));
});

// TESTING ONLY, NOT FINAL: related-skill matching (skill-related.json, train_related_skills.py).
test("related skills earn partial credit only when turned on", () => {
  const exact = skillMatcher(["react"], []), related = skillMatcher(["react"], [], { related: true });
  assert.equal(exact(["javascript"]), 0);
  assert.ok(related(["javascript"]) > 0 && related(["javascript"]) <= 0.5);
});

test("an exact skill always beats a related one, and unrelated skills score 0", () => {
  const match = skillMatcher(["javascript"], [], { related: true });
  assert.equal(match(["javascript"]), 1);
  assert.ok(match(["react"]) < match(["javascript"]));
  assert.equal(skillMatcher(["graphic design"], [], { related: true })(["python"]), 0);
});

test("related credit is capped and the exact snapshot is unchanged", () => {
  const data = require("./skill-related.json");
  assert.match(data.status, /TESTING ONLY/);
  for (const neighbours of Object.values(data.related))
    for (const value of Object.values(neighbours)) assert.ok(value > 0 && value <= data.maxCredit);
  const match = skillMatcher(["python", "machine learning", "sql"], [], { related: true });
  assert.ok(Math.abs(match(["machine learning", "python"]) - 0.79964273) < 1e-7);
});

test("relatedTo explains which of the freelancer's skills covers a missing one", () => {
  const { relatedTo } = require("./skill-match");
  assert.deepEqual(relatedTo(["react"], ["react", "javascript"]).map(r => r.skill), ["javascript"]);
  assert.equal(relatedTo(["react"], ["javascript"])[0].via, "react");
});
