require("dotenv").config();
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
const User = mongoose.model(
  "User",
  new mongoose.Schema(
    {
      firstName: String,
      lastName: String,
      name: { type: String, required: true, maxlength: 101 },
      email: { type: String, required: true, unique: true },
      passwordHash: { type: String, required: true },
      resetHash: String,
      resetExpires: Date,
      sessionVersion: { type: Number, default: 0 },
    },
    { timestamps: true },
  ),
);
const hash = (s) => crypto.createHash("sha256").update(s).digest("hex");
const token = () => crypto.randomBytes(32).toString("hex");
const email = (v) => (typeof v === "string" ? v.trim().toLowerCase() : "");
const validEmail = (v) =>
  v.length <= 254 &&
  /^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(
    v,
  );
const validLoginPassword = (v) =>
  typeof v === "string" &&
  v.length >= 8 &&
  v.length <= 50 &&
  /^[\p{L}0-9!@^~]+$/u.test(v);

const validPassword = (v) =>
  validLoginPassword(v) &&
  /\p{L}/u.test(v) &&
  /[0-9]/.test(v) &&
  /[!@^~]/.test(v);

// Encode long UTF-8 passwords before bcrypt so no bytes are discarded.
const encoded = (value) =>
  crypto.createHash("sha384").update(value).digest("base64");
