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

async function authEvents(user, section, query) {
  const personal = section === "my-log";
  const filter = {};
  if (personal) filter.account = user._id;
  else if (user.role === "moderator" && user.permissions?.includes("authLogs")) filter.role = { $in: ["freelancer", "client", "user"] };
  else if (user.role !== "systemadmin") throw Error("Invalid log scope");
  const type = typeof query.type === "string" && Object.hasOwn(labels, query.type) ? query.type : "";
  if (type) filter.type = type;
  const page = typeof query.page === "string" && /^[1-9]\d{0,5}$/.test(query.page) ? Number(query.page) : 1;
  const size = 20;
  const pipeline = [{ $match: filter }, { $sort: { at: -1, _id: -1 } }];
  if (!personal) {
    pipeline.push({ $lookup: {
      from: "users", localField: "account", foreignField: "_id", as: "owner",
      pipeline: [{ $project: { email: 1, role: { $ifNull: ["$role", "freelancer"] } } }],
    } });
    if (user.role === "moderator") pipeline.push({ $match: { "owner.role": { $in: ["freelancer", "client"] } } });
  }
  const rows = await AuthEvent.aggregate([...pipeline, { $skip: (page - 1) * size }, { $limit: size + 1 }]);
  return { personal, type, page, rows: rows.slice(0, size), more: rows.length > size };
}

function renderAuthLog({ personal, type, page, rows, more }, esc, role) {
  const path = personal ? "/dashboard/my-log" : "/dashboard/auth-logs";
  const scope = personal ? "Your account" : role === "moderator" ? "Freelancers and clients only" : "All accounts";
  const link = (number, label) => `<a href="${path}?type=${type}&amp;page=${number}">${label}</a>`;
  return `<article class="panel monitor auth-log">
    <h2>${scope}</h2><p>Most recent first · Manila time</p>
    <form method="get" action="${path}" class="search-users">
      <label>Event <select name="type"><option value="">All events</option>
        ${Object.entries(labels).map(([key, label]) =>
          `<option value="${key}" ${key === type ? "selected" : ""}>${label}</option>`).join("")}
      </select></label><button>Filter</button>
    </form>
    ${rows.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Date and time</th>${personal ? "" : "<th>Account</th>"}<th>Event</th><th>Details</th></tr></thead>
      <tbody>${rows.map(row => `<tr data-event="${row.type}">
        <td><time datetime="${row.at.toISOString()}">${row.at.toLocaleString("en-PH", { timeZone: "Asia/Manila" })}</time></td>
        ${personal ? "" : `<td>${esc(row.submittedEmail || (row.owner[0]?.role === "deleted" ? "Deleted account" : row.owner[0]?.email) || "Unknown account")}<p>${esc(row.role || "No matching account")}</p></td>`}
        <td><strong>${labels[row.type]}</strong></td><td>${esc(row.detail)}${personal && row.submittedEmail ? `<p>${esc(row.submittedEmail)}</p>` : ""}</td></tr>`).join("")}
      </tbody></table></div>` : "<p>No matching events.</p>"}
    <div class="results">${page > 1 ? link(page - 1, "Previous") : ""} Page ${page} ${more ? link(page + 1, "Next") : ""}</div>
  </article>`;
}

module.exports = { AuthEvent, recordAuth, authEvents, renderAuthLog };
