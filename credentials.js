const mongoose = require("mongoose");
const { list, day } = require("./system-settings");
const Credential = mongoose.model("Credential", new mongoose.Schema({
  owner: { type: String, index: true }, kind: String, title: String, format: String,
  file: { type: Buffer, select: false }, status: { type: String, default: "Pending" },
  expires: Date, reviewer: String,
}, { timestamps: true }));
const types = { PDF: "application/pdf", JPEG: "image/jpeg", PNG: "image/png" };
const signatures = { PDF: "255044462d", JPEG: "ffd8ff", PNG: "89504e470d0a1a0a" };
const verified = owner => Credential.exists({ owner, status: "Verified", $or: [{ expires: null }, { expires: { $gt: new Date() } }] });
const canReview = user => user.role === "moderator" && user.permissions.includes("documents");
const canPreview = user => canReview(user) || (user.role === "moderator" && user.permissions.includes("credentials"));
// What the freelancer's own credential page needs to list a submission; never includes the file.
const summary = doc => ({
  id: String(doc._id), title: doc.title || doc.kind || "Document", format: doc.format || "",
  status: doc.status === "Verified" && doc.expires && doc.expires <= new Date() ? "Expired" : doc.status,
  submitted: (doc.updatedAt || doc.createdAt)?.toISOString() || "",
});
const own = owner => Credential.find({ owner }).select("title kind format status expires createdAt updatedAt")
  .sort({ createdAt: 1 }).limit(30).lean().then(docs => docs.map(summary));

function install(app, authenticated, limit) {
  app.post("/dashboard/documents", authenticated, limit, async (req, res) => {
    const { user, config } = req;
    const { title, format, file, replace } = req.body;
    if (user.role !== "freelancer") return res.status(403).json({ message: "Switch to your freelancer account to upload credentials." });
    if (!list(config.formats).includes(format))
      return res.status(400).json({ message: `Choose a supported file format (${config.formats}).` });
    if (typeof title !== "string" || !title.trim() || title.length > 100 || typeof file !== "string")
      return res.status(400).json({ message: "Choose a file and provide a title of up to 100 characters." });
    const buffer = Buffer.from(file, "base64");
    if (buffer.length > config.uploadMB * 1048576) return res.status(413).send("Upload too large.");
    if (!buffer.subarray(0, 8).toString("hex").startsWith(signatures[format]))
      return res.status(400).json({ message: `The file contents do not match the ${format} format. Export the document again and retry.` });
    if (replace !== undefined) {
      // A replaced file is a new submission: earlier review results no longer apply to it.
      if (!mongoose.isObjectIdOrHexString(replace)) return res.status(400).json({ message: "Choose a credential to replace." });
      const doc = await Credential.findOneAndUpdate({ _id: replace, owner: user.id },
        { $set: { title: title.trim(), format, file: buffer, status: "Pending", expires: null }, $unset: { reviewer: 1 } },
        { new: true, projection: "title kind format status expires createdAt updatedAt" }).lean();
      if (!doc) return res.status(404).json({ message: "That credential no longer exists. Reload the page." });
      return res.status(200).json(summary(doc));
    }
    if (await Credential.countDocuments({ owner: user.id }) >= 20) return res.status(409).send("Remove an older credential first.");
    const doc = await Credential.create({ owner: user.id, title: title.trim(), format, file: buffer });
    res.status(201).json(summary(doc));
  });
  app.get("/dashboard/documents/:id", authenticated, async (req, res) => {
    if (!mongoose.isObjectIdOrHexString(req.params.id)) return res.sendStatus(400);
    const doc = await Credential.findById(req.params.id).select("+file");
    const preview = req.query.view === "1";
    if (!doc || (doc.owner !== req.user.id && !(preview ? canPreview(req.user) : canReview(req.user)))) return res.sendStatus(403);
    if (!doc.file?.length || !Object.hasOwn(types, doc.format)) return res.sendStatus(404);
    res.set("Cache-Control", "private, no-store");
    if (preview) {
      if (!doc.file.subarray(0, 8).toString("hex").startsWith(signatures[doc.format])) return res.sendStatus(415);
      return res.set("Content-Disposition", 'inline; filename="credential.' + doc.format.toLowerCase() + '"')
        .type(types[doc.format]).send(doc.file);
    }
    res.attachment("credential." + doc.format.toLowerCase()).type("application/octet-stream").send(doc.file);
  });
  app.post("/dashboard/document-review", authenticated, async (req, res) => {
    const { decision, id } = req.body;
    if (!mongoose.isObjectIdOrHexString(id)) return res.sendStatus(400);
    if (decision === "remove" && req.user.role === "freelancer") {
      await Credential.deleteOne({ owner: req.user.id, _id: id });
      if (req.body.respond === "json") return res.sendStatus(204);
      return res.redirect(303, "/dashboard/credentials");
    }
    if (!canReview(req.user) || !["Verified", "Rejected"].includes(decision)) return res.sendStatus(403);
    const expires = decision === "Verified" && req.config.credentialDays ? new Date(Date.now() + req.config.credentialDays * day) : null;
    const doc = await Credential.findOneAndUpdate({ _id: id, status: "Pending", owner: { $ne: req.user.id } },
      { $set: { status: decision, reviewer: req.user.id, expires } });
    if (!doc) return res.sendStatus(409);
    await req.notify(doc.owner, "securityAlerts", "Credential review completed. Check Credentials for the result.");
    res.redirect(303, reviewUrl("cases", pageNumber(req.body.pendingPage), 1, ""));
  });
}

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
  const rows = await Credential.find(filter).select("owner title kind format status reviewer createdAt updatedAt expires")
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
        <p>${esc(doc.format || "Document")} · ${waiting ? "Submitted" : "Reviewed"} ${esc(date || "Date unavailable")}</p>
      </div>
      <div class="credential-actions">
        <span class="credential-state ${doc.status}">${doc.status}</span>
        ${preview ? `<a href="/dashboard/documents/${doc._id}?view=1" target="_blank" rel="noopener noreferrer">View file ↗</a>` : ""}
        ${decide ? `<a href="/dashboard/documents/${doc._id}" download>Download</a>` : ""}
        ${waiting && decide ? `<form action="/dashboard/document-review" method="post">
          <input type="hidden" name="csrf" value="${req.session.csrf}">
          <input type="hidden" name="id" value="${doc._id}">
          <input type="hidden" name="pendingPage" value="${pending.page}">
          <button name="decision" value="Verified">Verify</button>
          <button name="decision" value="Rejected">Reject</button>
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
    </article></div>`;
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
module.exports = { Credential, install, verified, panel, own };
