// Reads the visible text of a credential PDF and compares it with the account that submitted it.
// Used by the moderator Result page (credentials.js). A best-effort reader with no dependencies:
// it inflates FlateDecode streams (including compressed object streams), maps fonts through their
// ToUnicode tables and reads the text-showing operators. Scanned PDFs and images hold no text: those
// are read with OCR by credential-ocr.js, and the result goes through the same field reader here.
const zlib = require("node:zlib");

const MAX_FILE = 12 * 1024 * 1024, MAX_STREAMS = 400, MAX_TEXT = 20000;

function inflate(bytes) {
  for (const fn of [zlib.inflateSync, zlib.inflateRawSync])
    try { return fn(bytes, { finishFlush: zlib.constants.Z_SYNC_FLUSH, maxOutputLength: 8 * 1024 * 1024 }); } catch { /* next */ }
  return null;
}

// Every "N 0 obj … endobj" body, plus streams decoded where possible.
function objects(file) {
  const src = file.toString("latin1");
  const found = new Map();
  const re = /(\d+)\s+\d+\s+obj\b/g;
  let m, count = 0;
  while ((m = re.exec(src)) && count < 5000) {
    count++;
    const start = m.index + m[0].length;
    const end = src.indexOf("endobj", start);
    if (end < 0) break;
    const body = src.slice(start, end);
    const entry = { dict: body, stream: null };
    const s = body.search(/stream\r?\n/);
    if (s >= 0) {
      entry.dict = body.slice(0, s);
      const dataStart = start + s + body.slice(s).match(/stream\r?\n/)[0].length;
      const dataEnd = src.lastIndexOf("endstream", end);
      if (dataEnd > dataStart && found.size < MAX_STREAMS) {
        const raw = file.subarray(dataStart, dataEnd);
        entry.raw = raw; // Kept for embedded images, which credential-ocr.js reads from scanned PDFs.
        entry.stream = /\/FlateDecode/.test(entry.dict) ? inflate(raw) : /\/Filter/.test(entry.dict) ? null : raw;
      }
    }
    found.set(Number(m[1]), entry);
    re.lastIndex = end;
  }
  // Compressed object streams hold font dictionaries in newer PDFs.
  for (const entry of [...found.values()]) {
    if (!entry.stream || !/\/Type\s*\/ObjStm/.test(entry.dict)) continue;
    const n = Number(/\/N\s+(\d+)/.exec(entry.dict)?.[1] || 0), first = Number(/\/First\s+(\d+)/.exec(entry.dict)?.[1] || 0);
    const text = entry.stream.toString("latin1");
    const nums = text.slice(0, first).trim().split(/\s+/).map(Number);
    for (let i = 0; i < Math.min(n, 2000); i++) {
      const id = nums[i * 2], off = first + nums[i * 2 + 1], next = i + 1 < n ? first + nums[i * 2 + 3] : text.length;
      if (Number.isFinite(id) && !found.has(id)) found.set(id, { dict: text.slice(off, next), stream: null });
    }
  }
  return found;
}

function hexBytes(hex) { const h = hex.replace(/[^0-9a-f]/gi, ""); return Buffer.from(h.length % 2 ? h + "0" : h, "hex"); }

function parseCmap(text) {
  const map = new Map();
  let width = 1;
  const cs = /begincodespacerange\s*<([0-9a-f]+)>/i.exec(text);
  if (cs) width = Math.max(1, cs[1].length / 2);
  const unicode = hex => { const b = hexBytes(hex); let s = ""; for (let i = 0; i + 1 < b.length; i += 2) s += String.fromCharCode(b.readUInt16BE(i)); return s || String.fromCharCode(b[0] || 0); };
  for (const block of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))
    for (const [, src, dst] of block[1].matchAll(/<([0-9a-f]+)>\s*<([0-9a-f]*)>/gi)) {
      map.set(parseInt(src, 16), unicode(dst)); width = Math.max(width, src.length / 2);
    }
  for (const block of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g))
    for (const [, lo, hi, dst] of block[1].matchAll(/<([0-9a-f]+)>\s*<([0-9a-f]+)>\s*(<[0-9a-f]*>|\[[^\]]*\])/gi)) {
      const a = parseInt(lo, 16), z = Math.min(parseInt(hi, 16), a + 65535);
      width = Math.max(width, lo.length / 2);
      if (dst.startsWith("[")) [...dst.matchAll(/<([0-9a-f]*)>/gi)].forEach((d, i) => a + i <= z && map.set(a + i, unicode(d[1])));
      else { const base = hexBytes(dst.slice(1, -1)); for (let c = a; c <= z; c++) { const b = Buffer.from(base); b.writeUInt16BE((b.readUInt16BE(b.length - 2) + c - a) & 0xffff, b.length - 2); map.set(c, unicode(b.toString("hex"))); } }
    }
  return { map, width: width >= 2 ? 2 : 1 };
}

