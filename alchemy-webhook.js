// Alchemy Custom (GraphQL) webhook for the escrow contract. Alchemy POSTs each new Sepolia block's
// matching logs here; we verify the signature, keep the escrow contract's logs, and store each one
// once in ChainEvent (keyed by transaction hash and log index, so retries and duplicates are harmless).
// ChainEvent is the inbox the escrow sync reads from; see the escrow guide, Step 12.
const crypto = require("node:crypto");
const express = require("express");
const mongoose = require("mongoose");

const ChainEvent = mongoose.models.ChainEvent || mongoose.model("ChainEvent", new mongoose.Schema({
  _id: String,                       // "<tx hash>:<log index>"
  network: String, block: Number, blockHash: String, timestamp: Date,
  tx: String, index: Number, address: String, topics: [String], data: String,
  webhookEvent: String, receivedAt: Date, processed: { type: Boolean, default: false, index: true },
}, { versionKey: false }));

const isHash = value => typeof value === "string" && /^0x[0-9a-fA-F]{64}$/.test(value);
const isData = value => typeof value === "string" && /^0x[0-9a-fA-F]*$/.test(value) && value.length <= 20000;

// HMAC-SHA256 of the raw body with the webhook's signing key, compared in constant time.
function verifySignature(rawBody, signature, secret) {
  if (!secret || typeof signature !== "string" || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature.toLowerCase()));
}

// The escrow logs in one webhook payload, validated and shaped for storage. Anything malformed is
// skipped rather than trusted: the signature proves the sender, not the shape.
function extractLogs(payload, { address } = {}) {
  const block = payload?.event?.data?.block;
  if (!block || !Array.isArray(block.logs) || !isHash(block.hash)) return [];
  const want = address ? address.toLowerCase() : null;
  const number = Number(block.number);
  const timestamp = new Date(Number(block.timestamp) * 1000);
  return block.logs.flatMap(log => {
    const from = String(log?.account?.address || "").toLowerCase();
    const tx = log?.transaction?.hash;
    if (!/^0x[0-9a-f]{40}$/.test(from) || (want && from !== want) || !isHash(tx) || !Number.isInteger(log.index)) return [];
    if (!Array.isArray(log.topics) || log.topics.length > 4 || !log.topics.every(isHash) || !isData(log.data)) return [];
    return [{ _id: `${tx.toLowerCase()}:${log.index}`, network: payload.event.network || null,
      block: Number.isSafeInteger(number) ? number : null, blockHash: block.hash, timestamp: isNaN(timestamp) ? null : timestamp,
      tx: tx.toLowerCase(), index: log.index, address: from, topics: log.topics, data: log.data }];
  });
}

function handler({ model = ChainEvent, secret = () => process.env.ALCHEMY_WEBHOOK_SIGNING_KEY,
  address = () => process.env.ESCROW_ADDRESS } = {}) {
  return async (req, res) => {
    const key = secret();
    if (!key) return res.status(503).send("Webhook signing key is not configured.");
    if (!Buffer.isBuffer(req.body) || !verifySignature(req.body, req.get("x-alchemy-signature"), key))
      return res.sendStatus(401);
    let payload;
    try { payload = JSON.parse(req.body.toString("utf8")); } catch { return res.sendStatus(400); }
    if (payload?.type !== "GRAPHQL") return res.sendStatus(204);      // not a custom webhook: nothing to store
    const logs = extractLogs(payload, { address: address() });
    if (logs.length) {
      const receivedAt = new Date();
      await model.bulkWrite(logs.map(log => ({ updateOne: { filter: { _id: log._id }, upsert: true,
        update: { $setOnInsert: { ...log, webhookEvent: String(payload.id || ""), receivedAt, processed: false } } } })), { ordered: false });
    }
    return res.status(200).json({ stored: logs.length });
  };
}

// Mount before the session and CSRF middleware: Alchemy has no session, and the signature needs the raw body.
function install(app) {
  app.post("/webhooks/alchemy", express.raw({ type: "application/json", limit: "1mb" }), handler());
}

module.exports = { install, handler, verifySignature, extractLogs, ChainEvent };
