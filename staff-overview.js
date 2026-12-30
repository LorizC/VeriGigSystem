const { accountStats, monitoringCity, greetingName } = require("./dashboard-pages");
const insights = require("./admin-insights");
const { breakdown, registrations } = require("./staff-charts");
const indigo = "#5850e8", mint = "#059669", amber = "#e99a26", rose = "#e56678", violet = "#a78bfa";
const { AccountReport, pending } = require("./account-reports");
const day = 86400000;
const offset = 8 * 3600000;
const iso = ms => new Date(ms).toISOString().slice(0, 10);

function period(query, now = Date.now()) {
  const today = Math.floor((now + offset) / day) * day;
  const parse = value => {
    if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d$/.test(value)) return NaN;
    const ms = Date.parse(value);
    return Number.isFinite(ms) && iso(ms) === value ? ms : NaN;
  };
  let days = ["1","7","30","90"].includes(query.days) ? Number(query.days) : 7;
  let end = today, invalid = false;
  const custom = query.from !== undefined || query.to !== undefined;
  if (custom) {
    const a = parse(query.from), b = parse(query.to);
    if (a <= b && b <= today && b - a < 366 * day) {
      days = (b - a) / day + 1;
      end = b;
    } else invalid = true;
  }
  const start = end - (days - 1) * day;
  const match = { $gte: new Date(start - offset), $lt: new Date(end + day - offset) };
  const previous = { $gte: new Date(start - days * day - offset), $lt: match.$gte };
  const interval = ["daily","weekly","monthly"].includes(query.interval) ? query.interval :
    days > 120 ? "monthly" : days > 31 ? "weekly" : "daily";
  return { days, end, match, previous, from: iso(start), to: iso(end), today: iso(today),
    invalid, custom: custom && !invalid, interval };
}

