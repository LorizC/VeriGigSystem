// AI Match unit tests: meaning (semantic-match.js), verified credentials and the blend (ai-match.js).
// Run: node test-ai-match.js
const assert = require("node:assert/strict");
const semantic = require("./semantic-match");
const aiMatch = require("./ai-match");

(async () => {
  const job = { title: "Website for my bakery", category: "Tech & Web", brief: "Build a modern responsive website with an online order form." };
  const offerings = [
    { title: "Personal finance blog posts", category: "Writing", description: "Long-form articles about budgeting and saving." },
    { title: "Business websites", category: "Tech & Web", description: "I design and develop fast websites for small businesses." },
  ];
  const [meaning] = await aiMatch.meanings([job], offerings);
  assert.ok(meaning, "the embedding model loads");
  assert.equal(meaning.index, 1, "the website offering is the closest in meaning");
  assert.ok(meaning.score > 0.5, "related work scores high: " + meaning.score);
  const [unrelated] = await aiMatch.meanings([job], [offerings[0]]);
  assert.ok(unrelated.score < 0.3, "unrelated work scores low: " + unrelated.score);

  // Verified credentials: the share of required skills they show, rarer skills counting more.
  const credential = aiMatch.credentialPart(["react", "figma"], "React, Node.js");
  assert.deepEqual(credential.shown, ["react"]);
  assert.ok(credential.score > 0 && credential.score <= 1);
  assert.equal(aiMatch.credentialPart([], "React").score, 0);

  // Blend: shares from the settings; skill tags take the rest; no meaning score → its share goes to skill tags.
  const config = { semanticWeight: 30, credentialWeight: 20 };
  assert.deepEqual(aiMatch.weights(config), { meaning: 30, credential: 20, skill: 50 });
  assert.equal(aiMatch.percent({ skill: 1, meaning: 0, credential: 0 }, config), 50);
  assert.equal(aiMatch.percent({ skill: 0, meaning: 1, credential: 0 }, config), 30);
  assert.equal(aiMatch.percent({ skill: 0.5, meaning: null, credential: 1 }, config), 60);
  assert.equal(aiMatch.percent({ skill: 1, meaning: 1, credential: 1 }, { semanticWeight: 0, credentialWeight: 0 }), 100);

  // A project and an offering that share no tag still match on meaning.
  const parts = aiMatch.parts({ need: "Shopify", have: "HTML, CSS", meaning: meaning.score, credentialSkills: [] });
  assert.ok(aiMatch.percent(parts, config) > 15, "meaning lifts a match with no shared tag");
  assert.match(aiMatch.breakdown(parts, config, s => s), /Meaning/);

  // Vectors are stored in MongoDB, so a fresh server (a Vercel cold start) reads them without the model.
  const mongoose = require("mongoose");
  await mongoose.connect(process.env.MONGODB_TEST_URI || "mongodb://127.0.0.1:27017/auth_test");
  const text = "Stored vector check " + Date.now();
  const [first] = await semantic.embed([text]);
  delete require.cache[require.resolve("./semantic-match")];
  const fresh = require("./semantic-match");
  const Module = require("node:module"), load = Module._load;
  Module._load = function (request, ...rest) { if (request === "@huggingface/transformers") throw new Error("blocked"); return load.call(this, request, ...rest); };
  const [again] = await fresh.embed([text]);
  Module._load = load;
  assert.ok(again && again.every((value, i) => Math.abs(value - first[i]) < 1e-6), "the stored vector is read back");
  await mongoose.connection.db.collection("embeddings").deleteMany({ at: { $gte: new Date(Date.now() - 600000) } });
  await mongoose.disconnect();

  // Switched off: no meaning score, skill tags alone.
  process.env.SEMANTIC_MATCH = "off";
  assert.equal(await semantic.best(["a website"], ["websites"]), null);
  console.log("AI match tests passed");
})().catch(error => { console.error(error); process.exit(1); });
