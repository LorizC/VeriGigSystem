module.exports = async function migrateAuditors(users) {
  // The old role only authorized these three features. Ignore any unrelated stored flags.
  const permissions = { $setIntersection: [
    { $cond: [{ $isArray: "$permissions" }, "$permissions", []] },
    ["reports", "verification", "activity"],
  ] };
  return users.updateMany({ role: "auditor" }, [{ $set: {
    role: "moderator",
    permissions,
    sessionVersion: { $add: [{ $ifNull: ["$sessionVersion", 0] }, 1] },
    accessHistory: { $slice: [{ $concatArrays: [
      { $ifNull: ["$accessHistory", []] },
      [{ at: "$$NOW", actor: "System", action: "migrate", role: "moderator", permissions }],
    ] }, -50] },
  } }]);
};
