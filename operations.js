const mongoose = require("mongoose");
const policy = require("./system-settings");
const { passwordCharacters } = require("./input-rules");
const Notice = mongoose.model("Notice", new mongoose.Schema({
  account: String, message: String, at: { type: Date, default: Date.now, expires: 2592000 },
}));
const Removal = mongoose.model("Removal", new mongoose.Schema({
  account: { type: String, unique: true }, requestedBy: String, reason: String, version: Number,
  at: { type: Date, default: Date.now, expires: 604800 },
}));

async function notify(config, account, type, message, transport) {
  if (!config[type] || !account) return;
  try {
    if (config.inApp) await Notice.create({ account, message });
    if (config.emailUpdates && transport) {
      const recipient = await mongoose.model("User").findOne({ _id: account, emailVerified: { $ne: false }, role: { $ne: "deleted" } }).select("email");
      if (recipient) await transport.sendMail({ from: process.env.SMTP_FROM, to: recipient.email,
        subject: "VeriGig account update", text: message });
    }
  } catch (err) { console.error("Notification delivery failed", err.name); }
}

function deletionUpdate(event) {
  return [{ $replaceWith: {
    _id: "$_id", role: "deleted", deletedAt: "$$NOW", email: { $concat: ["deleted:", { $toString: "$_id" }] },
    accessHistory: { $slice: [{ $concatArrays: [
      { $ifNull: ["$accessHistory", []] }, { $literal: [event] },
    ] }, -50] },
  } }];
}

async function cleanup(Settings, transport) {
  const options = { ...policy.defaults, ...(await Settings.findById("dashboard").select("options").lean())?.options };
  const users = mongoose.model("User");
  await users.updateMany({ suspended: true, suspendedUntil: { $lte: new Date() } },
    { $set: { suspended: false }, $unset: { suspendedUntil: 1 }, $inc: { sessionVersion: 1 } });
  if (options.logDays > 0) await mongoose.model("AuthEvent").deleteMany({ at: { $lt: new Date(Date.now() - policy.day * options.logDays) } });
  if (options.deletedDays > 0) await users.collection.deleteMany({ role: "deleted", deletedAt: { $lt: new Date(Date.now() - policy.day * options.deletedDays) } });
  if (options.milestoneAlerts) {
    const jobs = mongoose.model("Job");
    for (let n = 0; n < 20; n++) {
      const job = await jobs.findOneAndUpdate({ state: "Submitted", reviewDue: { $lte: new Date() }, reminded: false },
        { $set: { reminded: true } }).select("owner title");
      if (!job) break;
      await notify(options, job.owner, "milestoneAlerts", "Milestone review overdue for " + job.title, transport);
    }
  }
}

async function view(req, esc, preview) {
  const tab = typeof req.query.tab === "string" && Object.hasOwn(policy.tabs, req.query.tab) ? req.query.tab : "general";
  const result = { tab, revision: req.settings?.revision || 0, changes: [], extra: "" };
  const token = `<input type="hidden" name="csrf" value="${req.session.csrf}">`;
  const password = `<label>Current password<input type="password" name="currentPassword" pattern="${passwordCharacters.source}" required autocomplete="current-password" maxlength="50"></label>`;
  if (tab === "data") {
    result.changes = (await mongoose.model("Settings").findById("dashboard").select("changes").lean())?.changes || [];
    const stats = await mongoose.connection.db.command({ dbStats: 1 }).catch(() => null);
    result.extra = `<article class="panel"><h2>System health</h2>
      <p>MongoDB connected · Server uptime ${Math.floor(process.uptime() / 60)} minutes</p>
      <p>${stats ? (stats.storageSize / 1048576).toFixed(2) + " MB allocated · " + stats.collections + " collections" : "Storage statistics unavailable"}</p>
      <a href="/dashboard/settings/report">Download aggregate report (JSON)</a>
      <h3>Encrypted database backup</h3><p>Excludes temporary sessions and sign-in codes. Pause changes before backing up. Restore into an empty database with the local command in README.md.</p>
      <form class="grant" method="post" action="/dashboard/settings/backup">${token}${password}
      <label>Separate backup passphrase<input type="password" name="passphrase" required minlength="16" maxlength="150" autocomplete="new-password"></label>
      <button>Download encrypted backup</button></form></article>`;
  }
  if (tab === "escrow") result.extra = '<article class="panel"><h2>Contract network</h2><p>Local Ethereum VM · Chain 31337 · Test credits only. Review targets never move funds or block disputes.</p><a href="/dashboard/escrow">Open escrow monitor</a></article>';
  if (tab === "notifications") result.extra = `<article class="panel"><p>${preview ? "Optional email updates require SMTP. Console mode is active." : "SMTP configured."} Authentication and recovery emails are always enabled.</p></article>`;
  if (tab === "access") {
    const requests = await Removal.find().sort({ at: -1 }).limit(50).lean();
    result.extra = '<article class="panel"><h2>Pending account deletions</h2>' +
      (requests.length ? (await Promise.all(requests.map(async r => {
        const account = await mongoose.model("User").findById(r.account).select("email");
        return `<details><summary>${esc(account?.email || "Unavailable account")}</summary><p>${esc(r.reason)} · Requested by ${esc(r.requestedBy)}</p>
          <form class="grant" action="/dashboard/settings/removals" method="post">${token}${password}
          <input type="hidden" name="id" value="${r._id}"><button name="decision" value="reject">Reject</button>
          <button name="decision" value="approve">Approve permanent deletion</button></form></details>`;
      }))).join("") : "<p>No pending requests.</p>") + "</article>";
  }
  return result;
}

