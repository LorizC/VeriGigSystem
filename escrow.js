const mongoose = require("mongoose");
const { execute } = require("./escrow-chain");
const Failure = mongoose.model("EscrowFailure", new mongoose.Schema({
  job: String, at: Date, action: String, reason: String,
}));
const actions = ["fund", "deliver", "revise", "accept", "dispute", "evidence", "recommend", "resolve", "claim", "unclaim"];
const active = ["In progress", "Submitted", "Revision requested"];
const outcomes = { fund: "In progress", deliver: "Submitted", revise: "Revision requested",
  accept: "Completed", dispute: "Disputed", resolve: "Resolved" };
const labels = { fund: "Deposit", deliver: "Submission", revise: "Revision requested",
  accept: "Release", dispute: "Dispute opened", resolve: "Settlement" };
const credits = value => (value / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const time = value => value.toLocaleString("en-PH", { timeZone: "Asia/Manila" });

async function transition(Job, req, res, note, done) {
  const { id, role, permissions } = req.user;
  const { action, job, block, version, percent } = req.body;
  const config = req.config;
  const due = days => new Date(Date.now() + days * 86400000);
  const review = ["recommend", "resolve", "claim", "unclaim"].includes(action);
  if (config.pauseEscrow && ["fund", "accept", "deliver", "revise", "resolve"].includes(action))
    return res.status(409).send("Escrow is temporarily paused.");
  const filter = { _id: job, worker: { $exists: true } };
  if (review) {
    if (role !== "moderator" || !permissions.includes(action === "resolve" ? "authorizeEscrow" : "resolutions"))
      return res.sendStatus(403);
    Object.assign(filter, { owner: { $ne: id }, worker: { $exists: true, $ne: id } });
  } else if (role === "client" && action !== "deliver") filter.owner = id;
  else if (role === "freelancer" && ["deliver", "dispute", "evidence"].includes(action)) filter.worker = id;
  else return res.sendStatus(403);
  const record = await Job.findOne(filter).lean();
  if (!record) return res.sendStatus(409);
  const length = record.chain?.length || 0;
  const state = record.state;
  const conflict = () => res.status(409).send("Escrow status changed or action unavailable. Refresh the page.");
  if (block !== String(length)) return conflict();
  if (["deliver", "revise", "dispute", "evidence", "recommend"].includes(action) && !note)
    return res.sendStatus(400);
  if (action === "fund") {
    if (length || !["Awaiting deposit", ...active].includes(state)) return conflict();
  } else if (!length) return conflict();
  if (action === "deliver" && !["In progress", "Revision requested"].includes(state)) return conflict();
  if (["accept", "revise"].includes(action) && state !== "Submitted") return conflict();
  if (action === "dispute" && !active.includes(state)) return conflict();
  filter.state = state;
  filter["chain." + length] = { $exists: false };
  if (length) filter["chain." + (length - 1) + ".hash"] = record.chain.at(-1).hash;
  const changes = {};
  const update = { $set: changes };
  const dispute = record.dispute;
  if (review || action === "evidence") {
    if (state !== "Disputed" || version !== String(dispute.version)) return conflict();
    filter["dispute.version"] = dispute.version;
    update.$inc = { "dispute.version": 1 };
    if (action === "claim" || action === "unclaim") {
      if (!config.claimCases) return conflict();
      if (action === "claim") {
        if (record.claimedBy && await mongoose.model("User").exists({ _id: record.claimedBy, role: "moderator", permissions: "resolutions", suspended: { $ne: true } })) return conflict();
        changes.claimedBy = id;
      } else {
        filter.claimedBy = id;
        changes.claimedBy = null;
      }
    } else if (action === "evidence") {
      changes[role === "client" ? "dispute.clientEvidence" : "dispute.workerEvidence"] = note;
      // New evidence invalidates the old recommendation before settlement.
      update.$unset = { "dispute.percent": 1, "dispute.recommendation": 1, "dispute.recommendedBy": 1 };
    } else if (action === "recommend") {
      if (config.claimCases && record.claimedBy !== id) return res.sendStatus(403);
      if (config.evidenceRequired && !dispute.clientEvidence && !dispute.workerEvidence)
        return res.status(409).send("A party must submit evidence first.");
      if (typeof percent !== "string" || !/^(100|[1-9]?\d)$/.test(percent)) return res.sendStatus(400);
      Object.assign(changes, { "dispute.recommendation": note, "dispute.percent": Number(percent), "dispute.recommendedBy": id });
    } else {
      if (!dispute.recommendation || percent !== String(dispute.percent)) return conflict();
      if (config.dualApproval && dispute.recommendedBy === id) return res.sendStatus(403);
      changes["dispute.authorizedBy"] = id;
    }
  }
  if (action === "deliver") {
    changes.reviewDue = due(config.reviewDays);
    changes.disputeDue = due(config.disputeDays);
    changes.reminded = false;
    changes.delivery = note;
    update.$unset = { revision: 1 };
  }
  if (action === "revise") changes.revision = note;
  if (action === "dispute") {
    changes.resolutionDue = due(config.resolutionDays);
    changes.dispute = { reason: note, openedBy: role, version: 0 };
  }
  if (outcomes[action]) {
    changes.state = outcomes[action];
    try {
      update.$push = { chain: await execute(record, action, role, dispute?.percent) };
    } catch (err) {
      const reason = ["Escrow contract rejected transaction", "Escrow history mismatch", "Invalid escrow balance",
        "Invalid settlement", "Escrow compilation failed"].includes(err.message) ? err.message : "Local EVM execution failed";
      await Failure.create({ job, at: new Date(), action, reason });
      return res.status(503).send("Test transaction failed. No escrow change was saved.");
    }
  }
  const actor = await mongoose.model("User").exists({ _id: id, role, sessionVersion: req.session.version,
    suspended: { $ne: true }, $or: [{ accessUntil: null }, { accessUntil: { $gt: new Date() } }],
    ...(review && { permissions: action === "resolve" ? "authorizeEscrow" : "resolutions" }) });
  if (!actor) return res.sendStatus(403);
  if (!(await Job.updateOne(filter, update)).modifiedCount) return conflict();
  const label = labels[action] || ({ evidence: "Evidence", claim: "Assignment", unclaim: "Unassignment", recommend: "Recommendation" })[action];
  if (!["claim", "unclaim"].includes(action)) {
    for (const party of [record.owner, record.worker]) if (party !== id)
      await req.notify(party, ["deliver", "revise"].includes(action) ? "milestoneAlerts" : "paymentAlerts", label + " recorded for " + record.title);
  }
  if (action === "accept") return done("contracts?stage=rate#rating-" + job, "Work accepted. Rate the freelancer to finish.");
  return done(review ? "disputes" : "contracts", label + " recorded.");
}

async function load(Job, user, section, query, config) {
  const admin = section === "escrow";
  const history = user.permissions.includes("resolutionHistory");
  const pending = ["disputes", "evidence", "resolutions", "authorizeEscrow"].some(k => user.permissions.includes(k));
  const filters = admin ? { All: {}, Locked: { state: { $in: active }, "chain.0": { $exists: true } },
    Unfunded: { "chain.0": { $exists: false } }, Disputed: { state: "Disputed" },
    Settled: { state: { $in: ["Completed", "Resolved"] }, "chain.0": { $exists: true } } }
    : { ...(pending && { Pending: { state: "Disputed" } }), ...(history && { History: { state: "Resolved" } }) };
  const status = typeof query.status === "string" && Object.hasOwn(filters, query.status) ? query.status : Object.keys(filters)[0];
  const scope = admin ? { worker: { $exists: true }, state: { $ne: "Assigned" } } : { owner: { $ne: user.id }, worker: { $ne: user.id } };
  const page = typeof query.page === "string" && /^[1-9]\d{0,4}$/.test(query.page) ? Number(query.page) : 1;
  const rows = await Job.find({ ...scope, ...filters[status] }).select("-chain.raw -applications -reports")
    .sort({ updatedAt: -1, _id: -1 }).skip((page - 1) * 15).limit(16).lean();
  const result = { ledger: true, admin, section, status, choices: Object.keys(filters), page, more: rows.length > 15, rows: rows.slice(0, 15) };
  if (admin) {
    const [stats] = await Job.aggregate([
      { $match: { "chain.0": { $exists: true } } },
      { $project: { last: { $arrayElemAt: ["$chain", -1] } } },
      { $group: { _id: null, locked: { $sum: "$last.locked" }, released: { $sum: "$last.released" },
        refunded: { $sum: "$last.refunded" }, count: { $sum: 1 } } },
    ]);
    result.stats = stats || { count: 0, locked: 0, released: 0, refunded: 0 };
    result.failures = await Failure.find().sort({ at: -1 }).limit(20).lean();
  }
  result.config = config;
  return result;
}

function history(job) {
  const last = job.chain?.at(-1);
  if (!last) return "<p>No test deposit recorded.</p>";
  return `<p><strong>${last.locked ? "Locked · " + credits(last.locked) :
    "Released · " + credits(last.released) + " · Refunded · " + credits(last.refunded) + " · Fee · " + credits(last.feePaid || 0)} test credits</strong></p>
    <details><summary>Transaction history (${job.chain.length})</summary>
    <p>Contract · ${last.address}</p>
    ${job.chain.map(tx => `<div class="vg-row"><strong>Block ${tx.block} · ${labels[tx.action]}</strong>
      <p>${time(tx.at)} Manila · ${tx.role}</p><code>${tx.hash}</code>
      <p>Block hash · ${tx.blockHash}</p></div>`).join("")}</details>`;
}

function split(job, percent) {
  const fee = Math.floor(job.budget * percent * (job.chain[0].feePercent || 0) / 100);
  return `Freelancer ${percent}% (net ${credits(job.budget * percent - fee)}) · Fee ${credits(fee)} · Client ${100 - percent}% (${credits(job.budget * (100 - percent))})`;
}

function details(job, esc, evidence) {
  const d = job.dispute;
  return `<h3>Dispute opened by ${esc(d.openedBy)}</h3><p>${esc(d.reason)}</p>
    ${evidence ? [["Milestone submission", job.delivery], ["Requested changes", job.revision],
      ["Client evidence", d.clientEvidence], ["Freelancer evidence", d.workerEvidence]].filter(([, value]) => value)
      .map(([label, value]) => `<p><strong>${label}</strong> · ${esc(value)}</p>`).join("") : ""}
    ${d.recommendation ? `<h3>${job.state === "Resolved" ? "Authorized settlement" : "Recommendation"}</h3>
    <p>${split(job, d.percent)}</p><p>${esc(d.recommendation)}</p>` : ""}`;
}

function render(data, user, csrf, esc, cards) {
  const { admin, rows, stats, failures, section, status, choices, page, more } = data;
  const url = (value, number = 1) => `/dashboard/${section}?status=${value}&amp;page=${number}`;
  function controls(job) {
    const d = job.dispute;
    const fields = `<input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="job" value="${job._id}">
      <input type="hidden" name="block" value="${job.chain.length}"><input type="hidden" name="version" value="${d.version}">`;
    let html = details(job, esc, user.permissions.includes("evidence"));
    if (job.state === "Resolved") return html;
    const config = data.config;
    if (job.resolutionDue) html += `<p>Resolution target · ${time(job.resolutionDue)} Manila ${job.resolutionDue < new Date() ? "· Overdue" : ""}</p>`;
    const recommend = user.permissions.includes("resolutions");
    if (recommend && config.claimCases) {
      const mine = job.claimedBy === user.id;
      html += `<form class="grant" method="post" action="/dashboard/jobs">${fields}
        <button name="action" value="${mine ? "unclaim" : "claim"}">${mine ? "Release case" : "Claim case"}</button></form>`;
    }
    if (config.evidenceRequired && !d.clientEvidence && !d.workerEvidence) html += "<p>Awaiting evidence from a party.</p>";
    else if (recommend && (!config.claimCases || job.claimedBy === user.id)) html += `<form class="grant" method="post" action="/dashboard/jobs">${fields}
      <label>Freelancer share (%)<input type="number" min="0" max="100" step="1" name="percent" required></label>
      <p>Use 0 for a full refund or 100 for full release. The client receives the remainder.</p>
      <label>Reason shared with both parties<textarea name="note" maxlength="1000" required></textarea></label>
      <button name="action" value="recommend">Save recommendation</button></form>`;
    if (config.pauseEscrow) html += "<p>Settlements are paused.</p>";
    else if (config.dualApproval && d.recommendedBy === user.id) html += "<p>Another moderator must authorize this settlement.</p>";
    else if (d.recommendation && user.permissions.includes("authorizeEscrow")) html += `<details><summary>Authorize settlement</summary>
      <form class="grant" method="post" action="/dashboard/jobs">${fields}
      <input type="hidden" name="percent" value="${d.percent}"><p>${split(job, d.percent)} · Final test settlement</p>
      <button name="action" value="resolve">Confirm settlement</button></form></details>`;
    return html;
  }
  return `<section class="market" aria-label="${admin ? "Escrow monitor" : "Escrow disputes"}">
    <div class="intro"><p>Local Ethereum simulation · One contract per funded job · Test credits have no cash value.</p>
    ${admin ? '<button id="print-report">Print or save as PDF</button>' : ""}</div>
    ${admin ? cards([["Contracts", stats.count, "Projects"], ["Locked", credits(stats.locked), "shield"],
      ["Released", credits(stats.released), "wallet"], ["Refunded", credits(stats.refunded), "Reports"]]) +
      `<article class="panel"><details><summary>Failed transactions · Latest 20</summary>
      ${failures.map(f => `<p>${time(f.at)} Manila · Job ${esc(f.job)} · ${esc(f.action)} · ${esc(f.reason)}</p>`).join("") || "<p>No execution failures recorded.</p>"}</details></article>` : ""}
    <div class="period">${choices.map(c => `<a href="${url(c)}" ${status === c ? 'aria-current="page"' : ""}>${c}</a>`).join("")}</div>
    <div class="market-list">${rows.map(job => `<article class="panel"><div class="intro"><h2>${esc(job.title)}</h2>
      <span class="account-state">${esc(job.state)}</span></div><p>Job ${job._id} · ${credits(job.budget * 100)} test credits</p>
      ${admin ? "" : `<p>${esc(job.brief)}</p>${controls(job)}`}${history(job)}</article>`).join("") || "<p>No matching jobs.</p>"}</div>
    <div class="results">${page > 1 ? `<a href="${url(status, page - 1)}">Previous</a>` : ""}Page ${page}
      ${more ? `<a href="${url(status, page + 1)}">Next</a>` : ""}</div></section>`;
}

module.exports = { actions, transition, load, history, details, render };