async function hashPassword(value) {
  if (Buffer.byteLength(value) <= 72) return bcrypt.hash(value, 12);
  return "sha384:" + (await bcrypt.hash(encoded(value), 12));
}
function checkPassword(value, stored) {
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
app.use(
  helmet({
    strictTransportSecurity: production ? undefined : false,
    contentSecurityPolicy: {
      directives: { upgradeInsecureRequests: production ? [] : null },
    },
  }),
);
app.use(express.urlencoded({ extended: false, limit: "10kb" }));
app.use("/assets", express.static("public"));
app.use(
  session({
    name: "auth.sid",
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({ mongoUrl: MONGODB_URI }),
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: production,
      maxAge: 3600000,
    },
  }),
);
app.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  res.set("Referrer-Policy", "no-referrer");
  req.session.csrf ||= token();
  next();
});
app.use((req, res, next) => {
  if (
    req.method === "POST" &&
    (typeof req.body.csrf !== "string" ||
      req.body.csrf.length !== 64 ||
      !crypto.timingSafeEqual(
        Buffer.from(hash(req.body.csrf)),
        Buffer.from(hash(req.session.csrf)),
      ))
  )
    return res.status(403).send("Invalid form. Reload and try again.");
  next();
});
const limit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: "Too many requests. Try again in 15 minutes.",
});
const placeholders = {
  firstName: "e.g. Juan",
  lastName: "e.g. Dela Cruz",
  email: "juan@example.com",
  password: "8–50: letter, digit, ! @ ^ ~",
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
function page(req, res, title, body, msg = "") {
  if (msg === duplicateEmail || msg === invalidCredentials) {
    body = notification(msg) + body;
    msg = "";
  }
  res.send(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><link rel="stylesheet" href="/assets/style.css"><script defer src="/assets/forms.js"></script></head><body><main><h1>${title}</h1>${msg ? `<p role="status">${esc(msg)}</p>` : ""}${body}</main></body></html>`,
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
      "Login",
    ) +
      '<a href="/forgot-password">Forgot password?</a><a href="/signup">Create account</a>',
    msg,
  );
const signup = (req, res, msg = "") =>
  page(
    req,
    res,
    "Sign Up",
    form(
      req,
      "/signup",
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
    form(req, "/forgot-password", mailField, "Send reset link") +
      '<a href="/login">Back to login</a>',
    msg,
  );
app.get("/", (req, res) => res.redirect("/login"));
app.get("/login", (req, res) => {
  const created = req.session.accountCreated;
  delete req.session.accountCreated;
  login(req, res, "", created);
});
app.get("/signup", (req, res) => signup(req, res));
app.get("/forgot-password", (req, res) => forgot(req, res));
const Pending = mongoose.model(
  "Pending",
  new mongoose.Schema({
    _id: String,
    purpose: { type: String, enum: ["signup", "login"], required: true },
    userId: mongoose.Schema.Types.ObjectId,
    sessionVersion: Number,
    email: String,
    firstName: String,
    lastName: String,
    passwordHash: String,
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
async function send(to, subject, text) {
  if (preview) return console.log(subject, to, text);
  await transport.sendMail({ from: process.env.SMTP_FROM, to, subject, text });
}
const validName = (s) =>
  typeof s === "string" &&
  s.length >= 2 &&
  s.length <= 50 &&
  /^\p{L}[\p{L}\p{M}]*(?:[ ’'-]\p{L}[\p{L}\p{M}]*)*$/u.test(s);
app.post("/signup", limit, async (req, res) => {
  const { password, confirm } = req.body;
  const firstName = capitalize(req.body.firstName);
  const lastName = capitalize(req.body.lastName);
  const e = email(req.body.email);
  if (
    !validName(firstName) ||
    !validName(lastName) ||
    !validEmail(e) ||
    !validPassword(password) ||
    password !== confirm
  )
    return signup(
      req,
      res,
      "Check your names and email. Both passwords must match and contain 8–50 characters with a letter, digit and symbol (! @ ^ ~).",
    );
  if (await User.exists({ email: e }))
    return signup(
      req,
      res,
      duplicateEmail,
    );
  return issueCode(req, res, "signup", {
    email: e,
    firstName,
    lastName,
    passwordHash: await hashPassword(password),
  });
});

async function issueCode(req, res, purpose, details) {
  const signingIn = purpose === "login";
  const id = token();
  const code = String(crypto.randomInt(1000000)).padStart(6, "0");
  await Pending.create({
    _id: id,
    purpose,
    ...details,
    digest: otpHash(id, code),
    tries: 5,
    expires: new Date(Date.now() + 300000),
  });
  try {
    await send(
      details.email,
      signingIn ? "Verify your login" : "Verify your email",
      "Your " + purpose + " code is " + code +
        ". It expires in 5 minutes. Ignore this if you did not request it.",
    );
  } catch {
    await Pending.deleteOne({ _id: id });
    const retry = signingIn ? login : signup;
    return retry(req, res, "Email delivery failed. Please try again later.");
  }
  req.session.pending = { id, purpose };
  res.redirect(303, "/verify");
}
function verify(req, res, msg = "") {
  if (!req.session.pending?.id) return res.redirect("/login");
  const signingIn = req.session.pending.purpose === "login";
  const start = signingIn ? "/login" : "/signup";
  const boxes = Array.from(
    { length: 6 },
    (_, i) =>
      `<input aria-label="Digit ${i + 1}" name="digit${i}" placeholder="#" inputmode="numeric" autocomplete="${i ? "off" : "one-time-code"}" pattern="[0-9]" minlength="1" maxlength="1" required>`,
  ).join("");
  page(
    req,
    res,
    signingIn ? "Login" : "Sign up",
    `<dialog aria-labelledby="heading"><h2 id="heading">${signingIn ? "Verify your login" : "Verify your email"}</h2><p>Enter the six-digit code ${preview ? "from the server terminal" : "sent to your email"}. It expires in 5 minutes.</p><p role="alert">${esc(msg)}</p>${form(req, "/verify", '<div class="digits">' + boxes + "</div>", "Verify code")}<a href="${start}">Start over</a></dialog><a href="${start}">Back to ${signingIn ? "login" : "signup"}</a>`,
  );
}
app.get("/verify", (req, res) => verify(req, res));
app.post("/verify", limit, async (req, res) => {
  const { id, purpose } = req.session.pending || {};
  if (!id) return res.redirect("/login");
  const digits = Array.from({ length: 6 }, (_, i) => req.body["digit" + i]);
  if (!digits.every((d) => typeof d === "string" && /^[0-9]$/.test(d)))
    return verify(req, res, "Enter all six digits.");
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
    if (attempt?.tries)
      return verify(
        req,
        res,
        "Incorrect code. Attempts left: " + attempt.tries,
      );
    delete req.session.pending;
    if (purpose === "login")
      return login(req, res, "Code expired or attempts exhausted. Log in again.");
    return signup(
      req,
      res,
      "Code expired or attempts exhausted. Sign up again.",
    );
  }
  delete req.session.pending;
  if (purpose === "login") {
    const user = await User.findById(data.userId);
    if (!user || user.sessionVersion !== data.sessionVersion)
      return login(req, res, "Please log in again.");
    return finishLogin(req, res, user);
  }
  const { firstName, lastName, email, passwordHash } = data;
  try {
    await User.create({
      firstName,
      lastName,
      name: firstName + " " + lastName,
      email,
      passwordHash,
    });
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
app.post("/login", limit, async (req, res) => {
  const e = email(req.body.email),
    p = req.body.password;
  const u = validEmail(e) ? await User.findOne({ email: e }) : null;
  const ok = await checkPassword(
    validLoginPassword(p) ? p : "",
    u?.passwordHash || dummyHash,
  );
  if (!u || !ok || !validLoginPassword(p))
    return login(req, res, invalidCredentials);
  return issueCode(req, res, "login", {
    email: u.email,
    userId: u._id,
    sessionVersion: u.sessionVersion,
  });
});

function finishLogin(req, res, u) {
  req.session.regenerate((err) => {
    if (err) return res.sendStatus(500);
    req.session.userId = String(u._id);
    req.session.version = u.sessionVersion;
    req.session.save((err) =>
      err ? res.sendStatus(500) : res.redirect("/dashboard"),
    );
  });
}
app.post("/forgot-password", limit, async (req, res) => {
  const e = email(req.body.email);
  const u = validEmail(e) ? await User.findOne({ email: e }) : null;
  if (u) {
    const t = token();
    await User.updateOne(
      { _id: u._id },
      {
        $set: {
          resetHash: hash(t),
          resetExpires: new Date(Date.now() + 900000),
        },
      },
    );
    const link = new URL("/reset-password", BASE_URL);
    link.searchParams.set("token", t);
    send(
      e,
      "Password reset",
      "Reset your password within 15 minutes: " + link,
    ).catch(() => console.error("Reset email delivery failed"));
  }
  forgot(req, res, "If the account exists, a reset link will be sent.");
});
const validToken = (t) => typeof t === "string" && /^[a-f0-9]{64}$/.test(t);
const resetPage = (req, res, t, msg = "") =>
  page(
    req,
    res,
    "Reset Password",
    form(
      req,
      "/reset-password",
      `<input type="hidden" name="token" value="${t}">` + passField,
      "Reset password",
    ),
    msg,
  );
app.get("/reset-password", async (req, res) => {
  const t = req.query.token;
  if (
    !validToken(t) ||
    !(await User.exists({
      resetHash: hash(t),
      resetExpires: { $gt: new Date() },
    }))
  )
    return res.status(400).send("Invalid or expired link.");
  resetPage(req, res, t);
});
app.post("/reset-password", limit, async (req, res) => {
  const { token: t, password: p, confirm } = req.body;
  if (!validToken(t)) return res.sendStatus(400);
  if (!validPassword(p) || p !== confirm)
    return resetPage(
      req,
      res,
      t,
      "Use 8–50 characters with a letter, digit and symbol (! @ ^ ~). Both passwords must match.",
    );
  const u = await User.findOneAndUpdate(
    { resetHash: hash(t), resetExpires: { $gt: new Date() } },
    {
      $set: { passwordHash: await hashPassword(p) },
      $unset: { resetHash: 1, resetExpires: 1 },
      $inc: { sessionVersion: 1 },
    },
  );
  if (!u) return res.status(400).send("Invalid or expired link.");
  req.session.destroy(() => {
    res.clearCookie("auth.sid");
    res.redirect("/login");
  });
});
const renderDashboard = require("./dashboard");
app.get("/dashboard", async (req, res) => {
  const u = req.session.userId ? await User.findById(req.session.userId) : null;
  if (!u || u.sessionVersion !== req.session.version)
    return res.redirect("/login");
  res.send(renderDashboard(esc(u.name), esc(u.email), req.session.csrf));
});
app.post("/logout", (req, res) =>
  req.session.destroy((err) => {
    if (err) return res.sendStatus(500);
    res.clearCookie("auth.sid");
    res.redirect("/login");
  }),
);
app.use((err, req, res, next) => {
  console.error("Request failed:", err.name);
  res.status(500).send("Something went wrong.");
});
(async () => {
  await mongoose.connect(MONGODB_URI);
  await User.init();
  await Pending.init();
  dummyHash = await bcrypt.hash(token(), 12);
  app.listen(Number(process.env.PORT || 3000), "127.0.0.1", () =>
    console.log("Server ready"),
  );
})().catch((err) => {
  console.error("Startup failed:", err.name);
  process.exit(1);
});
