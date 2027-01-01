const mongoose = require("mongoose");
const { list, day } = require("./system-settings");
const Credential = mongoose.model("Credential", new mongoose.Schema({
  owner: { type: String, index: true }, kind: String, title: String, format: String,
  // The file itself sits off-chain in GridFS (credential-files.js); the record keeps only its
  // reference and size. `file` holds the bytes inline only for records saved before that change.
  fileId: { type: mongoose.Schema.Types.ObjectId, select: false }, size: Number,
  file: { type: Buffer, select: false }, status: { type: String, default: "Pending" },
  expires: Date, reviewer: String,
  // Public badge title the moderator chose when verifying; shown to clients instead of `title`.
  badge: String,
  // SHA-256 of the file, so reviewers can see when another account uploaded the same file.
  sha256: { type: String, index: true },
  // OCR result for image certificates and scanned PDFs (credential-ocr.js), cached per file hash.
  scan: { type: new mongoose.Schema({ version: Number, sha256: String, text: String, confidence: Number, pages: Number,
    error: String, at: Date }, { _id: false }), select: false },
  // Skills the file shows (lowercase keys), saved when a moderator verifies it. AI Match counts the
  // required skills a freelancer's verified, unexpired credentials show (ai-match.js).
  skills: { type: [String], default: undefined },
}, { timestamps: true }));
const check = require("./credential-check");
const store = require("./credential-files");
// A credential's bytes, from file storage (or inline on records not yet migrated).
const bytes = doc => store.read(doc);
const fileText = require("./credential-text");
// Loaded on first use, so a problem in the OCR packages can't stop this module (and the server) loading.
const ocr = new Proxy({}, { get: (_, key) => require("./credential-ocr")[key] });
// The readable text of a credential and where it came from: a text PDF's own text, or OCR of an
// image or scanned PDF (read once per file and cached on the record). Null for VCs or unreadable files.
async function readText(doc, file) {
  if (doc.format === "VC" || !file.length) return null;
  if (doc.format === "PDF") {
    const text = fileText.pdfText(file);
    if (text.trim()) return { text, source: "Document text" };
  }
  const sha256 = doc.sha256 || check.sha256(file).toString("hex");
  let scan = doc.scan;
  if (!scan || scan.version !== ocr.VERSION || scan.sha256 !== sha256) {
    try {
      const read = await ocr.read(file, doc.format);
      scan = { version: ocr.VERSION, sha256, text: read?.text || "", confidence: read?.confidence || 0, pages: read?.pages || 0, at: new Date() };
    } catch (err) {
      console.error("Credential OCR failed", err.message);
      return { text: "", source: "OCR", error: true };
    }
    await Credential.updateOne({ _id: doc._id, sha256 }, { $set: { scan } }).catch(() => {});
  }
  return scan.text.trim() ? { text: scan.text, source: "Read by OCR", confidence: scan.confidence } : { text: "", source: "OCR" };
}
// Uploads are read in the background, so the moderator's Result card opens with the text ready.
function scanLater(id) {
  setImmediate(async () => {
    try {
      const doc = await Credential.findById(id).select("+file +fileId +scan").lean();
      if (doc && doc.format !== "VC") await readText(doc, await bytes(doc));
    } catch (err) { console.error("Background credential OCR failed", err.message); }
  });
}
const badges = require("./credential-badges");
// VC is a W3C Verifiable Credential: JSON with an embedded proof, or a VC-JWT.
const types = { PDF: "application/pdf", JPEG: "image/jpeg", PNG: "image/png", VC: "text/plain; charset=utf-8" };
const signatures = { PDF: "255044462d", JPEG: "ffd8ff", PNG: "89504e470d0a1a0a" };
const isVc = buffer => {
  const text = buffer.toString("utf8").trim();
  return /^eyJ[\w-]*\.[\w-]+\.[\w-]+$/.test(text) || (text.startsWith("{") && (() => { try { return !!JSON.parse(text); } catch { return false; } })());
};
const matches = (buffer, format) => format === "VC" ? isVc(buffer) : buffer.subarray(0, 8).toString("hex").startsWith(signatures[format]);
const verified = owner => Credential.exists({ owner, status: "Verified", $or: [{ expires: null }, { expires: { $gt: new Date() } }] });
const canReview = user => user.role === "moderator" && user.permissions.includes("documents");
const canPreview = user => canReview(user) || (user.role === "moderator" && user.permissions.includes("credentials"));
// What the freelancer's own credential page needs to list a submission; never includes the file.
const summary = doc => ({
  id: String(doc._id), title: doc.title || doc.kind || "Document", format: doc.format || "",
  badge: doc.status === "Verified" ? doc.badge || "" : "",
  status: doc.status === "Verified" && doc.expires && doc.expires <= new Date() ? "Expired" : doc.status,
  submitted: (doc.updatedAt || doc.createdAt)?.toISOString() || "",
  ...(doc.status === "Verified" && { skills: shownSkills(doc.skills) }),
});
// The skills saved on a verified credential, as people read them ("Node.js", not "node.js").
const shownSkills = list => (Array.isArray(list) ? list : []).map(s => require("./skill-catalog").pretty(s));
// Verified credentials saved before skills were recorded get theirs worked out once (saveSkills).
async function withSkills(docs) {
  for (const doc of docs)
    if (doc.status === "Verified" && !Array.isArray(doc.skills)) doc.skills = await saveSkills(doc).catch(() => []);
  return docs;
}
// A verified, unexpired credential backs a public badge that opens the file a moderator checked.
const locked = doc => doc.status === "Verified" && (!doc.expires || doc.expires > new Date());
// Only a submission still waiting for review can have its file replaced. A reviewed one (verified,
// rejected or expired) can only be removed; a new file is a new submission.
// Clients who can open the freelancer's profile, with credentials shown there, can open the file
// behind a verified badge, under the same privacy rules as the profile itself.
async function publicDoc(viewer, doc) {
  if (!locked(doc)) return false;
  const view = (await require("./market-privacy").profiles(mongoose.model("Job"), viewer, [doc.owner], { detail: true })).get(doc.owner);
  return !!view?.showCredentials;
}
const own = owner => Credential.find({ owner }).select("title kind format status expires badge skills createdAt updatedAt")
  .sort({ createdAt: 1 }).limit(30).lean().then(withSkills).then(docs => docs.map(summary));

