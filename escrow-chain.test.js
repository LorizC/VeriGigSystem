const test = require("node:test");
const assert = require("node:assert/strict");
const { execute } = require("./escrow-chain");

test("Only the assigned roles can move a funded milestone through settlement", async () => {
  const job = { _id: "escrow-test", budget: 1001, chain: [] };
  const apply = async (...args) => job.chain.push(await execute(job, ...args));
  await apply("fund", "client");
  assert.equal(job.chain[0].locked, 100100);
  await assert.rejects(apply("accept", "client"), /rejected/);
  await assert.rejects(apply("resolve", "moderator", 100), /rejected/);
  await assert.rejects(apply("deliver", "client"), /rejected/);
  await apply("deliver", "freelancer");
  await assert.rejects(apply("accept", "freelancer"), /rejected/);
  await apply("dispute", "client");
  await assert.rejects(apply("accept", "client"), /rejected/);
  await assert.rejects(apply("resolve", "client", 0), /rejected/);
  await assert.rejects(apply("resolve", "moderator", 101), /rejected/);
  for (const share of [0, 33, 100]) {
    const tx = await execute(job, "resolve", "moderator", share);
    assert.deepEqual([tx.released, tx.refunded, tx.locked], [1001 * share, 1001 * (100 - share), 0]);
  }
  await apply("resolve", "moderator", 0);
  await assert.rejects(apply("resolve", "moderator", 100), /rejected/);
  job.chain[0].blockHash = "invalid";
  await assert.rejects(apply("accept", "client"), /history mismatch/);
});

test("Fees apply only to the freelancer award and round down to whole credit cents", async () => {
  const job = { _id: "fee-test", budget: 1001, fee: 31, chain: [] };
  await assert.rejects(execute(job, "fund", "client"), /rejected/);
  job.fee = 10;
  job.chain.push(await execute(job, "fund", "client"));
  job.chain.push(await execute(job, "deliver", "freelancer"));
  const accepted = await execute(job, "accept", "client");
  assert.deepEqual([accepted.released, accepted.feePaid, accepted.refunded], [90090, 10010, 0]);
  job.chain.push(await execute(job, "dispute", "client"));
  for (const share of [0, 33]) {
    const tx = await execute(job, "resolve", "moderator", share);
    const fee = Math.floor(1001 * share / 10);
    assert.deepEqual([tx.released, tx.feePaid, tx.refunded], [1001 * share - fee, fee, 1001 * (100 - share)]);
  }
});
