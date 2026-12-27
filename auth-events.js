const mongoose = require("mongoose");

const labels = Object.freeze({
  login: "Login",
  failed: "Failed login",
  logout: "Logout",
  signup: "Signup",
  password: "Password changed",
});
const schema = new mongoose.Schema({
  account: mongoose.Schema.Types.ObjectId,
  role: { type: String, enum: ["freelancer", "client", "moderator", "systemadmin"] },
  type: { type: String, enum: Object.keys(labels), required: true },
  detail: String,
  submittedEmail: { type: String, maxlength: 254 },
  at: { type: Date, default: Date.now },
}, { versionKey: false });
schema.index({ account: 1, at: -1, _id: -1 });
schema.index({ at: -1, _id: -1 });
const AuthEvent = mongoose.model("AuthEvent", schema);

async function recordAuth(user, type, detail, submittedEmail) {
  // Only store the validated email field on failed logins, never the request body.
  try {
    await AuthEvent.create({ account: user?._id, role: user?.role, type, detail,
      submittedEmail: type === "failed" ? submittedEmail : undefined });
  } catch (error) {
    // A logging failure must not undo a completed authentication action.
    console.error("Authentication event write failed", type, error.name);
  }
}

const pageSize = 10;
const categories = {
  moderators: ["Moderators", "shield"],
  users: ["Users", "people"],
};
const userRoles = ["freelancer", "client", "user"];
function manilaDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const midnight = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(+midnight) || midnight.toISOString().slice(0, 10) !== value) return null;
  return new Date(value + "T00:00:00+08:00");
}

function logUrl(events, page, history) {
  const path = events.personal ? "/dashboard/my-log" : "/dashboard/auth-logs";
  const params = new URLSearchParams();
  for (const key of ["category", "q", "type", "from", "to"]) if (events[key]) params.set(key, events[key]);
  params.set("page", page);
  if (history) params.set("history", history);
  return path + "?" + params.toString().replaceAll("&", "&amp;");
}

async function authEvents(user, section, query) {
  const personal = section === "my-log";
  const filter = {};
  let category;
  if (personal) filter.account = user._id;
  else if (user.role === "moderator" && user.permissions?.includes("authLogs")) filter.role = { $in: userRoles };
  else if (user.role === "systemadmin") {
    category = typeof query.category === "string" && Object.hasOwn(categories, query.category) ? query.category : "moderators";
    // Keep historical events in the role the person held at the time.
    if (category === "moderators") filter.role = "moderator";
    if (category === "users") filter.role = { $in: userRoles };
  } else throw Error("Invalid log scope");
  const type = typeof query.type === "string" && Object.hasOwn(labels, query.type) ? query.type : "";
  if (type) filter.type = type;
  const page = typeof query.page === "string" && /^[1-9]\d{0,5}$/.test(query.page) ? Number(query.page) : 1;
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 254) : "";
  const start = manilaDay(query.from), end = manilaDay(query.to);
  const events = { personal, category, type, page, q, from: start ? query.from : "", to: end ? query.to : "" };
  if ((query.from && !start) || (query.to && !end) || (start && end && start > end))
    return { ...events, rows: [], error: "Choose valid dates with the start date on or before the end date." };
  if (start || end) {
    filter.at = {};
    if (start) filter.at.$gte = start;
    if (end) filter.at.$lt = new Date(+end + 86400000);
  }
  const pipeline = [{ $match: filter }, { $sort: { at: -1, _id: -1 } }];
  if (!personal) {
    pipeline.push({ $lookup: {
      from: "users", localField: "account", foreignField: "_id", as: "owner",
      pipeline: [{ $project: { email: 1, role: { $ifNull: ["$role", "freelancer"] } } }],
    } });
    if (user.role === "moderator") pipeline.push({ $match: { "owner.role": { $in: ["freelancer", "client"] } } });
    pipeline.push({ $set: { displayEmail: { $ifNull: ["$submittedEmail", {
      $cond: [{ $eq: [{ $first: "$owner.role" }, "deleted"] }, "Deleted account",
        { $ifNull: [{ $first: "$owner.email" }, "Unknown account"] }]
    }] } } });
  }
  if (q) {
    const pattern = new RegExp(q.replace(/[^a-zA-Z0-9 ]/g, char => "\\" + char), "i");
    const types = Object.keys(labels).filter(key => pattern.test(labels[key]));
    const fields = personal ? ["detail", "submittedEmail"] : ["detail", "displayEmail", "role"];
    pipeline.push({ $match: { $or: [{ type: { $in: types } }, ...fields.map(key => ({ [key]: pattern }))] } });
  }
  const rows = await AuthEvent.aggregate([...pipeline, { $skip: (page - 1) * pageSize }, { $limit: pageSize + 1 }]);
  return { ...events, rows: rows.slice(0, pageSize), more: rows.length > pageSize };
}

