const { recordAuth } = require("./auth-events");

const idleMs = 5 * 60 * 1000;
const closeGraceMs = 1500;

// Keep deadlines outside express-session's serialized payload. Concurrent tabs
// can update the same MongoStore record without overwriting each other's state.
function sessionPolicy(sessions) {
  async function start(id, user, duration = idleMs) {
    const result = await sessions.updateOne({ _id: id }, { $set: {
      loginAccount: user._id, loginRole: user.role,
      endAt: new Date(Date.now() + duration), duration, openPages: [],
    } });
    if (!result.matchedCount) throw Error("Session not saved");
  }

  async function finish(filter) {
    const old = await sessions.findOneAndDelete(filter);
    if (!old) return;
    const detail = old.closing ? "Last dashboard tab closed"
      : old.endAt <= new Date() ? `Signed out after ${(old.duration || idleMs) / 60000} minutes of inactivity`
      : "Session replaced by a new sign-in in this browser";
    await recordAuth({ _id: old.loginAccount, role: old.loginRole }, "logout", detail);
  }

  // Regeneration also ends an active session if the browser missed its close beacon.
  function beforeLogin(id) {
    return finish({ _id: id, loginAccount: { $exists: true } });
  }

  async function expire(filter = {}) {
    const now = new Date();
    const expired = await sessions.find({ ...filter, endAt: { $lte: now } },
      { projection: { _id: 1 }, limit: 100 }).toArray();
    for (const { _id } of expired) {
      await finish({ _id, endAt: { $lte: now } });
    }
  }

  async function check(req, page, mode = "request") {
    const now = Date.now();
    const filter = { _id: req.sessionID, endAt: { $gt: new Date(now) } };
    if (mode === "poll") return sessions.findOne(filter, { projection: { endAt: 1 } });
    if (mode !== "request") filter.openPages = page;
    if (mode === "close") {
      // A replacement page can arrive before or after the previous page's beacon.
      const state = await sessions.findOneAndUpdate(filter, [
        { $set: { openPages: { $setDifference: ["$openPages", [page]] } } },
        { $set: { closing: { $eq: [{ $size: "$openPages" }, 0] } } },
        { $set: { endAt: { $cond: ["$closing",
          { $min: ["$endAt", new Date(now + closeGraceMs)] }, "$endAt"] } } },
      ], { returnDocument: "after", projection: { closing: 1 } });
      if (state?.closing) {
        const id = req.sessionID;
        setTimeout(() => {
          finish({ _id: id, closing: true, endAt: { $lte: new Date() } })
            .catch(err => console.error("Tab logout failed", err.name));
        }, closeGraceMs).unref();
      }
      return;
    }
    const options = { projection: { endAt: 1 } };
    if (mode === "status") return sessions.findOne(filter, options);
    const duration = req.idleMs || idleMs;
    const update = { $set: { endAt: new Date(now + duration), duration, closing: false } };
    if (mode === "request" && page) update.$addToSet = { openPages: page };
    return sessions.findOneAndUpdate(filter, update, { ...options, returnDocument: "after" });
  }

  return { start, check, expire, beforeLogin };
}

module.exports = { sessionPolicy, idleMs };
