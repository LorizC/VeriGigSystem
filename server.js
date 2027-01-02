require("dotenv").config();
const http = require("node:http");
const express = require("express"),
  mongoose = require("mongoose");
const session = require("express-session"),
  MongoStore = require("connect-mongo");
const bcrypt = require("bcrypt"),
  helmet = require("helmet"),
  crypto = require("crypto");
const nodemailer = require("nodemailer"),
  { rateLimit } = require("express-rate-limit");
const app = express();
const google = require("./google-signin");
module.exports = app;
app.use(async (req, res, next) => {
  if (!(await ready)) return res.sendStatus(503);
  next();
});
const { sessionPolicy } = require("./session-policy");
const policy = require("./system-settings");
const operations = require("./operations");
const sessionCollection = mongoose.connection.collection("sessions");
const sessions = sessionPolicy(sessionCollection);
const { MONGODB_URI, SESSION_SECRET, BASE_URL } = process.env;
const production = process.env.NODE_ENV === "production";
if (
  !MONGODB_URI ||
  !SESSION_SECRET ||
  SESSION_SECRET.length < 32 ||
  SESSION_SECRET.startsWith("replace-") ||
  !BASE_URL
)
  throw Error("Configure .env first");
if (production && !BASE_URL.startsWith("https://"))
  throw Error("HTTPS required");
const features = require("./features");
const moderation = require("./moderation");
const { deadline, expireAccess } = require("./access-policy");
const { validReason } = require("./action-reasons");
const grantable = require("./grantable");
const { AuthEvent, recordAuth, authEvents } = require("./auth-events");
const User = mongoose.models.User || mongoose.model(
  "User",
  new mongoose.Schema(
    {
      firstName: String,
      business: String,
      lastName: String,
      username: String,
      usernameKey: { type: String, unique: true, sparse: true },
      privacy: mongoose.Schema.Types.Mixed,
      contactPhone: String,
      socialLinks: { type: mongoose.Schema.Types.Mixed, select: false },
      profilePhoto: { type: String, select: false },
      name: { type: String, required: true, maxlength: 101 },
      email: { type: String, required: true, unique: true },
      googleId: { type: String, unique: true, sparse: true, select: false },
      passwordHash: { type: String, required() { return !this.googleId; } },
      resetHash: String,
      resetExpires: Date, resetMailAt: Date,
      sessionVersion: { type: Number, default: 0 },
      noticesSeen: { at: Date, id: mongoose.Schema.Types.ObjectId },
      emailVerified: { type: Boolean, default: true },
      suspendedUntil: Date, passwordFailures: Number, failureSince: Date, lockedUntil: Date,
      jobSkills: String, matchCache: mongoose.Schema.Types.Mixed, city: String, bookable: Boolean,
      headline: String, rate: Number, availability: String, bio: String,
      wallet: { address: String, linkedAt: Date, kind: String }, walletKey: { type: String, unique: true, sparse: true },
      role: { type: String, enum: ["freelancer", "client", "moderator", "systemadmin"], default: "freelancer" },
      originalRole: { type: String, enum: ["freelancer", "client"] },
      suspended: { type: Boolean, default: false },
      lastLoginAt: Date,
      savedGigs: { type: [String], default: undefined },
      gigFeedback: { type: Map, of: { type: String, enum: ["yes", "no"] } },
      // A client's rating of an AI match, keyed "<project id>-<freelancer id>".
      matchFeedback: { type: Map, of: { type: String, enum: ["yes", "no"] } },
      accessUntil: { type: Date, index: true, sparse: true },
      accessHistory: { type: [{
        _id: false, at: Date, actor: String, action: String, role: String, permissions: [String],
        reason: String, before: { type: [String], default: undefined }, previousUntil: Date, until: Date,
      }], select: false, default: undefined },
      proposal: String, // Legacy field cleared on access changes.
      permissions: { type: [{ type: String, enum: Object.values(features).flatMap(Object.keys) }], default: [] },
    },
    { timestamps: true },
  ),
);
const Settings = mongoose.models.Settings || mongoose.model("Settings", new mongoose.Schema({
  _id: String,
  workspace: { type: String, required: true, maxlength: 24 },
  options: mongoose.Schema.Types.Mixed, revision: Number,
  changes: { type: [mongoose.Schema.Types.Mixed], default: undefined },
  allowedGrants: { type: [{ type: String, enum: Object.keys(features.moderator) }], default: undefined },
}));
const hash = (s) => crypto.createHash("sha256").update(s).digest("hex");
const token = () => crypto.randomBytes(32).toString("hex");
const email = (v) => (typeof v === "string" ? v.trim().toLowerCase() : "");
const { emailPattern, workspacePattern, searchPattern, passwordCharacters, usernamePattern, phonePattern, profileCity } = require("./input-rules");
const validEmail = (v) => typeof v === "string" && v.length <= 254 && emailPattern.test(v);
const validLoginPassword = (v) =>
  typeof v === "string" &&
  v.length >= 8 &&
  v.length <= 50 &&
  passwordCharacters.test(v);

const validPassword = (v) =>
  validLoginPassword(v) &&
  /\p{L}/u.test(v) &&
  /[0-9]/.test(v) &&
  /[!@^~.]/.test(v);

// Encode long UTF-8 passwords before bcrypt so no bytes are discarded.
const encoded = (value) =>
  crypto.createHash("sha384").update(value).digest("base64");
async function hashPassword(value) {
  if (Buffer.byteLength(value) <= 72) return bcrypt.hash(value, 12);
  return "sha384:" + (await bcrypt.hash(encoded(value), 12));
}
function checkPassword(value, stored) {
  if (!stored) return false;
  if (stored.startsWith("sha384:"))
    return bcrypt.compare(encoded(value), stored.slice(7));
  return bcrypt.compare(Buffer.byteLength(value) <= 72 ? value : "", stored);
}
const capitalize = (value) =>
  typeof value === "string"
    ? value.replace(/^./u, (letter) => letter.toUpperCase())
    : value;
const esc = (v) =>
  String(v).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const googleOrigin = "https://accounts.google.com/gsi/";
const googleHeaders = helmet({
  strictTransportSecurity: production ? undefined : false,
  crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
  contentSecurityPolicy: { directives: {
    upgradeInsecureRequests: production ? [] : null,
    scriptSrc: ["'self'", googleOrigin + "client"],
    frameSrc: ["'self'", googleOrigin],
    connectSrc: ["'self'", googleOrigin],
    styleSrc: ["'self'", "'unsafe-inline'", googleOrigin + "style"],
  } },
});
const standardHeaders = helmet({
    strictTransportSecurity: production ? undefined : false,
    contentSecurityPolicy: {
      // Email wallets (privy.js) add Privy's sign-in origins when PRIVY_APP_ID is set.
      // blob: lets the Verified Documents page preview a chosen file in its viewer before upload.
      directives: require("./privy").csp({ upgradeInsecureRequests: production ? [] : null,
        imgSrc: ["'self'", "data:", "blob:"], frameSrc: ["'self'", "blob:"] }),
    },
  });