function install(app, auth, limit, confirm, Settings) {
  const owner = (req, res, next) => req.user.role === "systemadmin" ? next() : res.sendStatus(403);
  const secured = [auth, owner, limit];
  app.get("/dashboard/settings/report", auth, owner, async (req, res) => {
    const counts = (name, key) => mongoose.model(name).aggregate([{ $group: { _id: "$" + key, count: { $sum: 1 } } }]);
    res.attachment("verigig-report.json").json({ at: new Date(), accounts: await counts("User", "role"),
      jobs: await counts("Job", "state"), authentication: await counts("AuthEvent", "type") });
  });
  app.post("/dashboard/settings/backup", secured, async (req, res) => {
    const key = req.body.passphrase;
    if (typeof key !== "string" || key.length < 16 || key.length > 150 || key === req.body.currentPassword) return res.sendStatus(400);
    if (!await confirm(req, res)) return;
    const backup = await require("./backup").create(mongoose.connection.db, key);
    res.attachment("verigig-" + Date.now() + ".vgb").send(backup);
  });
  app.post("/dashboard/settings/options", secured, async (req, res) => {
    const { tab, intent, revision } = req.body;
    if (typeof tab !== "string" || !["reset", "save"].includes(intent)) return res.sendStatus(400);
    if (revision !== String(req.settings?.revision || 0)) return res.status(409).send("Settings changed. Refresh the page.");
    const options = policy.parse(tab, req.body, req.config);
    if (!options) return res.status(400).send("Check the values, budget limits, categories and recommendation weights.");
    if (!await confirm(req, res)) return;
    if (!await policy.save(Settings, req, { options })) return res.sendStatus(409);
    req.session.notice = intent === "reset" ? "Section defaults restored." : "Settings saved.";
    res.redirect(303, "/dashboard/settings?tab=" + tab);
  });
  app.post("/dashboard/settings/removals", secured, async (req, res) => {
    if (!mongoose.isObjectIdOrHexString(req.body.id) || !["approve", "reject"].includes(req.body.decision)) return res.sendStatus(400);
    if (!await confirm(req, res)) return;
    const request = await Removal.findOneAndDelete({ _id: req.body.id, at: { $gt: new Date(Date.now() - 7 * policy.day) } });
    if (!request) return res.sendStatus(409);
    if (req.body.decision === "approve") {
      const User = mongoose.model("User");
      const filter = { _id: new mongoose.Types.ObjectId(request.account), role: { $in: ["freelancer", "client"] }, sessionVersion: request.version };
      const account = await User.findOne(filter).select("role");
      if (!account) return res.sendStatus(409);
      const event = { at: new Date(), actor: req.user.id, action: "delete", role: account.role, reason: request.reason, permissions: [] };
      if (!(await User.collection.updateOne(filter, deletionUpdate(event))).modifiedCount) return res.sendStatus(409);
      await mongoose.model("Credential").deleteMany({ owner: request.account });
    }
    res.redirect(303, "/dashboard/settings?tab=access");
  });
}
module.exports = { Notice, Removal, install, view, deletionUpdate, cleanup, notify };
