const mongoose = require("mongoose");
const { execute } = require("./escrow-chain");
const chain = require("./chain-escrow");
const Failure = mongoose.model("EscrowFailure", new mongoose.Schema({
  job: String, at: Date, action: String, reason: String,
}));
// create, claimAfterReview and refundByFreelancer exist only on the Sepolia contract (jobs with `network`).
const actions = ["create", "fund", "deliver", "revise", "accept", "dispute", "evidence", "removeEvidence", "editDispute", "withdrawDispute", "dismiss", "recommend", "resolve", "claim", "unclaim",
  "claimAfterReview", "refundByFreelancer", "deliverDetails"];
const active = ["In progress", "Submitted", "Revision requested"];
const outcomes = { create: "Awaiting deposit", fund: "In progress", deliver: "Submitted", revise: "Revision requested",
  accept: "Completed", dispute: "Disputed", resolve: "Resolved", claimAfterReview: "Completed", refundByFreelancer: "Refunded" };
const labels = { create: "Contract created", claimAfterReview: "Auto-release", refundByFreelancer: "Refund to client",
  fund: "Deposit", deliver: "Submission", revise: "Revision requested",
  accept: "Release", dispute: "Dispute opened", resolve: "Settlement", withdrawDispute: "Dispute withdrawn", dismiss: "Dispute closed without settlement",
  dropFreeze: "Frozen to drop the project", dropRefund: "Refunded to the client (project dropped)",
  migrateClose: "Older escrow contract closed", migrateFund: "Deposit re-locked in current contract", migrateDeliver: "Submission carried over" };