async function load(req, { User, Job, Credential, AuthEvent, Removal, Settings, sessionCollection, preview }) {
  const user = req.user, owner = user.role === "systemadmin";
  const has = key => !owner && user.permissions.includes(key);
  const range = period(req.query);
  const data = { range };
  const tasks = [];
  const add = (key, promise) => tasks.push(Promise.resolve(promise).then(value => { data[key] = value; }));
  const now = new Date();
  if (owner || has("monitor")) add("stats", accountStats(User, owner, range.days, range.end, monitoringCity(user)));
  if (owner || has("alerts")) {
    add("alerts", AuthEvent.aggregate([
      { $match: { type: "failed", account: { $ne: null }, at: { $gte: new Date(+now - 900000) },
        ...(!owner && { role: { $in: ["client","freelancer","user"] } }) } },
      { $group: { _id: "$account", n: { $sum: 1 } } }, { $match: { n: { $gte: 3 } } },
      { $lookup: { from: User.collection.name, localField: "_id", foreignField: "_id",
        pipeline: [{ $match: { role: owner ? { $ne: "deleted" } : { $in: ["client","freelancer"] } } },
          { $project: { _id: 1 } }], as: "user" } },
      { $match: { "user.0": { $exists: true } } }, { $count: "total" },
    ]));
  }
  if (owner) {
    add("users", User.aggregate([
      { $match: { role: { $ne: "deleted" } } },
      { $group: { _id: { $ifNull: ["$role", "freelancer"] }, total: { $sum: 1 },
        suspended: { $sum: { $cond: ["$suspended", 1, 0] } } } },
    ]));
    add("online", sessionCollection.distinct("loginAccount", { endAt: { $gt: now }, closing: { $ne: true },
      loginRole: { $in: ["client", "freelancer"] } }));
    add("requests", Removal.countDocuments({ at: { $gt: new Date(+now - 7 * day) } }));
    add("auth", AuthEvent.aggregate([
      { $match: { type: { $in: ["login", "failed"] }, at: { $gte: range.previous.$gte, $lt: range.match.$lt } } },
      { $group: { _id: { type: "$type", current: { $gte: ["$at", range.match.$gte] } }, n: { $sum: 1 } } },
    ]));
    add("settings", Settings.aggregate([
      { $match: { _id: "dashboard" } }, { $unwind: "$changes" }, { $match: { "changes.at": range.match } },
      { $sort: { "changes.at": -1 } }, { $limit: 5 }, { $project: { at: "$changes.at", _id: 0 } },
    ]));
    data.health = { uptime: Math.floor(process.uptime()), email: preview ? "Console mode" : "SMTP configured" };
  }
  if (has("metrics") || has("reports")) add("jobCount", Job.countDocuments({ parent: null, invited: null }));
  if (["credentials","documents","queue","verification"].some(has)) {
    add("credentials", Credential.aggregate([
      { $match: { owner: { $ne: user.id } } },
      { $group: { _id: { $cond: [{ $and: [{ $eq: ["$status", "Verified"] },
        { $ne: ["$expires", null] }, { $lte: ["$expires", now] }] }, "Expired", "$status"] }, count: { $sum: 1 } } },
    ]));
  }
  const other = { owner: { $ne: user.id }, worker: { $ne: user.id } };
  if (has("reportedUsers")) {
    add("accounts", AccountReport.distinct("account", pending(user.id)));
    add("issues", AccountReport.countDocuments({ ...pending(user.id), account: { $exists: false } }));
  }
  if (has("reportedProjects")) add("projects", Job.countDocuments({
    owner: other.owner, reports: { $elemMatch: { outcome: "Pending", reporter: { $ne: user.id } } },
  }));
  if (["disputes","evidence","resolutions","authorizeEscrow"].some(has)) {
    add("disputes", Job.aggregate([
      { $match: { ...other, state: "Disputed" } },
      { $group: { _id: { $cond: ["$dispute.recommendation", "Recommended",
        { $cond: ["$claimedBy", "Claimed", "Unclaimed"] }] }, count: { $sum: 1 } } },
    ]));
    add("overdue", Job.countDocuments({ ...other, state: "Disputed", resolutionDue: { $lt: now } }));
  }
  if (has("resolutionHistory")) add("resolved", Job.countDocuments({ ...other, state: "Resolved" }));
  if (has("escrowMonitor")) add("escrow", Job.aggregate([
    { $match: { "chain.0": { $exists: true } } },
    { $project: { last: { $arrayElemAt: ["$chain", -1] } } },
    { $group: { _id: null, locked: { $sum: "$last.locked" }, released: { $sum: "$last.released" },
      refunded: { $sum: "$last.refunded" } } },
  ]));
  if (has("matches")) add("feedback", insights.load("matches", User, Job, Credential, true));

  // Count one recorded decision per credential, report, or settled dispute.
  function performance(label, model, stages, actor, when) {
    const scope = { at: { $gte: range.previous.$gte, $lt: range.match.$lt },
      actor: owner ? { $ne: null } : user.id };
    tasks.push(model.aggregate([...stages, { $project: { actor, at: when } }, { $match: scope },
      { $facet: {
        counts: [{ $group: { _id: { actor: "$actor", current: { $gte: ["$at", range.match.$gte] } }, count: { $sum: 1 } } }],
        recent: [{ $match: { at: range.match } }, { $sort: { at: -1 } }, { $limit: 5 }],
      } },
    ]).then(([result]) => {
      data[label] = result.counts;
      data.recentDecisions[label] = result.recent;
    }));
  }
  data.recentDecisions = {};
  if (owner || has("documents")) performance("documents", Credential, [], "$reviewer", "$updatedAt");
  if (owner || has("reportedUsers")) performance("accountsReviewed", AccountReport, [{ $match: { account: { $exists: true } } }], "$reviewer", "$reviewedAt");
  if (owner || has("reportedProjects")) performance("reports", Job, [{ $unwind: "$reports" }],
    "$reports.reviewer", "$reports.reviewedAt");
  if (owner || has("authorizeEscrow")) performance("settlements", Job, [{ $match: { state: "Resolved" } }],
    "$dispute.authorizedBy", { $arrayElemAt: ["$chain.at", -1] });
  await Promise.all(tasks);
  return data;
}

const format = n => n.toLocaleString("en-PH", { maximumFractionDigits: 2 });
const sum = rows => rows.reduce((n, row) => n + row.count, 0);
function comparison(current, previous) {
  const diff = previous ? ((current - previous) / previous * 100).toFixed(1) : null;
  const change = diff === null ? "" : " · " + (diff > 0 ? "+" : "") + diff + "%";
  return `<small class="change">Previous period ${format(previous)}${change}</small>`;
}

function filters(r, stats) {
  return `<div class="overview-filter">
    <div class="period">${[1,7,30,90].map(n => `<a href="/dashboard?days=${n}" ${!r.custom && r.days === n ? 'aria-current="true"' : ""}>${n === 1 ? "Today" : n + " days"}</a>`).join("")}</div>
    <form method="get" action="/dashboard">
      <label>From<input type="date" name="from" required max="${r.today}" value="${r.from}"></label>
      <label>To<input type="date" name="to" required max="${r.today}" value="${r.to}"></label>
      ${stats ? `<label>Registrations<select name="interval">${["daily","weekly","monthly"].map(unit =>
        `<option value="${unit}" ${unit === r.interval ? "selected" : ""}>${unit[0].toUpperCase()+unit.slice(1)}</option>`).join("")}</select></label>` : ""}
      <button>Apply</button>
    </form></div>
    ${r.invalid ? '<p role="alert">Use a valid date range of up to 366 days ending today or earlier. Showing the last seven days.</p>' : ""}
    <p class="range-note">${r.from} – ${r.to} · Manila time · Dates apply to trends, decisions and recent activity. Totals and queues are current.</p>`;
}

