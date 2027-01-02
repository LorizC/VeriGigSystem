// Direct messages between marketplace members: freelancer and freelancer, client and client,
// client and freelancer. A conversation can start only when the other person's profile
// privacy allows it (anyone for "market", people they have worked with for "partners",
// nobody for "private"); replies are always possible unless either person blocks the other.
const mongoose = require("mongoose");
const privacy = require("./market-privacy");

const roles = ["client", "freelancer"];
const labels = { client: "Client", freelancer: "Freelancer" };
const maxText = 2000;

const Conversation = mongoose.model("Conversation", new mongoose.Schema({
  members: [String], key: { type: String, unique: true }, createdBy: String,
  lastAt: { type: Date, default: Date.now }, lastText: String, lastSender: String,
  reads: { type: Map, of: Date, default: {} }, blockedBy: { type: [String], default: [] },
}).index({ members: 1, lastAt: -1 }));

const Message = mongoose.model("DirectMessage", new mongoose.Schema({
  conversation: { type: mongoose.Schema.Types.ObjectId, index: true }, sender: String, text: String,
  at: { type: Date, default: Date.now },
}).index({ conversation: 1, _id: -1 }));

const pairKey = (a, b) => [a, b].sort().join(":");
const validId = id => typeof id === "string" && /^[a-f0-9]{24}$/.test(id);
const other = (conversation, id) => conversation.members.find(member => member !== id);

// The name a member shows to others, following their profile privacy for their current role.
function display(person) {
  const prefs = privacy.preferences(person, person.role);
  return prefs.name ? person.name : labels[person.role] || "Member";
}

const people = ids => mongoose.model("User").find({ _id: { $in: ids.filter(validId) } })
  .select("name role privacy suspended").lean();

// Members whose profile photo others may see (the Profile photo privacy choice) and who have one.
// Only the ids: the pictures themselves load from /dashboard/inbox/photo/:id, so pages stay small.
async function withPhotos(found) {
  const shared = found.filter(person => !person.suspended && privacy.preferences(person, person.role).photo === true).map(person => person._id);
  if (!shared.length) return new Set();
  const rows = await mongoose.model("User").find({ _id: { $in: shared }, profilePhoto: { $exists: true, $nin: [null, ""] } }).select("_id").lean();
  return new Set(rows.map(row => String(row._id)));
}

// Whether the two have worked together: a posting, proposal, selection or booking between them.
function worked(Job, a, b) {
  return Job.exists({ $or: [
    { owner: a, $or: [{ worker: b }, { invited: b }, { "applications.applicant": b }] },
    { owner: b, $or: [{ worker: a }, { invited: a }, { "applications.applicant": a }] },
  ] });
}

// Returns { person, conversation } when user may message id, or { error }.
async function reach(Job, user, id) {
  if (!roles.includes(user.role)) return { error: "Only freelancer and client accounts can send messages." };
  if (!validId(id) || id === user.id) return { error: "Choose someone to message." };
  const [person] = await people([id]);
  if (!person || !roles.includes(person.role) || person.suspended) return { error: "This member isn't available." };
  const conversation = await Conversation.findOne({ key: pairKey(user.id, id) }).lean();
  if (conversation?.blockedBy.includes(user.id)) return { person, conversation, blocked: "you" };
  if (conversation?.blockedBy.includes(id)) return { person, conversation, blocked: "them" };
  if (conversation) return { person, conversation };
  const audience = privacy.preferences(person, person.role).audience;
  if (audience === "market" || (audience === "partners" && await worked(Job, user.id, id))) return { person, conversation: null };
  return { error: "This member only accepts messages from people they have worked with." };
}

async function unreadCount(user) {
  if (!roles.includes(user.role)) return 0;
  const rows = await Conversation.find({ members: user.id, lastSender: { $ne: user.id } }).select("lastAt reads").lean();
  return rows.filter(row => !row.reads?.[user.id] || row.reads[user.id] < row.lastAt).length;
}

const shape = (message, me) => ({ id: String(message._id), mine: message.sender === me, text: message.text, at: message.at });

