// System logs for System Admins: one timeline built from what the platform already records
// (account and moderator access history on each user, System settings changes) plus a
// SystemLog collection for events that had no record before (deletion requests and decisions,
// automatic reactivations and purges, announcements, backups and reports).
const mongoose = require("mongoose");

const SystemLog = mongoose.model("SystemLog", new mongoose.Schema({
  at: { type: Date, default: Date.now }, actor: String, category: String, action: String,
  target: String, targetLabel: String, reason: String, details: String,
}).index({ at: -1 }).index({ category: 1, at: -1 }));

const categories = {
  accounts: "Accounts", access: "Moderator access", settings: "System settings", content: "Announcements", security: "Data & security",
};
const actions = {
  suspend: "Account suspended", reactivate: "Account reactivated", delete: "Account deleted",
  "deletion-requested": "Deletion requested", "deletion-withdrawn": "Deletion request withdrawn", "deletion-rejected": "Deletion request rejected",
  "auto-reactivate": "Suspension ended automatically", purge: "Deleted accounts purged",
  grant: "Moderator access granted", update: "Moderator permissions updated", revoke: "Moderator access revoked",
  expire: "Moderator access expired", migrate: "Auditor migrated",
  settings: "Settings changed", announcement: "Announcement posted", backup: "Encrypted backup downloaded", report: "System report downloaded",
};
const tones = { suspend: "warn", delete: "danger", purge: "danger", "deletion-requested": "warn", revoke: "warn", reactivate: "ok", "auto-reactivate": "ok", grant: "ok" };
const pageSize = 30;

// Never let logging break the action it describes.
async function record(entry) {
  try { await SystemLog.create({ at: new Date(), ...entry }); } catch (err) { console.error("System log failed", err.name); }
}

const manilaDay = (value, end) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + (end ? "T23:59:59.999+08:00" : "T00:00:00+08:00"));
  return Number.isNaN(date.getTime()) ? null : date;
};

function filters(query = {}) {
  const pick = (value, list) => typeof value === "string" && list.includes(value) ? value : "";
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";
  const from = manilaDay(query.from), to = manilaDay(query.to, true);
  const page = typeof query.page === "string" && /^[1-9]\d{0,4}$/.test(query.page) ? Number(query.page) : 1;
  return { category: pick(query.category, Object.keys(categories)), action: pick(query.action, Object.keys(actions)), q,
    from: from ? query.from : "", to: to ? query.to : "", range: { from, to }, page };
}

// Every source, projected to { at, actor, actorEmail, category, action, target, targetLabel, reason, details }.
function pipeline(f, size, skip) {
  const match = {};
  if (f.category) match.category = f.category;
  if (f.action) match.action = f.action;
  if (f.range.from || f.range.to) match.at = { ...(f.range.from && { $gte: f.range.from }), ...(f.range.to && { $lte: f.range.to }) };
  if (f.q) {
    const pattern = new RegExp(f.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    match.$or = [{ targetLabel: pattern }, { target: pattern }, { reason: pattern }, { details: pattern }, { actorEmail: pattern }];
  }
  return [
    { $match: { "accessHistory.0": { $exists: true } } },
    { $project: { email: 1, role: 1, accessHistory: 1 } },
    { $unwind: "$accessHistory" },
    { $project: { _id: 0, at: "$accessHistory.at", actor: "$accessHistory.actor", action: "$accessHistory.action",
      category: { $cond: [{ $in: ["$accessHistory.action", ["suspend", "reactivate", "delete"]] }, "accounts", "access"] },
      target: { $toString: "$_id" }, targetLabel: { $cond: [{ $eq: ["$role", "deleted"] }, "Deleted account", "$email"] },
      reason: "$accessHistory.reason", details: { $concat: ["Account role · ", { $ifNull: ["$accessHistory.role", "—"] }] } } },
    { $unionWith: { coll: SystemLog.collection.name,
      pipeline: [{ $project: { _id: 0, at: 1, actor: 1, category: 1, action: 1, target: 1, targetLabel: 1, reason: 1, details: 1 } }] } },
    { $unionWith: { coll: mongoose.model("Settings").collection.name, pipeline: [{ $unwind: "$changes" },
      { $project: { _id: 0, at: "$changes.at", actorEmail: "$changes.actor", category: "settings", action: "settings",
        details: { $reduce: { input: { $ifNull: ["$changes.diff.key", []] }, initialValue: "",
          in: { $concat: ["$$value", { $cond: [{ $eq: ["$$value", ""] }, "", ", "] }, "$$this"] } } } } }] } },
    { $match: match },
    { $sort: { at: -1 } },
    { $facet: { rows: [{ $skip: skip }, { $limit: size + 1 }], total: [{ $count: "n" }] } },
  ];
}

async function query(input, { size = pageSize } = {}) {
  const f = typeof input?.range === "object" ? input : filters(input);
  const User = mongoose.model("User");
  const [result] = await User.aggregate(pipeline(f, size, (f.page - 1) * size));
  const rows = result.rows.slice(0, size);
  // Actors are account IDs (or "system" for scheduled jobs); settings changes already hold the actor's email.
  const ids = [...new Set(rows.map(row => row.actor).filter(id => /^[a-f\d]{24}$/.test(id || "")))];
  const people = ids.length ? await User.find({ _id: { $in: ids } }).select("email name role").lean() : [];
  const names = new Map(people.map(p => [String(p._id), p.role === "deleted" ? "Deleted account" : p.email]));
  for (const row of rows) row.actorLabel = row.actorEmail || (row.actor === "system" ? "VeriGig (scheduled)" : names.get(row.actor) || row.actor || "—");
  return { ...f, rows, more: result.rows.length > size, total: result.total[0]?.n || 0 };
}

// ---------- Page ----------

const when = value => value ? new Date(value).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" }) : "—";
const url = (f, changes = {}) => {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries({ category: f.category, action: f.action, q: f.q, from: f.from, to: f.to, page: 1, ...changes }))
    if (value && !(key === "page" && value === 1)) q.set(key, value);
  return "/dashboard/system-logs" + (q.size ? "?" + q : "");
};

