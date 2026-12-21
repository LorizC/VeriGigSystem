const caseKeys = ["credentials", "documents", "reportedUsers", "reportedProjects", "disputes", "evidence", "resolutions", "resolutionHistory"];
const hasCases = permissions => permissions?.some(key => caseKeys.includes(key));

async function load(section, user, Job, Credential) {
  if (section === "overview" && user.permissions.some(key => key === "metrics" || key === "reports")) {
    const counts = await Job.aggregate([
      { $match: { parent: null, invited: null } },
      { $group: { _id: "$state", count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
    ]);
    return { counts };
  }
  if (!["cases", "queue", "verification", "guidance"].includes(section)) return;
  const has = key => user.permissions.includes(key);
  const review = {};
  if (has("queue") || has("credentials") || has("verification")) {
    review.credentials = await Credential.find({ owner: { $ne: user.id } })
      .select("kind status updatedAt").sort({ updatedAt: -1 }).limit(50).lean();
  }
  return review;
}

function render({ user, review, esc }) {
  const has = key => user.permissions.includes(key);
  const panels = [];
  let queue = "";
  if (review.credentials) {
    const heading = has("queue") ? "Review queue" : "Verification records";
    const rows = review.credentials;
    const statuses = [...new Set(rows.map(row => row.status))];
    queue = `<article class="panel review-queue"><h2>${heading}</h2>
      <p>Track the status of the 50 most recent credential submissions.</p>
      ${rows.length ? `<label>Status<select><option value="">All records</option>${statuses.map(s => `<option>${esc(s)}</option>`).join("")}</select></label>
      <div class="review-records">${rows.map(row => `<div data-view="${esc(row.status)}"><span>${esc(row.kind)}</span><strong>${esc(row.status)}</strong></div>`).join("")}</div>` : "<p>No credential submissions yet.</p>"}</article>`;
  }
  if (has("reportedProjects")) panels.push('<article class="panel"><a href="/dashboard/project-reports">Review project reports</a><p>Check job postings that users have flagged.</p></article>');
  if (has("reportedUsers")) panels.push('<article class="panel"><h2>Reported accounts</h2><p>No account reports available.</p></article>');
  if (["disputes","evidence","resolutions","resolutionHistory"].some(has))
    panels.push('<article class="panel"><a href="/dashboard/disputes">Escrow disputes and resolution history</a><p>Follow disagreements over work, milestones, or payment between clients and freelancers.</p></article>');
  const guidance = has("guidance") ? `<div class="review-actions"><article class="panel"><h2>Review guidance</h2>
    <p>Compare the freelancer’s name, issue date, and expiry date with the issuer’s records before verifying a document.</p></article></div>` : "";
  return {
    cases: panels.length ? `<div class="review-actions">${panels.join("")}</div>` : "",
    credentials: queue || guidance ? `<div class="proposal review-layout">${queue}${guidance}</div>` : "",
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
