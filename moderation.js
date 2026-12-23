const caseKeys = ["credentials", "documents", "reportedUsers", "reportedProjects", "disputes", "evidence", "resolutions", "resolutionHistory"];
const hasCases = permissions => permissions?.some(key => caseKeys.includes(key));

async function load(section, user) {
  if (!["cases", "queue", "verification", "guidance"].includes(section)) return;
  const has = key => user.permissions.includes(key);
  const review = {};
  if (has("reportedUsers")) {
    const { AccountReport, pending } = require("./account-reports");
    review.accounts = await AccountReport.find(pending(user.id)).sort({ createdAt: 1 }).limit(30).select("account reason createdAt").lean();
  }
  return review;
}

function render({ user, review, esc, csrf }) {
  const has = key => user.permissions.includes(key);
  const panels = [];
  const accounts = has("reportedUsers") ? require("./account-reports").panel(review.accounts, csrf, esc) : "";
  if (has("reportedProjects")) panels.push('<a href="/dashboard/project-reports"><strong>Review project reports</strong><span>Flagged job postings</span></a>');
  if (["disputes","evidence","resolutions","resolutionHistory"].some(has))
    panels.push('<a href="/dashboard/disputes"><strong>Escrow disputes and resolution history</strong><span>Milestones, payments and settlement decisions</span></a>');
  const links = panels.length ? `<nav class="panel case-links" aria-label="Case queues"><h2>Case queues</h2>${panels.join("")}</nav>` : "";
  const guidance = has("guidance") ? `<div class="review-actions"><article class="panel"><h2>Review guidance</h2>
    <p>Compare the freelancer’s name, issue date, and expiry date with the issuer’s records before verifying a document.</p></article></div>` : "";
  return {
    cases: accounts || links ? `<div class="case-overview">${accounts}${links}</div>` : "",
    credentials: guidance ? `<div class="proposal review-layout">${guidance}</div>` : "",
  };
}

async function signInAlerts(events, esc) {
  const rows = await events.aggregate([
    { $match: { type: "failed", role: { $in: ["client", "freelancer", "user"] },
      at: { $gte: new Date(Date.now() - 15 * 60000) } } },
    { $group: { _id: "$account", count: { $sum: 1 }, last: { $max: "$at" } } },
    { $match: { count: { $gte: 3 } } },
    { $lookup: { from: "users", localField: "_id", foreignField: "_id",
      pipeline: [{ $match: { role: { $in: ["client", "freelancer"] } } }, { $project: { email: 1 } }], as: "account" } },
    { $unwind: "$account" }, { $sort: { last: -1 } }, { $limit: 20 },
  ]);
  return `<article class="panel"><h2>Sign-in alerts</h2>
    <p>Up to 20 freelancer or client accounts with at least 3 failed sign-ins in the past 15 minutes. Times are shown in Manila time.</p>
    ${rows.map(row => `<div class="signin-alert"><strong>${esc(row.account.email)}</strong>
      <span>${row.count} failed attempts</span>
      <time datetime="${row.last.toISOString()}">Last attempt · ${row.last.toLocaleTimeString("en-PH", { timeZone: "Asia/Manila" })}</time>
    </div>`).join("") || "<p>No recent alerts.</p>"}</article>`;
}

module.exports = { hasCases, load, render, signInAlerts };
