const labels = require("./features").moderator;

// Each sample can be read and acted on independently of the other grants.
const cases = new Map([
  ["credentials", ["VG-209 · Web development certificate", "The portfolio lists a 2025 certificate. Issuer confirmation is outstanding.", ["Request confirmation", "Refer for verification"]]],
  ["documents", ["VG-211 · Supporting document", "The certificate lists reference WD-1248. The issuer register lists WD-1248 for the same holder and date.", ["Verified", "Request replacement"]]],
  ["reportedUsers", ["VG-216 · Reported client", "A freelancer reported a request to pay a deposit outside VeriGig before an interview.", ["Escalate account", "Dismiss report"]]],
  ["reportedProjects", ["VG-217 · Duplicate listing", "Two listings share the same brief and budget but use different client profiles.", ["Request clarification", "Escalate listing", "Dismiss report"]]],
  ["disputes", ["VG-205 · Delivery dispute", "The client says the final build is incomplete. The freelancer says the agreed booking flow was delivered.", ["Request client statement", "Request freelancer statement", "Refer for resolution"]]],
  ["evidence", ["VG-205 · Milestone evidence", "Acceptance requires a booking and a cancellation. The recording shows a booking confirmation but no cancellation.", ["Evidence sufficient", "Request more evidence"]]],
  ["resolutions", ["VG-205 · Resolution recommendation", "Record a proposed next step for the delivery dispute. No escrow or payment changes are made.", ["Request revision", "Recommend acceptance", "Refer to arbitration"]]],
  ["resolutionHistory", ["VG-198 · Closed dispute", "Both parties accepted a revised milestone after mediation."]]
]);

function hasCases(permissions) {
  return permissions?.some(key => cases.has(key));
}

function validDecision(key, decision) {
  return cases.get(key)?.[2]?.includes(decision) === true;
}

function renderCases({ user, csrf, esc }) {
  const panels = [];
  for (const [key, [title, description, options]] of cases) {
    if (!user.permissions.includes(key)) continue;
    const records = (user.practiceReviews || []).filter(item =>
      item.key === (key === "resolutionHistory" ? "resolutions" : key));
    const results = (options ? records.slice(-1) : records).map(item =>
      `<p><strong>${esc(item.decision)}</strong> · ${item.at.toLocaleString("en-PH", { timeZone: "Asia/Manila" })}</p>`).join("");
    panels.push(`<article class="panel"><small>${labels[key]}</small><h2>${title}</h2><p>${description}</p>
      ${results ? `<h3>${options ? "Latest review" : "VG-205 recommendations"}</h3>${results}` : ""}
      ${options ? `<form class="grant" action="/dashboard/cases" method="post">
        <input type="hidden" name="csrf" value="${csrf}">
        <input type="hidden" name="key" value="${key}">
        <label>Review outcome<select name="decision" required><option value="">Choose an outcome</option>
          ${options.map(value => `<option>${value}</option>`).join("")}</select></label>
        <button>Save sample review</button></form>` : ""}</article>`);
  }
  return `<h2>VeriGig · Sample cases</h2><p>Only you can see your last 50 sample reviews. Times are shown in Manila time. No live accounts, credentials or payments are changed.</p>
    <div class="panels">${panels.join("")}</div>`;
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

module.exports = { hasCases, validDecision, renderCases, signInAlerts };
