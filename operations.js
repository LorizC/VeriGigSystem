const mongoose = require("mongoose");
const logs = () => require("./system-logs");
const policy = require("./system-settings");
const { passwordCharacters } = require("./input-rules");
const Notice = mongoose.model("Notice", new mongoose.Schema({
  account: String, message: String, audience: { type: [String], default: undefined }, author: String, authorRole: String,
  at: { type: Date, default: Date.now, expires: 2592000 },
}));
const Removal = mongoose.model("Removal", new mongoose.Schema({
  account: { type: String, unique: true }, requestedBy: String, reason: String, version: Number,
  at: { type: Date, default: Date.now, expires: 604800 },
}));

// A notification's title, from what happened. Works for notices saved before titles existed too.
const noticeTitles = [
  [/^New message from/, "New message"],
  [/^Booking request updated/, "Booking request updated"],
  [/^Booking request for/, "New booking request"],
  [/^Changes requested for/, "Booking changes requested"],
  [/ · Awaiting deposit$/, "Booking accepted"],
  [/ · Declined$/, "Booking declined"],
  [/ · Withdrawn$/, "Booking withdrawn"],
  [/^Deposit recorded/, "Milestone funded"],
  [/^Submission recorded/, "Milestone submitted"],
  [/^Revision requested recorded/, "Changes requested"],
  [/^Release recorded/, "Payment released"],
  [/^Dispute opened recorded/, "Dispute opened"],
  [/^Settlement recorded/, "Dispute settled"],
  [/^Dispute withdrawn recorded/, "Dispute withdrawn"],
  [/^Dispute closed without settlement recorded/, "Dispute closed"],
  [/^Dispute update recorded/, "Dispute updated"],
  [/^Evidence (removal )?recorded/, "Dispute evidence updated"],
  [/^Milestone review overdue/, "Milestone review overdue"],
  [/^Drop requested for/, "Drop requested"],
  [/^Drop request withdrawn for/, "Drop request withdrawn"],
  [/^Drop request declined for/, "Drop request declined"],
  [/^Project dropped:/, "Project dropped"],
  [/^New proposal for/, "New proposal"],
  [/^You were selected for/, "You were hired"],
  [/wasn't selected$/, "Proposal not selected"],
  [/^New offer for/, "New offer"],
  [/^Offer accepted/, "Offer accepted"],
  [/^Offer declined/, "Offer declined"],
  [/^A listing you applied to was removed/, "Listing removed"],
  [/^A listing you applied to was updated/, "Listing updated"],
  [/^A new posting matches/, "New matching project"],
  [/^Credential review completed/, "Credential reviewed"],
  [/^Google sign-in was linked/, "Google sign-in linked"],
  [/^Sign-in temporarily locked/, "Sign-in locked"],
  [/deletion request was declined/, "Deletion request declined"],
];
// Where a notification leads: the page the person acts on. Worked out from the message,
// so notices saved before links existed open the right page too. Announcements have none.
function noticeLink(notice, role) {
  if (notice.authorRole) return "";
  const m = notice.message || "", client = role === "client";
  const rules = [
    [/^New message from/, "/dashboard/inbox"],
    [/^Booking request|^Changes requested for| · (Awaiting deposit|Declined|Withdrawn)$/, "/dashboard/bookings"],
    [/recorded for |^Milestone review overdue|^Submission details added|^Drop request|^Project dropped:/, "/dashboard/contracts"],
    [/^New proposal for|^Offer declined/, "/dashboard/applicants"],
    [/^Offer accepted|^You were selected for/, "/dashboard/contracts"],
    [/wasn't selected$|^New offer for|^A listing you applied to/, "/dashboard/applications"],
    [/^A new posting matches/, "/dashboard/board"],
    [/^Credential review completed/, "/credentials"],
    [/^Google sign-in|^Sign-in temporarily locked|opened on a phone with a sign-in link/, "/dashboard/preferences#security"],
    [/deletion request/, "/dashboard/preferences#security"],
  ];
  const link = rules.find(([pattern]) => pattern.test(m))?.[1] || "";
  // Role pages: freelancers have no proposals page, clients no job board or applications.
  if (client && ["/dashboard/applications", "/dashboard/board", "/credentials"].includes(link)) return "";
  if (!client && link === "/dashboard/applicants") return "";
  if (["moderator", "systemadmin"].includes(role) && !link.startsWith("/dashboard/preferences")) return "";
  return link;
}
const staffNames = { systemadmin: "System Admin", superadmin: "System Admin", moderator: "Moderator", admin: "Moderator" };
function noticeTitle(notice) {
  if (notice.authorRole) return (staffNames[notice.authorRole] || "Staff") + " announcement";
  return noticeTitles.find(([pattern]) => pattern.test(notice.message || ""))?.[1] || "Account update";
}

async function notify(config, account, type, message, transport) {
  if (!config[type] || !account) return;
  try {
    if (config.inApp) await Notice.create({ account, message });
    if (config.emailUpdates && transport) {
      const recipient = await mongoose.model("User").findOne({ _id: account, emailVerified: { $ne: false }, role: { $ne: "deleted" } }).select("email");
      if (recipient) await transport.sendMail({ from: process.env.SMTP_FROM, to: recipient.email,
        subject: "VeriGig · " + noticeTitle({ message }), text: message });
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
  const due = await users.find({ suspended: true, suspendedUntil: { $lte: new Date() } }).select("email").limit(500).lean();
  if (due.length) {
    const ended = await users.updateMany({ _id: { $in: due.map(u => u._id) }, suspended: true },
      { $set: { suspended: false }, $unset: { suspendedUntil: 1 }, $inc: { sessionVersion: 1 } });
    if (ended.modifiedCount) for (const account of due) await logs().record({ actor: "system", category: "accounts", action: "auto-reactivate",
      target: String(account._id), targetLabel: account.email, details: "Suspension period ended" });
  }
  if (options.logDays > 0) await mongoose.model("AuthEvent").deleteMany({ at: { $lt: new Date(Date.now() - policy.day * options.logDays) } });
  if (options.deletedDays > 0) {
    const purged = await users.collection.deleteMany({ role: "deleted", deletedAt: { $lt: new Date(Date.now() - policy.day * options.deletedDays) } });
    if (purged.deletedCount) await logs().record({ actor: "system", category: "accounts", action: "purge",
      details: `${purged.deletedCount} deleted ${purged.deletedCount === 1 ? "account" : "accounts"} removed after ${options.deletedDays} days` });
  }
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
  if (tab === "access") result.extra = '<a href="/dashboard/accounts#deletions">Manage deletion requests →</a>';
  if (tab === "recommendations") result.extra = '<a href="/dashboard/ai-matching">Open Performance →</a>';
  return result;
}

// Accounts that can ask to be deleted: clients and freelancers. Staff accounts cannot.
const deletableRoles = ["client", "freelancer"];
// Pending requests a moderator may decide: a client's or freelancer's own request, in the
// moderator's city (dashboard-pages.js monitoringCity), never one the moderator raised.
async function moderatorRequests(moderator) {
  const pending = await Removal.find({ at: { $gt: new Date(Date.now() - 7 * policy.day) }, requestedBy: { $ne: moderator.id } })
    .sort({ at: 1, _id: 1 }).limit(500).lean();
  const own = pending.filter(r => r.account === r.requestedBy && mongoose.isObjectIdOrHexString(r.account));
  const allowed = new Set((await mongoose.model("User").find({ _id: { $in: own.map(r => r.account) }, role: { $in: deletableRoles },
    ...require("./dashboard-pages").monitoringCity(moderator) }).select("_id").lean()).map(u => String(u._id)));
  return own.filter(r => allowed.has(r.account));
}
async function removalPanel(req, esc, { moderator } = {}) {
  const base = moderator ? "/dashboard/users" : "/dashboard/accounts";
  let total, page, rows;
  if (moderator) {
    const all = await moderatorRequests(moderator);
    total = all.length;
    page = Math.min(Math.max(1, Math.ceil(total / 10)), Math.max(1, parseInt(req.query.requests, 10) || 1));
    rows = all.slice((page - 1) * 10, page * 10);
  } else {
    const filter = { at: { $gt: new Date(Date.now() - 7 * policy.day) } };
    total = await Removal.countDocuments(filter);
    page = Math.min(Math.max(1, Math.ceil(total / 10)), Math.max(1, parseInt(req.query.requests, 10) || 1));
    rows = await Removal.find(filter).sort({ at: 1, _id: 1 }).skip((page - 1) * 10).limit(10).lean();
  }
  const pages = Math.max(1, Math.ceil(total / 10));
  const ids = rows.flatMap(r => [r.account, r.requestedBy]).filter(id => mongoose.isObjectIdOrHexString(id));
  const users = await mongoose.model("User").find({ _id: { $in: ids } }).select("name email role sessionVersion").lean();
  const lookup = new Map(users.map(u => [String(u._id), u]));
  const link = (n, label) => `<a href="${base}?requests=${n}#deletions">${label}</a>`;
  const html = `<article class="panel deletion-queue"><h2>Deletion requests</h2>
    <p>${moderator ? "Clients and freelancers who asked to close their account. " : ""}Requests expire after seven days. Accounts with active escrow cannot be deleted.</p>
    <div class="results"><strong>${total} pending</strong> · Oldest first
      ${page > 1 ? link(page - 1, "Previous") : ""}${page < pages ? link(page + 1, "Next") : ""}</div>
    ${rows.map(r => {
      const account = lookup.get(r.account);
      const valid = account && deletableRoles.includes(account.role) && (account.sessionVersion ?? 0) === r.version;
      const requester = r.account === r.requestedBy ? "account owner" : esc(lookup.get(r.requestedBy)?.name || r.requestedBy);
      const roleName = { client: "Client", freelancer: "Freelancer" }[account?.role] || "";
      return `<details><summary>${esc(account?.name || "Unavailable account")} · ${esc(account?.email || "")}${roleName ? ` · ${roleName}` : ""}</summary>
        <p>${esc(r.reason)} · Requested by ${requester}</p>
        <p>Submitted ${r.at.toLocaleString("en-PH", { timeZone: "Asia/Manila" })} · Manila time</p>
        ${valid ? "" : "<p>The account has changed. Reject this outdated request.</p>"}
        <form action="${base}/removals" method="post">
          <input type="hidden" name="csrf" value="${req.session.csrf}">
          <input type="hidden" name="id" value="${r._id}">
          <label>Your current password<input type="password" name="currentPassword" required autocomplete="current-password" maxlength="50"></label>
          <div><button name="decision" value="reject">Reject</button>
          ${valid ? '<button name="decision" value="approve">Approve permanent deletion</button>' : ""}</div>
        </form></details>`;
    }).join("") || "<p>No pending requests.</p>"}</article>`;
  return { html, total, page };
}

function activeEscrow(account) {
  return mongoose.model("Job").exists({
    $or: [{ owner: account }, { worker: account }],
    state: { $in: ["In progress", "Submitted", "Revision requested", "Disputed"] },
  });
}

async function cleanDeletedAccount(account) {
  await require("./credentials").removeOwner(account);
  await require("./skill-learning").forgetOwner(account);
  await mongoose.model("Job").updateMany({ owner: account, state: "Open" }, { $set: { state: "Closed" } });
  await Removal.deleteOne({ account });
}

function install(app, auth, limit, confirm, Settings) {
  const owner = (req, res, next) => req.user.role === "systemadmin" ? next() : res.sendStatus(403);
  const secured = [auth, owner, limit];
  app.post("/dashboard/announcements", auth, limit, async (req, res) => {
    if (!req.pages.some(([key]) => key === "announcements")) return res.sendStatus(403);
    if (!req.config.inApp) return res.status(409).send("In-app notifications are disabled.");
    const { message } = req.body;
    const audience = [...new Set([].concat(req.body.audience))];
    if (!audience.length || audience.some(key => !["all", "client", "freelancer", "moderator"].includes(key)) ||
        (audience.includes("all") && audience.length > 1) ||
        typeof message !== "string" || !message.trim() || message.trim().length > 500) return res.sendStatus(400);
    await Notice.create({ audience, message: message.trim(), author: req.user.id, authorRole: req.user.role });
    await logs().record({ actor: req.user.id, category: "content", action: "announcement", targetLabel: "Audience · " + audience.join(", "),
      details: message.trim().slice(0, 200) });
    req.session.notice = "Announcement posted.";
    res.redirect(303, "/dashboard/announcements");
  });
  app.post("/dashboard/deletion-request", auth, limit, async (req, res) => {
    if (!deletableRoles.includes(req.baseRole)) return res.sendStatus(403);
    const account = req.user.id;
    if (req.body.action === "withdraw") {
      const result = await Removal.deleteOne({ account, requestedBy: account });
      if (!result.deletedCount) return res.sendStatus(409);
      await logs().record({ actor: account, category: "accounts", action: "deletion-withdrawn", target: account, targetLabel: req.user.email, details: "Withdrawn by the account owner" });
      req.session.notice = "Deletion request withdrawn.";
    } else {
      if (req.body.action !== "request") return res.sendStatus(400);
      if (!await confirm(req, res)) return;
      await Removal.deleteOne({ account, requestedBy: account, $or: [
        { version: { $ne: req.session.version } }, { at: { $lte: new Date(Date.now() - 7 * policy.day) } },
      ] });
      try {
        await Removal.create({ account, requestedBy: account, version: req.session.version, reason: "Voluntary account closure" });
        await logs().record({ actor: account, category: "accounts", action: "deletion-requested", target: account, targetLabel: req.user.email,
          reason: "Voluntary account closure", details: "Requested by the account owner" });
      } catch (err) {
        if (err.code !== 11000) throw err;
        return res.status(409).send("A deletion request is already pending.");
      }
      req.session.notice = "Deletion requested. A System Admin will review it.";
    }
    res.redirect(303, "/dashboard/preferences#password");
  });
  app.get("/dashboard/settings/report", auth, owner, async (req, res) => {
    const counts = (name, key) => mongoose.model(name).aggregate([{ $group: { _id: "$" + key, count: { $sum: 1 } } }]);
    await logs().record({ actor: req.user.id, category: "security", action: "report", details: "Account, project and sign-in totals" });
    res.attachment("verigig-report.json").json({ at: new Date(), accounts: await counts("User", "role"),
      jobs: await counts("Job", "state"), authentication: await counts("AuthEvent", "type") });
  });
  // TESTING ONLY, NOT FINAL: clears what the AI learned from VeriGig activity (skill-learning.js).
  app.post("/dashboard/settings/skill-learning/reset", secured, async (req, res) => {
    if (!await confirm(req, res)) return;
    await require("./skill-learning").reset();
    await logs().record({ actor: req.user.id, category: "settings", action: "skill-learning-reset", details: "Learned skill data cleared" });
    req.session.notice = "What the AI learned from VeriGig activity was reset. The trained models are unchanged.";
    res.redirect(303, "/dashboard/ai-matching");
  });
  app.post("/dashboard/settings/backup", secured, async (req, res) => {
    const key = req.body.passphrase;
    if (typeof key !== "string" || key.length < 16 || key.length > 150 || key === req.body.currentPassword) return res.sendStatus(400);
    if (!await confirm(req, res)) return;
    const backup = await require("./backup").create(mongoose.connection.db, key);
    await logs().record({ actor: req.user.id, category: "security", action: "backup", details: "Encrypted database backup" });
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
  // System Admins decide every request; moderators with "deleteUsers" decide users' own requests in
  // their city (moderatorRequests), from User monitoring.
  const decider = (req, res, next) => req.user.role === "systemadmin" ||
    (req.user.role === "moderator" && req.user.permissions?.includes("deleteUsers") && req.path === "/dashboard/users/removals") ? next() : res.sendStatus(403);
  app.post(["/dashboard/accounts/removals", "/dashboard/settings/removals", "/dashboard/users/removals"], auth, decider, limit, async (req, res) => {
    if (!mongoose.isObjectIdOrHexString(req.body.id) || !["approve", "reject"].includes(req.body.decision)) return res.sendStatus(400);
    if (!await confirm(req, res)) return;
    const staff = req.user.role === "moderator";
    const request = staff ? (await moderatorRequests(req.user)).find(r => String(r._id) === req.body.id)
      : await Removal.findOne({ _id: req.body.id, at: { $gt: new Date(Date.now() - 7 * policy.day) } });
    if (!request) return res.sendStatus(staff ? 403 : 409);
    if (req.body.decision === "approve" && await activeEscrow(request.account))
      return res.status(409).send("Settle active escrow before approving account deletion. The request is still pending.");
    // A withdrawal or replacement during review must invalidate this decision.
    if (!(await Removal.deleteOne({ _id: request._id, at: request.at, requestedBy: request.requestedBy })).deletedCount)
      return res.sendStatus(409);
    if (req.body.decision === "approve") {
      const User = mongoose.model("User");
      const filter = { _id: new mongoose.Types.ObjectId(request.account), role: { $in: deletableRoles }, sessionVersion: request.version };
      const account = await User.findOne(filter).select("role");
      if (!account) return res.sendStatus(409);
      const event = { at: new Date(), actor: req.user.id, action: "delete", role: account.role, reason: request.reason, permissions: [] };
      if (!(await User.collection.updateOne(filter, deletionUpdate(event))).modifiedCount) return res.sendStatus(409);
      await cleanDeletedAccount(request.account);
    } else {
      const account = await mongoose.model("User").findById(request.account).select("email").lean();
      await logs().record({ actor: req.user.id, category: "accounts", action: "deletion-rejected", target: request.account,
        targetLabel: account?.email, reason: request.reason, details: "Account remains open" });
    }
    if (req.body.decision !== "approve" && request.account === request.requestedBy && req.config.inApp) {
      await Notice.create({ account: request.account, message: "Your account deletion request was declined. Your account remains open." });
    }
    req.session.notice = req.body.decision === "approve" ? "Account deleted." : "Deletion request rejected.";
    res.redirect(303, (staff ? "/dashboard/users" : "/dashboard/accounts") + "#deletions");
  });
}
module.exports = { Notice, Removal, noticeTitle, noticeLink, install, view, deletionUpdate, cleanup, notify, removalPanel, activeEscrow, cleanDeletedAccount };
