const caseKeys = ["credentials", "documents", "reportedUsers", "reportedProjects", "disputes", "evidence", "resolutions", "resolutionHistory"];
const hasCases = permissions => permissions?.some(key => caseKeys.includes(key));

async function load(section, user, Job, Credential) {
  if (["metrics", "reports"].includes(section)) {
    const counts = await Job.aggregate([
      { $match: { parent: null, invited: null } },
      { $group: { _id: "$state", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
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
  if (review.counts) return `<div class="intro"><h2>Published job metrics</h2><button id="print-report">Print or save as PDF</button></div>
    <article class="panel"><h2>Findings</h2>${review.counts.map(row =>
      `<p>${esc(row._id)} · ${row.count}</p>`).join("") || "<p>No published jobs yet.</p>"}</article>`;
  const has = key => user.permissions.includes(key);
  const panels = [];
  if (review.credentials) {
    const heading = [has("queue") && "Review queue", (has("verification") || has("credentials")) && "Verification records"].filter(Boolean).join(" · ");
    const rows = review.credentials;
    const statuses = [...new Set(rows.map(row => row.status))];
    panels.push(`<article class="panel"><h2>${heading}</h2><p>Up to 50 recent credential submissions.</p>
      ${rows.length ? `<label>Status<select><option value="">All records</option>${statuses.map(s => `<option>${esc(s)}</option>`).join("")}</select></label>
      ${rows.map(row => `<p data-view="${esc(row.status)}">${esc(row.kind)} · ${esc(row.status)}</p>`).join("")}` : "<p>No credential submissions yet.</p>"}</article>`);
  }
  if (has("reportedProjects")) panels.push('<article class="panel"><a href="/dashboard/project-reports">Review project reports</a></article>');
  if (has("reportedUsers")) panels.push('<article class="panel"><h2>Reported accounts</h2><p>No account reports available.</p></article>');
  if (["disputes","evidence","resolutions","resolutionHistory"].some(has))
    panels.push('<article class="panel"><a href="/dashboard/disputes">Escrow disputes and resolution history</a></article>');
  if (has("guidance")) panels.push("<article class='panel'><h2>Review guidance</h2><p>Compare each credential with the issuing organization’s records. Verify the holder, issue date and expiry before approving a document.</p></article>");
  return `<div class="proposal panels">${panels.join("")}</div>`;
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
    ${rows.map(row => `<p><strong>${esc(row.account.email)}</strong> · ${row.count} failures · ${row.last.toLocaleTimeString("en-PH", { timeZone: "Asia/Manila" })}</p>`).join("") || "<p>No recent alerts.</p>"}</article>`;
}

module.exports = { hasCases, load, render, signInAlerts };