// Your own activity as a list grouped by day (Manila), which reads well on phones too.
function activityList(rows, esc) {
  const zone = "Asia/Manila";
  const dayKey = d => d.toLocaleDateString("en-CA", { timeZone: zone });
  const today = dayKey(new Date()), yesterday = dayKey(new Date(Date.now() - 86400000));
  const groups = [];
  for (const row of rows) {
    const key = dayKey(row.at);
    if (groups.at(-1)?.key !== key) groups.push({ key, rows: [] });
    groups.at(-1).rows.push(row);
  }
  const title = (key, at) => key === today ? "Today" : key === yesterday ? "Yesterday"
    : at.toLocaleDateString("en-PH", { timeZone: zone, weekday: "short", month: "short", day: "numeric", year: "numeric" });
  return `<div class="activity-list">${groups.map(group => `<section aria-label="${esc(title(group.key, group.rows[0].at))}">
    <h3>${esc(title(group.key, group.rows[0].at))}</h3>
    <ol>${group.rows.map(row => `<li data-event="${row.type}">
      <span class="activity-dot" aria-hidden="true"></span>
      <div><strong>${labels[row.type]}</strong>${row.detail ? `<p>${esc(row.detail)}</p>` : ""}${row.submittedEmail ? `<p>${esc(row.submittedEmail)}</p>` : ""}</div>
      <time datetime="${row.at.toISOString()}">${row.at.toLocaleTimeString("en-PH", { timeZone: zone, hour: "numeric", minute: "2-digit" })}</time>
    </li>`).join("")}</ol></section>`).join("")}</div>`;
}

function renderAuthLog(events, esc, role, icon) {
  const { personal, category, type, page, rows, more, q, from, to, error } = events;
  const path = personal ? "/dashboard/my-log" : "/dashboard/auth-logs";
  const scope = personal ? "Your account" : role === "moderator" || category === "users" ? "Freelancers and clients only" : "Moderators";
  const tabs = category ? `<nav class="moderator-tabs log-categories" aria-label="Authentication log categories">
    ${Object.entries(categories).map(([key, [label, glyph]]) =>
      `<a href="${logUrl({ ...events, category: key }, 1)}" ${category === key ? 'aria-current="page"' : ""}>${icon(glyph)}${label}</a>`).join("")}
  </nav>` : "";
  const link = (number, label) => `<a href="${logUrl(events, number)}">${label}</a>`;
  const panel = `<article class="panel monitor auth-log">
    <h2>${scope}</h2><p>Most recent first · Manila time · ${pageSize} records per page</p>
    <form method="get" action="${path}" class="search-users" role="search">
      ${category ? `<input type="hidden" name="category" value="${category}">` : ""}
      <label class="log-query">Search<input type="search" name="q" maxlength="254" value="${esc(q)}"
        placeholder="${personal ? "Event or details" : "Email, role, event or details"}"></label>
      <label>Event <select name="type"><option value="">All events</option>
        ${Object.entries(labels).map(([key, label]) =>
          `<option value="${key}" ${key === type ? "selected" : ""}>${label}</option>`).join("")}
      </select></label>
      <label>From<input type="date" name="from" value="${from}"></label>
      <label>To<input type="date" name="to" value="${to}"></label>
      <div class="log-buttons"><button>Apply filters</button><a href="${path}${category ? "?category=" + category : ""}">Clear</a></div>
    </form>
    ${error ? `<p role="alert">${error}</p>` : rows.length && personal ? activityList(rows, esc) : rows.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Date and time</th>${personal ? "" : "<th>Account</th>"}<th>Event</th><th>Details</th></tr></thead>
      <tbody>${rows.map(row => `<tr data-event="${row.type}">
        <td><time datetime="${row.at.toISOString()}">${row.at.toLocaleString("en-PH", { timeZone: "Asia/Manila" })}</time></td>
        ${personal ? "" : `<td>${esc(row.displayEmail)}<p>${esc(row.role || "No matching account")}</p></td>`}
        <td><strong>${labels[row.type]}</strong></td><td>${esc(row.detail)}${personal && row.submittedEmail ? `<p>${esc(row.submittedEmail)}</p>` : ""}</td></tr>`).join("")}
      </tbody></table></div>` : "<p>No matching events.</p>"}
    <div class="results log-pages">${page > 1 ? link(page - 1, "← Previous") : "<span></span>"}<span>Page ${page}</span>${more ? link(page + 1, "Next →") : "<span></span>"}</div>
  </article>`;
  return tabs ? `<section class="moderator-hub">${tabs}<div>${panel}</div></section>` : panel;
}

module.exports = { AuthEvent, recordAuth, authEvents, renderAuthLog, logUrl };