// Font resource name (/F1) → ToUnicode map, across the whole document.
function fonts(objs) {
  const ref = id => objs.get(Number(id));
  const cmapOf = fontId => {
    const font = ref(fontId);
    const tu = font && /\/ToUnicode\s+(\d+)\s+\d+\s+R/.exec(font.dict);
    const stream = tu && ref(tu[1])?.stream;
    return stream ? parseCmap(stream.toString("latin1")) : null;
  };
  const byName = new Map();
  const add = dict => { for (const [, name, id] of dict.matchAll(/\/([^\s/<>\[\]()]+)\s+(\d+)\s+\d+\s+R/g)) if (!byName.has(name)) byName.set(name, cmapOf(id)); };
  for (const { dict } of objs.values()) {
    for (const m of dict.matchAll(/\/Font\s*<<([\s\S]*?)>>/g)) add(m[1]);
    for (const m of dict.matchAll(/\/Font\s+(\d+)\s+\d+\s+R/g)) { const o = ref(m[1]); if (o) add(o.dict); }
  }
  return byName;
}

function literal(src, i) {
  const out = [];
  let depth = 1;
  for (i++; i < src.length && depth; i++) {
    const c = src[i];
    if (c === "\\") {
      const n = src[++i];
      if (/[0-7]/.test(n)) { let o = n; while (o.length < 3 && /[0-7]/.test(src[i + 1])) o += src[++i]; out.push(parseInt(o, 8) & 255); }
      else if (n === "\r" || n === "\n") { if (n === "\r" && src[i + 1] === "\n") i++; }
      else out.push(({ n: 10, r: 13, t: 9, b: 8, f: 12 })[n] ?? n.charCodeAt(0));
    } else { if (c === "(") depth++; else if (c === ")" && !--depth) break; out.push(c.charCodeAt(0) & 255); }
  }
  return [Buffer.from(out), i + 1];
}

function decode(bytes, cmap) {
  if (!cmap) return bytes.toString("latin1");
  let s = "";
  for (let i = 0; i + cmap.width <= bytes.length; i += cmap.width) {
    const code = cmap.width === 2 ? bytes.readUInt16BE(i) : bytes[i];
    s += cmap.map.get(code) ?? (cmap.width === 1 ? String.fromCharCode(code) : "");
  }
  return s;
}

