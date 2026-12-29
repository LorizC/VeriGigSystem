// Reads the text of image certificates (JPEG, PNG) and of scanned PDFs, which hold pictures of the
// page instead of text, with Tesseract OCR running inside the server: files never leave VeriGig.
// The text then goes through the same field reader as text PDFs (credential-text.js), and skills()
// picks out skills named in the file plus ones the trained skill tagger suggests from its wording.
// Used by the moderator Result card (credentials.js). Results are cached on the credential record.
const zlib = require("node:zlib");
const path = require("node:path");
const { objects } = require("./credential-text");

// Bump when the reader changes, so cached results are read again.
const VERSION = 1;
const MAX_IMAGES = 2, MIN_SIDE = 200, TIMEOUT = 60_000, IDLE = 20_000;
// Found only when a file is read, so a host without the OCR packages still starts: reading then
// fails, and the Result card says the text reader couldn't run.
const langPath = () => path.join(path.dirname(require.resolve("@tesseract.js-data/eng/package.json")), "4.0.0_best_int");

// --- Pictures inside a scanned PDF -------------------------------------------------------------
const num = (dict, key) => Number(new RegExp(`/${key}\\s+(\\d+)`).exec(dict)?.[1] || 0);

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = buf => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0); out.write(type, 4, "latin1"); data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
// A PNG from a PDF's Flate-compressed 8-bit grey or RGB pixels. PNG row filters are the same as the
// PDF's PNG predictors (10 and up), so predicted data is used as it is; plain rows get filter 0.
function png(width, height, pixels, predicted) {
  const per = predicted ? pixels.length / height - 1 : pixels.length / height;
  const channels = per / width;
  if (![1, 3].includes(channels) || !Number.isInteger(per)) return null;
  let rows = pixels;
  if (!predicted) {
    rows = Buffer.alloc((per + 1) * height);
    for (let y = 0; y < height; y++) pixels.copy(rows, y * (per + 1) + 1, y * per, (y + 1) * per);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = channels === 3 ? 2 : 0;
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

// The largest page pictures in a PDF, as JPEG or PNG files Tesseract can read.
function pdfImages(file) {
  const found = [];
  let objs;
  try { objs = objects(file); } catch { return []; }
  for (const entry of objs.values()) {
    const { dict, raw, stream } = entry;
    if (!raw || !/\/Subtype\s*\/Image/.test(dict) || /\/ImageMask\s+true/.test(dict)) continue;
    const width = num(dict, "Width"), height = num(dict, "Height");
    if (Math.min(width, height) < MIN_SIDE) continue;
    let image = null;
    if (/\/DCTDecode/.test(dict) && !/\/FlateDecode/.test(dict)) image = raw;
    else if (/\/FlateDecode/.test(dict) && stream && /\/BitsPerComponent\s+8/.test(dict) && !/\/(?:SMask|Decode\s*\[)/.test(dict.replace(/\/SMask\s+\d+\s+\d+\s+R/, "")))
      image = png(width, height, stream, num(dict, "Predictor") >= 10);
    if (image) found.push({ image, area: width * height });
  }
  return found.sort((a, b) => b.area - a.area).slice(0, MAX_IMAGES).map(f => f.image);
}

// --- Tesseract ---------------------------------------------------------------------------------
// One worker, shared and queued, closed after a minute without work to give its memory back.
let worker = null, idle = null, queue = Promise.resolve();
async function getWorker() {
  clearTimeout(idle);
  if (!worker) worker = (async () => require("tesseract.js").createWorker("eng", 1, { langPath: langPath(), gzip: true, cacheMethod: "none", logger: () => {} }))()
    .catch(err => { worker = null; throw err; });
  return worker;
}
function release() {
  clearTimeout(idle);
  idle = setTimeout(() => { const w = worker; worker = null; w?.then(x => x.terminate()).catch(() => {}); }, IDLE);
  idle.unref?.();
}
const withTimeout = (promise, ms) => Promise.race([promise, new Promise((_, no) => setTimeout(() => no(Error("OCR timed out")), ms).unref?.())]);

function recognize(image) {
  const job = queue.then(async () => {
    try {
      const w = await getWorker();
      const { data } = await withTimeout(w.recognize(image), TIMEOUT);
      return { text: data.text || "", confidence: Math.round(data.confidence || 0) };
    } catch (err) {
      // A stuck or broken worker is replaced on the next scan.
      const w = worker; worker = null; w?.then(x => x.terminate()).catch(() => {});
      throw err;
    } finally { release(); }
  });
  queue = job.catch(() => {});
  return job;
}

// Tidy OCR output: drop stray symbol-only lines and runs of blank lines.
const clean = text => text.split("\n").map(l => l.replace(/\s+/g, " ").trim())
  .filter(l => !l || (l.match(/[\p{L}\p{N}]/gu) || []).length >= Math.min(3, l.length * 0.5)).join("\n").replace(/\n{3,}/g, "\n\n").trim();

// { text, confidence, pages } read from an image file or a scanned PDF, or null when there is
// nothing to read. Throws when OCR itself fails.
async function read(file, format) {
  const images = format === "PDF" ? pdfImages(file) : ["JPEG", "PNG"].includes(format) ? [file] : [];
  if (!images.length) return null;
  const parts = [];
  for (const image of images) parts.push(await recognize(image));
  const text = clean(parts.map(p => p.text).join("\n\n")).slice(0, 20000);
  return { text, confidence: Math.round(parts.reduce((s, p) => s + p.confidence, 0) / parts.length), pages: parts.length };
}

// --- Skills ------------------------------------------------------------------------------------
const { pretty } = require("./skill-catalog");
const known = Object.keys(require("./skill-weights.json"));
// Short names that are also everyday words or letters are only counted in capitals ("R", "Go").
const caseOnly = new Set(["r", "go", "c", "ai", "ml", "ui", "ux", "qa", "seo", "crm", "cad", "etl", "nlp", "llm", "rag", "aws", "sql", "css", "php", "html", "ios"]);
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const edge = body => `(?<![\\p{L}\\p{N}+#])(?:${body})(?![\\p{L}\\p{N}+#])`;
const patterns = known.map(key => caseOnly.has(key)
  ? { key, re: new RegExp(edge([...new Set([pretty(key), key.toUpperCase()])].map(escapeRe).join("|")), "u") }
  : { key, re: new RegExp(edge(escapeRe(key).replace(/\\\.js$/, "(?:\\.?js)?").replace(/ /g, "[\\s-]+")), "iu") });

// Skills a certificate shows: named in its text, then suggested by the trained skill tagger from
// the wording (for a course title that names no tool). Up to 10, as { skill, source, score }.
function skills(text) {
  if (typeof text !== "string" || text.trim().length < 15) return [];
  const out = new Map();
  for (const { key, re } of patterns) {
    if (re.test(text)) out.set(key, { skill: pretty(key), source: "Named in the file", score: 1 });
  }
  // Only confident suggestions: a certificate is evidence, so weak guesses are left out.
  for (const s of require("./skill-tagger").suggest(text.slice(0, 6000), { exclude: [...out.keys()] }).filter(s => s.score >= 0.5))
    out.set(s.skill, { skill: pretty(s.skill), source: "AI suggested", score: Math.round(s.score * 100) / 100 });
  return [...out.values()].slice(0, 10);
}

module.exports = { VERSION, read, skills, pdfImages };
