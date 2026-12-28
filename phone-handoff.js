const crypto = require("node:crypto");
const mongoose = require("mongoose");
const QRCode = require("qrcode");

// Phone sign-in links: a signed-in client or freelancer asks for a one-time code, and the link
// opens VeriGig inside the MetaMask app's own browser already signed in. The phone shows a
// confirmation page first (server.js: /auth/handoff), so a link preview can't use the code up.
// Only the code's hash is stored; a code works once, for two minutes, and only while the account's
// sessionVersion is unchanged (a password change or "sign out everywhere" cancels it).
const LIFETIME = 2 * 60 * 1000;
const hash = code => crypto.createHash("sha256").update(code).digest("hex");
const validCode = code => typeof code === "string" && /^[A-Za-z0-9_-]{43}$/.test(code);

const Handoff = mongoose.models.Handoff || mongoose.model("Handoff", new mongoose.Schema({
  _id: String,
  user: { type: mongoose.Schema.Types.ObjectId, index: true },
  sessionVersion: Number,
  next: String,
  expires: { type: Date, index: { expires: 0 } },
}, { versionKey: false }));

// The MetaMask app opens dapp links over HTTPS, so a local address can't be reached from a phone.
function site(base) {
  const url = new URL(base);
  return { host: url.host, local: url.protocol !== "https:" || /^(localhost|127\.|\[::1\]|0\.0\.0\.0)/.test(url.hostname) };
}

// BASE_URL wins when it's a public HTTPS address. When it's still local (a copied .env), the link
// follows the site the user is on: Vercel (and other HTTPS proxies) serve it over HTTPS.
function origin(req, base) {
  if (!site(base).local) return base;
  const host = req.get("host") || "";
  const secure = !!process.env.VERCEL || req.get("x-forwarded-proto") === "https";
  return secure && /^[\w.-]+(:\d+)?$/.test(host) && !site("https://" + host).local ? "https://" + host : base;
}

async function create(user, next) {
  const code = crypto.randomBytes(32).toString("base64url");
  // One live code per account: a new one cancels the last.
  await Handoff.deleteMany({ user: user._id });
  await Handoff.create({ _id: hash(code), user: user._id, sessionVersion: user.sessionVersion, next,
    expires: new Date(Date.now() + LIFETIME) });
  return code;
}

const find = code => validCode(code) ? Handoff.findOne({ _id: hash(code), expires: { $gt: new Date() } }).lean() : null;
const consume = code => validCode(code) ? Handoff.findOneAndDelete({ _id: hash(code), expires: { $gt: new Date() } }).lean() : null;

function install(app, authenticated, limit, { base, returnPath }) {
  app.post("/dashboard/wallet/handoff", authenticated, limit, async (req, res) => {
    if (!["client", "freelancer"].includes(req.baseRole))
      return res.status(403).json({ message: "Only client and freelancer accounts can continue on a phone." });
    const next = returnPath(req.body.next) || "/dashboard/account";
    const code = await create(req.user, next);
    const from = origin(req, base);
    const { host, local } = site(from);
    const path = "/auth/handoff?code=" + code;
    const deepLink = "https://metamask.app.link/dapp/" + host + path;
    const svg = await QRCode.toString(deepLink, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
    res.json({ deepLink, url: new URL(path, from).href, local, expiresIn: LIFETIME / 1000,
      qr: "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64") });
  });
}

module.exports = { install, find, consume, validCode, site, origin, LIFETIME };