// Page data: the conversation list, and the open thread when ?with= names someone.
async function load(Job, user, query) {
  if (!roles.includes(user.role)) return null;
  const list = await Conversation.find({ members: user.id }).sort({ lastAt: -1 }).limit(100).lean();
  const ids = list.map(row => other(row, user.id));
  const target = validId(query.with) ? query.with : "";
  const found = await people([...new Set([...ids, target].filter(Boolean))]);
  const photos = await withPhotos(found);
  const names = new Map(found.map(person => [String(person._id), { name: display(person), role: person.role, id: String(person._id), photo: photos.has(String(person._id)) }]));
  const rows = list.map(row => {
    const id = other(row, user.id);
    return { id, who: names.get(id) || { name: "Former member", role: "", id }, lastText: row.lastText || "", lastAt: row.lastAt,
      unread: row.lastSender !== user.id && (!row.reads?.[user.id] || row.reads[user.id] < row.lastAt), blocked: row.blockedBy.length > 0 };
  });
  let thread = null;
  if (target) {
    const access = await reach(Job, user, target);
    if (access.error && !access.conversation) thread = { id: target, error: access.error };
    else {
      const conversation = access.conversation;
      const messages = conversation ? (await Message.find({ conversation: conversation._id }).sort({ _id: -1 }).limit(80).lean()).reverse() : [];
      if (conversation) await Conversation.updateOne({ _id: conversation._id }, { $set: { ["reads." + user.id]: new Date() } });
      const row = rows.find(r => r.id === target);
      if (row) row.unread = false;
      // Link the profile only when the member page would open it (the other side, within their privacy).
      const profile = access.person?.role === privacy.other(user.role) &&
        (await privacy.profiles(Job, user, [target], { detail: true })).has(target);
      thread = { id: target, who: names.get(target), blocked: access.blocked || "", messages: messages.map(m => shape(m, user.id)), profile };
    }
  }
  return { rows, thread, suggestions: target || rows.length ? [] : await suggestions(Job, user) };
}

// People the member has worked with, offered when starting a conversation.
async function suggestions(Job, user, limit = 8) {
  const jobs = await Job.find({ $or: [{ owner: user.id }, { worker: user.id }, { invited: user.id }, { "applications.applicant": user.id }] })
    .select("owner worker invited applications.applicant").sort({ updatedAt: -1 }).limit(60).lean();
  const ids = new Set();
  for (const job of jobs) for (const id of [job.owner, job.worker, job.invited, ...job.applications.map(a => a.applicant)]) if (id && id !== user.id) ids.add(id);
  const found = (await people([...ids])).filter(person => roles.includes(person.role) && !person.suspended && privacy.preferences(person, person.role).audience !== "private");
  const photos = await withPhotos(found.slice(0, limit));
  return found.slice(0, limit).map(person => ({ id: String(person._id), name: display(person), role: person.role, photo: photos.has(String(person._id)) }));
}

// Search only the details each member shares publicly: a name match needs a shared name,
// usernames are no longer used.
async function search(user, text) {
  const q = typeof text === "string" ? text.trim().slice(0, 40) : "";
  if (q.length < 2) return [];
  const pattern = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  const found = await mongoose.model("User").find({ _id: { $ne: user._id }, role: { $in: roles }, suspended: { $ne: true },
    name: pattern }).select("name role privacy").limit(40).lean();
  const matched = found.filter(person => {
    const prefs = privacy.preferences(person, person.role);
    if (prefs.audience !== "market") return false;
    return prefs.name && pattern.test(person.name);
  }).slice(0, 8);
  const photos = await withPhotos(matched);
  return matched.map(person => ({ id: String(person._id), name: display(person), role: person.role, photo: photos.has(String(person._id)) }));
}

