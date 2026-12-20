require("dotenv").config();
const mongoose = require("mongoose");

async function bootstrap() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) throw Error("Usage: node bootstrap-systemadmin.js verified-email");
  await mongoose.connect(process.env.MONGODB_URI);
  const users = mongoose.connection.collection("users");
  await require("./migrate-roles")(users);
  const result = await users.updateOne(
    { email, emailVerified: { $ne: false }, suspended: { $ne: true }, $or: [{ role: { $in: ["freelancer", "client"] } }, { role: { $exists: false } }] },
    { $set: { role: "systemadmin", permissions: [] }, $inc: { sessionVersion: 1 },
      $unset: { proposal: 1, resetHash: 1, resetExpires: 1 } }
  );
  if (!result.modifiedCount) throw Error("No matching verified standard account.");
  console.log("System Admin assigned. Sign in again.");
}
bootstrap().catch(error => {
  console.error(error.code === 11000 ? "A System Admin already exists." : error.message);
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
