// Gas drip: a small amount of Sepolia ETH from VeriGig's own gas wallet, so testers don't have to find a
// faucet before their first escrow step. Only for clients and freelancers on the Sepolia escrow, only
// to a linked wallet that is running low, once per account and once per wallet, and under a daily cap
// (email wallets also get daily refills, below).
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

// Email wallets (privy.js) can't easily use an outside faucet: their address lives inside VeriGig. So
// after the first drip they may get a refill whenever they run low, at most once a day and
// GAS_DRIP_REFILLS times in all (default 5). One document per account per UTC day stops races.
const Refill = mongoose.models.GasRefill || mongoose.model("GasRefill", new mongoose.Schema({
  _id: String,                                   // "<user>:<YYYY-MM-DD>": one refill per account per day
  user: { type: String, index: true }, wallet: String,
  at: { type: Date, index: true }, amount: String, hash: String,
}, { versionKey: false }));
const refills = () => Math.min(Math.max(Number(process.env.GAS_DRIP_REFILLS) || 5, 0), 50);
const today = () => new Date().toISOString().slice(0, 10);
const tomorrow = () => new Date(Date.parse(today()) + 86400000);

const amount = () => {
  try { const value = parseEther(process.env.GAS_DRIP_AMOUNT || "0.01"); return value > 0n && value <= parseEther("0.05") ? value : parseEther("0.01"); }
  catch { return parseEther("0.01"); }
};
const daily = () => Math.min(Math.max(Number(process.env.GAS_DRIP_DAILY) || 20, 1), 500);
const enabled = () => chain.enabled() && /^(0x)?[0-9a-fA-F]{64}$/.test(process.env.GAS_DRIP_KEY || "");

class DripError extends Error {
  constructor(message, status = 409) { super(message); this.status = status; }
}

// Whether this user could get a drip now, for the setup checklist. Never throws. For an email wallet
// that has had today's refill, says when the next one is possible ({ wait }).
async function offer(user, address, activity, kind) {
  if (!enabled() || !address || !activity?.lowGas) return null;
  const used = await Drip.exists({ $or: [{ _id: address.toLowerCase() }, { user: String(user._id) }] }).catch(() => true);
  if (!used) return { amount: formatEther(amount()) };
  if (kind !== "email") return null;
  try {
    const id = String(user._id);
    if (await Refill.countDocuments({ user: id }) >= refills()) return null;
    if (await Refill.exists({ _id: id + ":" + today() })) return { wait: tomorrow().toISOString() };
    return { amount: formatEther(amount()), refill: true };
  } catch { return null; }
}

const recent = async () => await Drip.countDocuments({ at: { $gt: new Date(Date.now() - 86400000) } })
  + await Refill.countDocuments({ at: { $gt: new Date(Date.now() - 86400000) } });

async function send(user, address, kind) {
  if (!enabled()) throw new DripError("Free gas isn't set up on this server. Use a Sepolia faucet instead.", 503);
  if (!address) throw new DripError("Link a wallet first.", 404);
  let provider;
  try { ({ provider } = await chain.ready()); }
  catch (error) { throw new DripError(error instanceof chain.ChainError ? error.message : "Couldn't reach the Sepolia network. Try again in a minute.", 503); }
  const gasWallet = new Wallet(process.env.GAS_DRIP_KEY, provider);
  const to = getAddress(address);
  if (to === gasWallet.address) throw new DripError("That wallet is VeriGig's gas wallet.", 400);
  if (await provider.getBalance(to) >= LOW_GAS) throw new DripError("Your wallet already has enough Sepolia ETH for escrow steps.");
  if (await recent() >= daily())
    throw new DripError("Today's free gas has run out. Try again tomorrow, or use a Sepolia faucet.");
  const value = amount();
  if (await provider.getBalance(gasWallet.address) < value * 2n)
    throw new DripError("VeriGig's gas wallet is empty right now. Use a Sepolia faucet, and let an admin know.", 503);
  // Claim the drip first: the unique keys stop a second request (or a second account) racing this one.
  // An email wallet that already had its first drip claims today's refill instead.
  const id = String(user._id);
  let record = Drip, key = to.toLowerCase();
  if (await Drip.exists({ $or: [{ _id: key }, { user: id }] })) {
    if (kind !== "email") throw new DripError("Free gas has already been sent to this account or wallet.");
    if (await Refill.countDocuments({ user: id }) >= refills())
      throw new DripError("You've used all the free gas refills for this account. Ask an admin for more Sepolia ETH.");
    record = Refill; key = id + ":" + today();
  }
  try {
    await record.create(record === Drip ? { _id: key, user: id, at: new Date(), amount: formatEther(value) }
      : { _id: key, user: id, wallet: to.toLowerCase(), at: new Date(), amount: formatEther(value) });
  } catch (error) {
    if (error.code === 11000) throw new DripError(record === Drip ? "Free gas has already been sent to this account or wallet."
      : "You've already had today's free gas. More is available tomorrow.");
    throw error;
  }
  try {
    const tx = await gasWallet.sendTransaction({ to, value });
    await record.updateOne({ _id: key }, { $set: { hash: tx.hash } });
    require("./wallet-activity").forget(to);
    return { hash: tx.hash, amount: formatEther(value), url: chain.explorerTx(tx.hash) };
  } catch (error) {
    await record.deleteOne({ _id: key, hash: { $exists: false } });
    console.error("Gas drip failed:", error.shortMessage || error.message);
    throw new DripError("Couldn't send gas right now. Try again in a minute.", 502);
  }
}

module.exports = { enabled, offer, send, Drip, Refill, DripError };