function contentText(src, byName) {
  let out = "", font = null, array = null, i = 0;
  const operands = [];
  const push = text => { if (array) array.push(text); else operands.push(text); };
  while (i < src.length && out.length < MAX_TEXT) {
    const c = src[i];
    if (c === "(") { const [b, n] = literal(src, i); push({ bytes: b }); i = n; continue; }
    if (c === "<" && src[i + 1] !== "<") { const end = src.indexOf(">", i); push({ bytes: hexBytes(src.slice(i + 1, end)) }); i = end + 1; continue; }
    if (c === "[") { array = []; i++; continue; }
    if (c === "]") { operands.push({ array }); array = null; i++; continue; }
    if (c === "%") { const e = src.indexOf("\n", i); i = e < 0 ? src.length : e; continue; }
    const tok = /^[^\s()<>\[\]{}/%]+|^\/[^\s()<>\[\]{}/%]*/.exec(src.slice(i, i + 64));
    if (!tok) { i++; continue; }
    const word = tok[0];
    i += word.length;
    if (array) { if (!word.startsWith("/") && Number(word) < -180) array.push({ space: true }); continue; }
    if (word.startsWith("/") || /^[-+.\d]+$/.test(word)) { operands.push(word); continue; }
    if (word === "Tf") font = byName.get(String(operands[operands.length - 2] || "").slice(1)) || null;
    else if (word === "Tj" || word === "'" || word === "\"") {
      if (word !== "Tj") out += "\n";
      const s = operands.reverse().find(o => o?.bytes); if (s) out += decode(s.bytes, font);
    } else if (word === "TJ") {
      const a = operands.reverse().find(o => o?.array)?.array || [];
      for (const part of a) out += part.space ? " " : decode(part.bytes, font);
    } else if (["Td", "TD", "T*", "Tm"].includes(word)) {
      const ty = word === "Td" || word === "TD" ? Number(operands[operands.length - 1]) : NaN;
      // A move along the same line (letter-by-letter placement) adds nothing: generators write
      // real space characters between words.
      if (word === "T*" || word === "Tm" || (Number.isFinite(ty) && Math.abs(ty) > 0.5)) out += "\n";
    } else if (word === "ET") out += "\n";
    operands.length = 0;
  }
  return out;
}

function pdfText(file) {
  if (!file?.length || file.length > MAX_FILE || file.subarray(0, 5).toString("latin1") !== "%PDF-") return "";
  try {
    const objs = objects(file);
    const byName = fonts(objs);
    let text = "";
    for (const { dict, stream } of objs.values()) {
      if (!stream || /\/(Type\s*\/(ObjStm|XRef|Metadata)|Subtype\s*\/(Image|XML|Type1C|CIDFontType0C|OpenType)|Length1|ToUnicode)/.test(dict)) continue;
      const src = stream.toString("latin1");
      if (!/\b(Tj|TJ)\b/.test(src) || /begincmap/.test(src)) continue;
      text += contentText(src, byName) + "\n";
      if (text.length > MAX_TEXT) break;
    }
    return text.replace(/\u0000/g, "").replace(/[\t\f\r ]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{2,}/g, "\n").trim().slice(0, MAX_TEXT);
  } catch { return ""; }
}

