// Each permission belongs to one selectable category.
const groups = [
  { title: "Analytics", icon: "Reports", keys: ["metrics", "reports"] },
  { title: "Reviews", icon: "list", keys: ["queue", "guidance", "verification"] },
  { title: "Credentials", icon: "shield", keys: ["credentials", "documents"] },
  { title: "Projects & escrow", icon: "wallet", keys: ["escrowMonitor"] },
  { title: "Recommendations", icon: "search", keys: ["matches"] },
  { title: "Announcements", icon: "bell", keys: ["postNotices"] },
  { title: "Reported content", icon: "people", keys: ["reportedUsers", "reportedProjects"] },
  { title: "Disputes", icon: "list", keys: ["disputes", "evidence", "resolutions", "resolutionHistory"] },
  { title: "Escrow authorization", icon: "wallet", keys: ["authorizeEscrow"] },
  { title: "Account management", icon: "people", keys: ["monitor", "suspendUsers", "deleteUsers", "assignAdmins"] },
  { title: "Security logs", icon: "shield", keys: ["authLogs", "activity", "alerts"] },
];

function permissionGroups(available) {
  return groups.map(group => ({
    ...group, keys: group.keys.filter(key => available.includes(key)),
  })).filter(group => group.keys.length);
}

// Presets only select checkboxes. The server still checks each submitted permission.
const presets = {
  credentialReview: { name: "Credential Officer", keys: ["credentials", "documents", "verification"] },
  disputeReview: { name: "Dispute Officer", keys: ["disputes", "evidence", "resolutions", "resolutionHistory"] },
  safety: { name: "Trust and Safety Moderator", keys: ["reportedUsers", "reportedProjects", "alerts"] },
  monitoring: { name: "Monitoring Moderator", keys: ["monitor", "metrics", "activity"] },
  security: { name: "Security Moderator", keys: ["authLogs", "activity"] },
  operations: { name: "Operations Moderator", keys: ["queue", "verification", "guidance"] },
  reporting: { name: "Reporting Moderator", keys: ["metrics", "reports"] },
  readOnly: { name: "Read-only Moderator", keys: ["metrics", "guidance"] },
};

function presetFor(permissions) {
  return Object.values(presets).find(({ keys }) =>
    keys.length === permissions.length && keys.every(key => permissions.includes(key)))?.name || "Custom";
}

function manilaInput(date) {
  return new Date(date.getTime() + 8 * 3600000).toISOString().slice(0, 16);
}

function deadline(value, ceiling) {
  if (value === "") return ceiling ? undefined : null;
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return undefined;
  const date = new Date(value + ":00+08:00");
  if (!Number.isFinite(date.getTime()) || manilaInput(date) !== value ||
      date <= new Date() || (ceiling && date > ceiling)) return undefined;
  return date;
}

// Atomic, idempotent cleanup. The date index is not a TTL index: keep the user.
async function expireAccess(users) {
  const now = new Date();
  await users.updateMany({ role: "moderator", accessUntil: { $lte: now } }, [{ $set: {
    role: { $cond: [{ $eq: ["$originalRole", "client"] }, "client", "freelancer"] }, originalRole: "$REMOVE", permissions: [], accessUntil: "$$REMOVE",
    sessionVersion: { $add: [{ $ifNull: ["$sessionVersion", 0] }, 1] },
    updatedAt: now,
    accessHistory: { $slice: [{ $concatArrays: [
      { $ifNull: ["$accessHistory", []] },
      [{ at: now, actor: "System", action: "expire", role: "moderator", reason: "Temporary access ended",
        before: { $ifNull: ["$permissions", []] }, permissions: [],
        previousUntil: "$accessUntil", until: null }],
    ] }, -50] },
  } }]);
}

module.exports = { permissionGroups, presets, presetFor, manilaInput, deadline, expireAccess };
