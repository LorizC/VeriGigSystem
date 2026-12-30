const pages = {
  overview: ["Overview", "Dashboard"],
  announcements: ["Announcements", "bell", "postNotices"],
  matches: ["Performance", "search", "matches"],
  escrow: ["Projects & escrow", "wallet", "escrowMonitor"],
  "credential-review": ["Review credentials", "shield", "credentials"],
  access: ["Moderators", "people", "assignAdmins"],
  accounts: ["Account management", "profile"],
  "project-reports": ["Project reports", "shield", "reportedProjects"],
  disputes: ["Escrow disputes", "wallet"],
  users: ["User monitoring", "people", "monitor"],
  metrics: ["Metrics", "Reports", "metrics"],
  "ai-matching": ["Performance", "Reports", "matches"],
  queue: ["Review queue", "list", "queue"],
  cases: ["Reviews", "list"],
  alerts: ["Sign-in alerts", "shield", "alerts"],
  verification: ["Verification", "shield", "verification"],
  reports: ["Reports", "Projects", "reports"],
  guidance: ["Review guidance", "book", "guidance"],
  activity: ["Access activity", "clock", "activity"],
  settings: ["System settings", "settings"],
  "auth-logs": ["Authentication logs", "shield", "authLogs"],
  "system-logs": ["System logs", "list"],
  "my-log": ["My activity", "clock"],
  account: ["Account Profile", "profile"],
  preferences: ["Settings", "settings"],
};

function greetingName(user) {
  return user.username?.trim() || user.firstName?.trim() || user.name.trim().split(/\s+/)[0];
}

function userWorkspace() {
  if (require("node:fs").existsSync(__dirname + "/proposals/VeriGig.js"))
    return require("./proposals/VeriGig").freelancer;
}

function navigation(user) {
  const contracts = ["Work & milestones", "Projects"];
  const bookings = ["Bookings", "clock"];
  // The client workspace ships with the freelancer workspace and shares its design.
  if (user.role === "client" && userWorkspace()) return Object.entries({
    overview: pages.overview, "job-posting": ["Job Posting", "plus"], postings: ["My Projects", "list"], applicants: ["Proposals", "people"], talent: ["Find Talent", "search"],
    contracts: ["Escrow", "wallet"], bookings, spending: ["Spending", "Reports"],
    inbox: ["Messages", "chat"], "my-log": pages["my-log"], account: pages.account, preferences: pages.preferences,
    preview: ["Public Preview", "profile"], "edit-profile": ["Edit Client Profile", "profile"], wallet: ["Funding Wallet", "wallet"],
  });
  if (user.role === "client") return Object.entries({
    overview: pages.overview, postings: ["My job postings", "list"], applicants: ["Applicants", "people"],
    contracts, bookings, "my-log": pages["my-log"], account: pages.account, preferences: pages.preferences,
  });
  const workspace = user.role === "freelancer" && userWorkspace();
  if (workspace) return Object.entries({
    overview: pages.overview, board: ["Job board", "search"], applications: ["My applications", "list"],
    contracts, bookings, ...workspace.pages, inbox: ["Messages", "chat"], "my-log": pages["my-log"], account: pages.account, preferences: pages.preferences,
  });
  return Object.entries(pages).filter(([key]) => {
    if (key === "overview" || key === "account" || key === "preferences" || key === "my-log") return true;
    if (user.role === "systemadmin") return ["access", "accounts", "settings", "ai-matching", "auth-logs", "system-logs", "announcements"].includes(key);
    if (key === "cases") return user.role === "moderator" && require("./moderation").hasCases(user.permissions);
    if (key === "disputes") return user.role === "moderator" &&
      ["disputes", "evidence", "resolutions", "authorizeEscrow", "resolutionHistory"].some(k => user.permissions?.includes(k));
    if (key === "users" && user.role === "moderator" &&
        ["suspendUsers", "deleteUsers"].some(key => user.permissions?.includes(key))) return true;
    const permission = pages[key][2];
    return user.role === "moderator" && permission && user.permissions?.includes(permission);
  });
}

