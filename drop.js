// Dropping an accepted project or booking by mutual agreement. One party asks with a reason; the
// other agrees or declines, and the asker can cancel. When both agree, completed milestones stay
// paid, a deposit still locked in escrow is refunded to the client on its contract, and every
// unfinished milestone (and the project) is labelled Dropped.
const { execute } = require("./escrow-chain");
const { descriptionProblem } = require("./public/listing-rules");

const actions = ["requestDrop", "cancelDrop", "declineDrop", "agreeDrop"];
const finished = ["Completed", "Resolved", "Dropped"];
const live = ["Awaiting deposit", "In progress", "Revision requested", "Submitted"];

// The project behind an escrow row and its parts: a multi-milestone posting (state "Assigned") and
// its milestone contracts, or a single project or booking on its own.
async function project(Job, id, filter = {}) {
  const head = await Job.findOne({ _id: id, parent: null, worker: { $exists: true }, ...filter }).lean();
  if (!head) return null;
  const multi = head.state === "Assigned";
  const parts = multi ? await Job.find({ parent: String(head._id) }).sort({ _id: 1 }).lean() : [head];
  return { head, multi, parts };
}

// Whether a project can still be dropped, and why not.
function blocked({ head, multi, parts }) {
  if (head.drop?.agreedAt || head.state === "Dropped") return "This project was already dropped.";
  if (multi ? !parts.length || parts.every(p => finished.includes(p.state)) : !live.includes(head.state))
    return "Only accepted work that is still in progress can be dropped.";
  if (parts.some(p => p.state === "Disputed")) return "Resolve or withdraw the open dispute before dropping this project.";
  return "";
}

// A deposit still locked when the project is dropped: refunded to the client with the contract's
// own steps (freeze, then a 0% settlement), which every escrow contract version supports.
async function refund(part) {
  const entries = [];
  let current = part;
  for (const [action, role, label] of [["dispute", "client", "dropFreeze"], ["resolve", "moderator", "dropRefund"]]) {
    const entry = await execute(current, action, role, 0);
    entry.action = label;
    entries.push(entry);
    current = { ...current, chain: [...current.chain, entry] };
  }
  return entries;
}

const locked = part => part.chain?.length && part.chain.at(-1).locked > 0;

// Sepolia projects (chain-escrow.js) drop through the contract instead: the requester signs agreeToCancel
// for every locked milestone when asking, and the other party's matching signature refunds the client.
// Each step is a prepare pass (returns the transaction to sign) then a confirming pass with the hash.
const chain = require("./chain-escrow");
const chainLocked = parts => parts.filter(p => p.network && locked(p));
function chainFailure(res, err) {
  const known = err instanceof chain.ChainError;
  if (!known) console.error("Sepolia escrow error:", err.message);
  return res.status(known ? 409 : 503).send((known ? err.message : "Sepolia request failed") + ". Nothing was changed.");
}

