// Files a freelancer attaches to a proposal, or a client attaches to a booking request: portfolio
// samples, briefs, mockups. Uploads arrive one at a time (JSON with base64, like credentials) before
// the form is sent; the form then carries their ids and the server claims them for that job.
// Only the uploader and the other side of that job can open a file.
const mongoose = require("mongoose");

const Attachment = mongoose.models.Attachment || mongoose.model("Attachment", new mongoose.Schema({
  owner: { type: String, index: true }, name: String, format: String, size: Number,
  file: { type: Buffer, select: false },
  // Set when a proposal or booking claims the file: the job, and which side may open it.
  job: { type: String, default: null, index: true },
}, { timestamps: true }));

const types = { PDF: "application/pdf", JPEG: "image/jpeg", PNG: "image/png" };
const signatures = { PDF: "255044462d", JPEG: "ffd8ff", PNG: "89504e470d0a1a0a" };
const formatOf = buffer => Object.keys(signatures).find(f => buffer.subarray(0, 8).toString("hex").startsWith(signatures[f]));
const maxFiles = 3, maxMB = 5;
const validId = id => typeof id === "string" && /^[a-f0-9]{24}$/.test(id);
// File names keep letters, digits, spaces and . _ - only.
const cleanName = name => String(name || "").replace(/[^\p{L}\p{N} ._-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 80) || "Attachment";

// The ids a form sent, as an array of at most `maxFiles` valid ids; null when malformed.
function ids(value) {
  const list = [value ?? []].flat().filter(v => v !== "");
  if (list.length > maxFiles || !list.every(validId)) return null;
  return [...new Set(list)];
}
// Check the files are the sender's own and not yet used, before the proposal or booking is saved.
async function unclaimed(owner, list) {
  if (!list.length) return true;
  return await Attachment.countDocuments({ _id: { $in: list }, owner, job: null }) === list.length;
}
async function claim(owner, list, job) {
  if (list.length) await Attachment.updateMany({ _id: { $in: list }, owner, job: null }, { $set: { job: String(job) } });
}
// Name, format and size for display, in the order given.
async function describe(list) {
  const rows = await Attachment.find({ _id: { $in: (list || []).filter(validId) } }).select("name format size").lean();
  const byId = new Map(rows.map(r => [String(r._id), r]));
  return (list || []).map(id => byId.get(String(id))).filter(Boolean).map(r => ({ id: String(r._id), name: r.name, format: r.format, size: r.size }));
}
const size = bytes => bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(bytes / 1024)) + " KB";
// Attached files as chips. A click opens the file in a popup card (public/attachments.js) with its
// details; `from` (who sent it) and `about` (the project) are shown in that card when given.
const links = (files, esc, { from = "", about = "" } = {}) => files?.length ? `<div class="vg-files">${files.map(f =>
  `<a class="vg-file" href="/dashboard/attachments/${f.id}" data-file-view data-name="${esc(f.name)}" data-format="${esc(f.format)}" data-size="${size(f.size)}"${from ? ` data-from="${esc(from)}"` : ""}${about ? ` data-about="${esc(about)}"` : ""}><b>${esc(f.format)}</b>${esc(f.name)}<small>${size(f.size)}</small></a>`).join("")}</div>` : "";

// The file picker for a card form: files upload as they are chosen, and each upload adds a hidden
// `files` input. Handled by public/attachments.js.
const picker = (esc, label = "Attachments (optional)", hint = "", kept = []) => `<div class="vg-attach" data-attach data-max="${maxFiles}" data-mb="${maxMB}">
    <span class="vg-attach-label">${esc(label)}</span>
    <label class="vg-attach-drop"><input type="file" accept="application/pdf,image/png,image/jpeg" multiple>
      <span class="vg-attach-fill" aria-hidden="true"></span><span class="vg-attach-percent" aria-hidden="true"></span>
      <b>Add files</b><small>PDF, PNG or JPEG · up to ${maxFiles} files, ${maxMB} MB each${hint ? " · " + esc(hint) : ""}</small></label>
    <button type="button" class="vg-attach-cancel" hidden>Cancel upload</button>
    <ul class="vg-attach-list">${kept.map(f => `<li><span class="vg-attach-type">${esc(f.format)}</span><span class="vg-attach-name">${esc(f.name)}</span><small>${size(f.size)}</small><button type="button" aria-label="Remove file">×</button><input type="hidden" name="files" value="${esc(f.id)}"></li>`).join("")}</ul><p class="vg-attach-status" role="status"></p>
  </div>`;

function install(app, authenticated, limit) {
  app.post("/dashboard/attachments", authenticated, limit, async (req, res) => {
    const user = req.user;
    if (!["client", "freelancer"].includes(user.role)) return res.status(403).json({ message: "Only clients and freelancers can attach files." });
    const { file, name } = req.body || {};
    if (typeof file !== "string" || !file) return res.status(400).json({ message: "Choose a file." });
    const buffer = Buffer.from(file, "base64");
    if (buffer.length > maxMB * 1048576) return res.status(413).json({ message: `Each file can be up to ${maxMB} MB.` });
    const format = formatOf(buffer);
    if (!format) return res.status(400).json({ message: "Attach a PDF, PNG or JPEG file." });
    // Files picked but never sent with a form are cleared after a day.
    await Attachment.deleteMany({ owner: user.id, job: null, createdAt: { $lt: new Date(Date.now() - 86400000) } });
    if (await Attachment.countDocuments({ owner: user.id, job: null }) >= 12)
      return res.status(429).json({ message: "Send or cancel your current form before attaching more files." });
    const doc = await Attachment.create({ owner: user.id, name: cleanName(name), format, size: buffer.length, file: buffer });
    res.status(201).json({ id: String(doc._id), name: doc.name, format, size: doc.size, label: size(doc.size) });
  });
  app.get("/dashboard/attachments/:id", authenticated, async (req, res) => {
    if (!validId(req.params.id)) return res.sendStatus(400);
    const doc = await Attachment.findById(req.params.id).select("+file").lean();
    if (!doc) return res.sendStatus(404);
    let allowed = doc.owner === req.user.id;
    if (!allowed && doc.job) {
      const job = await mongoose.model("Job").findById(doc.job).select("owner worker invited state dispute.clientFiles dispute.workerFiles").lean();
      const id = req.user.id;
      // The client sees files on proposals to their listing; the freelancer sees files on a booking
      // request sent to them, and both sides of an awarded job keep access.
      allowed = !!job && (job.owner === id || job.worker === id || job.invited === id);
      // Moderators who review dispute evidence can open the evidence files on that dispute.
      const evidence = [...(job?.dispute?.clientFiles || []), ...(job?.dispute?.workerFiles || [])].includes(String(doc._id));
      if (!allowed && evidence && req.user.role === "moderator" && req.user.permissions?.includes("evidence")) allowed = true;
    }
    if (!allowed) return res.sendStatus(403);
    res.set({ "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `inline; filename="attachment.${doc.format === "JPEG" ? "jpg" : doc.format.toLowerCase()}"` })
      .type(types[doc.format]).send(Buffer.from(doc.file.buffer || doc.file));
  });
}

module.exports = { Attachment, install, ids, unclaimed, claim, describe, links, picker, maxFiles };
