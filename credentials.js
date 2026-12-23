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

function install(app, authenticated, limit) {
  app.post("/dashboard/documents", authenticated, limit, async (req, res) => {
    const { user, config } = req;
    const { title, format, file } = req.body;
    if (user.role !== "freelancer") return res.status(403).json({ message: "Switch to your freelancer account to upload credentials." });
    if (!list(config.formats).includes(format))
      return res.status(400).json({ message: `Choose a supported file format (${config.formats}).` });
    if (typeof title !== "string" || !title.trim() || title.length > 100 || typeof file !== "string")
      return res.status(400).json({ message: "Choose a file and provide a title of up to 100 characters." });
    const buffer = Buffer.from(file, "base64");
    if (buffer.length > config.uploadMB * 1048576) return res.status(413).send("Upload too large.");
    if (!buffer.subarray(0, 8).toString("hex").startsWith(signatures[format]))
      return res.status(400).json({ message: `The file contents do not match the ${format} format. Export the document again and retry.` });
    if (await Credential.countDocuments({ owner: user.id }) >= 20) return res.status(409).send("Remove an older credential first.");
    await Credential.create({ owner: user.id, title: title.trim(), format, file: buffer });
    res.status(201).end();
  });
  app.get("/dashboard/documents/:id", authenticated, async (req, res) => {
    if (!mongoose.isObjectIdOrHexString(req.params.id)) return res.sendStatus(400);
    const doc = await Credential.findById(req.params.id).select("+file");
    if (!doc || (doc.owner !== req.user.id && !canReview(req.user))) return res.sendStatus(403);
    res.attachment("credential." + doc.format.toLowerCase()).type("application/octet-stream").send(doc.file);
  });
  app.post("/dashboard/document-review", authenticated, async (req, res) => {
    const { decision, id } = req.body;
    if (!mongoose.isObjectIdOrHexString(id)) return res.sendStatus(400);
    if (decision === "remove" && req.user.role === "freelancer") {
      await Credential.deleteOne({ owner: req.user.id, _id: id });
      return res.redirect(303, "/dashboard/credentials");
    }
    if (!canReview(req.user) || !["Verified", "Rejected"].includes(decision)) return res.sendStatus(403);
    const expires = decision === "Verified" && req.config.credentialDays ? new Date(Date.now() + req.config.credentialDays * day) : null;
    const doc = await Credential.findOneAndUpdate({ _id: id, status: "Pending", owner: { $ne: req.user.id } },
      { $set: { status: decision, reviewer: req.user.id, expires } });
    if (!doc) return res.sendStatus(409);
    await req.notify(doc.owner, "securityAlerts", "Credential review completed. Check Credentials for the result.");
    res.redirect(303, "/dashboard/cases#credential-review");
  });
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
  const own = user.role === "freelancer" && section === "credentials";
  if (!own && !(section === "cases" && canReview(user))) return "";
  const docs = await Credential.find(own ? { owner: user.id } : { status: "Pending", owner: { $ne: user.id } })
    .sort({ createdAt: 1 }).limit(30).lean();
  const token = `<input type="hidden" name="csrf" value="${req.session.csrf}">`;
  return `<article class="panel market monitor"><h2>${own ? "Verify your credentials &amp; documents" : "Pending credential documents"}</h2>
    ${own ? `<p>${esc(config.formats)} · Up to ${config.uploadMB} MB. Authorized document reviewers can download your submission.</p>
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
      </section></div>${docs.length ? "<h3>My credentials</h3>" : ""}` : "<p>Download each freelancer’s supporting document, then verify or reject it. Files have not been scanned for malware.</p>"}
    ${docs.map(doc => `<details><summary>${doc.kind ? esc(doc.kind) + " · " : ""}${esc(doc.title)} · ${doc.expires && doc.expires < new Date() ? "Expired" : doc.status}</summary>
      ${doc.expires ? `<p>Expires ${doc.expires.toLocaleDateString(config.language, { timeZone: config.zone })}</p>` : ""}
      <a href="/dashboard/documents/${doc._id}" download>Download ${doc.format}</a>
      <form class="grant" action="/dashboard/document-review" method="post">${token}<input type="hidden" name="id" value="${doc._id}">
        ${own ? '<button name="decision" value="remove">Remove credential</button>' :
          '<button name="decision" value="Verified">Verify</button><button name="decision" value="Rejected">Reject</button>'}
      </form></details>`).join("") || "<p>No submitted documents.</p>"}</article>`;
}
module.exports = { Credential, install, verified, panel };
