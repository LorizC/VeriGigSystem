const mongoose = require("mongoose");
const privacy = require("./market-privacy");
const schema = new mongoose.Schema({
  account: String, reporter: String, reason: String, status: { type: String, default: "Pending" },
  reviewer: String, reviewedAt: Date,
}, { timestamps: true });
schema.index({ account: 1, reporter: 1 }, { unique: true, partialFilterExpression: { status: "Pending" } });
schema.index({ status: 1, createdAt: 1 });
const AccountReport = mongoose.model("AccountReport", schema);
const pending = id => ({ status: "Pending", account: { $ne: id }, reporter: { $ne: id } });

const issueTopics = ["Something isn't working", "Escrow or payments", "Account or sign-in", "Safety or misuse", "Suggestion", "Other"];

function install(app, authenticated, rateLimit) {
  app.post("/dashboard/issue-reports", authenticated, rateLimit({
    windowMs: 60000, limit: 5, keyGenerator: req => req.user.id,
  }), async (req, res) => {
    const { reason, topic, page } = req.body;
    if (typeof reason !== "string" || !reason.trim() || reason.length > 500) return res.sendStatus(400);
    // The Settings popup adds a topic and an optional page; both go in front of the description.
    if (topic !== undefined && !issueTopics.includes(topic)) return res.sendStatus(400);
    if (page !== undefined && (typeof page !== "string" || page.length > 80)) return res.sendStatus(400);
    const where = typeof page === "string" && page.trim() ? " · " + page.trim().replace(/\s+/g, " ") : "";
    const text = (topic ? `[${topic}${where}] ` : "") + reason.trim();
    try {
      // No target account means one pending platform issue per reporter.
      await AccountReport.create({ reporter: req.user.id, reason: text.slice(0, 600) });
      req.session.notice = "Report sent to moderators.";
    } catch (error) {
      if (error.code !== 11000) throw error;
      req.session.notice = "Your previous platform report is still pending. This report was not sent.";
    }
    res.redirect(303, "/dashboard/preferences");
  });
  app.post("/dashboard/account-reports", authenticated, rateLimit({
    windowMs: 60000, limit: 5, keyGenerator: req => req.user.id,
  }), async (req, res) => {
    const user = req.user;
    if (!privacy.roles.includes(user.role)) return res.sendStatus(403);
    const { account, reason } = req.body;
    if (!mongoose.isObjectIdOrHexString(account) || typeof reason !== "string" || !reason.trim() || reason.length > 500)
      return res.sendStatus(400);
    const visible = await privacy.profiles(mongoose.model("Job"), user, [account], { detail: true });
    if (!visible.has(account)) return res.sendStatus(404);
    try {
      await AccountReport.create({ account, reporter: user.id, reason: reason.trim() });
      req.session.notice = "Account report sent to moderators.";
    } catch (error) {
      if (error.code !== 11000) throw error;
      req.session.notice = "You already have a pending report for this account.";
    }
    res.redirect(303, "/dashboard/member?role=" + privacy.other(user.role) + "&id=" + account);
  });
  app.post("/dashboard/account-reports/review", authenticated, async (req, res) => {
    const user = req.user;
    if (user.role !== "moderator" || !user.permissions.includes("reportedUsers")) return res.sendStatus(403);
    const { id, status } = req.body;
    if (!mongoose.isObjectIdOrHexString(id) || !["Reviewed","Dismissed"].includes(status)) return res.sendStatus(400);
    const result = await AccountReport.updateOne({ _id: id, ...pending(user.id) },
      { $set: { status, reviewer: user.id, reviewedAt: new Date() } });
    if (!result.modifiedCount) return res.sendStatus(409);
    req.session.notice = "Report closed. The account is unchanged.";
    res.redirect(303, "/dashboard/cases#cases");
  });
}

function panel(rows, csrf, esc) {
  return `<article class="panel"><h2>Reported accounts and platform issues</h2>
    ${rows.length ? "<p>Oldest pending reports first. Closing a report does not change account access.</p>" : "<p>No pending reports.</p>"}
    ${rows.map(row => `<details><summary>${row.account ? "Account " + esc(row.account) : "Platform issue"} · ${row.createdAt.toLocaleDateString("en-PH", { timeZone: "Asia/Manila" })}</summary>
      <p>${esc(row.reason)}</p>
      <form method="post" action="/dashboard/account-reports/review" class="report-actions">
        <input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="id" value="${row._id}">
        <button name="status" value="Reviewed">Mark reviewed</button><button name="status" value="Dismissed">Dismiss</button>
      </form></details>`).join("")}</article>`;
}

module.exports = { AccountReport, pending, install, panel, issueTopics };