function install(app, authenticated, limit) {
  app.post("/dashboard/documents", authenticated, limit, async (req, res) => {
    const { user, config } = req;
    const { title, format, file, replace } = req.body;
    if (user.role !== "freelancer") return res.status(403).json({ message: "Switch to your freelancer account to upload credentials." });
    if (!list(config.formats).includes(format) && format !== "VC")
      return res.status(400).json({ message: `Choose a supported file format (${config.formats}) or a Verifiable Credential.` });
    if (typeof title !== "string" || !title.trim() || title.length > 100 || typeof file !== "string")
      return res.status(400).json({ message: "Choose a file and provide a title of up to 100 characters." });
    const buffer = Buffer.from(file, "base64");
    if (buffer.length > config.uploadMB * 1048576) return res.status(413).send("Upload too large.");
    if (!matches(buffer, format))
      return res.status(400).json({ message: format === "VC" ? "That file isn't a readable Verifiable Credential (JSON or VC-JWT)."
        : `The file contents do not match the ${format} format. Export the document again and retry.` });
    const sha256 = check.sha256(buffer).toString("hex");
    if (replace !== undefined) {
      // A replaced file is a new submission: earlier review results no longer apply to it.
      if (!mongoose.isObjectIdOrHexString(replace)) return res.status(400).json({ message: "Choose a credential to replace." });
      const current = await Credential.findOne({ _id: replace, owner: user.id }).select("status expires +fileId").lean();
      if (current && current.status !== "Pending")
        return res.status(409).json({ message: "Only credentials waiting for review can be replaced. Remove this one and upload the new file instead." });
      if (!current) return res.status(404).json({ message: "That credential no longer exists. Reload the page." });
      // Store the new file first, then point the record at it; the old file is removed only once the
      // record no longer refers to it, and the new one is removed if the record changed meanwhile.
      const fileId = await store.put(buffer, { owner: user.id, format, sha256 });
      const doc = await Credential.findOneAndUpdate({ _id: replace, owner: user.id, status: "Pending", fileId: current.fileId ?? null },
        { $set: { title: title.trim(), format, fileId, size: buffer.length, sha256, status: "Pending", expires: null }, $unset: { reviewer: 1, file: 1 } },
        { new: true, projection: "title kind format status expires createdAt updatedAt" }).lean();
      if (!doc) { await store.remove(fileId); return res.status(409).json({ message: "That credential changed. Reload the page and try again." }); }
      await store.remove(current.fileId).catch(err => console.error("Old credential file cleanup failed", err.name));
      scanLater(doc._id);
      return res.status(200).json(summary(doc));
    }
    if (await Credential.countDocuments({ owner: user.id }) >= 20) return res.status(409).send("Remove an older credential first.");
    const fileId = await store.put(buffer, { owner: user.id, format, sha256 });
    let doc;
    try { doc = await Credential.create({ owner: user.id, title: title.trim(), format, fileId, size: buffer.length, sha256 }); }
    catch (err) { await store.remove(fileId).catch(() => {}); throw err; }
    scanLater(doc._id);
    res.status(201).json(summary(doc));
  });
  app.get("/dashboard/documents/:id", authenticated, async (req, res) => {
    if (!mongoose.isObjectIdOrHexString(req.params.id)) return res.sendStatus(400);
    const doc = await Credential.findById(req.params.id).select("+file +fileId").lean();
    const preview = req.query.view === "1";
    if (!doc || (doc.owner !== req.user.id && !(preview ? canPreview(req.user) || await publicDoc(req.user, doc) : canReview(req.user)))) return res.sendStatus(403);
    const file = Object.hasOwn(types, doc.format) ? await bytes(doc) : Buffer.alloc(0);
    if (!file.length) return res.sendStatus(404);
    res.set("Cache-Control", "private, no-store");
    if (preview) {
      if (!matches(file, doc.format)) return res.sendStatus(415);
      return res.set("Content-Disposition", 'inline; filename="credential.' + extension(doc.format) + '"')
        .set("X-Content-Type-Options", "nosniff").type(types[doc.format]).send(file);
    }
    res.attachment("credential." + extension(doc.format)).type("application/octet-stream").send(file);
  });
  // Assisted verification for reviewers: file facts, IPFS identifiers, duplicate uploads, PDF
  // metadata and, for Verifiable Credentials, the decoded fields and signature check.
  app.get("/dashboard/documents/:id/check", authenticated, async (req, res) => {
    if (!mongoose.isObjectIdOrHexString(req.params.id) || !canPreview(req.user)) return res.sendStatus(403);
    const doc = await Credential.findById(req.params.id).select("+file +fileId +scan").lean();
    const file = doc ? await bytes(doc) : Buffer.alloc(0);
    if (!file.length) return res.sendStatus(404);
    const sha256 = check.sha256(file).toString("hex");
    doc.sha256 = sha256;
    if (doc.sha256 !== sha256) await Credential.updateOne({ _id: doc._id }, { $set: { sha256 } });
    await backfillHashes();
    const [owner, duplicates] = await Promise.all([
      mongoose.model("User").findById(doc.owner).select("name firstName lastName").lean(),
      Credential.find({ sha256, owner: { $ne: doc.owner } }).select("_id").limit(20).lean(),
    ]);
    const vc = doc.format === "VC" ? await check.analyzeVc(file) : null;
    const accountName = owner?.name || [owner?.firstName, owner?.lastName].filter(Boolean).join(" ") || "Unknown";
    const title = doc.title || doc.kind || "Document";
    const pdf = doc.format === "PDF" ? check.pdfInfo(file) : null;
    const read = await readText(doc, file);
    const data = read?.text ? fileText.fileData(read.text, { accountName, title }) : null;
    const source = read?.source || "Document text";
    // Skills the certificate shows, from its text (or a VC's title and description).
    const skills = ocr.skills(read?.text || [vc?.fields?.title, vc?.fields?.description].filter(Boolean).join(". "));
    res.set("Cache-Control", "private, no-store").json({
      id: String(doc._id), title, format: doc.format, status: doc.status,
      size: file.length, submitted: doc.createdAt, updated: doc.updatedAt, accountName,
      duplicates: duplicates.length, info: info(vc, pdf, data, source),
      scan: read && read.source !== "Document text" ? { ocr: true, read: !!read.text, confidence: read.confidence || 0, error: !!read.error } : null,
      skills,
      pdf, fileData: data, compare: fileText.compare({ format: doc.format, accountName, title, vc, pdf, data, source }),
      vc, nameMatch: vc?.fields ? check.nameMatch(vc.fields.holder, accountName) : null,
    });
  });
  app.get("/dashboard/documents/:id/result", authenticated, async (req, res) => {
    if (!mongoose.isObjectIdOrHexString(req.params.id) || !canPreview(req.user)) return res.sendStatus(403);
    const doc = await Credential.findById(req.params.id).select("+file +fileId").lean();
    if (!doc) return res.sendStatus(404);
    res.set("Cache-Control", "private, no-store").type("html").send(await resultCard(req, doc, await bytes(doc)));
  });
  app.post("/dashboard/document-review", authenticated, async (req, res) => {
    const { decision, id } = req.body;
    if (!mongoose.isObjectIdOrHexString(id)) return res.sendStatus(400);
    if (decision === "remove" && req.user.role === "freelancer") {
      const gone = await Credential.findOneAndDelete({ owner: req.user.id, _id: id }).select("+fileId").lean();
      if (gone?.fileId) await store.remove(gone.fileId).catch(err => console.error("Credential file cleanup failed", err.name));
      if (req.body.respond === "json") return res.sendStatus(204);
      return res.redirect(303, "/dashboard/credentials");
    }
    if (!canReview(req.user) || !["Verified", "Rejected"].includes(decision)) return res.sendStatus(403);
    const from = reviewSections.includes(req.body.from) ? req.body.from : "";
    if (decision === "Verified" && !badges.valid(req.body.badge)) {
      if (!from && req.body.pendingPage === undefined) return res.status(400).send("Choose a public badge title.");
      req.session.notice = "Choose a public badge title before verifying.";
      req.session.noticeTone = "error";
      return res.redirect(303, reviewUrl(from || "cases", pageNumber(req.body.pendingPage), 1, ""));
    }
    const expires = decision === "Verified" && req.config.credentialDays ? new Date(Date.now() + req.config.credentialDays * day) : null;
    const doc = await Credential.findOneAndUpdate({ _id: id, status: "Pending", owner: { $ne: req.user.id } },
      { $set: { status: decision, reviewer: req.user.id, expires, badge: decision === "Verified" ? req.body.badge : null } });
    if (!doc) {
      if (!from) return res.sendStatus(409);
      req.session.notice = "This credential was already reviewed by someone else.";
      req.session.noticeTone = "error";
      return res.redirect(303, reviewUrl(from, 1, 1, ""));
    }
    if (decision === "Verified") await saveSkills(doc, req.body.badge).catch(err => console.error("Credential skills not saved", err.message));
    await req.notify(doc.owner, "securityAlerts", "Credential review completed. Check Credentials for the result.");
    if (from) req.session.notice = decision === "Verified"
      ? `“${doc.title || "Credential"}” verified as “${req.body.badge}”.` : `“${doc.title || "Credential"}” rejected.`;
    res.redirect(303, reviewUrl(from || "cases", pageNumber(req.body.pendingPage), 1, ""));
  });
}

