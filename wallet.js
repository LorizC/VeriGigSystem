const crypto = require("node:crypto");
const { verifyMessage, getAddress } = require("ethers");

// Linking proves the account holder controls the address by signing a one-time message.
// Payouts stay simulated: the address is shown on payout screens and never receives funds.
const short = address => address ? address.slice(0, 6) + "…" + address.slice(-4) : "";
const pattern = /^0x[0-9a-fA-F]{40}$/;

function message(user, address, nonce, issued) {
  return `VeriGig wallet link\n\nSign this message to link ${address} to your VeriGig account.\nThis does not send a transaction or cost gas.\n\nAccount: ${user.id}\nNonce: ${nonce}\nIssued: ${issued}`;
}

function install(app, authenticated, User, limit) {
  app.post("/dashboard/wallet", authenticated, limit, async (req, res) => {
    const { user, body } = req;
    if (!["freelancer", "client"].includes(user.role)) return res.status(403).json({ message: "Only freelancer and client accounts can link a wallet." });
    if (body.action === "unlink") {
      await User.updateOne({ _id: user._id }, { $unset: { wallet: 1, walletKey: 1 } });
      delete req.session.walletChallenge;
      return res.json({ linked: false });
    }
    if (typeof body.address !== "string" || !pattern.test(body.address))
      return res.status(400).json({ message: "MetaMask returned an invalid address. Try again." });
    const address = getAddress(body.address.toLowerCase());
    if (body.action === "challenge") {
      const challenge = { address, nonce: crypto.randomBytes(16).toString("hex"), issued: new Date().toISOString() };
      req.session.walletChallenge = challenge;
      return res.json({ message: message(user, address, challenge.nonce, challenge.issued) });
    }
    if (body.action !== "link" || typeof body.signature !== "string" || body.signature.length > 200)
      return res.status(400).json({ message: "Sign the message in MetaMask to link your wallet." });
    const challenge = req.session.walletChallenge;
    delete req.session.walletChallenge;
    if (!challenge || challenge.address !== address || Date.now() - Date.parse(challenge.issued) > 10 * 60000)
      return res.status(409).json({ message: "The signing request expired. Connect again." });
    let signer;
    try { signer = verifyMessage(message(user, address, challenge.nonce, challenge.issued), body.signature); }
    catch { signer = ""; }
    if (signer !== address) return res.status(400).json({ message: "The signature does not match this wallet." });
    try {
      await User.updateOne({ _id: user._id }, { $set: { wallet: { address, linkedAt: new Date() }, walletKey: address.toLowerCase() } });
    } catch (error) {
      if (error.code === 11000) return res.status(409).json({ message: "This wallet is already linked to another VeriGig account." });
      throw error;
    }
    req.session.notice = "MetaMask wallet linked: " + short(address) + ".";
    return res.json({ linked: true, address });
  });
}

module.exports = { install, short };