// ---- Comparison with the submitter -------------------------------------------------------------
const words = value => String(value || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
const stop = new Set(["the", "of", "and", "in", "for", "a", "an", "on", "to", "at", "certificate", "credential", "document"]);
const months = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec";
const dateRe = new RegExp(`\\b(?:(?:${months})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?:${months})\\.?,?\\s+\\d{4}|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}/\\d{1,2}/\\d{4})\\b`, "gi");
const isDate = value => new RegExp(dateRe.source, "i").test(value);
const issuerRe = /\b(university|college|institute|academy|school|polytechnic|council|commission|authority|association|board|department|bureau|tesda|corporation|inc\.?|foundation|center|centre)\b/i;

// Where in the text the name appears: the line holding every word of the account name.
function findName(text, name) {
  const need = words(name);
  if (!need.length || !text) return null;
  const lines = text.split("\n");
  const exact = lines.find(line => { const have = new Set(words(line)); return need.every(w => have.has(w)); });
  if (exact) return exact.trim().slice(0, 120);
  for (let i = 1; i < lines.length; i++) {
    const pair = lines[i - 1] + " " + lines[i];
    const have = new Set(words(pair));
    if (need.every(w => have.has(w))) return pair.trim().slice(0, 160);
  }
  const all = new Set(words(text));
  return need.every(w => all.has(w)) ? "(words spread across the document)" : null;
}

// Share of the submitted title's meaningful words found in the text, with the best line.
function findTitle(text, title) {
  const need = [...new Set(words(title).filter(w => w.length > 2 && !stop.has(w)))];
  if (!need.length || !text) return null;
  let best = { score: 0, line: "" };
  for (const line of text.split("\n")) {
    const have = new Set(words(line));
    const score = need.filter(w => have.has(w)).length / need.length;
    if (score > best.score) best = { score, line: line.trim().replace(/^[‘’“”"'`]+|[‘’“”"'`]+$/g, "").slice(0, 120) };
  }
  const all = new Set(words(text));
  return { score: need.filter(w => all.has(w)).length / need.length, line: best.line };
}

// Labelled details found in a credential's text: who it is for, what it certifies, who issued it,
// dates, reference numbers, grades and links. Patterns follow common certificate wording; anything
// not found is simply left out.
const typeRe = /\b(certificate|certification|diploma|transcript|license|licence|award|badge|degree|statement of accomplishment|letter of completion)\b/i;
const forRe = /\b(certif(?:y|ies)\s+that|awarded\s+to|presented\s+to|granted\s+to|issued\s+to|conferred\s+(?:up)?on|this\s+is\s+to\s+certify|recipient|name\s*:)/i;
const whatRe = /\b(completed|completion\s+of|course|program(?:me)?|degree\s+(?:of|in)|in\s+recognition\s+of|for\s+(?:successfully\s+)?(?:completing|passing)|passed|achieved|title\s+of)\b/i;
const idRe = /\b(certificate|cert|credential|license|licence|registration|reg|serial|control|reference|ref|id|student)\.?\s*(?:no\.?|number|num|#|id|code)?\s*[:#]?\s*([A-Z0-9][A-Z0-9\-\/.]{3,40})/gi;
const gradeRe = /\b(gpa|grade|score|mark|rating|honou?rs?|with\s+(?:high|highest)?\s*honou?rs|cum\s+laude|magna\s+cum\s+laude|summa\s+cum\s+laude)\b\s*[:\-]?\s*([^\n]{0,40})/i;
const urlRe = /\b(?:https?:\/\/|www\.)[^\s<>"')]+/gi;
const emailRe = /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g;
const expiryRe = new RegExp(`\\b(valid\\s+(?:until|through|thru)|expir(?:es|y|ation)(?:\\s+date)?|until)\\b[:\\s]*(${dateRe.source})`, "i");
const issuedRe = new RegExp(`\\b(issued|awarded|given|dated?|completed|conferred)\\b[^\\n]{0,30}?(${dateRe.source})`, "i");

function extractFields(text, { accountName }) {
  const lines = text.split("\n").map(l => l.trim()).filter(Boolean);
  const fields = [];
  // Quote marks around a value (and stray ones OCR reads from decorative type) are dropped.
  const add = (label, value) => { value = String(value || "").replace(/\s+/g, " ").trim().replace(/^[‘’“”"'`]+|[‘’“”"'`]+$/g, "").replace(/[.,;:]$/, "").trim(); if (value && !fields.some(f => f.label === label)) fields.push({ label, value: value.slice(0, 160) }); };
  const after = re => { const i = lines.findIndex(l => re.test(l)); if (i < 0) return ""; const rest = lines[i].split(re).pop().replace(/^[\s:,-]+/, ""); return rest.length > 2 ? rest : lines[i + 1] || ""; };
  add("Document type", lines.find(l => l.length <= 80 && typeRe.test(l) && !/\b(no\.|number|#|https?:|www\.)/i.test(l)));
  add("Name", findName(text, accountName) || after(forRe));
  const what = after(whatRe).replace(new RegExp(`[\\s,]*(?:on|dated?)?\\s*(?:${dateRe.source}).*$`, "i"), "").replace(/^(?:the\s+)?(?:course|program(?:me)?)\s*/i, "");
  add("Credential / course", what.length > 2 ? what : "");
  const issuerLine = lines.find(l => l.length <= 120 && issuerRe.test(l));
  add("Issued by", issuerLine && (/\bby\s+(?:the\s+)?(.{4,90})$/i.exec(issuerLine)?.[1] || issuerLine)
    .replace(new RegExp(`[\\s,]*(?:on|dated?)?\\s*(?:${dateRe.source}).*$`, "i"), ""));
  const issued = issuedRe.exec(text); add("Date issued", issued?.[2]);
  const expiry = expiryRe.exec(text); add("Valid until", expiry?.[2]);
  const ids = [];
  for (const m of text.matchAll(idRe)) if (/\d/.test(m[2]) && !isDate(m[2]) && !ids.includes(m[2])) ids.push(m[2]);
  if (ids.length) add("Reference / ID numbers", ids.slice(0, 4).join(" · "));
  const grade = gradeRe.exec(text); if (grade) add("Grade / honours", (grade[1] + " " + grade[2]).trim());
  // A link that wrapped onto the next line in the document is joined back together.
  const urls = [...new Set(text.replace(/(https?:\/\/\S*[\/\-.])\n(?=[\w\-])/g, "$1").match(urlRe) || [])].slice(0, 3); if (urls.length) add("Links (verify on the issuer's site)", urls.join(" · "));
  const emails = [...new Set(text.match(emailRe) || [])].slice(0, 3); if (emails.length) add("Email addresses", emails.join(" · "));
  return fields;
}

// Pixel size of a PNG or JPEG, read from its header.
function imageSize(file) {
  if (file.length > 24 && file.readUInt32BE(0) === 0x89504e47) return { width: file.readUInt32BE(16), height: file.readUInt32BE(20) };
  if (file[0] === 0xff && file[1] === 0xd8) {
    for (let i = 2; i + 9 < file.length;) {
      if (file[i] !== 0xff) { i++; continue; }
      const marker = file[i + 1], length = file.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: file.readUInt16BE(i + 7), height: file.readUInt16BE(i + 5) };
      i += 2 + length;
    }
  }
  return null;
}

function fileData(text, { accountName, title }) {
  if (!text) return null;
  const lines = text.split("\n").map(l => l.trim()).filter(Boolean);
  const dates = [...new Set((text.match(dateRe) || []).map(d => d.replace(/\s+/g, " ")))].slice(0, 6);
  const issuerLine = lines.find(l => l.length <= 120 && issuerRe.test(l)) || "";
  const issuer = (/\bby\s+(?:the\s+)?(.{4,90})$/i.exec(issuerLine)?.[1] || issuerLine).slice(0, 90);
  const name = findName(text, accountName);
  const titleHit = findTitle(text, title);
  return { text: text.slice(0, 4000), truncated: text.length > 4000, words: words(text).length, dates, issuer, name, title: titleHit,
    fields: extractFields(text, { accountName }) };
}

// Submitter (account and form) against what the file itself says. Each row: what was compared, the
// value from the file, the submitted value, and ok (true match, false mismatch, null unknown).
function compare({ format, accountName, title, vc, pdf, data, source = "Document text" }) {
  const rows = [];
  const f = vc?.fields;
  const titleScore = (a, b) => { const hit = findTitle(a, b); return hit ? hit.score : 0; };
  const titleState = score => score >= 0.6 ? true : score > 0 ? "partial" : false;
  if (f) {
    const holder = f.holder || "";
    const words1 = new Set(words(holder));
    const need = words(accountName);
    rows.push({ label: "Holder name", file: holder || "Not stated", submitted: accountName,
      ok: !holder ? null : need.length && need.every(w => words1.has(w)), source: "Credential subject" });
    rows.push({ label: "Credential title", file: f.title || "Not stated", submitted: title,
      ok: f.title ? titleState(Math.max(titleScore(f.title, title), titleScore(title, f.title))) : null, source: "Credential" });
  } else if (data) {
    rows.push({ label: "Name on document", file: data.name || "Account name not found in the text", submitted: accountName,
      ok: data.name ? true : false, source });
    const metaTitle = pdf?.title ? titleScore(pdf.title, title) : 0;
    const best = Math.max(data.title?.score || 0, metaTitle);
    rows.push({ label: "Credential title", file: (data.title?.score >= metaTitle ? data.title?.line : pdf?.title) || "No matching words found", submitted: title,
      ok: titleState(best), source: data.title?.score >= metaTitle ? source : "PDF metadata" });
  } else {
    const why = format === "PDF" ? "No text could be read from this PDF, even with OCR." : "No text could be read from this image.";
    rows.push({ label: "Name on document", file: why + " Compare the file by eye.", submitted: accountName, ok: null, source: "" });
    rows.push({ label: "Credential title", file: pdf?.title || "Compare by eye", submitted: title, ok: pdf?.title ? titleState(titleScore(pdf.title, title)) : null, source: pdf?.title ? "PDF metadata" : "" });
  }
  return rows;
}

module.exports = { objects, pdfText, fileData, findName, findTitle, compare, extractFields, imageSize };
