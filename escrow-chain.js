// Isolated in-process EVM per job. No RPC endpoint, external keys or real funds.
const { Interface, id, getBytes, hexlify } = require("ethers");

let artifact;
function compile() {
  if (artifact) return artifact;
  const content = require("node:fs").readFileSync(__dirname + "/contracts/VeriGigEscrow.sol", "utf8");
  const output = JSON.parse(require("solc").compile(JSON.stringify({
    language: "Solidity", sources: { "VeriGigEscrow.sol": { content } },
    settings: { evmVersion: "shanghai", outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } },
  })));
  const contract = output.contracts?.["VeriGigEscrow.sol"]?.VeriGigEscrow;
  if (!contract) throw Error("Escrow compilation failed");
  artifact = { api: new Interface(contract.abi), bytecode: "0x" + contract.evm.bytecode.object };
  return artifact;
}

// Replay the committed signed blocks, then return one candidate block. Only a successful
// compare-and-set on the job persists it, so racing requests cannot settle twice.
async function execute(job, action, role, percent, { redeploy = false } = {}) {
  // Use EthereumJS's ESM entry points so its ESM dependencies load on Vercel.
  const { createVM, buildBlock } = await import("@ethereumjs/vm");
  const { createBlock } = await import("@ethereumjs/block");
  const { createCustomCommon, Mainnet, Hardfork } = await import("@ethereumjs/common");
  const { createLegacyTx, createTxFromRLP } = await import("@ethereumjs/tx");
  const { createAccount, createAddressFromPrivateKey } = await import("@ethereumjs/util");
  const { api, bytecode } = compile();
  const common = createCustomCommon({ chainId: 31337 }, Mainnet, { hardfork: Hardfork.Shanghai });
  const vm = await createVM({ common });
  const keys = {}, addresses = {};
  for (const actor of ["client", "freelancer", "moderator"]) {
    // Publicly reproducible test identities. Never use these on a public network.
    keys[actor] = getBytes(id("VeriGig-local-only/" + job._id + "/" + actor));
    addresses[actor] = createAddressFromPrivateKey(keys[actor]);
    await vm.stateManager.putAccount(addresses[actor], createAccount({ balance: 10n ** 24n }));
  }
  let parent = createBlock({ header: { timestamp: 1n, gasLimit: 30000000n, baseFeePerGas: 1n,
    stateRoot: await vm.stateManager.getStateRoot() } }, { common });
  let address;
  async function mine(tx) {
    const builder = await buildBlock(vm, { parentBlock: parent,
      headerData: { timestamp: parent.header.timestamp + 1n }, blockOpts: { putBlockIntoBlockchain: false } });
    const result = await builder.addTransaction(tx);
    if (result.execResult.exceptionError) throw Error("Escrow contract rejected transaction");
    if (result.createdAddress) address = result.createdAddress;
    parent = (await builder.build()).block;
    return result;
  }
  for (const record of job.chain || []) {
    const prior = createTxFromRLP(getBytes(record.raw), { common });
    await mine(prior);
    if (hexlify(parent.hash()) !== record.blockHash || hexlify(prior.hash()) !== record.hash)
      throw Error("Escrow history mismatch");
  }
  const deposit = action === "fund";
  // redeploy: lock the same deposit in a new contract after the old one was closed (see escrow.js).
  if (deposit === !!address && !(deposit && redeploy)) throw Error("Invalid escrow deployment state");
  const data = deposit ? bytecode + api.encodeDeploy([addresses.freelancer.toString(), addresses.moderator.toString(), job.fee || 0]).slice(2)
    : api.encodeFunctionData(action, action === "resolve" ? [percent] : []);
  const sender = await vm.stateManager.getAccount(addresses[role]);
  const tx = createLegacyTx({ nonce: sender.nonce, gasPrice: 10n, gasLimit: 3000000n,
    to: deposit ? undefined : address, value: deposit ? BigInt(job.budget) * 100n : 0n, data }, { common }).sign(keys[role]);
  const result = await mine(tx);
  const record = { action, role, at: new Date(), hash: hexlify(tx.hash()), raw: hexlify(tx.serialize()),
    blockHash: hexlify(parent.hash()), block: Number(parent.header.number), address: address.toString(),
    locked: Number((await vm.stateManager.getAccount(address)).balance) };
  if (deposit) record.feePercent = job.fee || 0;
  if (action === "accept" || action === "resolve") {
    const [, topics, bytes] = result.execResult.logs[0];
    const amounts = api.decodeEventLog("Settled", hexlify(bytes), topics.map(topic => hexlify(topic)));
    record.released = Number(amounts[0]);
    record.refunded = Number(amounts[1]);
    record.feePaid = 0;
    if (result.execResult.logs.length > 1) {
      const [, feeTopics, feeBytes] = result.execResult.logs[1];
      record.feePaid = Number(api.decodeEventLog("FeePaid", hexlify(feeBytes), feeTopics.map(t => hexlify(t)))[0]);
    }
    if (record.locked || record.released + record.refunded + record.feePaid !== job.budget * 100) throw Error("Invalid settlement");
  } else if (record.locked !== job.budget * 100) throw Error("Invalid escrow balance");
  return record;
}

module.exports = { execute };
