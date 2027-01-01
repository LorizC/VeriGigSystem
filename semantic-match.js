// Semantic matching: compares what a project asks for with what a freelancer offers by meaning,
// not by exact skill tags. A small sentence-embedding model (all-MiniLM-L6-v2, quantized, about
// 23 MB, shipped in models/) turns each text into a 384-number vector; texts about the same kind of
// work land close together, so "bakery website" matches "I build business websites with React"
// even when they share no tag. The AI Match score blends this with the skill-tag score
// (skill-match.js) by the "Meaning match weight" setting (System settings → Recommendations).
//
// The model runs inside the server (no outside service). It loads on first use; if it can't load
// (for example the runtime isn't in the deployment), every call returns null and the AI Match
// falls back to skill tags alone.
const path = require("node:path");
const crypto = require("node:crypto");

const MODEL = "Xenova/all-MiniLM-L6-v2";
const MAX_TEXT = 600;          // characters per text; the model reads about 256 tokens anyway
const CACHE = 5000;            // vectors kept in memory, newest last
const cache = new Map();
let loading = null, failed = null;

const off = () => process.env.SEMANTIC_MATCH === "off";

function extractor() {
  if (off() || failed) return Promise.resolve(null);
  loading ??= (async () => {
    // Named here so Vercel's file tracer bundles the ONNX runtime (transformers loads it through createRequire).
    require("onnxruntime-node");
    // transformers loads the sharp image library at start-up, though matching only reads text. If sharp
    // can't load on a host, a stand-in that refuses image work lets the text model run anyway.
    let sharpMissing = false;
    try { require("sharp"); } catch { sharpMissing = true; }
    const Module = require("node:module"), load = Module._load;
    if (sharpMissing) Module._load = function (request, ...rest) {
      return request === "sharp" ? () => { throw new Error("Image processing is not available on this server."); } : load.call(this, request, ...rest);
    };
    let t;
    try { t = require("@huggingface/transformers"); } finally { Module._load = load; }
    t.env.allowRemoteModels = false;
    t.env.localModelPath = path.join(__dirname, "models") + path.sep;
    t.env.useBrowserCache = false;
    // Serverless hosts (Vercel) only allow writes under the temp folder.
    t.env.useFSCache = false;
    t.env.cacheDir = path.join(require("node:os").tmpdir(), "verigig-models");
    return t.pipeline("feature-extraction", MODEL, { dtype: "q8" });
  })().catch(error => {
    failed = error;
    console.warn("Semantic matching is off: the embedding model could not load.", error.message);
    return null;
  });
  return loading;
}

const clean = text => String(text || "").replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
const key = text => crypto.createHash("sha1").update(text).digest("base64");

// Vectors are also kept in MongoDB (collection "embeddings", by text hash and model), so a fresh
// server (a Vercel cold start) reads them instead of running the model on every open project again.
const remember = (k, vector) => { cache.set(k, vector); if (cache.size > CACHE) cache.delete(cache.keys().next().value); };
function store() {
  const db = require("mongoose").connection?.db;
  return db && require("mongoose").connection.readyState === 1 ? db.collection("embeddings") : null;
}
async function loadStored(keys) {
  const col = store();
  if (!col || !keys.length) return;
  try {
    for (const row of await col.find({ _id: { $in: keys.map(k => MODEL + ":" + k) } }).toArray()) {
      const buffer = row.v.buffer ? Buffer.from(row.v.buffer) : Buffer.from(row.v);
      remember(row._id.slice(MODEL.length + 1), new Float32Array(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)));
    }
  } catch (error) { console.warn("Stored embeddings not read", error.message); }
}
async function saveStored(rows) {
  const col = store();
  if (!col || !rows.length) return;
  await col.bulkWrite(rows.map(([k, vector]) => ({ updateOne: { filter: { _id: MODEL + ":" + k },
    update: { $setOnInsert: { v: Buffer.from(vector.buffer, vector.byteOffset, vector.byteLength), at: new Date() } }, upsert: true } })), { ordered: false })
    .catch(error => console.warn("Embeddings not stored", error.message));
}

// Vectors for several texts, in order; null when the model isn't available. Empty texts get null.
async function embed(texts) {
  if (off()) return null;
  const items = texts.map(clean);
  let missing = [...new Set(items.filter(text => text && !cache.has(key(text))))];
  if (missing.length) {
    await loadStored(missing.map(key));
    missing = missing.filter(text => !cache.has(key(text)));
  }
  if (missing.length) {
    const model = await extractor();
    if (!model) return null;
    const fresh = [];
    for (let i = 0; i < missing.length; i += 32) {
      const batch = missing.slice(i, i + 32);
      const output = await model(batch, { pooling: "mean", normalize: true });
      const rows = output.tolist();
      batch.forEach((text, index) => { const vector = Float32Array.from(rows[index]); remember(key(text), vector); fresh.push([key(text), vector]); });
    }
    await saveStored(fresh);
  }
  return items.map(text => {
    if (!text) return null;
    const k = key(text), vector = cache.get(k);
    cache.delete(k); cache.set(k, vector); // keep recently used vectors
    return vector;
  });
}

// Cosine similarity of two normalized vectors.
const cosine = (a, b) => { let sum = 0; for (let i = 0; i < a.length; i++) sum += a[i] * b[i]; return sum; };
// MiniLM puts unrelated work around 0.15-0.2 and closely related work at 0.55+; stretch that range to 0-1.
const LOW = 0.2, HIGH = 0.6;
const scale = value => Math.max(0, Math.min(1, (value - LOW) / (HIGH - LOW)));

// For each need text, the best meaning match (0-1) among the have texts and which one it was.
// Returns null when the model isn't available.
async function best(needs, haves) {
  const vectors = await embed([...needs, ...haves]);
  if (!vectors) return null;
  const needVectors = vectors.slice(0, needs.length), haveVectors = vectors.slice(needs.length);
  return needVectors.map(need => {
    let top = 0, index = -1;
    if (need) haveVectors.forEach((have, i) => { if (!have) return; const value = scale(cosine(need, have)); if (value > top) { top = value; index = i; } });
    return { score: top, index };
  });
}

// Search by meaning: how closely each text relates to a search, as raw cosine similarity, and which
// texts count as related. Short searches score lower than full descriptions, so a text counts when it
// reaches FLOOR and sits within MARGIN of the best score for that search. Null when the model isn't available.
const FLOOR = 0.22, MARGIN = 0.06;
async function related(query, texts) {
  const q = clean(query);
  if (!q || !texts.length) return null;
  const vectors = await embed([q, ...texts]);
  if (!vectors || !vectors[0]) return null;
  const scores = vectors.slice(1).map(v => v ? cosine(vectors[0], v) : 0);
  const best = Math.max(...scores);
  const cut = Math.max(FLOOR, best - MARGIN);
  return { scores, keep: scores.map(value => value >= cut) };
}

// AI Match from the skill-tag score and the meaning score (both 0-1). Without a meaning score the
// skill score stands alone.
function blend(skill, meaning, weight) {
  const w = Math.max(0, Math.min(100, Number(weight) || 0)) / 100;
  if (meaning == null || !w) return skill;
  return skill * (1 - w) + meaning * w;
}

// Texts the matcher compares.
const jobText = job => [job.title, job.category, job.brief].filter(Boolean).join(". ");
const offeringText = offering => [offering.title, offering.category, offering.description].filter(Boolean).join(". ");

const status = () => off() ? "off" : failed ? "unavailable" : loading ? "on" : "idle";

module.exports = { embed, best, related, blend, jobText, offeringText, status, model: MODEL };