function install(app, authenticated, rateLimit) {
  const Job = () => mongoose.model("Job");
  const member = [authenticated, (req, res, next) => roles.includes(req.user.role) ? next() : res.sendStatus(403)];
  const json = req => (req.get("Accept") || "").includes("application/json");
  const back = (req, res, id, message, error) => {
    if (json(req)) return res.status(error ? 400 : 200).json({ message });
    if (message) { req.session.notice = message; if (error) req.session.noticeTone = "error"; }
    return res.redirect(303, "/dashboard/inbox" + (validId(id) ? "?with=" + id : ""));
  };
  const sending = rateLimit({ windowMs: 60000, limit: 30, keyGenerator: req => req.user.id });

  app.post("/dashboard/inbox/send", member, sending, async (req, res) => {
    const { to } = req.body;
    const text = typeof req.body.text === "string" ? req.body.text.replace(/\r\n/g, "\n").trim() : "";
    if (!text || text.length > maxText) return back(req, res, to, `Write a message of up to ${maxText} characters.`, true);
    const access = await reach(Job(), req.user, to);
    if (access.error) return back(req, res, to, access.error, true);
    if (access.blocked === "you") return back(req, res, to, "Unblock this member to send a message.", true);
    if (access.blocked === "them") return back(req, res, to, "This member isn't accepting messages from you.", true);
    const me = req.user.id, now = new Date();
    if (!access.conversation && await Conversation.countDocuments({ createdBy: me, lastAt: { $gt: new Date(Date.now() - 3600000) } }) >= 10)
      return back(req, res, to, "You've started many new conversations in the last hour. Try again later.", true);
    const before = access.conversation;
    const conversation = await Conversation.findOneAndUpdate({ key: pairKey(me, to) },
      { $setOnInsert: { members: [me, to].sort(), createdBy: me }, $set: { lastAt: now, lastText: text.slice(0, 140), lastSender: me, ["reads." + me]: now } },
      { upsert: true, returnDocument: "after" }).lean();
    const message = await Message.create({ conversation: conversation._id, sender: me, text, at: now });
    // One notification per unread stretch, not one per message.
    const caughtUp = !before || before.lastSender === to || (before.reads?.[to] && before.reads[to] >= before.lastAt);
    if (caughtUp) await req.notify(to, "jobAlerts", `New message from ${display(req.user)} on VeriGig. Open Messages to reply.`);
    if (json(req)) return res.json({ message: shape(message.toObject(), me) });
    return res.redirect(303, "/dashboard/inbox?with=" + to);
  });

  app.get("/dashboard/inbox/poll", member, async (req, res) => {
    const id = req.query.with;
    let messages = [];
    if (validId(id)) {
      const conversation = await Conversation.findOne({ key: pairKey(req.user.id, id) }).lean();
      if (conversation) {
        const filter = { conversation: conversation._id };
        if (validId(req.query.after)) filter._id = { $gt: new mongoose.Types.ObjectId(req.query.after) };
        messages = (await Message.find(filter).sort({ _id: 1 }).limit(100).lean()).map(m => shape(m, req.user.id));
        if (messages.length) await Conversation.updateOne({ _id: conversation._id }, { $set: { ["reads." + req.user.id]: new Date() } });
      }
    }
    res.json({ messages, unread: await unreadCount(req.user) });
  });

  // A member's profile photo for Messages: only when they share it (Profile photo privacy) and
  // the viewer could open a conversation with them (or already has one).
  app.get("/dashboard/inbox/photo/:id", member, async (req, res) => {
    const id = req.params.id;
    if (!validId(id) || id === req.user.id) return res.sendStatus(404);
    const person = await mongoose.model("User").findById(id).select("role privacy suspended +profilePhoto").lean();
    if (!person || person.suspended || !roles.includes(person.role) || !person.profilePhoto) return res.sendStatus(404);
    const prefs = privacy.preferences(person, person.role);
    if (prefs.photo !== true) return res.sendStatus(404);
    const talking = await Conversation.exists({ key: pairKey(req.user.id, id) });
    if (!talking && !(prefs.audience === "market" || (prefs.audience === "partners" && await worked(Job(), req.user.id, id)))) return res.sendStatus(404);
    const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+=*)$/.exec(person.profilePhoto);
    if (!match) return res.sendStatus(404);
    res.set({ "Content-Type": match[1], "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff" });
    res.send(Buffer.from(match[2], "base64"));
  });

  app.get("/dashboard/inbox/search", member, async (req, res) => res.json(await search(req.user, req.query.q)));

  app.post("/dashboard/inbox/block", member, async (req, res) => {
    const id = req.body.with;
    if (!validId(id) || id === req.user.id) return res.sendStatus(400);
    const block = req.body.action === "block";
    const result = await Conversation.updateOne({ key: pairKey(req.user.id, id) },
      block ? { $addToSet: { blockedBy: req.user.id } } : { $pull: { blockedBy: req.user.id } });
    if (!result.matchedCount) return back(req, res, id, "Start a conversation before blocking someone.", true);
    return back(req, res, id, block ? "Member blocked. Neither of you can send messages in this conversation." : "Member unblocked.");
  });

  app.post("/dashboard/inbox/report", member, rateLimit({ windowMs: 60000, limit: 5, keyGenerator: req => req.user.id }), async (req, res) => {
    const id = req.body.with;
    const reason = typeof req.body.reason === "string" ? req.body.reason.trim() : "";
    if (!validId(id) || !reason || reason.length > 500) return back(req, res, id, "Describe the problem in up to 500 characters.", true);
    if (!await Conversation.exists({ key: pairKey(req.user.id, id) })) return back(req, res, id, "You can only report members you have messaged.", true);
    const { AccountReport } = require("./account-reports");
    try {
      await AccountReport.create({ account: id, reporter: req.user.id, reason: "[Messages] " + reason });
      return back(req, res, id, "Report sent to moderators.");
    } catch (error) {
      if (error.code !== 11000) throw error;
      return back(req, res, id, "You already have a pending report for this member.", true);
    }
  });
}

