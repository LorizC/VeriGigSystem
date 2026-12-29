// Sepolia escrow (contracts in chain/). Clients and freelancers sign in MetaMask; the server checks the
// app's rules first (escrow.js), then verifies the mined transaction here and mirrors it into Mongo.
// The only key the server holds is the arbiter's, used for moderator dismissals and settlements.
// Jobs hired while ESCROW_MODE=testnet carry `network`; all others keep the local simulation (escrow-chain.js).
const { JsonRpcProvider, Contract, Wallet, AbiCoder, keccak256, id, getAddress, parseUnits } = require("ethers");
const abi = require("./contracts/VeriGigEscrowV2.abi.json");

class ChainError extends Error {}
const fail = message => { throw new ChainError(message); };

const CHAIN_ID = Number(process.env.CHAIN_ID || 11155111);
const NETWORK = { 11155111: "sepolia", 31337: "localhost" }[CHAIN_ID] || "chain-" + CHAIN_ID;
const EXPLORER = CHAIN_ID === 11155111 ? "https://sepolia.etherscan.io" : null;
const DECIMALS = 6;

// New hires go on-chain only when the mode is on and the contract is configured.
const enabled = () => process.env.ESCROW_MODE === "testnet" && /^0x[0-9a-fA-F]{40}$/.test(process.env.ESCROW_ADDRESS || "");

let cached = null;
function chain() {
  if (cached) return cached;
  if (!/^0x[0-9a-fA-F]{40}$/.test(process.env.ESCROW_ADDRESS || "")) fail("Escrow contract is not configured");
  const url = process.env.RPC_URL ||
    (process.env.ALCHEMY_API_KEY && `https://eth-sepolia.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`);
  if (!url) fail("No RPC URL is configured");
  const provider = new JsonRpcProvider(url, CHAIN_ID, { staticNetwork: true });
  const address = getAddress(process.env.ESCROW_ADDRESS);
  const arbiter = process.env.ARBITER_KEY ? new Wallet(process.env.ARBITER_KEY, provider) : null;
  cached = { provider, address, escrow: new Contract(address, abi, provider), arbiter };
  return cached;
}

// chain() trusts CHAIN_ID without asking the node (staticNetwork), so a wrong RPC_URL (say, Ethereum
// Mainnet) would read zero balances and missing transactions, and the arbiter would sign on the wrong
// network. ready() asks the node once and refuses to go on unless it is the escrow's chain.
const CHAIN_NAMES = { 1: "Ethereum Mainnet", 11155111: "Sepolia", 31337: "a local Hardhat chain" };
let checked = null;
function ready() {
  const connection = chain();
  checked ||= connection.provider.send("eth_chainId", []).then(answer => {
    const actual = Number(answer);
    if (actual !== CHAIN_ID) {
      checked = null;
      console.error(`RPC_URL is on chain ${actual} (${CHAIN_NAMES[actual] || "unknown"}); the escrow needs chain ${CHAIN_ID} (${CHAIN_NAMES[CHAIN_ID] || "unknown"}).`);
      fail(`VeriGig's blockchain connection is set to ${CHAIN_NAMES[actual] || "chain " + actual} instead of ${CHAIN_NAMES[CHAIN_ID] || "chain " + CHAIN_ID}. An admin needs to fix RPC_URL.`);
    }
    return connection;
  }, error => { checked = null; throw error; });
  return checked;
}

// App action → contract function, and the events that prove it happened.
const calls = { create: "create", fund: "fund", deliver: "deliver", revise: "revise", accept: "accept",
  dispute: "dispute", withdrawDispute: "withdrawDispute", dismiss: "withdrawDispute", resolve: "resolve",
  claimAfterReview: "claimAfterReview", refundByFreelancer: "refundByFreelancer",
  requestDrop: "agreeToCancel", agreeDrop: "agreeToCancel", cancelDrop: "withdrawCancel" };
const events = { create: ["Created"], fund: ["Funded"], deliver: ["WorkSubmitted"], revise: ["RevisionRequested"],
  dispute: ["DisputeRaised"], withdrawDispute: ["DisputeWithdrawn"], dismiss: ["DisputeWithdrawn"],
  accept: ["Released"], claimAfterReview: ["Released"], resolve: ["Released", "Refunded"],
  refundByFreelancer: ["Refunded"], requestDrop: ["CancelAgreed"], agreeDrop: ["Refunded"], cancelDrop: ["CancelWithdrawn"] };
const actions = Object.keys(calls);

