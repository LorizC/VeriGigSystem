module.exports = async function migrateRoles(users) {
  // Enforce the same single-owner constraint before converting an existing owner.
  await users.createIndex({ role: 1 }, {
    name: "single_systemadmin", unique: true, partialFilterExpression: { role: "systemadmin" }
  });
  for (const [legacy, role] of Object.entries({
    superadmin: "systemadmin", admin: "moderator", user: "freelancer",
  })) {
    await users.updateMany({ role: legacy }, { $set: { role } });
  }
  await users.updateMany({ role: { $exists: false } }, { $set: { role: "freelancer" } });
};
