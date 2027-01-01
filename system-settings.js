const { emailPattern, passwordCharacters } = require("./input-rules");
const features = require("./features").moderator;
const number = (label, value, min, max) => ({ label, value, min, max });
const toggle = (label, value = false) => ({ label, value });
const choice = (label, options) => ({ label, options, value: options[0] });
const text = (label, value = "", max = 250) => ({ label, value, max });
const tabs = {
  general: ["General", "Branding and public information", {
    logo: text("Logo and favicon", "VeriGig"),
    language: choice("Language and regional formatting", ["en-PH", "en-US", "en-GB"]),
    zone: choice("Time zone for notices and settings history", ["Asia/Manila", "UTC", "Asia/Singapore", "America/New_York", "Europe/London"]),
    support: text("Support email", "", 254),
    announcement: text("Platform announcement"),
    maintenance: toggle("Maintenance mode · restrict the dashboard to System Admins and pause signups"),
  }],
  accounts: ["Accounts", "Registration and account lifecycle", {
    registration: toggle("Allow new accounts", true),
    freelancers: toggle("Allow freelancer signup", true),
    clients: toggle("Allow client signup", true),
    freelancerDescription: text("Freelancer signup description", "Find projects, send proposals, and submit work for client approval.", 150),
    clientDescription: text("Client signup description", "Post jobs, hire freelancers, and review completed milestones.", 150),
    verifyEmail: toggle("Verify email before creating an account", true),
    requireCredential: toggle("Require a verified credential before applying for a job"),
    suspensionDays: number("New suspensions in days · 0 for manual reactivation", 0, 0, 365),
    deletedDays: number("Keep anonymized deletion records for days · 0 keeps them indefinitely", 0, 0, 3650),
  }],
  security: ["Security", "Password and sign-in protection", {
    passwordMin: number("Minimum new password length", 8, 8, 50),
    idleMinutes: number("Session inactivity limit in minutes", 5, 1, 60),
    loginAttempts: number("Consecutive wrong passwords per email and submission limit per signup, recovery or code step", 5, 1, 20),
    lockMinutes: number("Attempt window and cooldown in minutes", 10, 1, 120),
    otpMinutes: number("Email code lifetime in minutes", 5, 1, 15),
    loginOtp: toggle("Require an email code for every login · always required for staff and unverified accounts", true),
    singleSession: toggle("End previous sessions on the next sign-in"),
  }],
  access: ["Access & permissions", "Moderator assignments", {
    delegation: toggle("Allow authorized moderators to assign other moderators", true),
    grantDays: number("Default access duration in days · 0 for permanent", 0, 0, 365),
    maxModerators: number("Maximum moderators · 0 for unlimited", 0, 0, 10000),
    reviewDeletion: toggle("Require System Admin approval for account deletion"),
  }],
  projects: ["Projects & skills", "Job posting rules", {
    categories: text("Project categories, separated by commas", "Design & Creative, Writing & Copy, Video & Media, Marketing, Virtual Assistance, Tech & Web", 500),
    skills: text("Allowed skills, separated by commas · blank allows any", "", 1000),
    minBudget: number("Minimum project budget", 1, 1, 99999999),
    maxBudget: number("Maximum project budget", 99999999, 1, 99999999),
    maxJobs: number("Open postings per client · 0 for unlimited", 0, 0, 1000),
    maxProposals: number("Proposals per job", 100, 1, 500),
    listingDays: number("New listing lifetime in days · 0 for no expiry", 0, 0, 365),
    milestones: number("Maximum milestones per new project", 5, 1, 10),
  }],
  escrow: ["Escrow & payments", "Local test credits only", {
    currency: choice("Budget currency for new jobs · no exchange rate conversion", ["PHP", "USD", "EUR", "GBP"]),
    fee: number("Service fee (%) on freelancer awards for new postings · test credits only", 0, 0, 30),
    minimumDeposit: number("Minimum deposit for new jobs in test credits", 1, 1, 99999999),
    reviewDays: number("Milestone review target in days", 7, 1, 90),
    disputeDays: number("Dispute filing target after submission in days", 7, 1, 90),
    dualApproval: toggle("Require different moderators to recommend and authorize settlements"),
    pauseEscrow: toggle("Pause deposits, submissions and payouts · disputes and evidence stay available"),
  }],
  recommendations: ["Recommendations", "Skill-based job ranking", {
    recommendations: toggle("Show personalized job matches", true),
    minScore: number("Minimum match score (%)", 0, 0, 100),
    matchCount: number("Recommendations per freelancer", 5, 1, 20),
    skillWeight: number("Skill match weight", 70, 0, 100),
    semanticWeight: number("Meaning match share of the AI Match (%) · compares project and offering descriptions · 0 turns it off", 30, 0, 100),
    credentialWeight: number("Verified credential share of the AI Match (%) · required skills shown on verified credentials", 15, 0, 100),
    experienceWeight: number("Completed project weight", 20, 0, 100),
    ratingWeight: number("Client rating weight", 10, 0, 100),
    refreshHours: number("Refresh recommendations after hours · 0 refreshes on every visit", 0, 0, 168),
    skillLearning: toggle("Learn from saved projects, offerings and hires · Test, not final", true),
  }],
  verification: ["Verification & disputes", "Credentials and case handling", {
    formats: choice("Allowed document formats", ["PDF, PNG, JPEG", "PDF", "PNG, JPEG"]),
    uploadMB: number("Maximum file size in MB", 10, 1, 10),
    credentialDays: number("Credential validity in days · 0 for no expiry", 365, 0, 3650),
    resolutionDays: number("Dispute resolution target in days", 7, 1, 90),
    evidenceRequired: toggle("Require party evidence before a recommendation"),
    claimCases: toggle("Require a moderator to claim a dispute before recommending a settlement"),
  }],
  notifications: ["Notifications", "Delivery and event preferences", {
    inApp: toggle("In-app notifications", true),
    emailUpdates: toggle("Email updates through the configured mail service"),
    securityAlerts: toggle("Account lockout alerts", true),
    jobAlerts: toggle("Job matches and new proposals", true),
    milestoneAlerts: toggle("Milestone submissions, revisions and overdue reminders", true),
    paymentAlerts: toggle("Escrow deposits, disputes and settlements", true),
  }],
  data: ["Data management", "Storage and retention", {
    logDays: number("Authentication log retention in days · 0 keeps all events", 0, 0, 3650),
  }],
};
const fields = Object.assign({}, ...Object.values(tabs).map(t => t[2]));
const defaults = Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.value]));
const list = value => value.split(",").map(entry => entry.trim()).filter(Boolean);
const day = 86400000;