// Parties' own dispute actions: evidence, and the opener editing or withdrawing the dispute.
const partyDispute = ["evidence", "removeEvidence", "editDispute", "withdrawDispute"];
const freelancerOnly = ["deliver", "claimAfterReview", "refundByFreelancer", "deliverDetails"];
const credits = value => (value / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const time = value => value.toLocaleString("en-PH", { timeZone: "Asia/Manila" });

const onchainJob = record => Boolean(record.network);

async function transition(Job, req, res, note, done) {
  const { id, role, permissions } = req.user;
  const { action, job, block, version, percent } = req.body;
  const config = req.config;
  const due = days => new Date(Date.now() + days * 86400000);
  const review = ["recommend", "resolve", "claim", "unclaim", "dismiss"].includes(action);
  // On Sepolia the pause only stops VeriGig's buttons: the contract itself has no pause switch.
  if (config.pauseEscrow && ["create", "fund", "accept", "deliver", "revise", "resolve", "claimAfterReview", "refundByFreelancer", "withdrawDispute"].includes(action))
    return res.status(409).send("Escrow is temporarily paused.");
  const filter = { _id: job, worker: { $exists: true } };
  if (review) {
    if (role !== "moderator" || !permissions.includes(["resolve", "dismiss"].includes(action) ? "authorizeEscrow" : "resolutions"))
      return res.sendStatus(403);
    Object.assign(filter, { owner: { $ne: id }, worker: { $exists: true, $ne: id } });
  } else if (role === "client" && !freelancerOnly.includes(action)) filter.owner = id;
  else if (role === "freelancer" && [...freelancerOnly, "dispute", ...partyDispute].includes(action)) filter.worker = id;
  else return res.sendStatus(403);
  const record = await Job.findOne(filter).lean();
  if (!record) return res.sendStatus(409);
  const length = record.chain?.length || 0;
  const state = record.state;
  const conflict = () => res.status(409).send("Escrow status changed or action unavailable. Refresh the page.");
  // The Sepolia sync (escrow-sync.js) can record a signed submission before the browser confirms it,
  // with a placeholder instead of the work summary, link and files, which only the browser has. Then
  // the confirming pass, or Add work details later, fills them in. No escrow step is added.
  const placeholder = require("./escrow-sync").offchain;
  const last = record.chain?.at(-1);
  const synced = action === "deliver" && onchainJob(record) && req.body.tx && !req.body.prepare && last?.action === "deliver"
    && String(last.hash).toLowerCase() === String(req.body.tx).toLowerCase();
  if ((synced || action === "deliverDetails") && state === "Submitted" && record.delivery === placeholder) {
    if (!note) return res.sendStatus(400);
    const saved = await Job.updateOne({ _id: record._id, worker: id, state: "Submitted", delivery: placeholder },
      { $set: { delivery: note, deliveryLink: req.delivery?.link || "", deliveryFiles: req.delivery?.files || [] } });
    if (!saved.modifiedCount) return conflict();
    if (record.owner !== id) await req.notify(record.owner, "milestoneAlerts", "Submission details added for " + record.title);
    return done("contracts", synced ? "Submission recorded." : "Work details added. The client can now view your submission.");
  }
  if (action === "deliverDetails") return conflict();
  if (block !== String(length)) return conflict();
  if (["deliver", "revise", "dispute", "evidence", "editDispute", "recommend"].includes(action) && !note)
    return res.sendStatus(400);
  // A Sepolia milestone records "create" (Created) before "fund" (Funded); a simulated one starts at "fund".
  const onchain = Boolean(record.network);
  if (!onchain && ["create", "claimAfterReview", "refundByFreelancer"].includes(action)) return conflict();
  if (action === "create") {
    if (length || state !== "Awaiting deposit" || !record.clientWallet || !record.workerWallet) return conflict();
  } else if (action === "fund") {
    if (onchain ? !(length === 1 && record.chain[0].action === "create") : length) return conflict();
    if (!["Awaiting deposit", ...active].includes(state)) return conflict();
  } else if (!length || (onchain && length === 1 && record.chain[0].action === "create")) return conflict();
  if (action === "claimAfterReview" && (state !== "Submitted" || !record.reviewDue || record.reviewDue > new Date())) return conflict();
  if (action === "refundByFreelancer" && ![...active, "Disputed"].includes(state)) return conflict();
  if (action === "deliver" && !["In progress", "Revision requested"].includes(state)) return conflict();
  if (["accept", "revise"].includes(action) && state !== "Submitted") return conflict();
  if (action === "dispute" && !active.includes(state)) return conflict();
  filter.state = state;
  filter["chain." + length] = { $exists: false };
  if (length) filter["chain." + (length - 1) + ".hash"] = record.chain.at(-1).hash;
  const changes = {};
  const update = { $set: changes };
  const dispute = record.dispute;
  if (review || partyDispute.includes(action)) {
    if (state !== "Disputed" || version !== String(dispute.version)) return conflict();
    if (["editDispute", "withdrawDispute"].includes(action) && dispute.openedBy !== role)
      return res.status(403).send("Only the party who opened the dispute can change it.");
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
    } else if (partyDispute.includes(action)) {
      const side = role === "client" ? "client" : "worker";
      if (action === "evidence") Object.assign(changes, { [`dispute.${side}Evidence`]: note,
        [`dispute.${side}Files`]: req.evidenceFiles || [], [`dispute.${side}EvidenceAt`]: new Date() });
      if (action === "removeEvidence") Object.assign(changes, { [`dispute.${side}Evidence`]: "", [`dispute.${side}Files`]: [] });
      if (action === "editDispute") Object.assign(changes, { "dispute.reason": note, "dispute.editedAt": new Date() });
      if (action === "withdrawDispute") {
        changes["dispute.closedAt"] = new Date();
        changes.state = dispute.from || (record.delivery ? "Submitted" : "In progress");
        changes.resolutionDue = null;
        if (changes.state === "Submitted") { changes.reviewDue = due(config.reviewDays); changes.disputeDue = due(config.disputeDays); }
      }
      // Changed evidence or a changed dispute invalidates the old recommendation before settlement.
      update.$unset = { "dispute.percent": 1, "dispute.recommendation": 1, "dispute.recommendedBy": 1 };
      if (action === "withdrawDispute") Object.assign(update.$unset, { claimedBy: 1 });
    } else if (action === "dismiss") {
      // Close the dispute with no settlement: the milestone goes back to where it was, funds stay locked.
      if (config.claimCases && record.claimedBy && record.claimedBy !== id) return res.sendStatus(403);
      changes.state = dispute.from || (record.delivery ? "Submitted" : "In progress");
      changes.resolutionDue = null;
      changes["dispute.closedBy"] = id;
      changes["dispute.closedAt"] = new Date();
      changes["dispute.closedNote"] = note || "";
      if (changes.state === "Submitted") { changes.reviewDue = due(config.reviewDays); changes.disputeDue = due(config.disputeDays); }
      update.$unset = { "dispute.percent": 1, "dispute.recommendation": 1, "dispute.recommendedBy": 1, claimedBy: 1 };
    } else if (action === "recommend") {
      if (config.claimCases && record.claimedBy !== id) return res.sendStatus(403);
      if (config.evidenceRequired && !dispute.clientEvidence && !dispute.workerEvidence)
        return res.status(409).send("A party must submit evidence first.");
      // The Sepolia contract settles a dispute one way: full release (100) or full refund (0).
      const allowed = onchain ? /^(0|100)$/ : /^(100|[1-9]?\d)$/;
      if (typeof percent !== "string" || !allowed.test(percent)) return res.sendStatus(400);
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
    changes.deliveredAt = new Date();
    changes.deliveryLink = req.delivery?.link || "";
    changes.deliveryFiles = req.delivery?.files || [];
    update.$unset = { revision: 1 };
  }
  if (action === "revise") changes.revision = note;
  if (action === "dispute") {
    changes.resolutionDue = due(config.resolutionDays);
    changes.dispute = { reason: note, openedBy: role, openedAt: new Date(), from: state, version: 0 };
  }
  // Checked before any transaction: on Sepolia the arbiter's signature can't be taken back.
  const actor = await mongoose.model("User").exists({ _id: id, role, sessionVersion: req.session.version,
    suspended: { $ne: true }, $or: [{ accessUntil: null }, { accessUntil: { $gt: new Date() } }],
    ...(review && { permissions: ["resolve", "dismiss"].includes(action) ? "authorizeEscrow" : "resolutions" }) });
  if (!actor) return res.sendStatus(403);
  if (outcomes[action] || ["withdrawDispute", "dismiss"].includes(action)) {
    if (outcomes[action]) changes.state = outcomes[action];
    if (onchain) {
      // Two passes from the browser (public/escrow-wallet.js): prepare=1 runs every check above and returns
      // the transaction to sign, saving nothing; then tx=<hash> after MetaMask sends it, which is verified
      // and saved below. Moderator actions are signed here by the arbiter key instead.
      const server = ["resolve", "dismiss"].includes(action);
      try {
        if (!server && req.body.prepare) return res.json(chain.params(record, action, role));
        const entry = server ? await chain.arbiterCall(record, action, dispute?.percent === 100)
          : await chain.verify(record, action, role, req.body.tx, chain.walletOf(record, role), { sentAt: req.body.sentAt });
        const { reviewDue, ...stored } = entry;
        update.$push = { chain: stored };
        if (action === "create") changes.dealId = entry.dealId;
        if (reviewDue && changes.state === "Submitted") changes.reviewDue = reviewDue;
      } catch (err) {
        const reason = err instanceof chain.ChainError ? err.message : "Sepolia request failed";
        if (!(err instanceof chain.ChainError)) console.error("Sepolia escrow error:", err.message);
        await Failure.create({ job, at: new Date(), action, reason });
        return res.status(err instanceof chain.ChainError ? 409 : 503).send(reason + ". No escrow change was saved.");
      }
    } else try {
      try {
        const entry = await execute(record, action === "dismiss" ? "withdrawDispute" : action, role, dispute?.percent);
        entry.action = action;
        update.$push = { chain: entry };
      } catch (err) {
        if (!["withdrawDispute", "dismiss"].includes(action) || err.message !== "Escrow contract rejected transaction") throw err;
        // Escrows funded with the older contract can't leave the Disputed stage except by settlement.
        // Close that contract with a full refund, lock the same deposit in a current contract, and
        // carry over the submission, so the funds stay locked and the milestone resumes.
        update.$push = { chain: { $each: await migrate(record, changes.state) } };
      }
    } catch (err) {
      const reason = ["Escrow contract rejected transaction", "Escrow history mismatch", "Invalid escrow balance",
        "Invalid settlement", "Escrow compilation failed"].includes(err.message) ? err.message : "Local EVM execution failed";
      await Failure.create({ job, at: new Date(), action, reason });
      if (["withdrawDispute", "dismiss"].includes(action) && reason === "Escrow contract rejected transaction")
        return res.status(409).send("This escrow was created before disputes could be withdrawn, so a moderator needs to settle it.");
      return res.status(503).send("Test transaction failed. No escrow change was saved.");
    }
  }
  if (!(await Job.updateOne(filter, update)).modifiedCount) return conflict();
  const label = labels[action] || ({ evidence: "Evidence", removeEvidence: "Evidence removal", editDispute: "Dispute update",
    claim: "Assignment", unclaim: "Unassignment", recommend: "Recommendation" })[action];
  if (!["claim", "unclaim"].includes(action)) {
    for (const party of [record.owner, record.worker]) if (party !== id)
      await req.notify(party, ["deliver", "revise"].includes(action) ? "milestoneAlerts" : "paymentAlerts", label + " recorded for " + record.title);
  }
  if (action === "accept" && record.parent) return done("contracts", "Work accepted and payment released. You can rate the freelancer once every milestone is finished.");
  if (action === "accept") return done("contracts?stage=rate#rating-" + job, "Work accepted. Rate the freelancer to finish.");
  return done(review ? "disputes" : "contracts", label + " recorded.");
}

// Move a disputed older escrow onto the current contract: three signed steps in one write.
async function migrate(record, state) {
  const steps = [];
  let current = record;
  const run = async (action, role, label, percent, options) => {
    const entry = await execute(current, action, role, percent, options);
    entry.action = label;
    steps.push(entry);
    current = { ...current, chain: [...(current.chain || []), entry] };
  };
  await run("resolve", "moderator", "migrateClose", 0);
  await run("fund", "client", "migrateFund", undefined, { redeploy: true });
  if (state === "Submitted") await run("deliver", "freelancer", "migrateDeliver");
  return steps;
}

async function load(Job, user, section, query, config) {
  const admin = section === "escrow";
  const pending = ["disputes", "evidence", "resolutions", "authorizeEscrow"].some(k => user.permissions.includes(k));
  // Past cases: settled, withdrawn by a party, or closed without settlement by a moderator.
  const history = pending || user.permissions.includes("resolutionHistory");
  const filters = admin ? { All: {}, Locked: { state: { $in: active }, "chain.0": { $exists: true } },
    Unfunded: { "chain.0": { $exists: false } }, Disputed: { state: "Disputed" },
    Settled: { state: { $in: ["Completed", "Resolved", "Refunded"] }, "chain.0": { $exists: true } } }
    : { ...(pending && { Pending: { state: "Disputed" } }), ...(history && { History: { "dispute.openedBy": { $exists: true }, state: { $ne: "Disputed" } } }) };
  const status = typeof query.status === "string" && Object.hasOwn(filters, query.status) ? query.status : Object.keys(filters)[0];
  const scope = admin ? { worker: { $exists: true }, state: { $ne: "Assigned" } } : { owner: { $ne: user.id }, worker: { $ne: user.id } };
  const page = typeof query.page === "string" && /^[1-9]\d{0,4}$/.test(query.page) ? Number(query.page) : 1;
  const rows = await Job.find({ ...scope, ...filters[status] }).select("-chain.raw -applications -reports")
    .sort({ updatedAt: -1, _id: -1 }).skip((page - 1) * 15).limit(16).lean();
  const result = { ledger: true, admin, section, status, choices: Object.keys(filters), page, more: rows.length > 15, rows: rows.slice(0, 15) };
  // Evidence files, so reviewers can open them from the dispute.
  const ids = result.rows.flatMap(r => [...(r.dispute?.clientFiles || []), ...(r.dispute?.workerFiles || [])]);
  if (ids.length) {
    const files = new Map((await require("./attachments").describe(ids)).map(f => [f.id, f]));
    for (const row of result.rows) row.evidenceFiles = side => (row.dispute?.[side] || []).map(f => files.get(String(f))).filter(Boolean);
  }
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

// The milestone card's escrow history popup: one row per contract step, newest first.
function timeline(job) {
  const explorer = job.network ? require("./chain-escrow").explorerTx : () => null;
  return [...(job.chain || [])].reverse().map(tx => {
    const link = explorer(tx.hash);
    const hash = String(tx.hash || "");
    const amount = tx.released ? "Released " + credits(tx.released) : tx.refunded ? "Refunded " + credits(tx.refunded) : tx.locked ? "Locked " + credits(tx.locked) : "";
    return `<li class="vg-tl-row"><span class="vg-tl-dot" aria-hidden="true"></span><div>
      <b>${labels[tx.action] || tx.action}</b><small>${new Date(tx.at).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" })} Manila · by the ${tx.role}${tx.block != null ? " · Block " + tx.block : ""}</small>
      ${hash ? `<small class="vg-tl-hash">${link ? `<a href="${link}" target="_blank" rel="noopener noreferrer">Tx ${hash.slice(0, 10)}…${hash.slice(-6)} ↗</a>` : `<code title="${hash}">Tx ${hash.slice(0, 10)}…${hash.slice(-6)}</code>`}</small>` : ""}
      </div>${amount ? `<span class="vg-tl-amount">${amount}</span>` : ""}</li>`;
  }).join("");
}
const lockedLine = job => {
  const last = job.chain?.at(-1);
  if (!last) return "No test deposit recorded";
  return last.locked ? "Locked · " + credits(last.locked) + " test credits"
    : "Released · " + credits(last.released) + " · Refunded · " + credits(last.refunded) + " test credits";
};

function split(job, percent) {
  const fee = Math.floor(job.budget * percent * (job.chain[0].feePercent || 0) / 100);
  return `Freelancer ${percent}% (net ${credits(job.budget * percent - fee)}) · Fee ${credits(fee)} · Client ${100 - percent}% (${credits(job.budget * (100 - percent))})`;
}

function details(job, esc, evidence) {
  const d = job.dispute;
  return `<h3>Dispute opened by ${esc(d.openedBy)}</h3><p>${esc(d.reason)}</p>
    ${evidence ? [["Milestone submission", job.delivery], ["Requested changes", job.revision],
      ["Client evidence", d.clientEvidence, "clientFiles"], ["Freelancer evidence", d.workerEvidence, "workerFiles"]].filter(([, value]) => value)
      .map(([label, value, side]) => `<p><strong>${label}</strong> · ${esc(value)}</p>` +
        (side && job.evidenceFiles ? require("./attachments").links(job.evidenceFiles(side), esc, { from: label.replace(" evidence", ""), about: job.title }) : "")).join("") : ""}
    ${d.recommendation ? `<h3>${job.state === "Resolved" ? "Authorized settlement" : "Recommendation"}</h3>
    <p>${split(job, d.percent)}</p><p>${esc(d.recommendation)}</p>` : ""}`;
}

function render(data, user, csrf, esc, cards) {
  const { admin, rows, stats, failures, section, status, choices, page, more } = data;
  const url = (value, number = 1) => `/dashboard/${section}?status=${value}&amp;page=${number}`;
  // The moderator's forms for one dispute, shown inside its View popup.
  function controls(job) {
    const d = job.dispute;
    const fields = `<input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="job" value="${job._id}">
      <input type="hidden" name="block" value="${job.chain.length}"><input type="hidden" name="version" value="${d.version}">`;
    if (job.state !== "Disputed") return "";
    const config = data.config;
    let html = "";
    if (job.resolutionDue) html += `<p class="vg-hint">Resolution target · ${time(job.resolutionDue)} Manila${job.resolutionDue < new Date() ? " · Overdue" : ""}</p>`;
    const recommend = user.permissions.includes("resolutions");
    const authorize = user.permissions.includes("authorizeEscrow");
    const mine = job.claimedBy === user.id;
    const blocked = config.claimCases && job.claimedBy && !mine;
    if (recommend && config.claimCases) html += `<form method="post" action="/dashboard/jobs" class="vg-mod-claim">${fields}
        <p>${mine ? "You're handling this case." : job.claimedBy ? "Another moderator is handling this case." : "No moderator has claimed this case yet."}</p>
        ${!job.claimedBy || mine ? `<button class="vg-btn light small" name="action" value="${mine ? "unclaim" : "claim"}">${mine ? "Release case" : "Claim case"}</button>` : ""}</form>`;
    if (config.evidenceRequired && !d.clientEvidence && !d.workerEvidence) html += '<p class="vg-hint">Awaiting evidence from a party before a settlement can be recommended.</p>';
    else if (recommend && (!config.claimCases || mine)) html += `<form class="vg-form" method="post" action="/dashboard/jobs">${fields}
      <h3>Recommend a settlement</h3>
      ${job.network ? `<label>Outcome<select name="percent" required><option value="">Choose an outcome</option>
        <option value="100"${d.percent === 100 ? " selected" : ""}>Release the payment to the freelancer</option>
        <option value="0"${d.percent === 0 ? " selected" : ""}>Refund the payment to the client</option></select></label>
      <p class="vg-hint">This milestone is on the Sepolia escrow, which settles a dispute one way: a full release or a full refund. The arbiter key signs it once a moderator authorizes.</p>`
      : `<label>Freelancer share (%)<input type="number" min="0" max="100" step="1" name="percent" required value="${d.percent ?? ""}"></label>
      <p class="vg-hint">Use 0 for a full refund or 100 for full release. The client receives the remainder.</p>`}
      <label>Reason shared with both parties<textarea name="note" maxlength="1000" rows="3" required>${esc(d.recommendation || "")}</textarea></label>
      <div class="vg-form-actions"><button class="vg-btn" name="action" value="recommend">Save recommendation</button></div></form>`;
    if (config.pauseEscrow) html += '<p class="vg-hint">Settlements are paused.</p>';
    else if (config.dualApproval && d.recommendedBy === user.id) html += '<p class="vg-hint">Another moderator must authorize this settlement.</p>';
    else if (d.recommendation && authorize) html += `<form class="vg-form" method="post" action="/dashboard/jobs">${fields}
      <h3>Authorize settlement</h3><input type="hidden" name="percent" value="${d.percent}"><p>${split(job, d.percent)} · Final test settlement</p>
      <div class="vg-form-actions"><button class="vg-btn" name="action" value="resolve" data-confirm="Release the funds as recommended? This can't be undone.">Confirm settlement</button></div></form>`;
    if (!config.pauseEscrow && authorize && !blocked) html += `<form class="vg-form" method="post" action="/dashboard/jobs">${fields}
      <h3>Resolve without settlement</h3>
      <p class="vg-hint">Closes the dispute with no share. The milestone goes back to where it was and the payment stays locked in escrow.</p>
      <label>Note to both parties (optional)<textarea name="note" maxlength="1000" rows="2" placeholder="For example: resolved by agreement in messages."></textarea></label>
      <div class="vg-form-actions"><button class="vg-btn light danger" name="action" value="dismiss" data-confirm="Close this dispute without a settlement? The milestone goes back to where it was.">Resolve without settlement</button></div></form>`;
    return html;
  }
  // One dispute: a compact row with View; the popup holds the details and the moderator's forms.
  function disputeCard(job) {
    const d = job.dispute || {};
    const id = "mod-dispute-" + job._id;
    const who = d.openedBy === "client" ? "Client" : "Freelancer";
    const evidence = [d.clientEvidence ? "client" : "", d.workerEvidence ? "freelancer" : ""].filter(Boolean);
    const forms = controls(job);
    const outcome = job.state === "Disputed" ? "Dispute opened" : job.state === "Resolved" ? "Dispute settled"
      : d.closedBy ? "Closed without settlement" : "Dispute withdrawn";
    const closed = job.state !== "Disputed" && d.closedAt ? ` · closed ${time(d.closedAt)} Manila` : "";
    return `<div class="vg-submission vg-dispute-box${job.state === "Disputed" ? "" : " is-closed"}"><div class="vg-submission-row"><div><b>${outcome}</b>
        <small>Opened by ${who.toLowerCase()}${d.openedAt ? " · " + time(d.openedAt) + " Manila" : ""}${closed} · ${evidence.length ? "Evidence from " + evidence.join(" and ") : "No evidence"}${d.recommendation && job.state === "Disputed" ? " · Recommendation saved" : ""}</small></div>
        <button type="button" class="vg-btn light small" data-dialog="${id}">View</button></div></div>
      <dialog class="vg-modal vg-card-form vg-mod-dispute" id="${id}" aria-labelledby="${id}-title">
        <div class="vg-form-head"><div><small>${job.state === "Disputed" ? "Open dispute" : outcome} · ${credits(job.budget * 100)} test credits</small>
          <h2 id="${id}-title">${esc(job.title)}</h2><p>Opened by the ${who.toLowerCase()}${d.openedAt ? " · " + time(d.openedAt) + " Manila" : ""}</p></div>
          <button type="button" class="vg-x" data-dismiss aria-label="Close">×</button></div>
        ${job.brief ? `<div class="vg-work-block"><b>Project brief</b><p>${esc(job.brief)}</p></div>` : ""}
        <div class="vg-mod-details">${details(job, esc, user.permissions.includes("evidence"))}
          ${d.closedNote ? `<h3>Moderator's closing note</h3><p>${esc(d.closedNote)}</p>` : ""}</div>
        ${forms ? `<div class="vg-mod-forms">${forms}</div>` : ""}
        <div class="vg-form-actions"><button type="button" class="vg-btn light" data-dismiss>Close</button></div>
      </dialog>`;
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
      ${admin ? "" : disputeCard(job)}${history(job)}</article>`).join("") || "<p>No matching jobs.</p>"}</div>
    <div class="results">${page > 1 ? `<a href="${url(status, page - 1)}">Previous</a>` : ""}Page ${page}
      ${more ? `<a href="${url(status, page + 1)}">Next</a>` : ""}</div></section>`;
}

module.exports = { actions, transition, load, history, timeline, lockedLine, details, render, migrate };