const day = 86400000;
// A missing city on either side leaves the member visible to every authorized moderator.
function monitoringCity(user) {
  const city = user.role === "moderator" && user.city?.trim();
  if (!city) return {};
  const literal = city.replace(/[.*+?^\${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  return { city: { $in: [null, /^\s*$/, new RegExp("^\\s*" + literal + "\\s*$", "i")] } };
}

async function accountStats(User, allAccounts, days, endDay, location = {}) {
  // Calendar days start at midnight in Manila (UTC+8).
  const today = endDay ?? Math.floor((Date.now() + 8 * 3600000) / day) * day;
  const start = today - (days - 1) * day;
  const since = new Date(start - 8 * 3600000);
  const until = new Date(+since + days * day);
  const scope = allAccounts ? { role: { $ne: "deleted" } } : { $or: [{ role: { $in: ["freelancer", "client"] } }, { role: { $exists: false } }] };
  const [result] = await User.aggregate([
    { $match: { ...scope, ...location } },
    { $facet: {
      total: [{ $count: "count" }],
      previous: [{ $match: { createdAt: { $gte: new Date(+since - days * day), $lt: since } } }, { $count: "count" }],
      ...(allAccounts
        ? { active: [{ $match: { lastLoginAt: { $gte: since } } }, { $count: "count" }] }
        : { clients: [{ $match: { role: "client" } }, { $count: "count" }] }),
      registrations: [
        { $match: { createdAt: { $gte: since, $lt: until } } },
        { $group: { _id: { $dateToString: { date: "$createdAt", format: "%Y-%m-%d", timezone: "Asia/Manila" } }, count: { $sum: 1 } } },
      ],
    } },
  ]);
  const counts = new Map(result.registrations.map(row => [row._id, row.count]));
  const series = Array.from({ length: days }, (_, index) => {
    const date = new Date(start + index * day);
    const label = date.toLocaleDateString("en-PH", { month: "short", day: "numeric", timeZone: "UTC" });
    return [label, counts.get(date.toISOString().slice(0, 10)) || 0];
  });
  const total = result.total[0]?.count || 0;
  const previous = result.previous[0]?.count || 0;
  if (allAccounts) return { total, active: result.active[0]?.count || 0, series, previous };
  // Legacy accounts without a role use the default freelancer role.
  const clients = result.clients[0]?.count || 0;
  return { total, clients, freelancers: total - clients, series, previous };
}

// Group only routes that have already passed the individual permission checks.
function moderatorPages(allowed, requested) {
  const groups = [
    ["Projects & escrow", "wallet", ["escrow"]],
    ["Performance", "search", ["matches"]],
    ["Announcements", "bell", ["announcements"]],
    ["Account management", "people", ["users", "access"]],
    ["Reviews", "list", ["cases", "queue", "verification", "guidance", "credential-review"]],
    ["Project reports", "shield", ["project-reports"]],
    ["Escrow disputes", "wallet", ["disputes"]],
    ["Security logs", "shield", ["auth-logs", "activity", "alerts"]],
  ];
  const permitted = new Map(allowed);
  let section = requested;
  const pages = [allowed[0]];
  for (const [title, icon, routes] of groups) {
    const keys = routes.filter(key => permitted.has(key));
    if (!keys.length) continue;
    if (keys.includes(requested)) section = keys[0];
    pages.push([keys[0], keys.length === 1 ? permitted.get(keys[0]) : [title, icon]]);
  }
  pages.push(...allowed.filter(([key]) => ["my-log", "account", "preferences", "notifications", "messages", "staff-profile"].includes(key)));
  return { pages, section };
}

module.exports = { navigation, moderatorPages, accountStats, userWorkspace, monitoringCity, greetingName };