async function submit(Job, req, res, done) {
  const { id, role } = req.user;
  const { action, job } = req.body;
  if (!["client", "freelancer"].includes(role)) return res.sendStatus(403);
  const side = role === "client" ? "owner" : "worker";
  const found = await project(Job, job, { [side]: id });
  if (!found) return res.status(409).send("This project is unavailable. Refresh the page.");
  const { head, multi, parts } = found;
  const drop = head.drop?.requestedBy && !head.drop.agreedAt ? head.drop : null;
  const other = role === "client" ? head.worker : head.owner;
  const otherName = role === "client" ? "freelancer" : "client";
  const back = "contracts?project=" + head._id;
  const conflict = text => res.status(409).send(text || "This drop request changed. Refresh the page.");

  if (action === "requestDrop") {
    const problem = blocked(found);
    if (problem) return conflict(problem);
    if (drop) return conflict("A drop request is already waiting for an answer.");
    const reasonProblem = descriptionProblem(req.body.note || "", { min: 10, max: 500 });
    if (reasonProblem) return res.status(400).send("Reason: " + reasonProblem);
    let consentTx;
    const onchain = chainLocked(parts);
    if (onchain.length) {
      try {
        if (req.body.prepare) return res.json(chain.dropParams(onchain, "requestDrop", role));
        for (const part of onchain) await chain.verify(part, "requestDrop", role, req.body.tx, chain.walletOf(part, role));
        consentTx = req.body.tx.toLowerCase();
      } catch (err) { return chainFailure(res, err); }
    }
    const changed = await Job.updateOne({ _id: head._id, [side]: id, "drop.agreedAt": null,
      $or: [{ "drop.requestedBy": null }, { drop: null }] },
      { $set: { drop: { requestedBy: role, reason: req.body.note.trim(), at: new Date(), ...(consentTx && { consentTx }) } } });
    if (!changed.modifiedCount) return conflict();
    await req.notify(other, "paymentAlerts", "Drop requested for " + head.title);
    return done(back, `Drop request sent. The project stops only if the ${otherName} agrees.`);
  }
  if (!drop) return conflict();
  if (action === "cancelDrop" || action === "declineDrop") {
    const mine = drop.requestedBy === role;
    if (mine !== (action === "cancelDrop")) return res.sendStatus(403);
    // Withdrawing a request takes back the requester's on-chain consent too. A decline needs no
    // transaction: the decliner simply never signs.
    const onchain = chainLocked(parts);
    if (action === "cancelDrop" && drop.consentTx && onchain.length) {
      try {
        if (req.body.prepare) return res.json(chain.dropParams(onchain, "cancelDrop", role));
        for (const part of onchain) await chain.verify(part, "cancelDrop", role, req.body.tx, chain.walletOf(part, role));
      } catch (err) { return chainFailure(res, err); }
    }
    const changed = await Job.updateOne({ _id: head._id, "drop.at": drop.at, "drop.agreedAt": null }, { $unset: { drop: 1 } });
    if (!changed.modifiedCount) return conflict();
    await req.notify(other, "paymentAlerts", (mine ? "Drop request withdrawn for " : "Drop request declined for ") + head.title);
    return done(back, mine ? "Drop request withdrawn. The project continues." : "Drop request declined. The project continues.");
  }
  if (action !== "agreeDrop") return res.sendStatus(400);
  if (drop.requestedBy === role) return res.sendStatus(403);
  if (req.body.at !== new Date(drop.at).toISOString()) return conflict();
  const problem = blocked(found);
  if (problem) return conflict(problem);
  const open = parts.filter(p => live.includes(p.state));
  if (req.config.pauseEscrow && open.some(locked)) return conflict("Escrow is temporarily paused, so locked deposits can't be refunded right now.");
  // Run every refund first, so a failed transaction saves nothing.
  const refunds = new Map();
  const onchain = chainLocked(open);
  if (onchain.length) {
    try {
      if (req.body.prepare) {
        // The requester's consent must cover every milestone locked now, or the refund would stop halfway.
        if (!drop.consentTx || !await chain.consentCovers(onchain, drop.consentTx, chain.walletOf(onchain[0], drop.requestedBy)))
          return conflict("This drop request doesn't cover every milestone locked in escrow now (one may have been funded since). Decline it and ask for a new one.");
        return res.json(chain.dropParams(onchain, "agreeDrop", role));
      }
      for (const part of onchain) {
        const entry = await chain.verify(part, "agreeDrop", role, req.body.tx, chain.walletOf(part, role));
        entry.action = "dropRefund";
        refunds.set(String(part._id), [entry]);
      }
    } catch (err) { return chainFailure(res, err); }
  }
  try {
    for (const part of open) if (locked(part) && !part.network) refunds.set(String(part._id), await refund(part));
  } catch {
    return res.status(503).send("Test transaction failed. Nothing was dropped.");
  }
  const now = new Date();
  const agreed = { "drop.agreedAt": now, "drop.agreedBy": role };
  for (const part of open) {
    const entries = refunds.get(String(part._id));
    const filter = { _id: part._id, state: part.state, ["chain." + (part.chain?.length || 0)]: { $exists: false } };
    if (!multi) Object.assign(filter, { "drop.at": drop.at, "drop.agreedAt": null });
    const update = { $set: { state: "Dropped", droppedFrom: part.state, ...(!multi && agreed) },
      $unset: { reviewDue: 1, disputeDue: 1, resolutionDue: 1 } };
    if (entries) update.$push = { chain: { $each: entries } };
    if (!(await Job.updateOne(filter, update)).modifiedCount && !multi) return conflict();
  }
  if (multi) await Job.updateOne({ _id: head._id, "drop.at": drop.at }, { $set: agreed });
  const refunded = [...refunds.values()].reduce((sum, entries) => sum + (entries.at(-1).refunded || 0), 0);
  await req.notify(other, "paymentAlerts", "Project dropped: " + head.title);
  const money = (refunded / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const page = role === "client" ? "postings?status=dropped#rating-" + head._id : "projects?status=dropped";
  return done(page, "Project dropped by agreement." + (refunded ? ` ${money} test credits were refunded to the client.` : "") + " You can now rate the " + otherName + ".");
}

// The Drop section on the Escrow page for one project, for either party.
function panel(group, role, esc, csrf) {
  const head = group.head;
  if (!head) return "";
  const drop = head.drop?.requestedBy && !head.drop.agreedAt ? head.drop : null;
  const otherName = role === "client" ? "freelancer" : "client";
  const hidden = (name, value) => `<input type="hidden" name="${name}" value="${esc(String(value))}">`;
  // Sepolia projects: public/escrow-wallet.js finds the marker and sends drop steps through MetaMask.
  const fields = hidden("csrf", csrf) + hidden("job", head._id) + (head.network ? `<i hidden data-chain-job="${esc(String(head._id))}"></i>` : "");
  const form = (action, label, cls, confirm, extra = "") => `<form method="post" action="/dashboard/jobs">${fields}${hidden("action", action)}${extra}
    <button class="vg-btn small ${cls}"${confirm ? ` data-confirm="${esc(confirm)}"` : ""}>${label}</button></form>`;
  const when = d => new Date(d).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" });
  const disputed = group.milestones.some(m => m.state === "Disputed");
  const lockedNow = group.milestones.filter(m => live.includes(m.state) && m.chain?.at(-1)?.locked > 0)
    .reduce((sum, m) => sum + m.chain.at(-1).locked, 0) / 100;
  const consequence = `Completed milestones stay paid.${lockedNow ? ` ${lockedNow.toLocaleString("en-PH", { minimumFractionDigits: 2 })} test credits locked in escrow go back to the client.` : ""} Unfinished milestones are marked Dropped.`;
  if (drop) {
    const mine = drop.requestedBy === role;
    const view = `<p class="vg-drop-reason">“${esc(drop.reason)}”</p>`;
    return `<article class="vg-card vg-drop is-pending" id="drop">
      <div class="vg-rowline vg-between"><h2>${mine ? `You asked to drop this project` : `The ${otherName} asked to drop this project`}</h2>
        <span class="vg-pill gold">Waiting for ${mine ? "the " + otherName : "your answer"}</span></div>
      <small>${when(drop.at)}</small>${view}
      <p class="vg-hint">${mine ? `The project stops only if the ${otherName} agrees. ` : ""}${consequence}</p>
      <div class="vg-drop-actions">${mine ? form("cancelDrop", "Cancel request", "light", "Cancel your drop request? The project continues.")
        : form("declineDrop", "Decline", "light", "Decline the drop request? The project continues.") +
          (disputed ? '<span class="vg-hint">Resolve the open dispute before agreeing.</span>'
            : form("agreeDrop", "Agree &amp; drop project", "danger", "Drop this project? " + consequence + " This can't be undone.", hidden("at", new Date(drop.at).toISOString())))}</div>
    </article>`;
  }
  const id = "drop-" + head._id;
  return `<div class="vg-drop-bar"><p><b>Need to stop this project?</b> Both of you must agree to drop it. ${consequence}</p>
      ${disputed ? '<span class="vg-btn light small" aria-disabled="true" title="Resolve the open dispute first">Drop project</span>'
        : `<button type="button" class="vg-btn light small danger" data-dialog="${id}">Drop project</button>`}</div>
    <dialog class="vg-modal vg-card-form" id="${id}" aria-labelledby="${id}-title">
      <div class="vg-form-head"><div><small>Drop by agreement</small><h2 id="${id}-title">Drop “${esc(head.title)}”</h2>
        <p>The ${otherName} is asked to agree. Until they do, the project continues as normal.</p></div>
        <button type="button" class="vg-x" data-dismiss aria-label="Close">×</button></div>
      <form class="vg-form" method="post" action="/dashboard/jobs">${fields}${hidden("action", "requestDrop")}
        <label>Why do you want to drop it?<textarea name="note" rows="4" maxlength="500" required data-listing-rules data-min="10" data-max="500" placeholder="For example: the project's scope changed and we agreed to stop after Milestone 1."></textarea></label>
        <p class="vg-hint">${consequence}</p>
        <div class="vg-form-actions"><button type="button" class="vg-btn light" data-dismiss>Cancel</button><button class="vg-btn danger">Send drop request</button></div>
      </form></dialog>`;
}

// Rating rule: a multi-milestone project is rated once, on the project, after every milestone is
// finished or the project was dropped. Single projects and bookings are rated when completed or dropped.
const ended = ["Expired", "Declined", "Withdrawn"];
async function rateable(Job, head) {
  if (!head || head.parent) return false;
  if (["Completed", "Dropped"].includes(head.state)) return true;
  // A booking that ended without work (it expired, was declined or withdrawn) can still be rated.
  if (head.bookingType && ended.includes(head.state)) return true;
  if (head.state !== "Assigned") return false;
  const parts = await Job.find({ parent: String(head._id) }).select("state").lean();
  return parts.length > 0 && parts.every(p => finished.includes(p.state));
}

module.exports = { actions, submit, panel, rateable, finished, ended };