// Files uploaded before hashes were stored get one now, a batch per check, so duplicate
// detection covers older uploads too.
async function backfillHashes() {
  const missing = await Credential.find({ sha256: { $exists: false } }).select("+file +fileId").limit(50).lean();
  for (const doc of missing) {
    const file = await bytes(doc);
    if (file.length) await Credential.updateOne({ _id: doc._id, sha256: { $exists: false } }, { $set: { sha256: check.sha256(file).toString("hex") } });
  }
}
// What the file says about itself: document type, name, credential, issuer and issue date, read from
// a Verifiable Credential's data or scanned from a PDF's text (the issuer falls back to the PDF author).
const infoLabels = ["Document type", "Name", "Credential / course", "Issued by", "Date issued"];
function info(vc, pdf, data, source = "Document text") {
  const rows = [];
  const add = (label, value, source) => value && rows.push({ label, value: String(value), source });
  const f = vc?.fields;
  if (f) {
    add("Document type", (f.types || []).filter(t => t !== "VerifiableCredential").join(", ") || "Verifiable Credential", "Credential");
    add("Name", f.holder, "Credential");
    add("Credential / course", f.title, "Credential");
    add("Issued by", f.issuer || f.issuerId, "Credential");
    add("Date issued", f.issued?.slice(0, 10), "Credential");
    return rows;
  }
  const found = Object.fromEntries((data?.fields || []).map(field => [field.label, field.value]));
  for (const label of infoLabels) add(label, found[label], source);
  if (!found["Issued by"]) add("Issued by", pdf?.author, "PDF metadata");
  return rows.sort((x, y) => infoLabels.indexOf(x.label) - infoLabels.indexOf(y.label));
}
const reviewSections = ["cases", "queue", "verification", "guidance"];
const extension = format => format === "VC" ? "json" : format.toLowerCase();
const pageSize = 10;
const pageNumber = value => typeof value === "string" && /^[1-9]\d{0,5}$/.test(value) ? Number(value) : 1;

