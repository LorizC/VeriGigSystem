const mongoose = require("mongoose");

const schema = new mongoose.Schema({
  systemadmin: String, moderator: String, moderatorPeer: String, sender: String, text: String,
  sentAt: { type: Date, default: Date.now }, unread: { type: Boolean, default: true },
});
schema.index({ systemadmin: 1, moderator: 1, _id: -1 });
schema.index({ moderator: 1, unread: 1 });
schema.index({ moderatorPeer: 1, moderator: 1, _id: -1 }, { partialFilterExpression: { moderatorPeer: { $exists: true } } });
schema.index({ systemadmin: 1, unread: 1 });
const Message = mongoose.model("StaffMessage", schema);

function peerFilter(user) {
  if (!["systemadmin", "moderator"].includes(user.role)) return null;
  return {
    role: user.role === "systemadmin" ? "moderator" : { $in: ["systemadmin", "moderator"] },
    suspended: { $ne: true }, $or: [{ accessUntil: null }, { accessUntil: { $gt: new Date() } }],
  };
}

async function profile(User, user, id) {
  const filter = peerFilter(user);
  if (!filter || typeof id !== "string" || !mongoose.isObjectIdOrHexString(id) ||
      id.toLowerCase() === user.id) return null;
  const person = await User.findOne({ ...filter, _id: id })
    .select("firstName lastName name username role createdAt email emailVerified contactPhone city privacy.staff +profilePhoto").lean();
  if (!person) return null;
  if (person.privacy?.staff?.email !== true || person.emailVerified === false) delete person.email;
  if (person.privacy?.staff?.phone !== true) delete person.contactPhone;
  if (person.privacy?.staff?.city !== true) delete person.city;
  delete person.privacy;
  return person;
}

function install(app, authenticated, User, rateLimit) {
  const staff = [authenticated, (req, res, next) => {
    req.peerFilter = peerFilter(req.user);
    if (!req.peerFilter) return res.sendStatus(403);
    next();
  }];
  app.get("/dashboard/chat/contacts", staff, async (req, res) => {
    const photos = req.query.photos === "1";
    const peers = await User.find({ ...req.peerFilter, _id: { $ne: req.user._id } })
      .select("name username role" + (photos ? " +profilePhoto" : "")).sort({ role: -1, name: 1 }).lean();
    const id = req.user.id;
    const ids = role => peers.filter(p => p.role === role).map(p => String(p._id));
    const moderators = ids("moderator");
    const scope = req.user.role === "systemadmin" ? { systemadmin: id } : {
      $or: [{ moderator: id, systemadmin: { $in: ids("systemadmin") } },
        { moderator: id, moderatorPeer: { $in: moderators } },
        { moderatorPeer: id, moderator: { $in: moderators } }],
    };
    const unread = new Set(await Message.distinct("sender", {
      ...scope, unread: true, sender: { $ne: id },
    }));
    res.json(peers.map(p => ({
      id: String(p._id), name: p.name || p.username || "Staff member",
      profilePhoto: photos ? p.profilePhoto : undefined,
      username: p.username, role: p.role, unread: unread.has(String(p._id)),
    })));
  });

  async function conversation(req, res, next) {
    const peer = req.params.peer;
    if (!mongoose.isObjectIdOrHexString(peer) || peer.toLowerCase() === req.user.id) return res.sendStatus(400);
    const contact = await User.findOne({ ...req.peerFilter, _id: peer }).select("role");
    if (!contact) return res.sendStatus(403);
    if (req.user.role === "moderator" && contact.role === "moderator") {
      // Both participants must resolve to the same thread regardless of who sends first.
      const [moderator, moderatorPeer] = [req.user.id, contact.id].sort();
      req.pair = { moderator, moderatorPeer };
    } else {
      req.pair = { [req.user.role]: req.user.id, [contact.role]: contact.id };
    }
    next();
  }
  const path = "/dashboard/chat/thread/:peer";
  app.get(path, staff, conversation, async (req, res) => {
    const { before } = req.query;
    if (before !== undefined && !mongoose.isObjectIdOrHexString(before)) return res.sendStatus(400);
    const rows = await Message.find({ ...req.pair, ...(before && { _id: { $lt: before } }) })
      .sort({ _id: -1 }).limit(51).lean();
    res.json({ older: rows.length > 50, messages: rows.slice(0, 50).reverse().map(row => ({
      id: row._id, mine: row.sender === req.user.id, text: row.text, at: row.sentAt,
      unread: row.sender !== req.user.id && row.unread,
    })) });
  });
  app.post(path, staff, rateLimit({ windowMs: 60000, limit: 40, keyGenerator: req => req.user.id }),
    conversation, async (req, res) => {
      const text = req.body.text;
      if (typeof text !== "string" || !text.trim() || text.length > 1000) return res.sendStatus(400);
      await Message.create({ ...req.pair, sender: req.user.id, text: text.trim() });
      res.sendStatus(201);
    });
  app.post(path + "/seen", staff, conversation, async (req, res) => {
    if (!mongoose.isObjectIdOrHexString(req.body.id)) return res.sendStatus(400);
    await Message.updateMany({ ...req.pair, sender: { $ne: req.user.id },
      unread: true, _id: { $lte: req.body.id } }, { $set: { unread: false } });
    res.sendStatus(204);
  });
}

// How many staff members have unread messages for this user, for the header's messages icon.
async function unreadCount(User, user) {
  const filter = peerFilter(user);
  if (!filter) return 0;
  const peers = await User.find({ ...filter, _id: { $ne: user._id } }).select("role").lean();
  const id = String(user._id);
  const ids = role => peers.filter(p => p.role === role).map(p => String(p._id));
  const moderators = ids("moderator");
  const scope = user.role === "systemadmin" ? { systemadmin: id } : {
    $or: [{ moderator: id, systemadmin: { $in: ids("systemadmin") } },
      { moderator: id, moderatorPeer: { $in: moderators } },
      { moderatorPeer: id, moderator: { $in: moderators } }],
  };
  return (await Message.distinct("sender", { ...scope, unread: true, sender: { $ne: id } })).length;
}

module.exports = { install, profile, peerFilter, unreadCount };