const cents = value => Number(value / 10n ** BigInt(DECIMALS - 2));   // 6-decimal token → the app's ×100 credit units
const jobKey = job => id(String(job._id));
const amountOf = job => parseUnits(String(job.budget), DECIMALS);
const dealIdOf = (client, job) => keccak256(AbiCoder.defaultAbiCoder().encode(["address", "bytes32"], [client, jobKey(job)]));
// The wallet a party's transactions must come from: the one saved on the job at hire.
const walletOf = (job, role) => role === "client" ? job.clientWallet : role === "freelancer" ? job.workerWallet : null;
const explorerTx = hash => EXPLORER && hash ? `${EXPLORER}/tx/${hash}` : null;

function base(action, wallet) {
  const { address } = chain();
  return { escrow: address, token: process.env.TOKEN_ADDRESS || null, abi, wallet: wallet && getAddress(wallet), fn: calls[action],
    chainId: CHAIN_ID, chainIdHex: "0x" + CHAIN_ID.toString(16), network: NETWORK };
}

// What the browser needs to send one milestone's transaction.
function params(job, action, role) {
  const wallet = walletOf(job, role);
  if (!wallet) fail("No wallet was saved for this party when the project was hired");
  if (action === "create")
    return { ...base(action, wallet), dealId: dealIdOf(wallet, job), args: [jobKey(job), job.workerWallet, amountOf(job).toString()] };
  if (!job.dealId) fail("This milestone has no escrow contract yet");
  return { ...base(action, wallet), amount: amountOf(job).toString(), args: [job.dealId] };
}
// Dropping a project signs once for all of its locked milestones.
function dropParams(parts, action, role) {
  const wallet = walletOf(parts[0], role);
  if (!wallet) fail("No wallet was saved for this party when the project was hired");
  return { ...base(action, wallet), args: [parts.map(p => p.dealId)] };
}

// Checks a mined transaction against one job and returns its chain record. Throws ChainError when the
// transaction doesn't prove the action: wrong sender, contract, call, job, terms, or a reused hash.
// A `reviewDue` on the result is the contract's review deadline: save it on the job, not in the record.
async function verify(job, action, role, hash, wallet, { sentAt } = {}) {
  const { provider, address, escrow } = await ready();
  if (typeof hash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(hash)) fail("Bad transaction hash");
  hash = hash.toLowerCase();
  if (job.chain?.some(r => String(r.hash).toLowerCase() === hash)) fail("Transaction already used");
  if (!wallet) fail("No wallet was saved for this party when the project was hired");
  const [tx, receipt] = await Promise.all([provider.getTransaction(hash), provider.getTransactionReceipt(hash)]);
  if (!tx || !receipt) fail("Transaction not found or not yet mined");
  if (receipt.status !== 1) fail("Transaction failed on-chain");
  if (!receipt.to || getAddress(receipt.to) !== address) fail("Wrong contract");
  if (getAddress(tx.from) !== getAddress(wallet)) fail("Signed by a different wallet");
  if (escrow.interface.parseTransaction(tx)?.name !== calls[action]) fail("Wrong contract call");
  const last = job.chain?.at(-1);
  if (last?.network && receipt.blockNumber < last.block) fail("Stale transaction");
  const dealId = action === "create" ? dealIdOf(wallet, job) : job.dealId;
  const logs = receipt.logs.filter(l => getAddress(l.address) === address).map(l => {
    try { return escrow.interface.parseLog(l); } catch { return null; }
  });
  const event = logs.find(e => e && events[action].includes(e.name) && e.args.dealId === dealId);
  if (!event) fail("Expected event missing for this job");
  if (action === "create" && (event.args.jobId !== jobKey(job) || getAddress(event.args.client) !== getAddress(wallet)
      || getAddress(event.args.freelancer) !== getAddress(job.workerWallet) || event.args.amount !== amountOf(job)))
    fail("Contract terms do not match the job");
  const sent = Number(sentAt);
  const record = { action, role, at: new Date(), hash, block: receipt.blockNumber, blockHash: receipt.blockHash,
    // Credits held by the contract after this step: none until the deposit, none after settlement (below).
    address, network: NETWORK, dealId, locked: action === "create" ? 0 : job.budget * 100,
    ...(Number.isFinite(sent) && sent > Date.now() - 3600000 && sent <= Date.now() && { sentAt: new Date(sent) }) };
  if (action === "create") record.feePercent = Number(await escrow.feePercent());
  // The contract, not the app's settings, decides when the client's review window closes.
  if (event.name === "WorkSubmitted") record.reviewDue = new Date(Number(event.args.reviewDue) * 1000);
  if (event.name === "DisputeWithdrawn") {
    const deal = await escrow.deals(dealId, { blockTag: receipt.blockNumber });
    if (Number(deal.stage) === 3) record.reviewDue = new Date(Number(deal.reviewDue) * 1000);
  }
  if (event.name === "Released")
    Object.assign(record, { locked: 0, released: cents(event.args.freelancerAmount), feePaid: cents(event.args.fee), refunded: 0 });
  if (event.name === "Refunded")
    Object.assign(record, { locked: 0, released: 0, feePaid: 0, refunded: cents(event.args.clientAmount) });
  return record;
}

