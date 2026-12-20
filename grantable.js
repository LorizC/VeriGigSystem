const features = require("./features");

// null denies promotion. An empty list allows promotion with no features.
module.exports = function grantable(user, allowed = Object.keys(features.moderator)) {
  const available = Object.keys(features.moderator).filter(key => allowed.includes(key));
  if (user.role === "systemadmin") return available;
  if (user.role !== "moderator" || !Array.isArray(user.permissions) ||
      !user.permissions.includes("assignAdmins")) return null;
  return available.filter(key =>
    key !== "assignAdmins" && key !== "authorizeEscrow" && user.permissions.includes(key));
};
