// Offline tests for the Alchemy features: webhook signatures and parsing, the webhook endpoint,
// wallet transfer filtering and revert decoding. Run: npm run test:alchemy
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const express = require("express");
const { AbiCoder } = require("ethers");
const { verifySignature, extractLogs, handler } = require("./alchemy-webhook");
const { mergeTransfers } = require("./wallet-activity");
const { revertReason } = require("./escrow-preview");

const ESCROW = "0x" + "ab".repeat(20);
const OTHER = "0x" + "cd".repeat(20);
const h = n => "0x" + n.toString(16).padStart(64, "0");
const sign = (body, key) => crypto.createHmac("sha256", key).update(body).digest("hex");
const payload = logs => ({ webhookId: "wh_1", id: "whevt_1", type: "GRAPHQL",
  event: { network: "ETH_SEPOLIA", data: { block: { hash: h(1), number: 123, timestamp: 1767000000, logs } } } });
const log = (address, tx, index) => ({ data: "0x", topics: [h(9)], index, account: { address }, transaction: { hash: tx, status: 1 } });

test("signature: accepts the real HMAC, rejects tampering and junk", () => {
  const body = Buffer.from('{"a":1}');
  assert.equal(verifySignature(body, sign(body, "secret"), "secret"), true);
  assert.equal(verifySignature(Buffer.from('{"a":2}'), sign(body, "secret"), "secret"), false);
  assert.equal(verifySignature(body, sign(body, "other"), "secret"), false);
  assert.equal(verifySignature(body, "not-hex", "secret"), false);
  assert.equal(verifySignature(body, undefined, "secret"), false);
  assert.equal(verifySignature(body, sign(body, "secret"), ""), false);
});

test("extractLogs keeps only well-formed logs from the escrow contract", () => {
  const logs = extractLogs(payload([
    log(ESCROW, h(2), 0),
    log(OTHER, h(3), 1),                                   // another contract
    { ...log(ESCROW, "0xnothash", 2) },                     // malformed tx hash
    { ...log(ESCROW, h(4), 3), topics: ["0x01"] },          // malformed topic
    { ...log(ESCROW.toUpperCase().replace("0X", "0x"), h(5), 4) },
  ]), { address: ESCROW });
  assert.deepEqual(logs.map(l => l._id), [h(2) + ":0", h(5) + ":4"]);
  assert.equal(logs[0].block, 123);
  assert.equal(logs[0].timestamp.toISOString(), new Date(1767000000 * 1000).toISOString());
  assert.deepEqual(extractLogs({ type: "GRAPHQL" }), []);
});

test("webhook endpoint: verifies, stores each log once, rejects forgeries", async () => {
  const writes = [];
  const model = { bulkWrite: async ops => { writes.push(...ops); } };
  const app = express();
  app.post("/webhooks/alchemy", express.raw({ type: "application/json" }),
    handler({ model, secret: () => "signing-key", address: () => ESCROW }));
  const server = app.listen(0);
  const url = `http://127.0.0.1:${server.address().port}/webhooks/alchemy`;
  const post = (body, signature) => fetch(url, { method: "POST", body,
    headers: { "Content-Type": "application/json", ...(signature && { "X-Alchemy-Signature": signature }) } });
  try {
    const body = JSON.stringify(payload([log(ESCROW, h(2), 0), log(OTHER, h(3), 1)]));
    assert.equal((await post(body, sign(body, "wrong-key"))).status, 401);
    assert.equal((await post(body)).status, 401);
    assert.equal(writes.length, 0);
    const ok = await post(body, sign(body, "signing-key"));
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { stored: 1 });
    assert.equal(writes.length, 1);
    const op = writes[0].updateOne;
    assert.deepEqual(op.filter, { _id: h(2) + ":0" });
    assert.equal(op.upsert, true);
    assert.equal(op.update.$setOnInsert.processed, false);   // $setOnInsert: a retried delivery changes nothing
    const other = JSON.stringify({ type: "ADDRESS_ACTIVITY", event: {} });
    assert.equal((await post(other, sign(other, "signing-key"))).status, 204);
  } finally {
    server.close();
  }
});

test("webhook endpoint answers 503 until a signing key is configured", async () => {
  const app = express();
  app.post("/w", express.raw({ type: "application/json" }), handler({ model: {}, secret: () => "" }));
  const server = app.listen(0);
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/w`, { method: "POST", body: "{}", headers: { "Content-Type": "application/json" } });
    assert.equal(response.status, 503);
  } finally {
    server.close();
  }
});

test("mergeTransfers: newest first, de-duplicated, spam tokens dropped, raw amounts scaled", () => {
  const me = "0x" + "11".repeat(20);
  const token = { address: "0x" + "77".repeat(20), symbol: "vCRD", decimals: 6 };
  const t = (n, extra) => ({ blockNum: "0x" + n.toString(16), uniqueId: "u" + n, hash: h(n), from: OTHER, to: me,
    category: "external", value: 1, metadata: { blockTimestamp: "2026-12-25T00:00:00.000Z" }, ...extra });
  const rows = mergeTransfers(me, [
    t(5),
    t(9, { category: "erc20", value: null, rawContract: { address: token.address, value: "0x0f4240" } }),
    t(7, { category: "erc20", rawContract: { address: "0x" + "ff".repeat(20) } }),     // spam token
    t(5),                                                                            // duplicate
  ], [t(8, { from: me, to: OTHER, value: null, rawContract: { value: "0x0de0b6b3a7640000" } })], { token });
  assert.deepEqual(rows.map(r => [r.direction, r.asset, r.value]), [["in", "vCRD", "1.0"], ["out", "ETH", "1.0"], ["in", "ETH", "1"]]);
  assert.equal(rows[1].counterparty, OTHER);
  assert.deepEqual(mergeTransfers(me, [t(7, { category: "erc20", rawContract: { address: token.address } })], []), []);
});

test("revertReason decodes require() messages and panics", () => {
  const coder = AbiCoder.defaultAbiCoder();
  assert.equal(revertReason("0x08c379a0" + coder.encode(["string"], ["not allowed"]).slice(2)), "not allowed");
  assert.equal(revertReason("0x4e487b71" + coder.encode(["uint256"], [17]).slice(2)), "Contract error (panic code 17)");
  assert.equal(revertReason("0x"), null);
  assert.equal(revertReason(undefined), null);
  assert.equal(revertReason("0x08c379a0zz"), null);
});