function reviewUrl(section, pendingPage, historyPage, outcome) {
  const params = new URLSearchParams();
  if (pendingPage > 1) params.set("pendingPage", pendingPage);
  if (historyPage > 1) params.set("historyPage", historyPage);
  if (outcome) params.set("outcome", outcome);
  return "/dashboard/" + section + (params.size ? "?" + params : "") + "#credential-review";
}

async function credentialPage(user, status, requested, sort) {
  const filter = { owner: { $ne: user.id }, status };
  const total = await Credential.countDocuments(filter);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(pageNumber(requested), pages);
  const rows = await Credential.find(filter).select("owner title kind format status reviewer badge createdAt updatedAt expires")
    .sort(sort).skip((page - 1) * pageSize).limit(pageSize).lean();
  return { rows, total, page, pages };
}

async function reviewPanel(req, esc) {
  const { user, query, config } = req;
  const outcomes = ["Verified", "Rejected"];
  const outcome = outcomes.includes(query.outcome) ? query.outcome : "";
  const [pending, history] = await Promise.all([
    credentialPage(user, "Pending", query.pendingPage, { createdAt: 1, _id: 1 }),
    credentialPage(user, outcome || { $in: outcomes }, query.historyPage, { updatedAt: -1, _id: -1 })
  ]);
  const preview = canPreview(user);
  const decide = canReview(user);
  const names = new Map();
  if (preview) {
    const ids = [...pending.rows, ...history.rows].flatMap(doc => [doc.owner, doc.reviewer])
      .filter(id => mongoose.isObjectIdOrHexString(id));
    const people = await mongoose.model("User").find({ _id: { $in: ids }, role: { $ne: "deleted" } }).select("name").lean();
    for (const person of people) names.set(String(person._id), person.name);
  }
  const url = (p, h, status = outcome) => esc(reviewUrl(req.params.section, p, h, status));
  function pagination(list, label) {
    const link = n => list === pending ? url(n, history.page) : url(pending.page, n);
    return `<nav class="credential-pages" aria-label="${label} pages">
      ${list.page > 1 ? `<a href="${link(list.page - 1)}">← Previous</a>` : ""}
      <span>Page ${list.page} of ${list.pages}</span>
      ${list.page < list.pages ? `<a href="${link(list.page + 1)}">Next →</a>` : ""}
    </nav>`;
  }
  function record(doc) {
    const waiting = doc.status === "Pending";
    const at = waiting ? doc.createdAt : doc.updatedAt;
    const date = at?.toLocaleString(config.language, { dateStyle: "medium", timeStyle: "short", timeZone: config.zone });
    const title = (preview && doc.title) || doc.kind || doc.format || "Document";
    const reviewer = doc.reviewer === user.id ? "You" : names.get(doc.reviewer) || "Unknown reviewer";
    return `<div class="credential-row">
      <div><strong>${esc(title)}</strong>
        ${preview ? `<p>${esc(names.get(doc.owner) || "Unknown submitter")}${waiting ? "" : " · Reviewed by " + esc(reviewer)}</p>` : ""}
        <p>${esc(doc.format || "Document")} · ${waiting ? "Submitted" : "Reviewed"} ${esc(date || "Date unavailable")}${doc.status === "Verified" && doc.badge ? " · Badge: " + esc(doc.badge) : ""}</p>
      </div>
      <div class="credential-actions">
        <span class="credential-state ${doc.status}">${doc.status}</span>
        ${preview ? `<button type="button" class="credential-result-open" data-credential-result="${doc._id}">Result</button>` : ""}
        ${waiting && decide ? `<form action="/dashboard/document-review" method="post">
          <input type="hidden" name="csrf" value="${req.session.csrf}">
          <input type="hidden" name="id" value="${doc._id}">
          <input type="hidden" name="pendingPage" value="${pending.page}">
          ${badges.select(esc, 'aria-label="Public badge title" required')}
          <button name="decision" value="Rejected" formnovalidate>Reject</button>
          <button name="decision" value="Verified">Verify</button>
        </form>` : ""}
      </div></div>`;
  }
  const heading = user.permissions.includes("queue") ? "Review queue" : "Verification records";
  return `<div class="credential-lists">
    <article class="panel"><h2>${decide ? "Pending credential documents" : heading} (${pending.total})</h2>
      <p>${decide && user.permissions.includes("queue") ? "Review queue · " : ""}Oldest submissions first.${preview ? " Files have not been scanned for malware." : ""}</p>
      ${pending.rows.map(record).join("") || "<p>No pending submissions.</p>"}
      ${pagination(pending, "Pending credentials")}
    </article>
    <article class="panel"><h2>Activity history (${history.total})</h2>
      <nav class="period" aria-label="Filter review decisions">${["", ...outcomes].map(status =>
        `<a href="${url(pending.page, 1, status)}" ${status === outcome ? 'aria-current="page"' : ""}>${status || "All decisions"}</a>`).join("")}</nav>
      ${history.rows.map(record).join("") || "<p>No matching review decisions.</p>"}
      ${pagination(history, "Activity history")}
    </article></div>
    ${preview ? `<dialog class="credential-result cr-card" id="credential-result" aria-labelledby="credential-result-title" data-from="${esc(req.params.section)}">
      <button type="button" class="credential-result-close" data-close aria-label="Close">×</button>
      <div class="cr-card-body" data-card-body><p>Loading…</p></div>
    </dialog>
    <script defer src="/assets/credential-result.js"></script>` : ""}`;
}