const presets = ["VeriGig", "Orbit", "Check", "Briefcase"];
// The old built-in marks (Orbit, Check, Briefcase) can no longer be picked; a site that still has
// one saved shows the blue V. An uploaded logo is used as it is.
function logoUrl(value) {
  return presets.includes(value) || !value ? "/assets/VeriGig.svg" : value;
}

function validLogo(value) {
  if (presets.includes(value)) return true;
  if (typeof value !== "string" || value.length > 96000 || !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) return false;
  const png = Buffer.from(value.slice(22), "base64");
  return png.length > 45 && png.subarray(0, 16).toString("hex") === "89504e470d0a1a0a0000000d49484452" &&
    png.readUInt32BE(16) === 128 && png.readUInt32BE(20) === 128 &&
    png.subarray(-12).toString("hex") === "0000000049454e44ae426082";
}

function parse(tab, body, previous) {
  if (!Object.hasOwn(tabs, tab)) return;
  const next = { ...previous };
  for (const [key, f] of Object.entries(tabs[tab][2])) {
    const raw = body[key];
    if (body.intent === "reset") next[key] = f.value;
    else if (key === "logo") {
      if (raw === "" || raw === undefined) continue;
      if (!validLogo(raw)) return;
      next.logo = raw;
    }
    else if (typeof f.value === "boolean") {
      if (raw !== undefined && raw !== "on") return;
      next[key] = raw === "on";
    } else if (typeof raw !== "string") return;
    else if (typeof f.value === "number") {
      if (!/^\d{1,8}$/.test(raw) || +raw < f.min || +raw > f.max) return;
      next[key] = +raw;
    } else {
      if (f.options ? !f.options.includes(raw) : raw.length > f.max) return;
      next[key] = raw.trim();
    }
  }
  if (next.support && !emailPattern.test(next.support)) return;
  if (!next.freelancerDescription || !next.clientDescription) return;
  if (Math.max(next.minimumDeposit, next.minBudget) > next.maxBudget ||
      !list(next.categories).length ||
      !next.skillWeight && !next.ratingWeight && !next.experienceWeight ||
      next.semanticWeight + next.credentialWeight > 100) return;
  return next;
}

