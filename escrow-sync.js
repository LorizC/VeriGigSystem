// Catches VeriGig up with the Sepolia escrow contract. Normally the browser confirms each transaction
// itself (public/escrow-wallet.js → escrow.js); this repairs the cases where it couldn't: a closed tab,
// a failed confirm request, or a transaction sent straight from MetaMask or Etherscan.
//
// Where the transactions come from:
//   - the webhook inbox (alchemy-webhook.js stores the contract's logs in ChainEvent as they happen);
//   - every transaction sent to the contract since the last run, from Alchemy's transfers API. (The free
//     Alchemy plan limits eth_getLogs to 10 blocks a request, too few to scan a day of Sepolia blocks.)
// Each transaction is checked with chain-escrow.verify, exactly like a browser confirm, and saved with
// the same compare-and-set on the job's chain history, so a sync racing a confirm can't save it twice.
// The contract is the source of truth: what it did is recorded even if VeriGig's own rules weren't
// consulted first. Drop consents and their withdrawals (requestDrop, cancelDrop) aren't mirrored: the
// drop request's reason lives only in VeriGig, so those are left to the drop form.
const crypto = require("node:crypto");
const mongoose = require("mongoose");
const { getAddress } = require("ethers");
const chain = require("./chain-escrow");
const alchemy = require("./alchemy");
const policy = require("./system-settings");

const SyncState = mongoose.models.EscrowSync || mongoose.model("EscrowSync",
  new mongoose.Schema({ _id: String, block: Number, at: Date }, { versionKey: false }));
const unsettled = ["Awaiting deposit", "In progress", "Submitted", "Revision requested", "Disputed"];
const PAGES = 5;   // transfers pages (1,000 transactions each) per run; the rest wait for the next run

const hexBlock = n => "0x" + n.toString(16);
const offchain = "Not sent to VeriGig: this step was signed directly on Sepolia.";

// The app action behind one deal's events in one transaction, from the event and the function called.
function actionOf(names, fn, role) {
  if (names.has("Released")) return { accept: "accept", claimAfterReview: "claimAfterReview", resolve: "resolve" }[fn];
  if (names.has("Refunded")) return { refundByFreelancer: "refundByFreelancer", resolve: "resolve", agreeToCancel: "agreeDrop" }[fn];
  if (names.has("DisputeWithdrawn")) return role === "moderator" ? "dismiss" : "withdrawDispute";
  for (const [event, action] of [["Created", "create"], ["Funded", "fund"], ["WorkSubmitted", "deliver"],
    ["RevisionRequested", "revise"], ["DisputeRaised", "dispute"]]) if (names.has(event)) return action;
  return null;   // CancelAgreed / CancelWithdrawn alone: drop consent, not mirrored
}

// The job changes a confirmed step makes, mirroring escrow.js and drop.js.
function changesFor(job, action, role, entry, config, at) {
  const due = days => new Date(at.getTime() + days * 86400000);
  const changes = {}, update = { $set: changes };
  const back = () => {
    changes.state = job.dispute?.from || (job.delivery ? "Submitted" : "In progress");
    changes.resolutionDue = null;
    changes["dispute.closedAt"] = at;
    if (changes.state === "Submitted") { changes.reviewDue = entry.reviewDue || due(config.reviewDays); changes.disputeDue = due(config.disputeDays); }
    update.$unset = { "dispute.percent": 1, "dispute.recommendation": 1, "dispute.recommendedBy": 1, claimedBy: 1 };
    update.$inc = { "dispute.version": 1 };
  };
  switch (action) {
    case "create": Object.assign(changes, { state: "Awaiting deposit", dealId: entry.dealId }); break;
    case "fund": changes.state = "In progress"; break;
    case "deliver":
      Object.assign(changes, { state: "Submitted", reviewDue: entry.reviewDue || due(config.reviewDays), disputeDue: due(config.disputeDays),
        reminded: false, delivery: offchain, deliveredAt: at, deliveryLink: "", deliveryFiles: [] });
      update.$unset = { revision: 1 };
      break;
    case "revise": Object.assign(changes, { state: "Revision requested", revision: offchain }); break;
    case "dispute":
      Object.assign(changes, { state: "Disputed", resolutionDue: due(config.resolutionDays),
        dispute: { reason: offchain, openedBy: role, openedAt: at, from: job.state, version: 0 } });
      break;
    case "withdrawDispute": back(); break;
    case "dismiss": back(); changes["dispute.closedNote"] = "Closed by the arbiter on Sepolia."; break;
    case "accept": case "claimAfterReview": changes.state = "Completed"; break;
    case "resolve": changes.state = "Resolved"; break;
    case "refundByFreelancer": changes.state = "Refunded"; break;
    case "agreeDrop":
      Object.assign(changes, { state: "Dropped", droppedFrom: job.state });
      update.$unset = { reviewDue: 1, disputeDue: 1, resolutionDue: 1 };
      break;
  }
  return update;
}