// The moderator Result card (a popup on the review queue): the file itself, what the assisted checks
// read from it, how it compares with the account that submitted it, and the Verify / Reject decision.
const escape = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
async function resultCard(req, doc, file) {
  const { user, config } = req;
  const esc = escape;
  const section = reviewSections.includes(req.query.from) ? req.query.from : "cases";
  const people = await mongoose.model("User").find({ _id: { $in: [doc.owner, doc.reviewer].filter(v => mongoose.isObjectIdOrHexString(v)) } }).select("name").lean();
  const nameOf = key => people.find(p => String(p._id) === key)?.name;
  const when = value => value ? new Date(value).toLocaleString(config.language, { dateStyle: "medium", timeStyle: "short", timeZone: config.zone }) : "";
  const title = doc.title || doc.kind || "Document";
  const fileUrl = `/dashboard/documents/${doc._id}?view=1`;
  let viewer;
  if (!file.length || !matches(file, doc.format)) viewer = `<p class="cr-viewer-empty">This file can't be shown: its contents don't match the ${esc(doc.format)} format.</p>`;
  else if (doc.format === "PDF") viewer = `<iframe class="cr-frame" src="${fileUrl}#view=FitH" title="${esc(title)} (PDF)"></iframe>`;
  else if (doc.format === "VC") viewer = `<pre class="cr-source">${esc(vcSource(file))}</pre>`;
  else viewer = `<img class="cr-image" src="${fileUrl}" alt="${esc(title)}">`;
  const waiting = doc.status === "Pending";
  const own = doc.owner === user.id;
  const decision = waiting && canReview(user) && !own ? `<form class="cr-decide" action="/dashboard/document-review" method="post">
      <input type="hidden" name="csrf" value="${esc(req.session.csrf)}">
      <input type="hidden" name="id" value="${doc._id}">
      <input type="hidden" name="from" value="${esc(section)}">
      <label class="cr-badge"><span>Public badge</span>${badges.select(esc, 'required')}</label>
      <button class="cr-reject" name="decision" value="Rejected" formnovalidate>✗ Reject</button>
      <button class="cr-verify" name="decision" value="Verified">✓ Verify credential</button>
    </form>` : `<p class="cr-decided">${waiting
      ? own ? "You can't review your own submission." : "Only moderators with the review permission can verify or reject."
      : `${esc(doc.status)}${doc.status === "Verified" && doc.badge ? ` as “${esc(doc.badge)}”` : ""} by ${esc(doc.reviewer === user.id ? "you" : nameOf(doc.reviewer) || "another reviewer")} · ${esc(when(doc.updatedAt))}`}</p>`;
  return `<div class="cr-head" data-result-id="${doc._id}">
      <div><small>Assisted verification</small>
        <h2 id="credential-result-title">${esc(title)}</h2>
        <p>${esc(nameOf(doc.owner) || "Unknown submitter")} · ${esc(doc.format)} · Submitted ${esc(when(doc.createdAt))}</p></div>
      <div class="cr-head-side"><span class="credential-state ${esc(doc.status)}">${esc(doc.status)}</span>${decision}</div>
    </div>
    <div class="cr-layout">
      <section class="cr-viewer"><h3>Submitted file</h3>${viewer}</section>
      <section class="cr-results"><div class="credential-result-body" data-result-body aria-live="polite"><p>Running checks…</p></div>
        <p class="credential-result-note">These checks assist your review. They don't verify or reject the credential: the decision stays with you.</p></section>
    </div>`;
}