// Whether an earlier agreeToCancel transaction (a drop request's consent) covers every given milestone.
// Unlike verify, later activity on a milestone doesn't matter: the contract keeps the consent until withdrawn.
async function consentCovers(parts, hash, wallet) {
  const { provider, address, escrow } = await ready();
  if (typeof hash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(hash) || !wallet) return false;
  const [tx, receipt] = await Promise.all([provider.getTransaction(hash), provider.getTransactionReceipt(hash)]);
  if (!tx || receipt?.status !== 1 || getAddress(receipt.to || "0x" + "0".repeat(40)) !== address || getAddress(tx.from) !== getAddress(wallet)) return false;
  const agreed = new Set(receipt.logs.filter(l => getAddress(l.address) === address).map(l => {
    try { return escrow.interface.parseLog(l); } catch { return null; }
  }).filter(e => e?.name === "CancelAgreed").map(e => e.args.dealId));
  return parts.every(p => agreed.has(p.dealId));
}

// The server signs only as arbiter, after escrow.js's own checks (dual approval, claiming) pass.
async function arbiterCall(job, action, release) {
  const { escrow, arbiter } = await ready();
  if (!arbiter) fail("Arbiter key missing");
  if (!job.dealId) fail("This milestone has no escrow contract yet");
  const contract = escrow.connect(arbiter);
  let tx;
  try {
    tx = action === "resolve" ? await contract.resolve(job.dealId, release) : await contract.withdrawDispute(job.dealId);
  } catch (error) {
    fail("The contract rejected the moderator transaction: " + (error.reason || error.shortMessage || "unknown reason"));
  }
  await tx.wait();
  return verify(job, action, "moderator", tx.hash, arbiter.address);
}

// With ESCROW_MODE=testnet a hire goes on the Sepolia escrow: both parties need a linked MetaMask wallet,
// and those addresses are saved on the job as the only ones its transactions may come from. Otherwise
// the hire stays on the local simulation and nothing is added. Used by marketplace.js and bookings.js.
async function hireWallets(clientId, workerId) {
  if (!enabled()) return { set: {} };
  const users = await require("mongoose").model("User").find({ _id: { $in: [clientId, workerId] } }).select("wallet").lean();
  const wallet = who => users.find(u => String(u._id) === String(who))?.wallet?.address;
  if (!wallet(clientId)) return { problem: "The client must link a wallet (MetaMask or email) before hiring: escrow on VeriGig now runs on the Sepolia test network." };
  if (!wallet(workerId)) return { problem: "The freelancer must link a wallet (MetaMask or email) first, so the Sepolia escrow can pay them." };
  if (wallet(clientId).toLowerCase() === wallet(workerId).toLowerCase()) return { problem: "The client and freelancer can't use the same wallet." };
  return { set: { network: NETWORK, clientWallet: getAddress(wallet(clientId)), workerWallet: getAddress(wallet(workerId)) } };
}

// Which of these users have a linked wallet, so pages can say who still needs one before a hire.
// null when the Sepolia escrow is off: then hiring needs no wallet.
async function linked(ids) {
  if (!enabled()) return null;
  const valid = [...new Set(ids.map(String))].filter(id => /^[a-f0-9]{24}$/.test(id));
  const users = await require("mongoose").model("User").find({ _id: { $in: valid }, "wallet.address": { $exists: true } }).select("_id").lean();
  return new Set(users.map(u => String(u._id)));
}

module.exports = { ChainError, ready, enabled, hireWallets, linked, actions, calls, events, params, dropParams, verify, consentCovers, arbiterCall, walletOf, explorerTx,
  dealIdOf, jobKey, amountOf, cents, chain, NETWORK, CHAIN_ID };