// The job a deal belongs to. A deal created outside VeriGig's confirm has no dealId saved yet: find the
// matching hire by the client's wallet and the job id the contract was given.
async function jobFor(Job, event) {
  if (event.name !== "Created") return Job.findOne({ network: chain.NETWORK, dealId: event.args.dealId }).lean();
  const candidates = await Job.find({ network: chain.NETWORK, dealId: { $in: [null, ""] }, clientWallet: getAddress(event.args.client) }).lean();
  return candidates.find(job => chain.jobKey(job) === event.args.jobId) || null;
}

// Applies one mined transaction to the jobs it touched. Returns counts; throws only on network errors.
async function apply(Job, hash, { arbiter, config }) {
  const { provider, address, escrow } = await chain.ready();
  const result = { applied: 0, known: 0, problems: [] };
  const [tx, receipt] = await Promise.all([provider.getTransaction(hash), provider.getTransactionReceipt(hash)]);
  if (!tx || !receipt) throw Error("Transaction not found yet");
  if (receipt.status !== 1 || !receipt.to || getAddress(receipt.to) !== address) return result;
  const fn = escrow.interface.parseTransaction(tx)?.name;
  const byDeal = new Map();
  for (const log of receipt.logs) {
    if (getAddress(log.address) !== address) continue;
    let event;
    try { event = escrow.interface.parseLog(log); } catch { continue; }
    if (!event?.args?.dealId) continue;
    if (!byDeal.has(event.args.dealId)) byDeal.set(event.args.dealId, []);
    byDeal.get(event.args.dealId).push(event);
  }
  const at = new Date(Number((await provider.getBlock(receipt.blockNumber))?.timestamp || Date.now() / 1000) * 1000);
  for (const events of byDeal.values()) {
    const job = await jobFor(Job, events.find(e => e.name === "Created") || events[0]);
    if (!job) { result.problems.push({ hash, reason: "No VeriGig job for this deal" }); continue; }
    if (job.chain?.some(r => String(r.hash).toLowerCase() === hash)) { result.known++; continue; }
    const from = getAddress(tx.from);
    const role = from === job.clientWallet ? "client" : from === job.workerWallet ? "freelancer" : from === arbiter ? "moderator" : null;
    const action = actionOf(new Set(events.map(e => e.name)), fn, role);
    if (!action || !role) continue;
    let entry;
    try {
      entry = await chain.verify(job, action, role, hash, from);
    } catch (error) {
      if (!(error instanceof chain.ChainError)) throw error;
      result.problems.push({ hash, job: String(job._id), reason: error.message });
      continue;
    }
    const { reviewDue, ...stored } = entry;
    if (action === "agreeDrop") stored.action = "dropRefund";
    stored.synced = true;
    const update = changesFor(job, action, role, entry, config, at);
    update.$push = { chain: stored };
    const length = job.chain?.length || 0;
    const filter = { _id: job._id, ["chain." + length]: { $exists: false }, "chain.hash": { $ne: hash } };
    if (length) filter["chain." + (length - 1) + ".hash"] = job.chain.at(-1).hash;
    if ((await Job.updateOne(filter, update)).modifiedCount) result.applied++;
    else result.problems.push({ hash, job: String(job._id), reason: "The job changed during the sync; the next run retries it" });
  }
  return result;
}