// A readable copy of a Verifiable Credential: pretty JSON, or a VC-JWT's decoded header and payload.
function vcSource(file) {
  const raw = file.toString("utf8").trim();
  const json = value => JSON.stringify(value, null, 2);
  try {
    if (raw.startsWith("{")) return json(JSON.parse(raw));
    const [h, p] = raw.split(".");
    const part = s => JSON.parse(Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    return "// VC-JWT header\n" + json(part(h)) + "\n\n// VC-JWT payload\n" + json(part(p));
  } catch { return raw.slice(0, 20000); }
}

async function panel(req, section, esc) {
  const { user, config } = req;
  if (user.role === "freelancer" && section === "overview") {
    const submitted = await Credential.exists({ owner: user.id, $or: [
      { status: "Pending" }, { status: "Verified", expires: null },
      { status: "Verified", expires: { $gt: new Date() } },
    ] });
    return submitted ? "" : `<section class="panel credential-reminder">
      <strong>Step 2 of 3 · Credential Verification Required</strong>
      <a href="/credentials">Upload credentials →</a>
    </section>`;
  }
  if (user.role === "moderator" && ["cases","queue","verification","guidance"].includes(section) &&
      (canPreview(user) || user.permissions.some(key => ["queue","verification"].includes(key))))
    return reviewPanel(req, esc);
  if (user.role !== "freelancer" || section !== "credentials") return "";
  const docs = await Credential.find({ owner: user.id })
    .sort({ createdAt: 1 }).limit(30).lean();
  const token = `<input type="hidden" name="csrf" value="${req.session.csrf}">`;
  return `<article class="panel market monitor"><h2>Verify your credentials &amp; documents</h2>
    <p>${esc(config.formats)} · Up to ${config.uploadMB} MB. Authorized document reviewers can view and download your submission.</p>
      <a href="/credentials">Open document verification and upload multiple files</a>
      <div class="document-entry">
      <form class="grant" id="credential-upload" method="post" action="/dashboard/documents" data-limit="${config.uploadMB}">${token}
      <h3>Upload supporting documents</h3>
      <label>Credential title<input name="title" type="text" required maxlength="100"></label>
      <label>Document<input type="file" name="file" required accept="${list(config.formats).map(f => types[f]).join(",")}"></label>
      <p role="status"></p><button>Submit for review</button></form>
      <section class="document-guide"><h3>How verification works</h3>
        <strong>1. Upload a credential</strong><p>Choose a file and give it a clear title.</p>
        <strong>2. Wait for review</strong><p>A reviewer checks your document. You can track its status here.</p>
        <strong>3. Share your skills</strong><p>Use verified credentials to support your skill offerings.</p>
      </section></div>${docs.length ? "<h3>My credentials</h3>" : ""}
    ${docs.map(doc => `<details><summary>${doc.kind ? esc(doc.kind) + " · " : ""}${esc(doc.title)} · ${doc.expires && doc.expires < new Date() ? "Expired" : doc.status}</summary>
      ${doc.expires ? `<p>Expires ${doc.expires.toLocaleDateString(config.language, { timeZone: config.zone })}</p>` : ""}
      <a href="/dashboard/documents/${doc._id}" download>Download ${doc.format}</a>
      <form class="grant" action="/dashboard/document-review" method="post">${token}<input type="hidden" name="id" value="${doc._id}">
        <button name="decision" value="remove">Remove credential</button>
      </form></details>`).join("") || "<p>No submitted documents.</p>"}</article>`;
}
// Deletes an account's credential records and their stored files (account deletion).
async function removeOwner(owner) {
  const docs = await Credential.find({ owner }).select("+fileId").lean();
  await Credential.deleteMany({ owner });
  await store.remove(docs.map(doc => doc.fileId));
}
const migrateFiles = limit => store.migrate(Credential, limit);
// Skills a credential shows, from its text (or a VC's title and description) plus its badge and
// title, saved on the record for AI Match.
async function saveSkills(doc, badge = doc.badge) {
  const full = await Credential.findById(doc._id).select("+fileId +file +scan").lean();
  if (!full) return [];
  let text = "";
  try {
    const file = await bytes(full);
    if (full.format === "VC") {
      const vc = await check.analyzeVc(file);
      text = [vc?.fields?.title, vc?.fields?.description].filter(Boolean).join(". ");
    } else text = (await readText(full, file))?.text || "";
  } catch (err) { console.error("Credential text not read for skills", err.message); }
  const named = [badge, full.title, full.kind].filter(Boolean).join(". ");
  const found = [...ocr.skills(text), ...ocr.skills(named.length >= 15 ? named : named + " certificate course")]
    .map(s => s.skill.toLowerCase());
  const skills = [...new Set(found)].slice(0, 12);
  await Credential.updateOne({ _id: doc._id }, { $set: { skills } });
  return skills;
}

// Skills shown by each freelancer's verified, unexpired credentials: Map owner → [skill]. Verified
// credentials saved before skills were recorded get theirs worked out once.
async function verifiedSkills(owners) {
  const ids = [...new Set(owners.map(String))].filter(Boolean);
  const out = new Map(ids.map(id => [id, []]));
  if (!ids.length) return out;
  const docs = await Credential.find({ owner: { $in: ids }, status: "Verified", $or: [{ expires: null }, { expires: { $gt: new Date() } }] })
    .select("owner skills badge title kind format").lean();
  for (const doc of docs) {
    let skills = doc.skills;
    if (!Array.isArray(skills)) skills = await saveSkills(doc).catch(() => []);
    out.get(doc.owner)?.push(...skills);
  }
  for (const [id, skills] of out) out.set(id, [...new Set(skills)]);
  return out;
}

module.exports = { Credential, install, verified, panel, own, locked, removeOwner, migrateFiles, verifiedSkills, saveSkills, withSkills, shownSkills };