async function save(Settings, req, changes) {
  const old = req.settings || {};
  const before = { workspace: old.workspace || "Orbit", allowedGrants: old.allowedGrants || Object.keys(features), ...req.config };
  const diff = Object.entries({ ...changes, ...changes.options }).filter(([k, v]) =>
    k !== "options" && JSON.stringify(before[k]) !== JSON.stringify(v)).map(([key, value]) =>
    ({ key, before: auditValue(key, before[key]), after: auditValue(key, value) }));
  if (!diff.length) return true;
  const revision = old.revision || 0;
  try {
    const result = await Settings.updateOne({ _id: "dashboard", revision: revision || { $in: [null, 0] } }, {
      $set: changes, $inc: { revision: 1 },
      ...(!changes.workspace && { $setOnInsert: { workspace: "Orbit" } }),
      $push: { changes: { $each: [{ actor: req.user.email, at: new Date(), diff }], $slice: -500 } },
    }, { upsert: !req.settings, runValidators: true });
    return !!(result.modifiedCount || result.upsertedCount);
  } catch (e) {
    if (e.code === 11000) return false;
    throw e;
  }
}

function auditValue(key, value) {
  return key === "logo" && !presets.includes(value) ? "Uploaded logo" : value;
}

function render(ctx, workspacePanel, grantPanel) {
  const { config, csrf, esc, settingsView } = ctx;
  const { tab, revision, changes, extra } = settingsView;
  const url = key => "/dashboard/settings?tab=" + key;
  const menu = Object.entries(tabs).map(([key, [title]]) =>
    `<a href="${url(key)}" ${key === tab ? 'aria-current="page"' : ""}>${title}</a>`).join("");
  const [, title, specs] = tabs[tab];
  const inputs = Object.entries(specs).map(([key, f]) => {
    const value = config[key];
    if (key === "logo") return `<div class="logo-upload">
      <img id="logo-preview" width="72" height="72" src="${esc(logoUrl(value))}" alt="Logo preview">
      <div><label>${f.label}<input id="logo-file" type="file" accept="image/png,image/jpeg,image/webp" aria-describedby="logo-status"></label>
      <small id="logo-status" role="status">PNG, JPEG or WebP up to 5 MB. Square images work best.</small></div>
      <input type="hidden" name="logo" value="">
      <button class="secondary" id="logo-reset" type="button">Use default logo</button>
      <script defer src="/assets/logo-upload.js"></script>
    </div>`;
    if (typeof value === "boolean") return `<label class="switch-line"><input type="checkbox" name="${key}" ${value ? "checked" : ""}>${f.label}</label>`;
    const control = f.options ? `<select name="${key}">${f.options.map(o => `<option ${value === o ? "selected" : ""}>${o}</option>`).join("")}</select>`
      : `<input name="${key}" value="${esc(value)}" ${typeof value === "number" ? `type="number" min="${f.min}" max="${f.max}" required` :
        `type="${key === "support" ? "email" : "text"}" maxlength="${f.max}"`}>`;
    return `<label>${f.label}${control}</label>`;
  }).join("");
  const auth = `<input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="revision" value="${revision}">
    <label>Current password<input type="password" name="currentPassword" pattern="${passwordCharacters.source}" maxlength="50" autocomplete="current-password" required></label>`;
  const format = v => esc(Array.isArray(v) ? v.join(", ") : typeof v === "boolean" ? (v ? "On" : "Off") : v || (v === 0 ? "0" : "Empty"));
  const audit = tab !== "data" ? "" : `<article class="panel"><h2>Settings change history</h2>
    <p>Latest 500 saves · ${esc(config.zone)}</p>
    ${changes.slice().reverse().map(event => `<details><summary>${esc(event.actor)} · ${event.at.toLocaleString(config.language, { timeZone: config.zone })}</summary>
      ${event.diff.map(d => `<p><strong>${esc(fields[d.key]?.label || d.key)}</strong><br>${format(d.before)} → ${format(d.after)}</p>`).join("")}</details>`).join("") || "<p>No changes yet.</p>"}</article>`;
  return `<nav aria-label="System settings" class="moderator-tabs log-categories settings-tabs">${menu}</nav>
    <div class="config-stack">${tab === "general" ? workspacePanel : ""}
    <article class="panel"><h2>${title}</h2>
    <form class="grant" action="/dashboard/settings/options" method="post">
      <input type="hidden" name="tab" value="${tab}">${inputs}${auth}
      <div class="config-actions"><button name="intent" value="save">Save changes</button>
      <button class="secondary" name="intent" value="reset" formnovalidate>Restore defaults</button>
      <a href="${url(tab)}">Cancel</a></div>
    </form></article>${tab === "access" ? grantPanel : ""}${extra || ""}${audit}</div>`;
}

module.exports = { tabs, defaults, parse, save, render, list, day, logoUrl };