function rowsTable(rows, esc) {
  return `<div class="table-wrap"><table class="system-log">
    <thead><tr><th>Date and time</th><th>Event</th><th>Account or item</th><th>By</th><th>Details</th></tr></thead>
    <tbody>${rows.map(row => `<tr>
      <td><time datetime="${new Date(row.at).toISOString()}">${when(row.at)}</time></td>
      <td><span class="log-badge ${tones[row.action] || ""}">${esc(actions[row.action] || row.action)}</span><p>${esc(categories[row.category] || "")}</p></td>
      <td>${row.targetLabel ? esc(row.targetLabel) : "—"}${row.target ? `<p><code>${esc(row.target)}</code></p>` : ""}</td>
      <td>${esc(row.actorLabel)}</td>
      <td>${row.reason ? `<strong>Reason</strong> · ${esc(row.reason)}` : ""}${row.details ? `<p>${esc(row.details)}</p>` : ""}</td>
    </tr>`).join("")}</tbody></table></div>`;
}

function render(logs, esc, icon) {
  const f = logs;
  const tabs = `<nav class="moderator-tabs log-categories" aria-label="System log categories">
    <a href="${url({ ...f, category: "", action: "" })}" ${f.category ? "" : 'aria-current="page"'}>${icon("list")}All events</a>
    ${Object.entries(categories).map(([key, label]) => `<a href="${url({ ...f, category: key, action: "" })}" ${f.category === key ? 'aria-current="page"' : ""}>${label}</a>`).join("")}
  </nav>`;
  const shown = Object.entries(actions).filter(([key]) => !f.category || categoryOf(key) === f.category);
  return `<section class="moderator-hub system-logs">${tabs}<div><article class="panel monitor auth-log">
    <h2>System logs</h2><p>Account, moderator access, settings and data events · Most recent first · Manila time · ${f.total} ${f.total === 1 ? "event" : "events"}</p>
    <form method="get" action="/dashboard/system-logs" class="search-users" role="search">
      ${f.category ? `<input type="hidden" name="category" value="${f.category}">` : ""}
      <label class="log-query">Search<input type="search" name="q" maxlength="100" value="${esc(f.q)}" placeholder="Email, account ID, reason or details"></label>
      <label>Event <select name="action"><option value="">All events</option>
        ${shown.map(([key, label]) => `<option value="${key}" ${key === f.action ? "selected" : ""}>${label}</option>`).join("")}</select></label>
      <label>From<input type="date" name="from" value="${f.from}"></label>
      <label>To<input type="date" name="to" value="${f.to}"></label>
      <button>Apply filters</button><a href="${url({ ...f, action: "", q: "", from: "", to: "" })}">Clear</a>
      <a href="${url(f).replace("/dashboard/system-logs", "/dashboard/system-logs/export")}">Export CSV</a>
    </form>
    ${f.rows.length ? rowsTable(f.rows, esc) : "<p>No matching events.</p>"}
    <div class="results">${f.page > 1 ? `<a href="${url(f, { page: f.page - 1 })}">Previous</a>` : ""} Page ${f.page} ${f.more ? `<a href="${url(f, { page: f.page + 1 })}">Next</a>` : ""}</div>
  </article></div></section>`;
}

// The Account activity tab on Account management: the latest account events.
function accountPanel(logs, esc) {
  return `<article class="panel monitor auth-log" id="account-activity"><h2>Account activity</h2>
    <p>Suspensions, reactivations, deletions and deletion requests · Most recent first · Manila time</p>
    ${logs.rows.length ? rowsTable(logs.rows, esc) : "<p>No account actions recorded yet.</p>"}
    <div class="results"><a href="/dashboard/system-logs?category=accounts">View all account events in System logs →</a></div>
  </article>`;
}

function categoryOf(action) {
  if (["suspend", "reactivate", "delete", "deletion-requested", "deletion-withdrawn", "deletion-rejected", "auto-reactivate", "purge"].includes(action)) return "accounts";
  if (["grant", "update", "revoke", "expire", "migrate"].includes(action)) return "access";
  if (action === "settings") return "settings";
  if (action === "announcement") return "content";
  return "security";
}

async function exportCsv(input) {
  const f = filters({ ...input, page: "1" });
  const out = await query(f, { size: 5000 });
  const cell = value => {
    const text = String(value ?? "");
    return '"' + (/^[=+\-@\t\r]/.test(text) ? "'" + text : text).replace(/"/g, '""') + '"';
  };
  return ["Date,Category,Event,Account or item,Account ID,By,Reason,Details", ...out.rows.map(row => [
    new Date(row.at).toISOString(), categories[row.category] || row.category, actions[row.action] || row.action,
    row.targetLabel, row.target, row.actorLabel, row.reason, row.details].map(cell).join(","))].join("\n");
}

module.exports = { SystemLog, record, query, filters, render, accountPanel, exportCsv, categoryOf, actions };
