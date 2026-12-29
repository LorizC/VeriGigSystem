const crypto = require("node:crypto");
const { verifyMessage, getAddress } = require("ethers");
const alchemy = require("./alchemy");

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
    // A Sepolia project's transactions must come from the wallets saved at hire (chain-escrow.js).
    if (["unlink", "challenge", "link"].includes(body.action) && await require("mongoose").model("Job").exists({
      network: { $exists: true }, $or: [{ owner: user.id }, { worker: user.id }],
      // Milestones carry the live states; a multi-milestone posting itself stays "Assigned" for good.
      state: { $in: ["Awaiting deposit", "In progress", "Submitted", "Revision requested", "Disputed"] } }))
      return res.status(409).json({ message: "This wallet is tied to an unfinished Sepolia escrow project. Finish or drop that project before changing wallets." });
    if (body.action === "unlink") {
      await User.updateOne({ _id: user._id }, { $unset: { wallet: 1, walletKey: 1 } });
      delete req.session.walletChallenge;
      return res.json({ linked: false });
    }
    if (typeof body.address !== "string" || !pattern.test(body.address))
      return res.status(400).json({ message: "The wallet returned an invalid address. Try again." });
    const address = getAddress(body.address.toLowerCase());
    if (body.action === "challenge") {
      const challenge = { address, nonce: crypto.randomBytes(16).toString("hex"), issued: new Date().toISOString() };
      req.session.walletChallenge = challenge;
      return res.json({ message: message(user, address, challenge.nonce, challenge.issued) });
    }
    if (body.action !== "link" || typeof body.signature !== "string" || body.signature.length > 200)
      return res.status(400).json({ message: "Sign the message in your wallet to link it." });
    const challenge = req.session.walletChallenge;
    delete req.session.walletChallenge;
    if (!challenge || challenge.address !== address || Date.now() - Date.parse(challenge.issued) > 10 * 60000)
      return res.status(409).json({ message: "The signing request expired. Connect again." });
    let signer;
    try { signer = verifyMessage(message(user, address, challenge.nonce, challenge.issued), body.signature); }
    catch { signer = ""; }
    if (signer !== address) return res.status(400).json({ message: "The signature does not match this wallet." });
    try {
      // kind only picks which wallet the pages open: "email" (Privy, privy.js) or MetaMask. Both are
      // ordinary accounts proven by the signature above, so nothing else depends on it.
      const kind = body.kind === "email" && require("./privy").enabled() ? "email" : "metamask";
      await User.updateOne({ _id: user._id }, { $set: { wallet: { address, linkedAt: new Date(), kind }, walletKey: address.toLowerCase() } });
    } catch (error) {
      if (error.code === 11000) return res.status(409).json({ message: "This wallet is already linked to another VeriGig account." });
      throw error;
    }
    req.session.notice = (body.kind === "email" ? "Privy email wallet" : "MetaMask wallet") + " linked: " + short(address) + ".";
    return res.json({ linked: true, address });
  });

  // The linked wallet's Sepolia balances and recent transfers, for the wallet panel (wallet-activity.js).
  app.get("/dashboard/wallet/activity", authenticated, limit, async (req, res) => {
    if (!["freelancer", "client"].includes(req.user.role)) return res.sendStatus(403);
    if (!alchemy.configured()) return res.status(503).json({ message: "Blockchain data is not set up on this server." });
    const wallet = (await User.findById(req.user._id).select("wallet").lean())?.wallet;
    const address = wallet?.address;
    if (!address) return res.status(404).json({ message: "Link a wallet first." });
    try {
      const activity = await require("./wallet-activity").load(address, req.query.limit === "20" ? 20 : 5);
      return res.json({ ...activity, drip: await require("./gas-drip").offer(req.user, address, activity, wallet.kind) });
    } catch {
      return res.status(502).json({ message: "Couldn't load wallet activity from Sepolia right now. Try again shortly." });
    }
  });

  // Free Sepolia ETH for gas, once, to a linked wallet that is running low (gas-drip.js).
  app.post("/dashboard/wallet/gas", authenticated, limit, async (req, res) => {
    if (!["freelancer", "client"].includes(req.user.role)) return res.sendStatus(403);
    const wallet = (await User.findById(req.user._id).select("wallet").lean())?.wallet;
    const drip = require("./gas-drip");
    try {
      return res.json(await drip.send(req.user, wallet?.address, wallet?.kind));
    } catch (error) {
      if (error instanceof drip.DripError) return res.status(error.status).json({ message: error.message });
      console.error("Gas drip failed:", error.message);
      return res.status(502).json({ message: "Couldn't send gas right now. Try again in a minute." });
    }
  });

  // Dry run of an escrow transaction before MetaMask opens (escrow-preview.js). The sender is always
  // the linked wallet, and only the escrow and token contracts can be targets.
  app.post("/dashboard/wallet/preview", authenticated, limit, async (req, res) => {
    if (!["freelancer", "client"].includes(req.user.role)) return res.sendStatus(403);
    if (!alchemy.configured()) return res.status(503).json({ message: "Blockchain data is not set up on this server." });
    const targets = [process.env.ESCROW_ADDRESS, process.env.TOKEN_ADDRESS].filter(a => pattern.test(a || "")).map(a => a.toLowerCase());
    if (!targets.length) return res.status(503).json({ message: "The Sepolia escrow contract isn't deployed yet." });
    const { to, data = "0x", value = "0x0" } = req.body;
    if (typeof to !== "string" || !targets.includes(to.toLowerCase()) || typeof data !== "string" || !/^0x[0-9a-fA-F]{0,20000}$/.test(data)
        || typeof value !== "string" || !/^0x[0-9a-fA-F]{1,64}$/.test(value))
      return res.status(400).json({ message: "That transaction can't be previewed." });
    const from = (await User.findById(req.user._id).select("wallet").lean())?.wallet?.address;
    if (!from) return res.status(404).json({ message: "Link a wallet first." });
    try {
      return res.json(await require("./escrow-preview").preview({ from, to, data, value }));
    } catch {
      return res.status(502).json({ message: "Couldn't check this transaction on Sepolia right now. You can still continue in MetaMask." });
    }
  });
}

module.exports = { install, short };