app.use((req, res, next) => {
  const headers = google.clientId && ["/login", "/signup", "/forgot-password", "/auth/google", "/verify"].includes(req.path)
    ? googleHeaders : standardHeaders;
  headers(req, res, next);
});
app.post("/dashboard/profile", express.urlencoded({ extended: false, limit: "512kb" }));
app.post("/dashboard/settings/options", express.urlencoded({ extended: false, limit: "128kb" }));
app.use(express.urlencoded({ extended: false, limit: "10kb" }));
// A 10 MB credential takes about 13.34 MB after base64 encoding.
app.use("/dashboard/documents", express.json({ limit: "14mb" }));
app.use("/dashboard/wallet", express.json({ limit: "4kb" }));
app.use("/dashboard/attachments", express.json({ limit: "7mb" }));
app.use("/assets", express.static("public"));
// Alchemy escrow webhook: before sessions and CSRF, since Alchemy signs the raw body instead.
require("./alchemy-webhook").install(app);
require("./escrow-sync").install(app);
app.get("/api/marketplace-stats", async (req, res) => {
  const now = new Date();
  const [registered, verified, [reviews]] = await Promise.all([
    // Registered users: every client and freelancer account (deleted accounts have role "deleted").
    User.countDocuments({ role: { $in: ["client", "freelancer"] } }),
    credentials.Credential.aggregate([
      { $match: { status: "Verified", $or: [{ expires: null }, { expires: { $gt: now } }] } },
      { $group: { _id: "$owner" } },
      { $set: { userId: { $convert: { input: "$_id", to: "objectId", onError: null } } } },
      { $lookup: { from: User.collection.name, localField: "userId", foreignField: "_id", as: "user",
        pipeline: [{ $match: { role: "freelancer", suspended: { $ne: true } } }, { $project: { _id: 1 } }] } },
      { $match: { "user.0": { $exists: true } } },
      { $count: "count" }
    ]),
    mongoose.model("Job").aggregate([
      { $match: { $or: [{ state: "Completed" }, { rating: { $gte: 1 } }, { clientRating: { $gte: 1 } }] } },
      { $facet: {
        clients: [
          { $match: { rating: { $gte: 1, $lte: 5 } } },
          { $group: { _id: "$owner", average: { $avg: "$rating" } } },
          { $group: { _id: null, percent: { $avg: { $cond: [{ $gte: ["$average", 4] }, 100, 0] } } } }
        ],
        ratings: [
          { $project: { stars: ["$rating", "$clientRating"] } },
          { $unwind: "$stars" },
          { $match: { stars: { $gte: 1, $lte: 5 } } },
          { $group: { _id: null, average: { $avg: "$stars" } } }
        ]
      } }
    ])
  ]);
  res.set("Cache-Control", "public, max-age=60, s-maxage=60").json({
    registered, verified: verified[0]?.count ?? 0,
    satisfaction: reviews?.clients[0]?.percent ?? null, rating: reviews?.ratings[0]?.average ?? null
  });
});
app.use(
  session({
    name: "auth.sid",
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({ mongoUrl: MONGODB_URI, collectionName: "sessions", ttl: 7200 }),
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: production,
    },
  }),
);
app.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  res.set("Referrer-Policy", "no-referrer");
  if (req.path.startsWith("/session/") && !req.session.userId) return res.sendStatus(401);
  req.session.csrf ||= token();
  next();
});
// A dashboard form the browser submits normally shows a failure in the same popup as a
// success, on the page it came from, instead of a plain error page. Requests made by
// scripts (wallet, uploads, inline profile edits) keep their status codes and bodies.
const failureText = {
  400: "Some details are missing or invalid. Check the form and try again.",
  403: "You can't do that from this account.",
  404: "That item is no longer available.",
  409: "This action is unavailable. Refresh the page to check the current status.",
  413: "That upload is too large.",
  429: "Too many attempts. Wait a moment and try again.",
};
app.use((req, res, next) => {
  if (req.method !== "POST" || !req.path.startsWith("/dashboard") || !req.session.userId ||
      req.get("Sec-Fetch-Mode") !== "navigate") return next();
  const send = res.send.bind(res);
  res.send = body => {
    if (res.statusCode < 400) return send(body);
    const plain = typeof body === "string" && body.length <= 300 && !/^\s*[<{[]/.test(body) && body !== http.STATUS_CODES[res.statusCode];
    req.session.notice = plain ? body : failureText[res.statusCode] || "That didn't work. Refresh the page and try again.";
    req.session.noticeTone = "error";
    const back = typeof req.body?.return === "string" &&
      /^\/(dashboard(\/[\w-]+)*|credentials)(\?[\w=&%.+~,-]{0,300})?$/.test(req.body.return) ? req.body.return : "/dashboard";
    res.status(303).set("Location", back);
    return send("");
  };
  next();
});
app.use((req, res, next) => {
  if (
    req.method === "POST" &&
    (typeof req.body?.csrf !== "string" ||
      req.body.csrf.length !== 64 ||
      !crypto.timingSafeEqual(
        Buffer.from(hash(req.body.csrf)),
        Buffer.from(hash(req.session.csrf)),
      ))
  )
    return res.status(403).send("Invalid form. Reload and try again.");
  next();
});
let milestoneDefaultChecked = false, categoryRenamed = false;
const oldCategoryLists = ["Design, Development, Writing, Marketing, Other",
  "Design, Development, Writing, Marketing, Video & Animation, Photography, Data & AI, Virtual Assistance, Finance & Accounting, Other",
  "Design, Development, Writing, Marketing, Video & Animation, Photography, Tech & Web, Virtual Assistance, Finance & Accounting, Other"];
const categoryMoves = { Design: "Design & Creative", Development: "Tech & Web", "Data & AI": "Tech & Web", Writing: "Writing & Copy",
  "Video & Animation": "Video & Media", Photography: "Video & Media", "Finance & Accounting": "Virtual Assistance" };
app.use(async (req, res, next) => {
  req.settings = await Settings.findById("dashboard").select("-changes").lean();
  // Lists saved before the five newer categories were added still hold the old default: upgrade those,
  // and leave lists an admin customised alone.
  // Lists saved with an earlier default category set follow the current one (the six from the Skill
  // Offerings design); a list an admin customised stays as it is.
  if (oldCategoryLists.includes(req.settings?.options?.categories))
    req.settings.options.categories = policy.defaults.categories;
  // With the current categories in use, projects and offerings filed under an old name move once to
  // the closest new one.
  if (!categoryRenamed && (req.settings?.options?.categories ?? policy.defaults.categories) === policy.defaults.categories) {
    categoryRenamed = true;
    await Promise.all(["jobs", "offerings"].flatMap(name => Object.entries(categoryMoves).map(([from, to]) =>
      mongoose.connection.collection(name).updateMany({ category: from }, { $set: { category: to } }))));
  }
  // The milestone limit used to default to 1, and saving settings stored that default. A stored 1
  // that no admin ever changed is cleared once, so the current default applies; an admin's choice stays.
  if (!milestoneDefaultChecked && req.settings?.options?.milestones === 1) {
    milestoneDefaultChecked = true;
    if (!await Settings.exists({ _id: "dashboard", "changes.diff.key": "milestones" })) {
      await Settings.updateOne({ _id: "dashboard", "options.milestones": 1 }, { $unset: { "options.milestones": 1 } });
      delete req.settings.options.milestones;
    }
  }
  req.config = { ...policy.defaults, ...req.settings?.options };
  req.idleMs = req.config.idleMinutes * 60000;
  req.notify = (account, type, message) => operations.notify(req.config, account, type, message, preview ? null : transport);
  next();
});
require("./public-offerings").install(app);
const { authLimit } = require("./auth-limit");
const signupCodeLimit = authLimit();
const loginCodeLimit = authLimit();
const resetCodeLimit = authLimit();
const placeholders = {
  firstName: "e.g. Juan",
  lastName: "e.g. Dela Cruz",
  email: "juan@example.com",
  password: "8–50: letter, digit, . ! @ ^ ~",
  confirm: "Repeat your new password",
};
const field = (label, name, type = "text", extra = "") =>
  `<label>${label}<input name="${name}" type="${type}" required placeholder="${extra.includes("current-password") ? "Enter your account password" : placeholders[name]}" ${type === "password" ? 'maxlength="50"' : ""} ${extra}></label>`;
const invalidCredentials = "Invalid email or password.";
const duplicateEmail = "Email already registered. Log in or reset your password.";
function notification(message, success = false) {
  const style = success ? "success-toast" : "error-toast";
  const role = success ? "status" : "alert";
  return `<dialog aria-label="${success ? "Account created" : "Account error"}" class="${style}"><span role="${role}">${esc(message)}</span><button type="button" class="dismiss-card">OK</button></dialog>`;
}
const authLayout = require("./auth-layout");
function designPage(req, res, title, fallback, options) {
  const data = { csrf: req.session.csrf, minimum: req.config.passwordMin,
    roles: [canRegister(req.config, "freelancer") && "sign-up", canRegister(req.config, "client") && "client-sign-up"].filter(Boolean).join(","),
    ...options };
  if (google.clientId && !["credentials", "verify-email"].includes(options.screen)) {
    req.session.googleNonce = token();
    data.google = google.clientId;
    data.nonce = req.session.googleNonce;
    res.set("Referrer-Policy", "strict-origin-when-cross-origin");
  }
  const attributes = Object.entries(data).map(([key, value]) => `data-${key}="${esc(String(value || ""))}"`).join(" ");
  res.send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${title} | VeriGig</title><style>@media (prefers-reduced-motion:no-preference) { @view-transition { navigation:auto } }</style><link rel="icon" href="/assets/favicon.png">
    <link rel="stylesheet" href="/assets/style.css"><link rel="stylesheet" href="/assets/verigig/app.css"><link rel="stylesheet" href="/assets/loading.css"><link rel="stylesheet" href="/assets/motion.css"><script defer src="/assets/motion.js"></script>
    ${req.pageId ? `<script defer src="/assets/session.js" data-page="${req.pageId}" data-idle="${req.idleMs}"></script>` : ""}
    <script type="module" src="/assets/verigig/app.js"></script></head><body ${attributes}><script src="/assets/loading.js" data-boot="${["credentials", "verify-email"].includes(options.screen) ? "onboarding" : "auth"}"></script>${fallback}</body></html>`);
}
function page(req, res, title, body, msg = "") {
  body = body.replaceAll('autocomplete="new-password" minlength="8"', `autocomplete="new-password" minlength="${req.config.passwordMin}"`).replace(/8.50: letter/g, req.config.passwordMin + "-50: letter");
  msg = msg.replace(/8.50 characters/g, req.config.passwordMin + "-50 characters");
  const message = msg || (body.includes('class="success-toast"') ? "Account created! You can now log in." : "");
  if (msg === duplicateEmail || msg === invalidCredentials || msg === googleFailure) {
    body = notification(msg) + body;
    msg = "";
  }
  const pending = req.session.pending;
  const verifying = body.startsWith('<h1 id="heading">');
  const screen = verifying ? "verify-email" : title === "Login" ? "sign-in" :
    title === "Forgot Password" ? "forgot-password" : title === "Sign Up" && body.includes("account-picker") ?
      (req.body?.role === "client" || !canRegister(req.config, "freelancer") ? "client-sign-up" : "sign-up") : "";
  if (screen) return designPage(req, res, title, authLayout(title, body, esc(msg)), {
    screen, message: verifying ? res.locals.codeError : message,
    toast: body.includes('class="success-toast"') ? "success" : body.includes('class="error-toast"') ? "error" : "",
    ...(verifying && {
      role: pending.role, email: pending.email, purpose: pending.purpose, linking: pending.linking ? "yes" : "",
      back: pending.purpose === "login" ? "/login" : pending.purpose === "reset" ? "/forgot-password" :
        pending.role === "client" ? "/signup#client-sign-up" : "/signup",
      instructions: `Enter the six-digit code ${preview ? "from the server terminal" : pending.purpose === "reset" ? "sent if your account is eligible" : "sent to " + pending.email}. It expires in ${req.config.otpMinutes} minutes.`,
    }),
  });
  res.send(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><link rel="stylesheet" href="/assets/style.css"><link rel="icon" href="/assets/favicon.png"><link rel="stylesheet" href="/assets/loading.css"><script defer src="/assets/loading.js"></script><script defer src="/assets/forms.js"></script><link rel="stylesheet" href="/assets/motion.css"><script defer src="/assets/motion.js"></script></head><body>${authLayout(title, body, esc(msg))}</body></html>`,
  );
}
const form = (req, action, fields, button) =>
  `<form method="post" action="${action}"><input type="hidden" name="csrf" value="${req.session.csrf}">${fields}<button>${button}</button></form>`;
const mailField = field(
  "Email",
  "email",
  "email",
  'minlength="6" maxlength="254" autocomplete="email"',
);
const passField =
  field(
    "Password",
    "password",
    "password",
    'autocomplete="new-password" minlength="8"',
  ) +
  field(
    "Repeat password",
    "confirm",
    "password",
    'autocomplete="new-password"',
  );
const login = (req, res, msg = "", created = false) =>
  page(
    req,
    res,
    "Login",
    (created
      ? notification("Account created! You can now log in.", true)
      : "") +
    form(
      req,
      "/login",
      mailField +
        field(
          "Password",
          "password",
          "password",
          'autocomplete="current-password"',
        ),
      "Sign In",
    ) +
      '<a href="/forgot-password">Forgot password?</a><a href="/signup">Create account</a>',
    msg,
  );
const canRegister = (config, role) => !config.maintenance && config.registration &&
  (role === "client" ? config.clients : config.freelancers);
function accountChoices(req) {
  const roles = [
    ["freelancer", "Freelancer", req.config.freelancerDescription],
    ["client", "Client", req.config.clientDescription],
  ].filter(([role]) => canRegister(req.config, role));
  const selected = roles.find(([role]) => role === req.body?.role)?.[0];
  return `<div id="account-picker" aria-labelledby="account-heading">
    <fieldset class="account-choices"><legend id="account-heading">Choose your account type</legend>
    ${roles.map(([role, title, description]) => `<button type="button" class="account-choice" value="${role}"
        aria-pressed="${role === selected}" aria-labelledby="${role}-title" aria-describedby="${role}-description">
      <span><strong id="${role}-title">${title}</strong>
        <small id="${role}-description">${esc(description)}</small></span>
    </button>`).join("")}</fieldset>
    <input type="hidden" name="role" disabled value="${selected || ""}">
    <noscript><label>Account type<select required name="role"><option value="">Choose account type</option>
      ${roles.map(([role, title]) => `<option value="${role}">${title}</option>`).join("")}</select></label></noscript>
    </div>`;
}
const signup = (req, res, msg = "") =>
  !canRegister(req.config, "freelancer") && !canRegister(req.config, "client")
    ? page(req, res, "Sign Up", '<a href="/login">Back to login</a>', "Registration is currently closed.") :
  page(
    req,
    res,
    "Sign Up",
    form(
      req,
      "/signup",
      accountChoices(req) +
      '<div class="names">' +
        field(
          "First name",
          "firstName",
          "text",
          'minlength="2" maxlength="50" autocomplete="given-name"',
        ) +
        field(
          "Last name",
          "lastName",
          "text",
          'minlength="2" maxlength="50" autocomplete="family-name"',
        ) +
        "</div>" +
        mailField +
        passField,
      "Sign up",
    ) + '<a href="/login">Back to login</a>',
    msg,
  );
const forgot = (req, res, msg = "") =>
  page(
    req,
    res,
    "Forgot Password",
    form(req, "/forgot-password", mailField, "Send reset code") +
      '<a href="/login">Back to login</a>',
    msg,
  );
// Vercel serves public assets separately from the Express function.
app.get("/", (req, res) => res.send(`<!doctype html>
<html lang="en"><head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>VeriGig | Find freelance skills and projects</title><style>@media (prefers-reduced-motion:no-preference) { @view-transition { navigation:auto } }</style>
  <meta name="description" content="Explore freelance services, discover project matches and manage work with milestone escrow on VeriGig.">
  <link rel="icon" href="/assets/verigig/favicon.png">
  <link rel="stylesheet" href="/assets/verigig/app.css">
  <link rel="stylesheet" href="/assets/loading.css">
  <link rel="stylesheet" href="/assets/motion.css"><script defer src="/assets/motion.js"></script>
  <script type="module" src="/assets/verigig/app.js"></script>
</head><body><script src="/assets/loading.js" data-boot="landing"></script><div id="root"></div></body></html>`));
app.get("/skills", (req, res) => res.redirect("/#/skills" + new URL(req.originalUrl, BASE_URL).search));
app.get("/login", (req, res) => {
  const created = req.session.accountCreated;
  delete req.session.accountCreated;
  login(req, res, "", created);
});
app.get("/signup", (req, res) => signup(req, res));
// Starting over drops any verified reset: choosing a new password always needs a fresh code.
app.get("/forgot-password", (req, res) => {
  delete req.session.resetGrant;
  forgot(req, res);
});
const Pending = mongoose.models.Pending || mongoose.model(
  "Pending",
  new mongoose.Schema({
    _id: String,
    purpose: { type: String, enum: ["signup", "login", "reset"], required: true },
    deliveryKey: { type: String, unique: true, sparse: true },
    retryAt: Date,
    userId: mongoose.Schema.Types.ObjectId,
    sessionVersion: Number,
    role: { type: String, enum: ["freelancer", "client"] },
    email: String,
    firstName: String,
    business: String,
    lastName: String,
    passwordHash: String,
    googleId: String, googleName: String, linking: Boolean,
    digest: String,
    tries: Number,
    expires: { type: Date, expires: 0 },
  }),
);
const otpHash = (id, code) =>
  crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(id + ":" + code)
    .digest("hex");
const preview = !production && process.env.MAIL_MODE === "console";
if (
  !preview &&
  !["SMTP_HOST", "SMTP_USER", "SMTP_PASS", "SMTP_FROM"].every(
    (k) => process.env[k],
  )
)
  throw Error("Configure SMTP");
const port = Number(process.env.SMTP_PORT || 587);
const transport = preview
  ? null
  : nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      requireTLS: port !== 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
const accountEmail = require("./account-email");
async function send(to, purpose, value, minutes) {
  const { subject, text, html } = accountEmail(purpose, value, minutes);
  if (preview) return console.log(subject, to, text);
  await transport.sendMail({ from: process.env.SMTP_FROM, to, subject, text, html });
}
const validName = (s) =>
  typeof s === "string" &&
  s.length >= 2 &&
  s.length <= 50 &&
  /^\p{L}[\p{L}\p{M}]*(?:[ ’'-]\p{L}[\p{L}\p{M}]*)*$/u.test(s);
const publicRole = role => role === "freelancer" || role === "client";
const googleFailure = "Google sign-in could not be completed. Try again or use email sign-in.";
app.post("/auth/google", authLimit(), async (req, res) => {
  const nonce = req.session.googleNonce;
  delete req.session.googleNonce;
  let profile;
  try {
    profile = await google.identity(req.body.credential, nonce);
  } catch {
    // Never put credentials or verification errors containing tokens into logs.
    profile = null;
  }
  if (!profile || !validEmail(profile.email)) {
    await recordAuth(null, "failed", "Google verification failed");
    return login(req, res.status(401), googleFailure);
  }
  const { googleId, email, firstName, lastName, name, hosted } = profile;
  const { role, terms, business } = req.body;
  if (req.config.maintenance) return res.status(503).send("Maintenance in progress.");
  if (role && (!publicRole(role) || terms !== "true" || !canRegister(req.config, role)))
    return login(req, res.status(403), "Choose an available account type and accept the terms to register.");
  await expireAccess(User.collection);
  const user = await User.findOne({ googleId }).select("+googleId") ||
    await User.findOne({ email }).select("+googleId");
  if (user) {
    if (!publicRole(user.role) || user.suspended || user.email !== email ||
        (user.googleId && user.googleId !== googleId) || !user.emailVerified ||
        (user.accessUntil && user.accessUntil <= new Date())) {
      await recordAuth(user, "failed", "Google account unavailable");
      return login(req, res.status(403), googleFailure);
    }
    if (user.lockedUntil > new Date()) return loginTimeout(req, res, user.lockedUntil);
    if (!user.googleId || req.config.loginOtp || !hosted)
      return issueCode(req, res, "login", { userId: user._id, sessionVersion: user.sessionVersion,
        email, googleId, linking: !user.googleId });
    return finishLogin(req, res, user, { verified: false, viaGoogle: true });
  }
  if (!role) return login(req, res, "No account found. Select Sign up and choose Freelancer or Client.");
  if (!name) return signup(req, res, "Google did not supply a name. Register with your email instead.");
  const details = { googleId, email, firstName, lastName, role,
    business: role === "client" && typeof business === "string" ? business.trim().slice(0, 120) : undefined };
  if (req.config.verifyEmail || req.config.loginOtp || !hosted)
    return issueCode(req, res, "signup", { ...details, googleName: name });
  try {
    const registered = await User.create({ ...details, name, emailVerified: true, permissions: [] });
    await recordAuth(registered, "signup", "Google account verified");
    return finishLogin(req, res, registered, { verified: false, viaGoogle: true, newAccount: true });
  } catch (error) {
    if (error.code !== 11000) throw error;
    return login(req, res, duplicateEmail);
  }
});
app.post("/signup", authLimit(), async (req, res) => {
  const { password, confirm } = req.body;
  const role = req.body.role === "client" ? "client" : "freelancer";
  const business = role === "client" && typeof req.body.business === "string" ? req.body.business.trim().slice(0, 120) : undefined;
  if (!canRegister(req.config, role)) return res.status(403).send("Registration is closed for this account type.");
  const firstName = capitalize(req.body.firstName);
  const lastName = capitalize(req.body.lastName);
  const e = email(req.body.email);
  if (
    !validName(firstName) ||
    !validName(lastName) ||
    !validEmail(e) ||
    !validPassword(password) || password.length < req.config.passwordMin ||
    password !== confirm
  )
    return signup(
      req,
      res,
      "Check your names and email. Both passwords must match and contain 8–50 characters with a letter, digit and symbol (. ! @ ^ ~).",
    );
  if (await User.exists({ email: e }))
    return signup(
      req,
      res,
      duplicateEmail,
    );
  if (!req.config.verifyEmail) {
    try {
      await User.create({ role, business, email: e, firstName, lastName, name: firstName + " " + lastName,
        passwordHash: await hashPassword(password), emailVerified: false });
    } catch (error) {
      if (error.code === 11000) return signup(req, res, duplicateEmail);
      throw error;
    }
    req.session.accountCreated = true;
    return res.redirect(303, "/login");
  }
  return issueCode(req, res, "signup", {
    business,
    role,
    email: e,
    firstName,
    lastName,
    passwordHash: await hashPassword(password),
  });
});

const mailCooldown = 30000;
async function issueCode(req, res, purpose, details) {
  const signingIn = purpose === "login";
  const deliveryKey = hash(JSON.stringify([req.sessionID, purpose, details.email,
    details.userId, details.sessionVersion, details.firstName, details.lastName, details.role, details.business,
    details.googleId, details.linking]));
  // Release only the delivery lock. The original code keeps its normal lifetime.
  await Pending.updateOne({ deliveryKey, $or: [{ retryAt: { $lte: new Date() } }, { tries: 0 }] },
    { $unset: { deliveryKey: 1 } });
  const candidate = token();
  const code = String(crypto.randomInt(1000000)).padStart(6, "0");
  const pending = await Pending.findOneAndUpdate({ deliveryKey }, { $setOnInsert: {
    _id: candidate,
    retryAt: new Date(Date.now() + mailCooldown),
    purpose,
    ...details,
    digest: otpHash(candidate, code),
    tries: req.config.loginAttempts,
    expires: new Date(Date.now() + req.config.otpMinutes * 60000),
  } }, { upsert: true, returnDocument: "after" });
  const id = pending._id;
  if (id !== candidate && purpose === "signup" && !details.googleId && !await checkPassword(req.body.password, pending.passwordHash))
    return signup(req, res, "Please wait 30 seconds before registering with a different password.");
  try {
    if (id === candidate && purpose === "reset") {
      // Keep the delivery cooldown across sessions, even when the IP changes.
      const claimed = details.userId && await User.updateOne({
        _id: details.userId, email: details.email, suspended: { $ne: true },
        sessionVersion: details.sessionVersion,
        $or: [{ resetMailAt: null }, { resetMailAt: { $lte: new Date(Date.now() - mailCooldown) } }],
      }, { $set: { resetMailAt: new Date() } }, { timestamps: false });
      if (claimed?.modifiedCount) {
        send(details.email, purpose, code, req.config.otpMinutes).catch(async () => {
          console.error("Reset email delivery failed");
          await Pending.deleteOne({ _id: id }).catch(() => {});
        });
      } else if (details.userId) {
        await Pending.deleteOne({ _id: id });
      }
    } else if (id === candidate) await send(details.email, details.linking ? "link" : purpose, code, req.config.otpMinutes);
  } catch {
    await Pending.deleteOne({ _id: id });
    const retry = signingIn ? login : signup;
    return retry(req, res, "Email delivery failed. Please try again later.");
  }
  req.session.pending = { id, purpose, userId: details.userId, email: details.email, role: details.role,
    remember: signingIn && req.body.remember === "true",
    linking: details.linking,
    submittedEmail: signingIn ? (details.googleId ? details.email : req.body.email.trim()) : undefined };
  res.redirect(303, "/verify");
}
const recoveryNav = '<nav class="recovery-nav" aria-label="Password recovery"><a href="/forgot-password">Back</a><a href="/login">Back to login</a></nav>';
function verify(req, res, msg = "") {
  if (!req.session.pending?.id) return res.redirect("/login");
  res.locals.codeError = msg;
  const signingIn = req.session.pending.purpose === "login";
  const recovery = req.session.pending.purpose === "reset";
  const start = recovery ? "/forgot-password" : signingIn ? "/login" : "/signup";
  const boxes = Array.from(
    { length: 6 },
    (_, i) =>
      `<input aria-label="Digit ${i + 1}" name="digit${i}" placeholder="#" inputmode="numeric" autocomplete="${i ? "off" : "one-time-code"}" pattern="[0-9]" minlength="1" maxlength="1" required>`,
  ).join("");
  page(
    req,
    res,
    recovery ? "Password recovery" : signingIn ? "Login" : "Sign up",
    `<h1 id="heading">${recovery ? "Verify your reset code" : signingIn ? "Verify your login" : "Verify your email"}</h1><p>${recovery ? "If the account is eligible, a reset code will be sent. " : ""}Enter the six-digit code ${preview ? "from the server terminal" : "sent to your email"}. It expires in ${req.config.otpMinutes} minutes.</p><p role="alert">${esc(msg)}</p>${form(req, "/verify", '<div class="digits">' + boxes + "</div>", "Verify code")}${recovery ? recoveryNav : `<a href="${start}">Start over</a>`}`,
  );
}
app.get("/verify", (req, res) => verify(req, res));
app.post("/resend-code", authLimit(), async (req, res) => {
  const pending = req.session.pending;
  if (!pending) return res.redirect(303, "/login");
  if (pending.purpose === "reset") return res.redirect(303, "/forgot-password");
  const code = String(crypto.randomInt(1000000)).padStart(6, "0");
  const now = new Date();
  const challenge = await Pending.findOneAndUpdate({
    _id: pending.id, retryAt: { $lte: now }, expires: { $gt: now }, tries: { $gt: 0 },
  }, { $set: { digest: otpHash(pending.id, code), retryAt: new Date(Date.now() + mailCooldown) } });
  if (!challenge) return verify(req, res, "Wait 30 seconds or start over if your code expired.");
  try {
    await send(challenge.email, challenge.linking ? "link" : challenge.purpose, code, Math.ceil((challenge.expires - now) / 60000));
  } catch {
    return verify(req, res, "Unable to send a new code. Please try again later.");
  }
  res.redirect(303, "/verify");
});
app.post("/verify", (req, res, next) => {
  const pending = req.session.pending;
  if (!pending?.id) return res.redirect("/login");
  const check = pending.purpose === "reset" ? resetCodeLimit : pending.purpose === "login" ? loginCodeLimit : signupCodeLimit;
  return check(req, res, next);
}, async (req, res) => {
  const { id, purpose, submittedEmail, remember } = req.session.pending || {};
  if (req.session.pending.linking && req.body.linkGoogle !== "yes")
    return verify(req, res, "Confirm that you want to link your Google account.");
  const failedCode = async detail => {
    if (purpose !== "login") return;
    const account = await User.findOne({ _id: req.session.pending.userId, role: { $ne: "deleted" } }).select("role");
    await recordAuth(account, "failed", detail, submittedEmail);
  };
  const digits = Array.from({ length: 6 }, (_, i) => req.body["digit" + i]);
  if (!digits.every((d) => typeof d === "string" && /^[0-9]$/.test(d))) {
    await failedCode("Incomplete verification code");
    return verify(req, res, "Enter all six digits.");
  }
  const active = { _id: id, purpose, expires: { $gt: new Date() }, tries: { $gt: 0 } };
  const data = await Pending.findOneAndDelete({
    ...active,
    digest: otpHash(id, digits.join("")),
  });
  if (!data) {
    const attempt = await Pending.findOneAndUpdate(
      active,
      { $inc: { tries: -1 } },
      { new: true },
    );
    await failedCode(attempt ? "Incorrect verification code" : "Verification expired or no longer valid");
    if (attempt?.tries)
      return verify(
        req,
        res,
        "Incorrect code. Attempts left: " + attempt.tries,
      );
    delete req.session.pending;
    if (purpose === "reset") return forgot(req, res, "Code expired or attempts exhausted. Request a new code.");
    if (purpose === "login")
      return login(req, res, "Code expired or attempts exhausted. Log in again.");
    return signup(
      req,
      res,
      "Code expired or attempts exhausted. Sign up again.",
    );
  }
  delete req.session.pending;
  if (purpose === "reset") {
    if (!data.userId) return forgot(req, res, "Request a new code.");
    const grant = token();
    const result = await User.updateOne({
      _id: data.userId, email: data.email, sessionVersion: data.sessionVersion,
      suspended: { $ne: true },
    }, { $set: { resetHash: hash(grant), resetExpires: new Date(Date.now() + 900000) } });
    if (!result.matchedCount) return forgot(req, res, "Request a new code.");
    req.session.resetGrant = grant;
    return res.redirect(303, "/reset-password");
  }
  if (purpose === "login") {
    const user = await User.findOne({ _id: data.userId, role: { $ne: "deleted" } }).select("+googleId");
    if (!user || user.suspended || user.sessionVersion !== data.sessionVersion) {
      await recordAuth(user, "failed", "Sign-in session invalidated", submittedEmail);
      return login(req, res, "Please log in again.");
    }
    if (data.googleId) {
      if (!publicRole(user.role) || user.email !== data.email || !user.emailVerified ||
          req.config.maintenance || user.lockedUntil > new Date() ||
          (user.accessUntil && user.accessUntil <= new Date())) return login(req, res, googleFailure);
      if (data.linking) {
        try {
          const result = await User.updateOne({ _id: user._id, sessionVersion: data.sessionVersion,
            email: data.email, role: user.role, suspended: { $ne: true }, googleId: { $exists: false } },
            { $set: { googleId: data.googleId } });
          if (!result.modifiedCount) return login(req, res, googleFailure);
        } catch (error) {
          if (error.code !== 11000) throw error;
          return login(req, res, googleFailure);
        }
        await req.notify(user.id, "securityAlerts", "Google sign-in was linked to your VeriGig account.");
      } else if (user.googleId !== data.googleId) return login(req, res, googleFailure);
    }
    return finishLogin(req, res, user, { remember, viaGoogle: !!data.googleId });
  }
  if (!canRegister(req.config, data.role)) return res.sendStatus(403);
  const { firstName, lastName, email, passwordHash } = data;
  try {
    const registered = await User.create({
      googleId: data.googleId,
      business: data.business,
      firstName,
      lastName,
      name: data.googleName || firstName + " " + lastName,
      email,
      passwordHash,
      role: data.role === "client" ? "client" : "freelancer",
      permissions: [],
    });
    await recordAuth(registered, "signup", data.googleId ? "Google and email verified" : "Email verified");
    if (data.googleId || registered.role === "freelancer")
      return finishLogin(req, res, registered, { viaGoogle: !!data.googleId, newAccount: true });
  } catch (err) {
    if (err.code !== 11000) throw err;
    return login(
      req,
      res,
      duplicateEmail,
    );
  }
  req.session.accountCreated = true;
  res.redirect(303, "/login");
});
let dummyHash;
function loginTimeout(req, res, until) {
  const seconds = Math.max(1, Math.ceil((until.getTime() - Date.now()) / 1000));
  const minutes = Math.ceil(seconds / 60);
  res.status(429).set("Retry-After", String(seconds));
  return login(req, res, "Too many incorrect passwords for this email. Try again in " +
    minutes + (minutes === 1 ? " minute." : " minutes."));
}
// Separate burst protection from the persistent failed-password counter.
const loginBurst = rateLimit({ windowMs: 60000, limit: 60, skipSuccessfulRequests: true,
  requestWasSuccessful: (_req, res) => !res.locals.passwordFailed });
app.post("/login", loginBurst, async (req, res) => {
  const e = email(req.body.email),
    p = req.body.password;
  await expireAccess(User.collection);
  const u = validEmail(e) ? await User.findOne({ email: e }) : null;
  if (u?.lockedUntil > new Date()) {
    await recordAuth(u, "failed", "Password cooldown active", e);
    return loginTimeout(req, res, u.lockedUntil);
  }
  const ok = await checkPassword(
    validLoginPassword(p) ? p : "",
    u?.passwordHash || dummyHash,
  );
  if (!u || !u.passwordHash || u.suspended || !ok || !validLoginPassword(p)) {
    res.locals.passwordFailed = true;
    let updated;
    if (u?.passwordHash && !u.suspended) {
      const period = req.config.lockMinutes * 60000;
      updated = await User.collection.findOneAndUpdate({ _id: u._id, sessionVersion: u.sessionVersion,
        $or: [{ lockedUntil: null }, { lockedUntil: { $lte: new Date() } }] }, [
        { $set: { passwordFailures: { $cond: ["$lockedUntil", 1,
          { $add: [{ $ifNull: ["$passwordFailures", 0] }, 1] }] } } },
        { $set: { lockedUntil: { $cond: [{ $gte: ["$passwordFailures", req.config.loginAttempts] },
          { $add: ["$$NOW", period] }, "$$REMOVE"] } } },
      ], { returnDocument: "after" });
      if (updated?.lockedUntil) req.notify(u.id, "securityAlerts", "Sign-in temporarily locked after repeated failed password attempts.");
    }
    await recordAuth(u, "failed", "Invalid credentials", validEmail(e) ? req.body.email.trim() : undefined);
    if (updated?.lockedUntil) return loginTimeout(req, res, updated.lockedUntil);
    return login(req, res, invalidCredentials);
  }
  const verified = await User.updateOne({ _id: u._id, sessionVersion: u.sessionVersion,
    $or: [{ lockedUntil: null }, { lockedUntil: { $lte: new Date() } }] },
    { $unset: { passwordFailures: 1, failureSince: 1, lockedUntil: 1 } }, { timestamps: false });
  if (!verified.matchedCount) return login(req, res, invalidCredentials);
  if (req.config.maintenance && u.role !== "systemadmin") return res.status(503).send("Maintenance in progress.");
  if (!req.config.loginOtp && u.emailVerified && ["client", "freelancer"].includes(u.role))
    return finishLogin(req, res, u, { verified: false });
  return issueCode(req, res, "login", {
    email: u.email,
    userId: u._id,
    sessionVersion: u.sessionVersion,
  });
});

// Only dashboard pages, as a path on this site, and not too long to keep in the session.
const returnPath = url => typeof url === "string" && url.length <= 2000 && /^\/dashboard(\/[a-z-]+)?(\?[^#\\]*)?$/.test(url) ? url : "";

async function finishLogin(req, res, u, { verified = true, viaGoogle = false, newAccount = false,
  remember = !newAccount && req.body.remember === "true", detail = "" } = {}) {
  if (req.config.maintenance && u.role !== "systemadmin") return res.status(503).send("Maintenance in progress.");
  if (u.lockedUntil > new Date()) return loginTimeout(req, res, u.lockedUntil);
  if (req.config.singleSession) {
    const current = await User.findOneAndUpdate({ _id: u._id, sessionVersion: u.sessionVersion },
      { $inc: { sessionVersion: 1 } }, { returnDocument: "after" });
    if (!current) return res.redirect("/login");
    u = current;
  }
  const back = returnPath(req.session.returnTo);
  if (req.session.userId) await sessions.beforeLogin(req.sessionID);
  await sessionAction(req, "regenerate");
  if (remember) req.session.cookie.maxAge = 7200000;
  req.session.userId = String(u._id);
  req.session.version = u.sessionVersion;
  req.session.csrf = token();
  const onboarding = u.role === "freelancer" && (newAccount || !u.emailVerified);
  if (onboarding) req.session.welcomeFreelancer = true;
  await sessionAction(req, "save");
  await sessions.start(req.sessionID, u, req.idleMs);
  const method = viaGoogle ? "Google" : "Password";
  await recordAuth(u, "login", detail || method + (verified ? " and email code verified" : " verified"));
  await User.updateOne({ _id: u._id, sessionVersion: u.sessionVersion },
    { $set: { lastLoginAt: new Date(), emailVerified: true } }, { timestamps: false });
  res.redirect(onboarding ? "/credentials" : back || "/dashboard");
}
function sessionAction(req, method) {
  return new Promise((resolve, reject) => {
    req.session[method](err => err ? reject(err) : resolve());
  });
}
app.post("/forgot-password", authLimit(), async (req, res) => {
  const e = email(req.body.email);
  if (!validEmail(e)) return forgot(req, res, "Enter a valid email address.");
  delete req.session.resetGrant;
  const user = await User.findOne({ email: e, suspended: { $ne: true } }).select("sessionVersion");
  // Use the same challenge screen for unknown and suspended addresses.
  return issueCode(req, res, "reset", {
    email: e, userId: user?._id, sessionVersion: user?.sessionVersion,
  });
});
const validToken = (t) => typeof t === "string" && /^[a-f0-9]{64}$/.test(t);
// The new-password step, served only with a verified reset code (req.session.resetGrant, set by /verify).
// Without one the visitor is sent back to request and verify a code first.
const masked = e => { const [name, domain] = String(e || "").split("@"); return domain ? name.slice(0, 2) + "•••@" + domain : ""; };
const grantHolder = t => validToken(t) ? User.findOne({ suspended: { $ne: true }, resetHash: hash(t), resetExpires: { $gt: new Date() } }).select("email") : null;
const needCode = "Enter your email and verify the reset code we send before choosing a new password.";
async function resetPage(req, res, msg = "") {
  const holder = await grantHolder(req.session.resetGrant);
  if (!holder) {
    delete req.session.resetGrant;
    return forgot(req, res.status(403), needCode);
  }
  const body = form(req, "/reset-password", passField, "Reset password") + recoveryNav;
  designPage(req, res, "New password", authLayout("Reset Password", body, esc(msg)), { screen: "reset-password", message: msg, email: masked(holder.email) });
}
app.get("/reset-password", (req, res) => resetPage(req, res));
app.post("/reset-password", authLimit(), async (req, res) => {
  const t = req.session.resetGrant;
  const { password: p, confirm } = req.body;
  if (!validToken(t)) return forgot(req, res.status(403), needCode);
  if (!validPassword(p) || p.length < req.config.passwordMin || p !== confirm)
    return resetPage(
      req,
      res,
      `Use ${req.config.passwordMin}–50 characters with a letter, digit and symbol (. ! @ ^ ~). Both passwords must match.`,
    );
  const u = await User.findOneAndUpdate(
    { suspended: { $ne: true }, resetHash: hash(t), resetExpires: { $gt: new Date() } },
    {
      $set: { passwordHash: await hashPassword(p) },
      $unset: { resetHash: 1, resetExpires: 1, lockedUntil: 1, failureSince: 1, passwordFailures: 1 },
      $inc: { sessionVersion: 1 },
    },
  );
  if (!u) {
    delete req.session.resetGrant;
    return forgot(req, res.status(403), "That reset code has expired. Request a new code to continue.");
  }
  await recordAuth(u, "password", "Password reset completed");
  req.session.destroy(() => {
    res.clearCookie("auth.sid");
    res.redirect("/login");
  });
});
const { navigation, moderatorPages, userWorkspace, monitoringCity } = require("./dashboard-pages");
const { renderDashboard } = require("./dashboard");
const marketplace = require("./marketplace");
const privacy = require("./market-privacy");
const { networks, profileUrl } = require("./social-links");
const credentials = require("./credentials");
credentials.install(app, authenticated, rateLimit({ windowMs: 60000, limit: 10, keyGenerator: req => req.user.id }));
require("./attachments").install(app, authenticated, rateLimit({ windowMs: 60000, limit: 15, keyGenerator: req => req.user.id }));
require("./wallet").install(app, authenticated, User, rateLimit({ windowMs: 60000, limit: 20, keyGenerator: req => req.user.id }));
// Phone sign-in links (phone-handoff.js): a signed-in client or freelancer opens VeriGig in the MetaMask
// app without typing a password there. The phone confirms first; the POST uses the code up.
const handoff = require("./phone-handoff");
handoff.install(app, authenticated, rateLimit({ windowMs: 60000, limit: 10, keyGenerator: req => req.user.id }),
  { base: BASE_URL, returnPath });
const handoffExpired = req => page(req, req.res, "Link expired",
  '<p>This sign-in link has expired or was already used. On your computer, open the wallet card and choose <b>Continue on your phone</b> to get a new one, or log in here.</p><p><a class="vg-link" href="/login">Log in</a></p>');
// Codes are 256-bit random, so this only stops floods; the password limiter (authLimit) is too tight here.
const handoffLimit = rateLimit({ windowMs: 600000, limit: 30, standardHeaders: true, legacyHeaders: false });
async function handoffAccount(record) {
  const user = record && await User.findOne({ _id: record.user, role: { $ne: "deleted" } });
  return user && publicRole(user.role) && !user.suspended && user.sessionVersion === record.sessionVersion &&
    !(user.accessUntil && user.accessUntil <= new Date()) ? user : null;
}
app.get("/auth/handoff", handoffLimit, async (req, res) => {
  const code = req.query.code;
  const user = await handoffAccount(await handoff.find(code));
  if (!user) return handoffExpired(req);
  page(req, res, "Continue on this phone",
    `<p>Sign in to VeriGig on this device as <b>${esc(user.name)}</b> (${esc(masked(user.email))})?</p>` +
    form(req, "/auth/handoff", `<input type="hidden" name="code" value="${esc(code)}">`, "Continue") +
    "<p><small>Didn't ask for this on your computer? Close this page. The link stops working within two minutes.</small></p>");
});
app.post("/auth/handoff", handoffLimit, async (req, res) => {
  const record = await handoff.consume(req.body.code);
  const user = await handoffAccount(record);
  if (!user) return handoffExpired(req);
  await req.notify(user.id, "securityAlerts",
    "VeriGig was opened on a phone with a sign-in link from your computer. If this wasn't you, change your password.");
  req.session.returnTo = record.next;
  return finishLogin(req, res, user, { verified: false, remember: false, detail: "Phone sign-in link from a signed-in session" });
});
app.post("/dashboard/skills", authenticated, require("./offerings").submit);
app.get("/dashboard/earnings/export", authenticated, async (req, res) => {
  if (req.user.role !== "freelancer") return res.sendStatus(403);
  res.set("Content-Disposition", 'attachment; filename="verigig-payouts.csv"').type("text/csv")
    .send(await require("./freelancer-pages").exportCsv(mongoose.model("Job"), req.user));
});
app.get("/dashboard/spending/export", authenticated, async (req, res) => {
  if (req.user.role !== "client" || !userWorkspace()) return res.sendStatus(403);
  res.set("Content-Disposition", 'attachment; filename="verigig-spending.csv"').type("text/csv")
    .send(await require("./client-pages").exportCsv(mongoose.model("Job"), req.user));
});
app.get("/credentials", authenticated, async (req, res) => {
  if (req.user.role !== "freelancer") return res.sendStatus(403);
  const welcome = req.session.welcomeFreelancer;
  delete req.session.welcomeFreelancer;
  // The dashboard header's messages, notifications and account menu, for the signed-in page.
  const u = req.user;
  const latest = req.config.inApp ? await operations.Notice.findOne(notificationScope(req)).sort({ at: -1, _id: -1 }).select("_id at").lean() : null;
  const seen = u.noticesSeen;
  const unreadNotice = !!latest && (!seen?.at || latest.at > seen.at || (+latest.at === +seen.at && String(latest._id) > String(seen.id)));
  const messages = userWorkspace() ? await directMessages.unreadCount(u) : 0;
  const initials = u.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase();
  const menu = require("./dashboard").accountMenu(navigation(u), "/credentials", { inbox: messages });
  designPage(req, res, "Verify credentials", '<a href="/dashboard/credentials">My credentials</a>', {
    welcome: welcome ? "yes" : "",
    screen: "credentials", formats: req.config.formats, limit: req.config.uploadMB,
    documents: JSON.stringify(await credentials.own(req.user.id)),
    account: JSON.stringify({ name: u.name, initials, photo: u.profilePhoto || "", wallet: u.wallet?.address || "", verified: !!(await credentials.verified(u.id)),
      messages, notices: unreadNotice, ...menu }),
  });
});
async function authenticated(req, res, next) {
  if (req.session.userId) await expireAccess(User.collection);
  const u = req.session.userId ? await User.findById(req.session.userId)
    .select("name email firstName lastName username contactPhone emailVerified sessionVersion role permissions accessUntil suspended savedGigs gigFeedback matchFeedback jobSkills matchCache city bookable privacy noticesSeen headline rate availability bio wallet" +
      (req.method === "GET" ? " +profilePhoto" : "") +
      (["account", "edit-profile"].includes(req.params.section) ? " +socialLinks" : "")) : null;
  if (u && req.config.maintenance && u.role !== "systemadmin") return res.status(503).send("Maintenance in progress. Please try again later.");
  if (u?.role === "moderator" && !req.config.delegation) u.permissions = u.permissions.filter(k => k !== "assignAdmins");
  if (!u || u.suspended || u.role === "deleted" || u.sessionVersion !== req.session.version || (u.accessUntil && u.accessUntil <= new Date())) {
    // Signed-out visitors from the landing page (Book with Escrow, Post a skill) return here after signing in.
    if (!u && req.method === "GET" && returnPath(req.originalUrl)) req.session.returnTo = req.originalUrl;
    return res.redirect("/login");
  }
  if (req.method === "GET" && req.params.section === "admins" && u.role === "systemadmin")
    return res.redirect("/dashboard/access" + req.originalUrl.slice(req.path.length));
  if (req.method === "GET" && req.params.section === "insights" && u.role === "systemadmin")
    return res.redirect("/dashboard" + (req.query.days === "30" ? "?days=30" : "") + "#analytics");
  req.baseRole = u.role;
  if (["client", "freelancer"].includes(u.role) && ["client", "freelancer"].includes(req.session.workspaceRole))
    u.role = req.session.workspaceRole;
  req.pages = navigation(u);
  if (staffChat.peerFilter(u)) {
    if (req.params.section === "messages") req.pages.push(["messages", ["Messages", "bell"]]);
    if (req.params.section === "staff-profile") req.pages.push(["staff-profile", ["Staff profile", "profile"]]);
  }
  if (req.params.section === "notifications") req.pages.push(["notifications", ["Notifications", "bell"]]);
  if (req.params.section === "member" && privacy.roles.includes(u.role))
    req.pages.push(["member", [privacy.labels[privacy.other(u.role)] + " profile", "profile"]]);
  if (req.method === "GET" && req.params.section === "activity" && u.role === "systemadmin") {
    const page = typeof req.query.page === "string" && /^[1-9]\d{0,5}$/.test(req.query.page) ? req.query.page : 1;
    return res.redirect("/dashboard/access?history=" + page + "#activity");
  }
  if (req.method === "GET" && !req.pages.some(([key]) => key === (req.params.section || "overview")))
    return res.sendStatus(403);
  // Keep the credential uploader in the open tab set when leaving the dashboard.
  // A copy fetched to update part of a page (public/motion.js) is not an open page.
  req.pageId = req.method === "GET" && !req.get("X-Partial") && /^\/(?:dashboard(?:\/[^/]+)?|credentials)\/?$/.test(req.path) ? token() : undefined;
  const polling = req.path.startsWith("/dashboard/chat/") && (req.method === "GET" || req.path.endsWith("/seen"));
  if (!await sessions.check(req, req.pageId, polling ? "poll" : "request")) {
    await sessions.expire({ _id: req.sessionID });
    await sessionAction(req, "destroy");
    res.clearCookie("auth.sid");
    return res.redirect("/login");
  }
  req.user = u;
  next();
}
const staffChat = require("./staff-chat");
staffChat.install(app, authenticated, User, rateLimit);

function notificationScope(req) {
  return { $or: [{ account: req.user.id }, { audience: { $in: ["all", req.baseRole] } }] };
}

app.post("/dashboard/notifications/seen", authenticated, async (req, res) => {
  if (!req.config.inApp || typeof req.body.id !== "string" || !mongoose.isObjectIdOrHexString(req.body.id))
    return res.sendStatus(400);
  const item = await operations.Notice.findOne({ ...notificationScope(req), _id: req.body.id }).select("at").lean();
  if (!item) return res.sendStatus(404);
  // Compare in the same order as the inbox, including ties within a millisecond.
  await User.updateOne({ _id: req.user._id, sessionVersion: req.session.version, $or: [
    { "noticesSeen.at": { $exists: false } }, { "noticesSeen.at": { $lt: item.at } },
    { "noticesSeen.at": item.at, "noticesSeen.id": { $lt: item._id } },
  ] }, { $set: { noticesSeen: { at: item.at, id: item._id } } });
  res.sendStatus(204);
});

// Live updates for the header: open pages ask every few seconds for the latest notifications and
// unread message counts, so new ones show without a reload. Read-only and cheap: two small queries.
app.get("/dashboard/notifications/poll", authenticated, async (req, res) => {
  const u = req.user;
  res.set("Cache-Control", "no-store");
  req.baseRole = u.role;
  const role = ["client", "freelancer"].includes(u.role) && ["client", "freelancer"].includes(req.session.workspaceRole)
    ? req.session.workspaceRole : u.role;
  const rows = req.config.inApp ? await operations.Notice.find(notificationScope(req)).sort({ at: -1, _id: -1 }).limit(5).lean() : [];
  const view = require("./dashboard");
  const fresh = rows.filter(n => view.noticeNew(n, u.noticesSeen));
  const messaging = privacy.roles.includes(role) && userWorkspace();
  const messages = messaging ? await directMessages.unreadCount({ id: u.id, role }) : 0;
  const chat = staffChat.peerFilter(u) ? await staffChat.unreadCount(User, u) : 0;
  res.json({
    latest: rows[0] ? String(rows[0]._id) : "",
    unread: fresh.length ? String(rows[0]._id) : "",
    count: fresh.length,
    newest: fresh[0] ? { id: String(fresh[0]._id), title: operations.noticeTitle(fresh[0]), message: fresh[0].message,
      href: operations.noticeLink(fresh[0], role) } : null,
    html: view.noticeRows(rows, req.config, esc, u.noticesSeen, role),
    messages, chat,
  });
});

app.post("/session/:mode", async (req, res) => {
  const { mode } = req.params;
  const { page } = req.body;
  if (!["activity", "status", "close"].includes(mode) || !validToken(page)) return res.sendStatus(400);
  if (mode !== "close" && !await User.exists({
    _id: req.session.userId, sessionVersion: req.session.version, suspended: { $ne: true },
    $or: [{ accessUntil: null }, { accessUntil: { $gt: new Date() } }],
  })) return res.sendStatus(401);
  const state = await sessions.check(req, page, mode);
  if (mode === "close") {
    req.session = null; // Never touch or recreate the session on a late beacon.
    return res.sendStatus(204);
  }
  if (!state) {
    await sessions.expire({ _id: req.sessionID });
    req.session = null; // A closed page must not disturb other open tabs.
    return res.sendStatus(401);
  }
  return res.json({ remaining: Math.max(0, state.endAt.getTime() - Date.now()) });
});

app.post("/dashboard/privacy", authenticated, privacy.save);
require("./account-reports").install(app, authenticated, rateLimit);
const directMessages = require("./messages");
const systemLogs = require("./system-logs");
directMessages.install(app, authenticated, rateLimit);
app.post("/dashboard/staff-privacy", authenticated, async (req, res) => {
  if (!staffChat.peerFilter(req.user)) return res.sendStatus(403);
  const { staffEmail, staffPhone, staffCity } = req.body;
  if ([staffEmail, staffPhone, staffCity].some(value => value !== undefined && value !== "on")) return res.sendStatus(400);
  const result = await User.updateOne({
    _id: req.user._id, sessionVersion: req.session.version, role: req.baseRole, suspended: { $ne: true },
  }, { $set: { "privacy.staff": { email: staffEmail === "on", phone: staffPhone === "on", city: staffCity === "on" } } });
  if (!result.matchedCount) return res.sendStatus(409);
  req.session.notice = "Staff profile privacy settings saved.";
  res.redirect(303, "/dashboard/preferences#privacy");
});
app.post("/dashboard/jobs", authenticated, rateLimit({
  windowMs: 60000, limit: 30, keyGenerator: req => req.user.id,
}), marketplace.submit);
// TESTING ONLY, NOT FINAL: suggested skills from the experimental ML tagger (skill-tagger.js).
// It only returns suggestions. The skill picker shows them, and the person chooses.
app.post("/dashboard/skill-suggest", authenticated, rateLimit({
  windowMs: 60000, limit: 60, keyGenerator: req => req.user.id,
}), async (req, res) => {
  if (!["client", "freelancer"].includes(req.user.role)) return res.sendStatus(403);
  const text = req.body.text;
  if (typeof text !== "string" || text.length > 1200) return res.sendStatus(400);
  const { pretty } = require("./skill-catalog");
  const lower = value => policy.list(value || "").map(s => s.toLowerCase());
  // TESTING ONLY, NOT FINAL: the trained tagger blended with what VeriGig learned (skill-learning.js).
  const suggestions = await require("./skill-learning").suggest(text,
    { allowed: lower(req.config.skills), exclude: lower(req.body.chosen) });
  res.json({ status: "test", suggestions: suggestions.map(s => ({ skill: pretty(s.skill), score: Math.round(s.score * 100) })) });
});
app.get(["/dashboard", "/dashboard/:section"], authenticated, async (req, res) => {
  const u = req.user;
  const requested = req.params.section || "overview";
  let staffProfile;
  if (requested === "staff-profile" || (requested === "messages" && req.query.peer !== undefined)) {
    staffProfile = await staffChat.profile(User, u, req.query.peer);
    if (!staffProfile) return res.status(404).send("This staff member is unavailable.");
  }
  // Legacy bookmarks have already passed the route's individual permission check.
  if (u.role === "moderator" && ["metrics", "reports"].includes(requested))
    return res.redirect("/dashboard#analytics");
  const { section, pages } = u.role === "moderator" ? moderatorPages(req.pages, requested)
    : { section: requested, pages: req.pages };
  const viewingLogs = ["my-log", "auth-logs"].includes(section);
  const alerts = u.role === "moderator" && u.permissions.includes("alerts") &&
    ["alerts", "activity", "auth-logs"].includes(section)
    ? await moderation.signInAlerts(AuthEvent, esc) : "";
  if (viewingLogs) await sessions.expire(section === "my-log" ? { loginAccount: u._id } : {});
  const events = viewingLogs ? await authEvents(u, section, requested === "activity" ? {} : req.query) : null;
  const overview = section === "overview";
  const market = await marketplace.load(u, section, req.query, req.config, req.session);
  if (section === "member" && !market?.member)
    return res.status(404).send("This profile is unavailable in your current workspace.");
  const owner = u.role === "systemadmin";
  const workspace = u.role === "freelancer" && userWorkspace();
  const Job = mongoose.model("Job");
  const work = workspace && (overview || Object.hasOwn(workspace.pages, section))
    ? await workspace.load(Job, u, section, req.query, req.config) : null;
  const pageArgs = { Job, user: u, section, query: req.query, config: req.config, market, session: req.session };
  const extra = workspace ? await require("./freelancer-pages").load(pageArgs) :
    u.role === "client" && userWorkspace() ? await require("./client-pages").load(pageArgs) : null;
  const messaging = privacy.roles.includes(u.role) && userWorkspace();
  const dm = messaging && section === "inbox" ? await directMessages.load(Job, u, req.query) : null;
  const dmUnread = messaging ? await directMessages.unreadCount(u) : 0;
  const review = u.role === "moderator" ? await moderation.load(section, u) : null;
  const logs = owner && section === "system-logs" ? await systemLogs.query(req.query) : null;
  // Performance has two tabs, Recommendation feedback and AI performance: moderators open it at
  // /dashboard/matches (?view=ai for the report), the System Admin at /dashboard/ai-matching (?view=feedback).
  const aiTab = section === "matches" && req.query.view === "ai";
  const feedbackTab = section === "ai-matching" && req.query.view === "feedback";
  const aiMatching = (section === "ai-matching" && !feedbackTab) || aiTab ? await require("./skill-learning").report() : null;
  const accountActivity = owner && section === "accounts" ? await systemLogs.query({ category: "accounts" }, { size: 15 }) : null;
  const credentialInsights = section === "cases" && req.pages.some(([key]) => key === "credential-review")
    ? await require("./admin-insights").load("credential-review", User, Job, credentials.Credential) : null;
  const insights = (section === "matches" && !aiTab) || feedbackTab
    ? await require("./admin-insights").load("matches", User, Job, credentials.Credential) : null;
  const overviewData = overview && (owner || u.role === "moderator")
    ? await require("./staff-overview").load(req, { User, Job, Credential: credentials.Credential, AuthEvent,
      Removal: operations.Removal, Settings, sessionCollection, preview }) : null;
  const stats = overviewData?.stats;
  const admins = owner && overview
    ? await User.find({ role: "moderator", suspended: { $ne: true } }).select("name role permissions").sort({ name: 1 })
    : [];
  const canAudit = u.role === "systemadmin" || (u.role === "moderator" && u.permissions?.includes("activity"));
  const showHistory = owner ? section === "access" : ["activity", "auth-logs"].includes(section);
  const requestedPage = requested === "activity" ? req.query.page : req.query.history;
  const historyPage = showHistory && typeof requestedPage === "string" &&
    /^[1-9]\d{0,5}$/.test(requestedPage) ? Number(requestedPage) : 1;
  const history = canAudit && (overview || showHistory) ? await User.aggregate([
    ...(!owner && u.city?.trim() ? [{ $match: { $or: [{ role: { $in: ["systemadmin", "moderator"] } }, monitoringCity(u)] } }] : []),
    { $project: { accessHistory: 1, ...(showHistory ? { email: 1, role: 1 } : {}) } },
    { $unwind: { path: "$accessHistory", includeArrayIndex: "entry" } },
    ...(overviewData ? [{ $match: { "accessHistory.at": overviewData.range.match } }] : []),
    { $sort: { "accessHistory.at": -1, _id: -1, entry: -1 } },
    { $skip: overview ? 0 : (historyPage - 1) * 30 },
    { $limit: overview ? 30 : 31 },
  ]) : [];
  let monitoring;
  const adminView = owner && section === "access";
  const accounts = owner && section === "accounts";
  if (section === "users" || adminView || accounts) {
    const rawQuery = req.query.q ?? "";
    if (typeof rawQuery !== "string" || rawQuery.length > 100 || !searchPattern.test(rawQuery))
      return res.status(400).send("Use a name, email or account ID without special operators.");
    const query = rawQuery.trim();
    const size = 20;
    const filter = adminView ? { role: "moderator" } : { $or: [{ role: { $in: ["freelancer", "client"] } }, { role: { $exists: false } }] };
    const roleFilter = !adminView && ["client","freelancer"].includes(req.query.role) ? req.query.role : "";
    if (roleFilter === "client") filter.role = "client";
    if (roleFilter === "freelancer") filter.$or = [{ role: "freelancer" }, { role: { $exists: false } }];
    const status = accounts && ["active","suspended"].includes(req.query.status) ? req.query.status : "";
    if (status) filter.suspended = status === "suspended" ? true : { $ne: true };
    if (query) {
      const literal = new RegExp(query.replace(/[^a-zA-Z0-9 ]/g, char => "\\" + char), "i");
      const matches = [{ name: literal }, { email: literal }];
      if ((adminView || accounts) && /^[a-f0-9]{24}$/i.test(query)) matches.push({ _id: query });
      filter.$and = [{ $or: matches }];
    }
    Object.assign(filter, monitoringCity(u));
    const total = await User.countDocuments(filter);
    const pages = Math.max(1, Math.ceil(total / size));
    const page = Math.min(pages, Math.max(1, parseInt(req.query.page, 10) || 1));
    const canManage = accounts || (!adminView && (u.permissions.includes("suspendUsers") || u.permissions.includes("deleteUsers")));
    const fields = adminView ? "name email createdAt lastLoginAt permissions accessUntil suspended role sessionVersion _id" :
      "name email role suspended " + (accounts || u.permissions.includes("monitor") ? "createdAt lastLoginAt " : "") +
      (canManage ? "_id sessionVersion" : "-_id");
    const rows = await User.find(filter).select(fields + " city")
      .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * size).limit(size).lean();
    monitoring = { rows, total, query, page, pages, roleFilter, status, city: u.city };
    if (accounts) monitoring.removals = await operations.removalPanel(req, esc);
    // Moderators who may delete accounts also review users' own deletion requests, in their city.
    else if (!adminView && u.role === "moderator" && u.permissions.includes("deleteUsers"))
      monitoring.removals = await operations.removalPanel(req, esc, { moderator: u });
  }
  const notice = req.session.notice;
  const noticeTone = req.session.noticeTone === "error" ? "error" : "success";
  delete req.session.notice;
  delete req.session.noticeTone;
  const settings = req.settings;
  const settingsView = section === "settings" ? await operations.view(req, esc, preview) : null;
  const noticeScope = notificationScope(req);
  const latest = () => operations.Notice.find(noticeScope).sort({ at: -1, _id: -1 });
  const notifications = req.config.inApp ? await latest().limit(5).lean() : [];
  let inbox;
  if (section === "notifications") {
    const size = 10;
    const total = req.config.inApp ? await operations.Notice.countDocuments(noticeScope) : 0;
    const pages = Math.max(1, Math.ceil(total / size));
    const page = typeof req.query.page === "string" && /^[1-9]\d{0,5}$/.test(req.query.page)
      ? Math.min(Number(req.query.page), pages) : 1;
    inbox = { page, pages, rows: total ? await latest().skip((page - 1) * size).limit(size).lean() : [] };
  }
  const posts = section === "announcements" ? await operations.Notice.find({
    audience: { $exists: true }, ...(owner ? {} : { author: u.id }),
  }).sort({ at: -1 }).limit(20).lean() : [];
  const removal = section === "preferences" && privacy.roles.includes(u.role)
    ? await operations.Removal.findOne({ account: u.id, requestedBy: u.id, version: req.session.version,
      at: { $gt: new Date(Date.now() - 7 * policy.day) } }).lean() : null;
  const grantsPaused = settings?.allowedGrants?.length === 0;
  const available = grantable(u, settings?.allowedGrants);
  let credentialPanel = await credentials.panel(req, section, esc);
  if (review) {
    review.credentialInsights = credentialInsights;
    review.documents = credentialPanel;
    credentialPanel = "";
  }
  const chatUnread = staffChat.peerFilter(u) ? await staffChat.unreadCount(User, u) : 0;
  res.send(renderDashboard({ logs, aiMatching, accountActivity, dm, dmUnread, chatUnread, extra, overviewData, staffProfile, pageId: req.pageId, idleMs: req.idleMs, notifications, inbox, posts, removal, credentialPanel, config: req.config, settingsView, user: u, admins, csrf: req.session.csrf, esc, notice, noticeTone, history, historyPage, workspace: settings?.workspace, available, grantsPaused, monitoring, stats, pages, section, requested, events, alerts, insights, market, work, review, savedOnly: req.query.saved === "1" }));
});
// The freelancer ticks a milestone task done or not done (freelancer-pages.js milestonePlan) while
// the milestone is funded or being revised. The client sees the progress on their Escrow page.
app.post("/dashboard/milestone-task", authenticated, async (req, res) => {
  if (req.user.role !== "freelancer" || !userWorkspace()) return res.sendStatus(403);
  const { job, task, done } = req.body;
  if (typeof job !== "string" || !/^[a-f0-9]{24}$/.test(job) || typeof task !== "string" || !/^[0-7]$/.test(task) || !["0", "1"].includes(done))
    return res.sendStatus(400);
  const index = Number(task);
  const result = await mongoose.model("Job").updateOne(
    { _id: job, worker: req.user.id, state: { $in: ["In progress", "Revision requested"] }, [`tasks.${index}`]: { $exists: true } },
    done === "1" ? { $set: { [`tasks.${index}.done`]: true, [`tasks.${index}.doneAt`]: new Date() } }
      : { $set: { [`tasks.${index}.done`]: false }, $unset: { [`tasks.${index}.doneAt`]: 1 } });
  if (!result.matchedCount) return res.sendStatus(409);
  const step = await mongoose.model("Job").findById(job).select("parent").lean();
  res.redirect(303, "/dashboard/contracts" + (step?.parent ? "?project=" + step.parent : "") + "#ms-" + job);
});

app.post("/dashboard/gigs", authenticated, async (req, res) => {
  const workspace = userWorkspace();
  if (req.user.role !== "freelancer" || !workspace) return res.sendStatus(403);
  const { gig, action, saved } = req.body;
  if (typeof gig !== "string" || !/^[a-f0-9]{24}$/.test(gig) || !["save", "remove", "yes", "no", "clear"].includes(action))
    return res.sendStatus(400);
  if (!await mongoose.model("Job").exists({ _id: gig, ...workspace.open(req.user.id) })) return res.sendStatus(404);
  const update = action === "save" ? { $addToSet: { savedGigs: gig } }
    : action === "remove" ? { $pull: { savedGigs: gig } }
    : action === "clear" ? { $unset: { ["gigFeedback." + gig]: 1 } }
    : { $set: { ["gigFeedback." + gig]: action } };
  const result = await User.updateOne({
    _id: req.user._id, sessionVersion: req.session.version, role: req.baseRole, suspended: { $ne: true },
  }, update, { runValidators: true });
  if (!result.matchedCount) return res.sendStatus(403);
  if (req.get("Accept") === "application/json") return res.json({ action });
  // A match rating (yes, no or clear) from the AI match popup gets a confirmation message.
  if (["yes", "no", "clear"].includes(action) && (req.body.return === "/dashboard" || typeof req.body.back === "string"))
    req.session.notice = action === "clear" ? "Match rating cleared." : "Thanks, your match rating was saved.";
  if (req.body.return === "/dashboard") return res.redirect(303, "/dashboard");
  const back = typeof req.body.back === "string" && /^(\?[\w=&%.+~-]{0,300})?$/.test(req.body.back) ? req.body.back : null;
  res.redirect(303, back !== null ? "/dashboard/board" + back : "/dashboard/gigs" + (saved === "1" ? "?saved=1" : ""));
});
// A client rates an AI match shown on Find Talent, Review Proposals or the dashboard: yes, no or clear.
app.post("/dashboard/match-feedback", authenticated, async (req, res) => {
  if (req.user.role !== "client") return res.sendStatus(403);
  const { job: jobId, worker, action } = req.body;
  if (![jobId, worker].every(id => typeof id === "string" && /^[a-f0-9]{24}$/.test(id)) || !["yes", "no", "clear"].includes(action))
    return res.sendStatus(400);
  const job = await mongoose.model("Job").findOne({ _id: jobId, owner: req.user.id, parent: null }).select("owner skills").lean();
  if (!job || !await User.exists({ _id: worker, role: "freelancer" })) return res.sendStatus(404);
  const key = "matchFeedback." + jobId + "-" + worker;
  const result = await User.updateOne({
    _id: req.user._id, sessionVersion: req.session.version, role: req.baseRole, suspended: { $ne: true },
  }, action === "clear" ? { $unset: { [key]: 1 } } : { $set: { [key]: action } }, { runValidators: true });
  if (!result.matchedCount) return res.sendStatus(403);
  await require("./skill-learning").vote(req.config, job, worker, action === "yes" ? "good" : action === "no" ? "poor" : "clear");
  const back = ["/dashboard", "/dashboard/talent", "/dashboard/applicants"].includes(req.body.back) ? req.body.back : "/dashboard/talent";
  req.session.notice = action === "clear" ? "Match rating cleared." : "Thanks, your match rating was saved.";
  res.redirect(303, back);
});
app.post("/dashboard/settings", authenticated, async (req, res) => {
  if (req.user.role !== "systemadmin") return res.sendStatus(403);
  const workspace = typeof req.body.workspace === "string" ? req.body.workspace.trim() : "";
  if (workspace.length > 24 || !workspacePattern.test(workspace))
    return res.status(400).send("Use a workspace name with letters or numbers and simple punctuation.");
  if (!await policy.save(Settings, req, { workspace })) return res.sendStatus(409);
  req.session.notice = "Workspace name saved.";
  res.redirect(303, "/dashboard/settings");
});
const confirmationLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  keyGenerator: req => req.user.id,
  skipSuccessfulRequests: true,
  requestWasSuccessful: (_req, res) => !res.locals.passwordFailed,
  standardHeaders: true,
  legacyHeaders: false,
  message: "Too many password attempts. Try again in 15 minutes.",
});
async function confirmActor(req, res) {
  const password = req.body.currentPassword;
  const actor = await User.findOne({
    _id: req.user._id, sessionVersion: req.session.version, role: req.baseRole,
  }).select("passwordHash");
  if (!actor) { res.sendStatus(403); return false; }
  if (!actor.passwordHash) {
    res.status(401).send("Use Forgot password to set a password before confirming this change.");
    return false;
  }
  if (!validLoginPassword(password) || !(await checkPassword(password, actor.passwordHash))) {
    res.locals.passwordFailed = true;
    res.status(401).send("Enter your current password to confirm this change.");
    return false;
  }
  // A reset or role change during password verification invalidates the request.
  if (!await User.exists({ _id: actor._id, sessionVersion: req.session.version, role: req.baseRole }) ||
      (req.user.accessUntil && req.user.accessUntil <= new Date())) {
    res.sendStatus(403);
    return false;
  }
  return true;
}

app.post("/dashboard/profile", authenticated, async (req, res) => {
  const finish = (message, saved = false) => {
    const inline = req.get("Accept") === "application/json";
    if (inline && !saved) return res.status(422).json({ message });
    req.session.notice = message;
    if (!saved) req.session.noticeTone = "error";
    if (inline) return res.sendStatus(204);
    // The social links popup returns to the page it was opened from.
    if (socialOnly && ["/dashboard/account", "/dashboard/edit-profile"].includes(req.body.back)) return res.redirect(303, req.body.back);
    return res.redirect(303, ["freelancer", "client"].includes(req.body.form) && !saved ? "/dashboard/edit-profile" : "/dashboard/account");
  };
  // form=social is the separate "Edit social links" popup: it saves only the links.
  const socialOnly = req.body.form === "social";
  if (socialOnly && !privacy.roles.includes(req.user.role)) return res.sendStatus(403);
  // Usernames are no longer used: a username sent by an old page is ignored, and saved ones are never shown.
  const { contactPhone } = req.body;
  if (!socialOnly && typeof contactPhone !== "string") return res.sendStatus(400);
  if (!socialOnly && contactPhone && !phonePattern.test(contactPhone)) return finish("Enter exactly 11 digits for your contact number.");
  const fields = socialOnly ? {} : { contactPhone };
  const unset = {};
  if (!socialOnly && req.body.city !== undefined) {
    const city = profileCity(req.body.city);
    if (city === null)
      return finish("Enter a city or municipality of up to 80 characters.");
    fields.city = city;
    if (fields.city !== req.user.city) unset.matchCache = 1;
  }
  if (privacy.roles.includes(req.user.role)) {
    for (const [key, network] of Object.entries(networks)) {
      const value = req.body[key];
      if (value === undefined) continue;
      if (typeof value !== "string") return res.sendStatus(400);
      if (!value.trim()) {
        unset["socialLinks." + key] = 1;
        continue;
      }
      const url = profileUrl(key, value);
      if (!url) return finish("Use a valid " + network.label + " profile link like https://" + network.example + ".");
      fields["socialLinks." + key] = url;
    }
  }
  if (req.body.form === "freelancer") {
    if (req.user.role !== "freelancer") return res.sendStatus(403);
    const edits = require("./freelancer-pages").profileFields(req.body, req.config);
    if (typeof edits === "string") return finish(edits);
    Object.assign(fields, edits.set);
    Object.assign(unset, edits.unset);
    if (edits.set.jobSkills !== req.user.jobSkills) unset.matchCache = 1;
  }
  if (req.body.form === "client") {
    if (req.user.role !== "client") return res.sendStatus(403);
    const names = require("./freelancer-pages").nameFields(req.body);
    if (typeof names === "string") return finish(names);
    Object.assign(fields, names);
  }
  const { photo, removePhoto } = socialOnly ? {} : req.body;
  if (removePhoto === "on") unset.profilePhoto = 1;
  else if (photo) {
    if (typeof photo !== "string" || photo.length > 150000 || !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(photo) ||
        !Buffer.from(photo.slice(23), "base64").subarray(-2).equals(Buffer.from([255,217])))
      return finish("Choose a valid profile photo and try again.");
    fields.profilePhoto = photo;
  }
  // Nothing to change (an empty links popup saved as it was): skip the write.
  if (!Object.keys(fields).length && !Object.keys(unset).length) return finish(socialOnly ? "Social links updated." : "Account profile updated.", true);
  const result = await User.updateOne({ _id: req.user._id, sessionVersion: req.session.version,
    role: req.baseRole, suspended: { $ne: true } }, {
    ...(Object.keys(fields).length ? { $set: fields } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) });
  if (!result.matchedCount) return res.sendStatus(409);
  return finish(socialOnly ? "Social links updated." : "Account profile updated.", true);
});
app.post("/dashboard/switch", authenticated, (req, res) => {
  const roles = ["freelancer", "client"];
  if (!roles.includes(req.baseRole) || !roles.includes(req.body.role)) return res.sendStatus(403);
  req.session.workspaceRole = req.body.role;
  res.redirect(303, "/dashboard");
});
app.post("/dashboard/password", authenticated, confirmationLimit, async (req, res) => {
  if (!await confirmActor(req, res)) return;
  const { password, confirm, currentPassword } = req.body;
  if (!validPassword(password) || password.length < req.config.passwordMin || password !== confirm || password === currentPassword) {
    req.session.notice = "Choose a different password that meets the requirements and enter it twice.";
    req.session.noticeTone = "error";
    return res.redirect(303, "/dashboard/preferences#password");
  }
  const changed = await User.findOneAndUpdate({
    _id: req.user._id, role: req.baseRole, sessionVersion: req.session.version, suspended: { $ne: true },
  }, {
    $set: { passwordHash: await hashPassword(password) },
    $unset: { resetHash: 1, resetExpires: 1, lockedUntil: 1, failureSince: 1, passwordFailures: 1 },
    $inc: { sessionVersion: 1 },
  });
  if (!changed) return res.sendStatus(409);
  await recordAuth(changed, "password", "Password changed in account settings");
  await sessionAction(req, "destroy");
  res.clearCookie("auth.sid");
  res.redirect(303, "/login");
});
operations.install(app, authenticated, confirmationLimit, confirmActor, Settings);
app.get("/dashboard/system-logs/export", authenticated, async (req, res) => {
  if (req.user.role !== "systemadmin") return res.sendStatus(403);
  res.attachment("verigig-system-logs.csv").type("text/csv").send(await systemLogs.exportCsv(req.query));
});
app.post("/dashboard/settings/grants", authenticated, confirmationLimit, async (req, res) => {
  if (req.user.role !== "systemadmin") return res.sendStatus(403);
  const allowedGrants = [req.body.permissions ?? []].flat();
  if (allowedGrants.some(key => typeof key !== "string" || !Object.hasOwn(features.moderator, key))
      || new Set(allowedGrants).size !== allowedGrants.length) return res.sendStatus(400);
  if (!await confirmActor(req, res)) return;
  if (!await policy.save(Settings, req, { allowedGrants })) return res.sendStatus(409);
  req.session.notice = "Access grant settings saved. Existing permissions are unchanged.";
  res.redirect(303, "/dashboard/settings?tab=access");
});

app.post(["/dashboard/users", "/dashboard/accounts"], authenticated, confirmationLimit, async (req, res) => {
  const { action, id, version } = req.body;
  const deleting = action === "delete";
  if (!["delete", "suspend", "reactivate"].includes(action)) return res.sendStatus(400);
  const required = deleting ? "deleteUsers" : "suspendUsers";
  const allowed = req.path === "/dashboard/accounts" ? req.user.role === "systemadmin"
    : req.user.role === "moderator" && req.user.permissions.includes(required);
  if (!allowed || req.user.id === id)
    return res.sendStatus(403);
  const reason = req.body.reason;
  if (typeof id !== "string" || !/^[a-f\d]{24}$/.test(id) ||
      typeof version !== "string" || !/^\d{1,12}$/.test(version) ||
      !validReason(action, reason)) return res.sendStatus(400);
  const filter = {
    _id: new mongoose.Types.ObjectId(id),
    ...monitoringCity(req.user),
    $or: [{ role: { $in: ["freelancer", "client"] } }, { role: { $exists: false } }],
    sessionVersion: version === "0" ? { $in: [0, null] } : Number(version),
  };
  if (deleting) {
    filter.email = email(req.body.confirmEmail);
    if (!validEmail(filter.email)) return res.sendStatus(400);
  } else {
    filter.suspended = action === "reactivate" ? true : { $ne: true };
  }
  if (!await confirmActor(req, res)) return;
  const subject = await User.findOne(filter).select("role email");
  if (!subject) return res.sendStatus(409);
  filter.role = subject.role;
  const event = { at: new Date(), actor: req.user.id, action, role: subject.role, reason, permissions: [] };
  // Keep the existing audit trail but remove every profile and login field atomically.
  // The non-login marker satisfies the unique email index.
  if (deleting && req.config.reviewDeletion) {
    await operations.Removal.updateOne({ account: id }, { $set: { requestedBy: req.user.id, reason, version: Number(version), at: new Date() } }, { upsert: true });
    await systemLogs.record({ actor: req.user.id, category: "accounts", action: "deletion-requested", target: id, targetLabel: subject.email, reason,
      details: "Submitted for System Admin approval" });
    req.session.notice = "Deletion submitted for System Admin approval.";
    return res.status(204).end();
  }
  if (deleting && await operations.activeEscrow(id)) return res.sendStatus(422);
  const update = deleting ? operations.deletionUpdate(event) : {
    $set: { suspended: action === "suspend", suspendedUntil: action === "suspend" && req.config.suspensionDays ? new Date(Date.now() + req.config.suspensionDays * policy.day) : null, updatedAt: event.at },
    $unset: { resetHash: 1, resetExpires: 1 },
    $inc: { sessionVersion: 1 },
    $push: { accessHistory: { $each: [event], $slice: -50 } },
  };
  const result = await User.collection.updateOne(filter, update);
  if (!result.modifiedCount) return res.sendStatus(409);
  if (deleting) await operations.cleanDeletedAccount(id);
  // A suspended account's posts stop teaching the AI (skill-learning.js); deletion does this too.
  if (action === "suspend") await require("./skill-learning").forgetOwner(id);
  req.session.notice = { delete: "Account deleted.", suspend: "Account suspended.",
    reactivate: "Account reactivated." }[action];
  return res.status(204).end();
});

app.post("/dashboard/access", authenticated, confirmationLimit, async (req, res) => {
  const { action, id, version, role, permissions: submitted } = req.body;
  const settings = await Settings.findById("dashboard").lean();
  const available = grantable(req.user, settings?.allowedGrants);
  if (!available || (req.user.role !== "systemadmin" && action !== "grant"))
    return res.sendStatus(403);
  if (typeof role !== "string" || !Object.hasOwn(features, role)) return res.sendStatus(400);
  const permissions = [submitted ?? []].flat();
  if (permissions.some(key => typeof key !== "string" || !Object.hasOwn(features[role], key))
      || new Set(permissions).size !== permissions.length || "proposal" in req.body)
    return res.sendStatus(400);

  if (action === "grant" && (settings?.allowedGrants?.length === 0 ||
      permissions.some(key => !available.includes(key)))) return res.sendStatus(403);

  let filter;
  if (action === "grant") {
    const target = email(req.body.email);
    if (!validEmail(target)) return res.sendStatus(400);
    if (req.config.maxModerators && await User.countDocuments({ role: "moderator" }) >= req.config.maxModerators) return res.status(409).send("Moderator limit reached.");
    filter = { email: target, ...monitoringCity(req.user), emailVerified: { $ne: false }, suspended: { $ne: true }, $or: [{ role: { $in: ["freelancer", "client"] } }, { role: { $exists: false } }] };
  } else if (["update", "revoke"].includes(action) && typeof id === "string"
      && /^[a-f\d]{24}$/.test(id) && typeof version === "string" && /^\d{1,12}$/.test(version)) {
    filter = { _id: id, role, sessionVersion: Number(version) };
  } else return res.sendStatus(400);

  const reason = req.body.reason;
  if (!validReason(action, reason))
    return res.status(400).send("Select a reason for this action.");
  let until = action === "revoke" ? null : deadline(req.body.until, req.user.accessUntil);
  if (action === "grant" && until === null && req.config.grantDays) until = new Date(Date.now() + req.config.grantDays * policy.day);
  if (until === undefined) return res.status(400).send("Invalid access deadline.");

  if (!await confirmActor(req, res)) return;
  const now = new Date();
  if ((req.user.accessUntil && req.user.accessUntil <= now) || (until && until <= now))
    return res.sendStatus(403);
  const target = await User.findOne(filter).select("role originalRole permissions accessUntil sessionVersion");
  if (action !== "revoke") {
    // Recheck the shared policy after password verification, including stale forms.
    const current = await Settings.findById("dashboard").lean();
    const enabled = grantable(req.user, current?.allowedGrants);
    if (action === "grant" && current?.allowedGrants?.length === 0)
      return res.sendStatus(403);
    const restricted = permissions.filter(key => !enabled.includes(key));
    if (restricted.length && (action !== "update" || restricted.some(key => !target?.permissions.includes(key))
        || (target?.accessUntil && (!until || until > target.accessUntil)))) return res.sendStatus(403);
  }
  const access = action === "revoke" ? { role: target?.originalRole === "client" ? "client" : "freelancer", permissions: [] } : { role, permissions };
  if (action === "grant") access.originalRole = target?.role;
  if (until) access.accessUntil = until;
  const event = { at: now, actor: req.user.id, action, role, reason, until,
    before: target?.permissions || [], previousUntil: target?.accessUntil || null,
    permissions: access.permissions };
  // Require the same account version used for the before/after history.
  const result = target && await User.updateOne({
    ...filter, _id: target._id,
    sessionVersion: target.sessionVersion === 0 ? { $in: [null, 0] } : target.sessionVersion,
  }, {
    $set: access,
    $push: { accessHistory: { $each: [event], $slice: -50 } },
    $inc: { sessionVersion: 1 },
    $unset: { proposal: 1, resetHash: 1, resetExpires: 1, ...(action === "revoke" && { originalRole: 1 }), ...(!until && { accessUntil: 1 }) },
  }, { runValidators: true });
  const messages = {
    grant: "Role granted. The account must sign in again.",
    update: "Permissions saved. The account must sign in again.",
    revoke: "Access revoked. Original account role restored.",
  };
  req.session.notice = result?.modifiedCount ? messages[action]
    : "No changes saved. Check the account or refresh its permissions.";
  if (req.get("Accept") === "application/json") return res.status(204).end();
  res.redirect(303, "/dashboard/access");
});
app.post("/logout", async (req, res) => {
  const { userId, version } = req.session;
  await sessionAction(req, "destroy");
  res.clearCookie("auth.sid");
  if (userId) {
    const account = await User.findById(userId).select("role sessionVersion");
    if (account && account.sessionVersion === version)
      await recordAuth(account, "logout", "Signed out");
  }
  res.redirect("/login");
});
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.type === "entity.too.large") return res.status(413).send("Upload too large.");
  console.error("Request failed:", err.name);
  res.status(500).send("Something went wrong.");
});
const ready = (async () => {
  await mongoose.connect(MONGODB_URI);
  await User.init();
  await AuthEvent.init();
  await sessionCollection.createIndex({ endAt: 1 }, { sparse: true });
  setInterval(() => {
    sessions.expire().catch(err => console.error("Session cleanup failed", err.name));
  }, 5000).unref();
  await require("./migrate-roles")(User.collection);
  await require("./migrate-auditors")(User.collection);
  await expireAccess(User.collection);
  setInterval(() => {
    expireAccess(User.collection).catch(err => console.error("Access expiry failed", err.name));
  }, 60000).unref();
  await Pending.init();
  const maintenance = () => operations.cleanup(Settings, preview ? null : transport).catch(err => console.error("Retention update failed", err.name));
  setInterval(maintenance, 60000).unref();
  require("./escrow-sync").schedule();
  require("./skill-learning").schedule();
  // Older credential records keep their files inline; move them to file storage in the background.
  (async () => { while (await credentials.migrateFiles(25)); })().catch(err => console.error("Credential file migration failed", err.name));
  await maintenance();
  dummyHash = await bcrypt.hash(token(), 12);
  if (!process.env.VERCEL && require.main === module) {
    app.listen(Number(process.env.PORT || 3000), "127.0.0.1", () =>
      console.log("Server ready"),
    );
  }
  return true;
})().catch((err) => {
  console.error("Startup failed:", err.name);
  if (!process.env.VERCEL && require.main === module) process.exit(1);
  return false;
});
