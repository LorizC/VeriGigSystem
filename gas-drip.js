// Gas drip: a small amount of Sepolia ETH from VeriGig's own gas wallet, so testers don't have to find a
// faucet before their first escrow step. Only for clients and freelancers on the Sepolia escrow, only
// to a linked wallet that is running low, once per account and once per wallet, and under a daily cap.
//   GAS_DRIP_KEY     private key of a separate, testnet-only gas wallet (not the arbiter or deployer)
//   GAS_DRIP_AMOUNT  Sepolia ETH per drip (default 0.01)
//   GAS_DRIP_DAILY   drips per 24 hours across all users (default 20)
const mongoose = require("mongoose");
const { Wallet, parseEther, formatEther, getAddress } = require("ethers");
const chain = require("./chain-escrow");
const { LOW_GAS } = require("./wallet-activity");

const Drip = mongoose.models.GasDrip || mongoose.model("GasDrip", new mongoose.Schema({
  _id: String,                                   // the wallet, lowercase: one drip per wallet
  user: { type: String, unique: true },          // and one per account
  at: { type: Date, index: true }, amount: String, hash: String,
}, { versionKey: false }));

const amount = () => {
  try { const value = parseEther(process.env.GAS_DRIP_AMOUNT || "0.01"); return value > 0n && value <= parseEther("0.05") ? value : parseEther("0.01"); }
  catch { return parseEther("0.01"); }
};
const daily = () => Math.min(Math.max(Number(process.env.GAS_DRIP_DAILY) || 20, 1), 500);
const enabled = () => chain.enabled() && /^(0x)?[0-9a-fA-F]{64}$/.test(process.env.GAS_DRIP_KEY || "");

class DripError extends Error {
  constructor(message, status = 409) { super(message); this.status = status; }
}

// Whether this user could get a drip now, for the setup checklist. Never throws.
async function offer(user, address, activity) {
  if (!enabled() || !address || !activity?.lowGas) return null;
  const used = await Drip.exists({ $or: [{ _id: address.toLowerCase() }, { user: String(user._id) }] }).catch(() => true);
  return used ? null : { amount: formatEther(amount()) };
}

async function send(user, address) {
  if (!enabled()) throw new DripError("Free gas isn't set up on this server. Use a Sepolia faucet instead.", 503);
  if (!address) throw new DripError("Link a MetaMask wallet first.", 404);
  let provider;
  try { ({ provider } = await chain.ready()); }
  catch (error) { throw new DripError(error instanceof chain.ChainError ? error.message : "Couldn't reach the Sepolia network. Try again in a minute.", 503); }
  const gasWallet = new Wallet(process.env.GAS_DRIP_KEY, provider);
  const to = getAddress(address);
  if (to === gasWallet.address) throw new DripError("That wallet is VeriGig's gas wallet.", 400);
  if (await provider.getBalance(to) >= LOW_GAS) throw new DripError("Your wallet already has enough Sepolia ETH for escrow steps.");
  if (await Drip.countDocuments({ at: { $gt: new Date(Date.now() - 86400000) } }) >= daily())
    throw new DripError("Today's free gas has run out. Try again tomorrow, or use a Sepolia faucet.");
  const value = amount();
  if (await provider.getBalance(gasWallet.address) < value * 2n)
    throw new DripError("VeriGig's gas wallet is empty right now. Use a Sepolia faucet, and let an admin know.", 503);
  // Claim the drip first: the unique keys stop a second request (or a second account) racing this one.
  try {
    await Drip.create({ _id: to.toLowerCase(), user: String(user._id), at: new Date(), amount: formatEther(value) });
  } catch (error) {
    if (error.code === 11000) throw new DripError("Free gas has already been sent to this account or wallet.");
    throw error;
  }
  try {
    const tx = await gasWallet.sendTransaction({ to, value });
    await Drip.updateOne({ _id: to.toLowerCase() }, { $set: { hash: tx.hash } });
    require("./wallet-activity").forget(to);
    return { hash: tx.hash, amount: formatEther(value), url: chain.explorerTx(tx.hash) };
  } catch (error) {
    await Drip.deleteOne({ _id: to.toLowerCase(), hash: { $exists: false } });
    console.error("Gas drip failed:", error.shortMessage || error.message);
    throw new DripError("Couldn't send gas right now. Try again in a minute.", 502);
  }
}

module.exports = { enabled, offer, send, Drip, DripError };