// ---------- Page ----------

function initials(name) {
  const parts = (name || "?").replace(/^@/, "").trim().split(/\s+/);
  return (parts[0][0] + (parts.length > 1 ? parts.at(-1)[0] : "")).toUpperCase();
}
const when = value => {
  const d = new Date(value), now = new Date();
  const zone = { timeZone: "Asia/Manila" };
  const sameDay = d.toLocaleDateString("en-PH", zone) === now.toLocaleDateString("en-PH", zone);
  return sameDay ? d.toLocaleTimeString("en-PH", { ...zone, hour: "numeric", minute: "2-digit" }) : d.toLocaleDateString("en-PH", { ...zone, month: "short", day: "numeric" });
};

// The photo when the member shares one, else their initials.
function face(p, esc) {
  return p?.photo && validId(p.id)
    ? `<span class="ib-avatar has-photo" aria-hidden="true"><img src="/dashboard/inbox/photo/${p.id}" alt="" loading="lazy" decoding="async">${esc(initials(p.name))}</span>`
    : `<span class="ib-avatar" aria-hidden="true">${esc(initials(p?.name))}</span>`;
}

function render(ctx) {
  const { esc, csrf, dm } = ctx;
  const { rows, thread, suggestions: people } = dm;
  const hidden = (name, value) => `<input type="hidden" name="${name}" value="${esc(String(value))}">`;
  const role = r => r ? `<span class="vg-pill ${r === "client" ? "blue" : "violet"}">${labels[r]}</span>` : "";
  const person = p => `<a class="ib-person" href="/dashboard/inbox?with=${p.id}">${face(p, esc)}
    <span><b>${esc(p.name)}</b>${role(p.role)}</span></a>`;
  const list = rows.map(row => `<a class="ib-row${row.id === thread?.id ? " active" : ""}${row.unread ? " unread" : ""}" href="/dashboard/inbox?with=${row.id}" ${row.id === thread?.id ? 'aria-current="page"' : ""}
      data-name="${esc(row.who.name.toLowerCase())}">
      ${face(row.who, esc)}
      <span class="ib-row-text"><span class="ib-row-top"><b>${esc(row.who.name)}</b><time>${when(row.lastAt)}</time></span>
        <span class="ib-row-bottom"><span>${esc(row.lastText)}</span>${row.unread ? '<i class="ib-dot" aria-label="Unread"></i>' : ""}</span></span></a>`).join("");
  const bubbles = messages => messages.map(m => `<div class="ib-msg${m.mine ? " mine" : ""}" data-id="${m.id}"><p>${esc(m.text)}</p><time>${when(m.at)}</time></div>`).join("");
  let pane;
  if (!thread) pane = `<div class="ib-empty"><span class="ib-empty-icon" aria-hidden="true">💬</span><h2>Your messages</h2>
      <p>Message freelancers and clients about projects, bookings and collaborations.</p>
      <button type="button" class="vg-btn" data-open="ib-new">New message</button>
      ${people.length ? `<div class="ib-suggest"><small>People you've worked with</small>${people.map(person).join("")}</div>` : ""}</div>`;
  else if (thread.error) pane = `<div class="ib-empty"><h2>Can't start this conversation</h2><p>${esc(thread.error)}</p>
      <a class="vg-btn light" href="/dashboard/inbox">Back to messages</a></div>`;
  else {
    const who = thread.who;
    const composer = thread.blocked === "you" ? `<form class="ib-blocked" method="post" action="/dashboard/inbox/block">${hidden("csrf", csrf)}${hidden("with", thread.id)}${hidden("action", "unblock")}
        <p>You blocked this member.</p><button class="vg-btn light">Unblock</button></form>` :
      thread.blocked === "them" ? '<p class="ib-blocked">This member isn\'t accepting messages from you.</p>' :
      `<form class="ib-composer" method="post" action="/dashboard/inbox/send" data-inbox-send>${hidden("csrf", csrf)}${hidden("to", thread.id)}
        <label class="ib-sr" for="ib-text">Message ${esc(who.name)}</label>
        <textarea id="ib-text" name="text" rows="1" maxlength="${maxText}" required placeholder="Write a message…"></textarea>
        <button class="vg-btn">Send</button></form>`;
    pane = `<div class="ib-thread" data-with="${thread.id}">
      <header class="ib-head"><a class="ib-back" href="/dashboard/inbox" aria-label="Back to conversations">←</a>
        ${face({ ...who, id: thread.id }, esc)}
        <div><b>${esc(who.name)}</b>${role(who.role)}</div>
        ${thread.profile ? `<a class="vg-btn light small" href="/dashboard/member?role=${who.role}&amp;id=${thread.id}">View profile</a>` : ""}
        <details class="ib-more"><summary aria-label="More options">⋯</summary><div>
          ${thread.messages.length ? `<form method="post" action="/dashboard/inbox/block">${hidden("csrf", csrf)}${hidden("with", thread.id)}${hidden("action", thread.blocked === "you" ? "unblock" : "block")}
            <button ${thread.blocked === "you" ? "" : `data-confirm="Block ${esc(who.name)}? Neither of you will be able to send messages in this conversation until you unblock them."`}>${thread.blocked === "you" ? "Unblock" : "Block member"}</button></form>
          <button type="button" data-open="ib-report">Report to moderators</button>` : "<p>Options appear after the first message.</p>"}
        </div></details></header>
      <div class="ib-messages" role="log" aria-live="polite" aria-label="Conversation with ${esc(who.name)}">
        ${bubbles(thread.messages) || `<p class="ib-start">Say hello to ${esc(who.name)}. Keep payments and agreements on VeriGig so escrow protects both of you.</p>`}</div>
      ${composer}
      <dialog class="vg-modal" id="ib-report" aria-labelledby="ib-report-title"><h2 id="ib-report-title">Report ${esc(who.name)}</h2>
        <form method="post" action="/dashboard/inbox/report">${hidden("csrf", csrf)}${hidden("with", thread.id)}
          <label>What should moderators look at?<textarea name="reason" maxlength="500" rows="4" required></textarea></label>
          <div><button type="button" class="vg-btn light" data-close>Cancel</button><button class="vg-btn">Send report</button></div></form></dialog>
    </div>`;
  }
  return `<section class="vg-home vg-page ib-page${thread ? " has-thread" : ""}">
    <div class="vg-card ib-shell">
      <div class="ib-list" role="region" aria-label="Conversations">
        <div class="ib-list-head"><h1>Messages</h1><button type="button" class="vg-btn small" data-open="ib-new">New</button></div>
        ${rows.length ? '<input type="search" class="ib-filter" placeholder="Search conversations" aria-label="Search conversations">' : ""}
        <nav>${list || '<p class="ib-none">No conversations yet.</p>'}</nav>
      </div>
      <div class="ib-pane">${pane}</div>
    </div>
    <dialog class="vg-modal" id="ib-new" aria-labelledby="ib-new-title"><h2 id="ib-new-title">New message</h2>
      <p class="vg-hint">Find freelancers and clients by the name they share on their profile.</p>
      <input type="search" class="ib-find" placeholder="Search by name" aria-label="Search members" autocomplete="off">
      <div class="ib-results" role="list"></div>
      <div><button type="button" class="vg-btn light" data-close>Close</button></div></dialog>
    ${require("./freelancer-pages").helpers.confirmDialog()}
  </section>`;
}

const messageLink = id => `/dashboard/inbox?with=${id}`;

module.exports = { install, load, render, unreadCount, messageLink, Conversation, Message };