function registrationChart(stats, range) {
  const buckets = new Map();
  stats.series.forEach(([label, count], i) => {
    const date = new Date(range.end - (range.days - i - 1) * day);
    if (range.interval === "weekly") {
      date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
      label = date.toLocaleDateString("en-PH", { month: "short", day: "numeric", timeZone: "UTC" });
    }
    if (range.interval === "monthly") {
      date.setUTCDate(1);
      label = date.toLocaleDateString("en-PH", { month: "short", year: "2-digit", timeZone: "UTC" });
    }
    const key = iso(+date);
    if (!buckets.has(key)) buckets.set(key, [label, 0]);
    buckets.get(key)[1] += count;
  });
  const series = [...buckets.values()];
  const total = series.reduce((n, [,v]) => n + v, 0);
  return registrations({ series, interval: range.interval, subtitle:
    `${format(total)} new ${total === 1 ? "account" : "accounts"} · ${range.interval === "weekly" ? "Weeks start Monday" : "Manila time"} ${comparison(total, stats.previous)}` });
}

function render(ctx, { bars, moderatorCoverage, icon, url, verbs, roles }) {
  const { user, pages, admins, history, stats, esc, overviewData: data } = ctx;
  const owner = user.role === "systemadmin";
  const has = key => !owner && user.permissions.includes(key);
  const work = pages.filter(([key]) => !["overview","account","my-log","preferences"].includes(key));
  if (!work.length && data?.jobCount === undefined) return `<div class="staff-heading"><h1>Welcome back, ${esc(greetingName(user))}</h1>
    <p>Manage your profile and personal settings from the account menu.</p></div>
    <article class="panel"><h2>No features enabled</h2><p>Contact your System Admin to request access.</p></article>`;
  const summary = [], charts = [], rail = [], queue = [], events = [];
  const card = (label, count, glyph, href, hint = "") => summary.push(
    `<a class="panel" href="${href}"><span>${icon(glyph)}</span>${label}<strong>${format(count)}</strong>${hint ? `<small>${hint}</small>` : ""}</a>`);
  const task = (count, label, href, urgent = false) => {
    if (count) queue.push({ urgent, html: `<a href="${href}" class="${urgent ? "urgent" : "pending"}"><strong>${format(count)}</strong>${label}${icon("arrow")}</a>` });
  };
  const panel = (heading, content) => `<article class="panel recent"><h2>${heading}</h2>${content}</article>`;
  const line = (label, value) => `<div class="row"><span>${label}</span><strong>${value}</strong></div>`;
  const status = rows => rows.map(row => [esc(row._id || "Unknown"), row.count]);
  if (owner) {
    const count = role => data.users.find(row => row._id === role)?.total || 0;
    const alerts = data.alerts[0]?.total || 0;
    card("Total users", count("client") + count("freelancer"), "people", "/dashboard/accounts", "Clients and freelancers");
    card("Active moderators", admins.length, "shield", "/dashboard/access", "Manage permissions");
    card("Active users", data.online.length, "clock", "#distribution", "Unexpired user sessions");
    card("Pending deletions", data.requests, "list", "/dashboard/accounts#deletions", "Review requests");
    card("Suspended users", data.users.filter(row => ["client","freelancer"].includes(row._id)).reduce((n,row) => n + row.suspended, 0), "lock", "/dashboard/accounts?status=suspended", "View suspended accounts");
    card("Security alerts", alerts, "bell", "/dashboard/auth-logs?type=failed", "3+ failures in 15 min");
    task(alerts, "Accounts with repeated sign-in failures", "/dashboard/auth-logs?type=failed", true);
    task(data.requests, "Review account deletion requests", "/dashboard/accounts#deletions");
    const totals = [
      ["All accounts", stats.total],
      ["New accounts", stats.series.reduce((total, [, n]) => total + n, 0)],
      ["Signed in", stats.active],
      ["Suspended", data.users.reduce((total, row) => total + row.suspended, 0)]
    ];
    charts.push(`<article class="panel" id="analytics"><h2>Platform analytics</h2>
      <p>All roles, including staff. New accounts and sign-ins use the selected dates.</p>
      <dl class="platform-totals">${totals.map(([label, n]) =>
        `<div><dt>${label}</dt><dd>${format(n)}</dd></div>`).join("")}</dl></article>`);
    charts.push(registrationChart(stats, data.range));
    charts.push(`<div id="distribution">${breakdown("Accounts by role", "Current accounts including suspensions", [
      ["Clients", count("client"), indigo], ["Freelancers", count("freelancer"), mint], ["Moderators", count("moderator"), violet],
      ["System Admins", count("systemadmin"), amber],
    ], true)}</div>`);
    const authCount = (type, current) => data.auth.find(r => r._id.type === type && r._id.current === current)?.n || 0;
    charts.push(breakdown("Authentication trends", "Sign-in attempts during the selected period", ["login","failed"].map(type => {
      const total = authCount(type, true);
      return [type === "login" ? "Successful sign-ins" : "Failed sign-ins", total,
        type === "login" ? mint : rose, comparison(total, authCount(type, false))];
    })));
    for (const item of data.settings) events.push([item.at, "System settings updated"]);
  } else if (stats) {
    card("Total users", stats.total, "people", "/dashboard/users");
    card("Clients", stats.clients, "profile", "/dashboard/users?role=client");
    card("Freelancers", stats.freelancers, "people", "/dashboard/users?role=freelancer");
    charts.push(registrationChart(stats, data.range));
  }
  if (data.jobCount !== undefined) summary.push(`<article class="panel"><span>${icon("Projects")}</span>Published jobs<strong>${format(data.jobCount)}</strong></article>`);
  if (data.credentials) {
    const pending = data.credentials.find(row => row._id === "Pending")?.count || 0;
    const target = has("credentials") || has("documents") ? "/dashboard/cases#credential-review" :
      has("queue") ? "/dashboard/queue" : "/dashboard/verification";
    card("Pending credentials", pending, "shield", target);
    task(pending, has("documents") ? "Verify pending documents" : "View pending credentials", target);
    charts.push(breakdown("Verification status", "Current submissions excluding your own", ["Pending","Verified","Rejected","Expired"]
      .map((label, i) => [label, data.credentials.find(row => row._id === label)?.count || 0, [amber,mint,rose,violet][i]]), true));
  }
  if (data.disputes || data.resolved !== undefined) {
    const rows = status(data.disputes || []);
    if (data.disputes) {
      const open = sum(data.disputes);
      card("Open disputes", open, "wallet", "/dashboard/disputes");
      task(open, data.overdue ? `Open disputes · ${data.overdue} overdue` : "Open disputes", "/dashboard/disputes", !!data.overdue);
    }
    if (data.resolved !== undefined) rows.push(["Resolved", data.resolved]);
    charts.push(bars("Dispute resolution", rows.length ? "Cases within your access" : "No open disputes.", rows));
  }
  if (data.accounts) {
    card("Reported accounts", data.accounts.length, "people", "/dashboard/cases");
    task(data.accounts.length, "Accounts with pending reports", "/dashboard/cases");
    task(data.issues, "Pending platform issues", "/dashboard/cases");
  }
  if (data.projects !== undefined) {
    const path = "/dashboard/project-reports?status=pending";
    card("Reported projects", data.projects, "Projects", path);
    task(data.projects, "Projects with pending reports", path);
  }
  if (data.escrow) {
    const amounts = data.escrow[0] || {};
    charts.push(breakdown("Escrow monitoring", "Test credits · Latest balance per contract",
      ["locked","released","refunded"].map((key, i) => [key[0].toUpperCase()+key.slice(1), (amounts[key] || 0) / 100, [indigo,mint,amber][i]])));
  }
  if (data.feedback) {
    // Freelancers' and clients' AI match ratings together.
    const { yes: fy = 0, no: fn = 0, cyes = 0, cno = 0, saved = 0 } = data.feedback.rows[0] || {};
    const yes = fy + cyes, no = fn + cno;
    rail.push(panel("Recommendation feedback", `<div class="match-rate">${yes + no ? Math.round(yes * 100 / (yes + no)) + "%" : "—"}</div>
      <p>${yes + no ? "Rated a good match" : "No match ratings yet."}</p>` +
      line("Good match", format(yes)) + line("Poor match", format(no)) + line("Saved gigs", format(saved))));
  }
  if (has("alerts")) {
    const alerts = data.alerts[0]?.total || 0;
    if (summary.length < 8) card("Security alerts", alerts, "bell", "/dashboard/alerts", "3+ failures in 15 min");
    task(alerts, "Accounts with repeated sign-in failures", "/dashboard/alerts", true);
  }
  const decisions = { documents: "Credentials reviewed", reports: "Project reports reviewed", accountsReviewed: "Account reports closed", settlements: "Settlements authorized" };
  const activityLabels = { documents: "Credential reviewed", reports: "Project report reviewed", accountsReviewed: "Account report closed", settlements: "Settlement authorized" };
  const performance = [];
  for (const [key, label] of Object.entries(decisions)) {
    if (!data[key]) continue;
    const rows = data[key].filter(row => row._id.current);
    const current = sum(rows);
    const previous = sum(data[key].filter(row => !row._id.current));
    const delta = current - previous;
    performance.push(`<tr><th scope="row">${label}</th><td>${format(current)}</td><td>${format(previous)}</td>
      <td><span class="delta ${delta > 0 ? "up" : delta < 0 ? "down" : ""}">${delta > 0 ? "+" : ""}${format(delta)}</span></td></tr>`);
    for (const row of data.recentDecisions[key]) events.push([row.at, activityLabels[key]]);
  }
  if (performance.length) {
    const leaders = owner ? admins.map(admin => {
      const counts = Object.keys(decisions).map(key => data[key].find(row => row._id.current && row._id.actor === String(admin._id))?.count || 0);
      return { name: admin.name, total: counts.reduce((a,b) => a + b, 0) };
    }).filter(a => a.total).sort((a,b) => b.total - a.total).slice(0,5) : [];
    charts.push(panel(owner ? "Moderator performance" : "My performance",
      `<table class="decision-totals"><thead><tr><th>Activity</th><th>Current</th><th>Previous</th><th>Change</th></tr></thead>
        <tbody>${performance.join("")}</tbody></table>` +
      (leaders.length ? "<h3>Most decisions by active moderators</h3>" + leaders.map(a => line(esc(a.name), a.total)).join("") : "")));
  }
  if (owner) {
    rail.push(panel("System health", line("Database", "Connected") + line("Server uptime", format(Math.floor(data.health.uptime / 60)) + " min") +
      line("Email delivery", data.health.email) + line("Maintenance", ctx.config.maintenance ? "On" : "Off")));
    rail.push(moderatorCoverage(admins));
  }
  if (owner || has("activity")) {
    for (const { accessHistory: e } of history) events.push([e.at, (verbs[e.action] || "Updated") + " " + (roles[e.role] || "account")]);
  }
  if (owner || data.alerts || data.disputes || data.credentials || data.accounts || data.projects !== undefined) {
    rail.unshift(panel("Priority queue", `<div class="priority-list">${queue.sort((a,b) => b.urgent - a.urgent).map(item => item.html).join("") ||
      '<p class="clear-queue">No pending tasks.</p>'}</div>`));
  }
  if (owner || has("activity") || performance.length) {
    const items = events.sort((a,b) => b[0] - a[0]).slice(0,5).map(([at,label]) =>
      line(label, at.toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" })));
    rail.push(panel("Recent activity", (items.join("") || "<p>No recorded activity for this period.</p>") +
      (owner || has("activity") ? `<a href="${owner ? "/dashboard/access#activity" : has("authLogs") ? "/dashboard/auth-logs#activity" : "/dashboard/activity"}">View activity log →</a>` : "")));
  }
  const timeBased = stats || has("activity") || performance.length;
  const shortcuts = work.map(([key,[label,glyph]]) => `<a href="${url(key)}">${icon(glyph)}${label}${icon("arrow")}</a>`).join("");
  return `<section class="moderator-overview staff-overview" ${data.jobCount !== undefined ? 'id="analytics"' : ""}>
    <div class="intro"><div><div class="vg-rowline"><h1>Welcome back, ${esc(greetingName(user))}</h1>
      <span class="vg-credit">${owner ? "System Admin" : "Moderator"}</span></div>
      <p>${owner ? "Monitor platform activity, manage accounts and review security alerts." : "Track your assignments and review recent activity."}</p></div>
      <button id="print-report" type="button">Print or save as PDF</button></div>
    ${timeBased ? filters(data.range, stats) : ""}
    ${summary.length ? `<div class="kpis">${summary.join("")}</div>` : ""}
    <div class="analytics" role="region" aria-label="Analytics">
      ${charts.length ? `<div class="staff-charts">${charts.join("")}</div>` : ""}
      ${rail.length ? `<div class="staff-rail">${rail.join("")}</div>` : ""}
    </div>
    ${shortcuts ? `<h2>Quick access</h2><div class="shortcuts">${shortcuts}</div>` : ""}
  </section>`;
}

module.exports = { period, load, render };