// One sync run. Safe to run often and concurrently: every save is a compare-and-set.
async function run({ Job = mongoose.model("Job") } = {}) {
  if (!chain.enabled()) return { skipped: "Sepolia escrow is off (ESCROW_MODE / ESCROW_ADDRESS)" };
  const { address, escrow, provider } = await chain.ready();
  const key = `${chain.NETWORK}:${address}`;
  const ChainEvent = require("./alchemy-webhook").ChainEvent;
  const settings = await mongoose.model("Settings").findById("dashboard").select("options").lean();
  const config = { ...policy.defaults, ...settings?.options };
  const arbiter = getAddress(await escrow.arbiter());
  const latest = await provider.getBlockNumber();
  const state = await SyncState.findById(key).lean();
  const start = Math.max(Number(state?.block ?? (Number(process.env.START_BLOCK) - 1 || latest - 7200)) + 1, 0);

  // Every transaction sent to the contract in [start, latest], oldest first.
  const found = new Map();
  let pageKey, pages = 0, toBlock = latest;
  // A local Hardhat chain has no transfers API, and no block-range limit on logs.
  if (chain.CHAIN_ID === 31337 && start <= latest)
    for (const log of await provider.getLogs({ address, fromBlock: start, toBlock: latest })) found.set(log.transactionHash.toLowerCase(), log.blockNumber);
  else if (start <= latest) do {
    const page = await alchemy.rpc("alchemy_getAssetTransfers", [{ toAddress: address, category: ["external"], excludeZeroValue: false,
      fromBlock: hexBlock(start), toBlock: hexBlock(latest), order: "asc", maxCount: "0x3e8", ...(pageKey && { pageKey }) }]);
    for (const t of page.transfers || []) found.set(t.hash.toLowerCase(), parseInt(t.blockNum, 16));
    pageKey = page.pageKey;
    // Out of pages for this run: stop at the last complete block so nothing in it is skipped.
    if (pageKey && ++pages >= PAGES) { toBlock = Math.max(...found.values()) - 1; break; }
  } while (pageKey);
  // Plus the webhook's inbox, which can hold transactions from before the cursor.
  const inbox = await ChainEvent.find({ processed: false, address: address.toLowerCase() }).select("tx block").lean();
  for (const e of inbox) if (!found.has(e.tx)) found.set(e.tx, e.block ?? 0);

  const summary = { from: start, to: toBlock, transactions: found.size, applied: 0, known: 0, problems: [] };
  let failedAt = null;
  for (const [hash, block] of [...found].sort((a, b) => a[1] - b[1])) {
    if (block > toBlock && !inbox.some(e => e.tx === hash)) continue;
    try {
      const r = await apply(Job, hash, { arbiter, config });
      summary.applied += r.applied; summary.known += r.known; summary.problems.push(...r.problems);
      await ChainEvent.updateMany({ tx: hash }, { $set: { processed: true } });
    } catch (error) {
      // Network trouble: leave it (and everything after it) for the next run.
      summary.problems.push({ hash, reason: "Retry next run: " + String(error.message).slice(0, 120) });
      failedAt = Math.min(failedAt ?? block, block);
    }
  }
  const cursor = failedAt != null ? Math.min(failedAt - 1, toBlock) : toBlock;
  if (cursor >= start - 1) await SyncState.updateOne({ _id: key }, { $set: { block: cursor, at: new Date() } }, { upsert: true });
  summary.cursor = cursor;
  return summary;
}

// GET /internal/escrow-sync with "Authorization: Bearer <CRON_SECRET>". Vercel Cron sends that header
// itself when CRON_SECRET is set in the project's environment variables.
function install(app) {
  app.get("/internal/escrow-sync", async (req, res) => {
    const secret = process.env.CRON_SECRET;
    if (!secret || secret.length < 16) return res.status(503).send("CRON_SECRET is not set");
    const given = Buffer.from(String(req.get("authorization") || ""));
    const expected = Buffer.from("Bearer " + secret);
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return res.sendStatus(401);
    try {
      res.json(await run());
    } catch (error) {
      console.error("Escrow sync failed:", error.message);
      res.status(503).send("Escrow sync failed");
    }
  });
}

// On a long-running server (not Vercel), sync every 2 minutes while any on-chain milestone is unsettled.
function schedule() {
  if (!chain.enabled() || process.env.VERCEL) return;
  let running = false;
  setInterval(async () => {
    if (running) return;
    running = true;
    try {
      if (await mongoose.model("Job").exists({ network: chain.NETWORK, state: { $in: unsettled } })) {
        const summary = await run();
        if (summary.applied || summary.problems?.length) console.log("Escrow sync:", JSON.stringify(summary));
      }
    } catch (error) {
      console.error("Escrow sync failed:", error.message);
    } finally { running = false; }
  }, 120000).unref();
}

module.exports = { run, apply, actionOf, changesFor, install, schedule, SyncState, offchain };
