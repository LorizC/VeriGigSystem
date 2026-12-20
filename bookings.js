const mongoose = require("mongoose");
const privacy = require("./market-privacy");
const publicRoles = ["freelancer", "client"];
const cityKey = value => (value || "").normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
const localDay = date => new Date(+date + 8 * 3600000).toISOString().slice(0, 10);
const when = date => date.toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" });

async function ratingRows(Job, ids, client) {
  const side = client ? "owner" : "worker";
  const field = client ? "clientRating" : "rating";
  return Job.aggregate([
    { $match: { state: "Completed", [side]: { $in: ids }, [field]: { $gte: 1, $lte: 5 } } },
    { $group: { _id: "$" + side, stars: { $avg: "$" + field }, count: { $sum: 1 } } },
  ]);
}

async function reputation(Job, id, client) {
  return (await ratingRows(Job, [id], client))[0];
}

async function scores(Job, ids, client = false) {
  const rows = await ratingRows(Job, ids, client);
  return new Map(rows.map(row => [row._id, Math.round(row.stars * 20) + "/100 · " + row.count + (row.count === 1 ? " rating" : " ratings")]));
}

async function load(Job, user, section, query, config) {
  const client = user.role === "client";
  if (section === "account") return { reputation: await reputation(Job, user.id, client) };
  const mode = ["today", "scheduled"].includes(query.mode) ? query.mode : "";
  const filter = { [client ? "owner" : "invited"]: user.id, starts: { $exists: true } };
  if (client) filter.invited = { $exists: true };
  if (mode) filter.bookingType = mode;
  const now = new Date();
  await Job.updateMany({ ...filter, state: "Requested", starts: { $lte: now } }, { $set: { state: "Expired" } });
  const page = /^[1-9]\d{0,4}$/.test(String(query.page)) ? Number(query.page) : 1;
  const rows = await Job.find(filter).select("title owner invited starts state budget currency brief bookingType")
    .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 10).limit(11).lean();
  const more = rows.length > 10;
  if (more) rows.pop();
  const profiles = await privacy.profiles(Job, user, rows.map(row => client ? row.invited : row.owner), { directory: client });
  const providers = [...profiles.values()].filter(p => p.bookable);
  const local = p => config.recommendations && user.city && cityKey(user.city) === cityKey(p.city);
  for (const p of providers) p.local = !!local(p);
  providers.sort((a,b) => Number(b.local) - Number(a.local) || a.name.localeCompare(b.name));
  const ratings = await scores(Job, [...profiles.values()].filter(p => p.showRating).map(p => p.id), !client);
  return { bookings: true, rows, providers, ratings, page, more, mode, profiles };
}

async function submit(Job, req, res, done) {
  const { user, config, body } = req;
  if (!publicRoles.includes(user.role)) return res.sendStatus(403);
  const client = user.role === "client";
  const User = mongoose.model("User");
  const text = (v, max) => typeof v === "string" && v.trim().length <= max ? v.trim() : "";
  const valid = id => typeof id === "string" && /^[a-f0-9]{24}$/.test(id);
  if (body.action === "preferences") {
    const city = text(body.city, 80);
    if (!city && body.city !== "") return res.sendStatus(400);
    const fields = { city };
    if (!client) fields.bookable = body.bookable === "on";
    await User.updateOne({ _id: user.id, role: { $in: publicRoles } }, { $set: fields, $unset: { matchCache: 1 } });
    return done("preferences#location", "Marketplace preferences saved.");
  }
  if (client && body.action === "book") {
    const title = text(body.title, 90), brief = text(body.note, 1000);
    const budget = Number(text(body.budget, 8));
    if (!valid(body.worker) || body.worker === user.id || !title || !brief || !Number.isInteger(budget) ||
      budget < Math.max(config.minBudget, config.minimumDeposit, 1) || budget > config.maxBudget ||
      !["today", "scheduled"].includes(body.mode)) return res.sendStatus(400);
    const now = new Date(), today = localDay(now);
    const date = body.mode === "today" ? today : text(body.date, 10);
    const time = text(body.time, 5);
    const starts = new Date(date + "T" + time + ":00+08:00");
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
      !(starts > now) || localDay(starts) !== date || (body.mode === "scheduled" && date <= today))
      return res.status(400).send("Choose a future time today or a later scheduled date in Manila time.");
    const profiles = await privacy.profiles(Job, user, [body.worker]);
    if (!profiles.get(body.worker)?.bookable) return res.sendStatus(409);
    if (config.maxJobs && await Job.countDocuments({ owner: user.id, $or: [{ state: "Requested", starts: { $gt: now } }, { state: "Open" }] }) >= config.maxJobs)
      return res.status(409).send("Close an open listing or withdraw a pending request first.");
    await Job.create({ owner: user.id, invited: body.worker, title, brief, budget, currency: config.currency,
      fee: config.fee, skills: "Direct booking", starts, bookingType: body.mode, state: "Requested" });
    await req.notify(body.worker, "jobAlerts", "Booking request for " + title + " · " + when(starts));
    return done("bookings", "Request sent. Wait for acceptance before funding.");
  }
  const state = client ? (body.action === "withdrawBooking" && "Withdrawn") :
    (body.action === "acceptBooking" ? "Awaiting deposit" : body.action === "declineBooking" && "Declined");
  if (!state || !valid(body.job)) return res.sendStatus(403);
  const accepting = state === "Awaiting deposit";
  if (accepting && config.requireCredential && !await require("./credentials").verified(user.id))
    return res.status(403).send("Verify a credential before accepting a booking.");
  let result;
  try {
    result = await Job.findOneAndUpdate({ _id: body.job, state: "Requested", starts: { $gt: new Date() },
      [client ? "owner" : "invited"]: user.id }, { $set: { state, ...(accepting && { worker: user.id }) } }, { returnDocument: "after" });
  } catch (error) {
    if (error.code === 11000) return res.status(409).send("You already have a booking at this start time.");
    throw error;
  }
  if (!result) return res.sendStatus(409);
  await req.notify(client ? result.invited : result.owner, "jobAlerts", result.title + " · " + state);
  return done("bookings", "Booking updated.");
}

function render({ market: m, user, esc, csrf, config }) {
  const client = user.role === "client";
  const action = (key, label, fields) => `<form method="post" class="grant" action="/dashboard/jobs">
    <input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="action" value="${key}">${fields}<button>${label}</button></form>`;
  const request = (p, today) => `<details><summary>${today ? "Same-day booking" : "Schedule for later"}</summary>
    ${action("book", "Request booking", `<input type="hidden" name="worker" value="${p.id}">
    <input type="hidden" name="mode" value="${today ? "today" : "scheduled"}">
    <label>Project title<input type="text" name="title" required maxlength="90"></label>
    <label>Deliverable and acceptance criteria<textarea name="note" required maxlength="1000"></textarea></label>
    <label>Budget in ${config.currency} · test credits<input type="number" name="budget" required min="${Math.max(config.minBudget, config.minimumDeposit)}" max="${config.maxBudget}"></label>
    ${today ? "" : `<label>Date<input type="date" name="date" required min="${localDay(Date.now()+86400000)}"></label>`}
    <label>Start time ${today ? "today " : ""}(Manila)<input type="time" name="time" required></label>`)}
    </details>`;
  const url = page => `/dashboard/bookings?mode=${m.mode}&amp;page=${page}`;
  return `<section class="market"><h2>My bookings</h2>
    <p>All times are in Manila. After acceptance, the client funds the milestone before work begins.</p>
    ${config.fee && client ? `<p>New requests deduct ${config.fee}% from the freelancer’s award in test credits.</p>` : ""}
    <div class="period">${[["","All"],["today","Same-day"],["scheduled","Scheduled"]].map(([k,v]) =>
      `<a href="/dashboard/bookings?mode=${k}" ${k === m.mode ? 'aria-current="page"' : ""}>${v}</a>`).join("")}</div>
    <div class="market-list">${m.rows.map(row => {
      const id = client ? row.invited : row.owner;
      const view = m.profiles.get(id);
      const hidden = `<input type="hidden" name="job" value="${row._id}">`;
      return `<article class="panel"><strong>${esc(row.state)}</strong><h2>${esc(row.title)}</h2>
        <p>${when(row.starts)} · ${esc(row.currency)} ${row.budget}</p>
        <p>${view ? privacy.link(view, esc) : "Private profile"}${view?.showRating ? " · " + (m.ratings.get(id) || "No ratings yet") : ""}</p><p>${esc(row.brief)}</p>
        ${row.state === "Requested" ? client ? action("withdrawBooking","Withdraw request",hidden) :
          action("acceptBooking","Accept booking",hidden) + action("declineBooking","Decline",hidden) :
          ["Withdrawn","Expired","Declined"].includes(row.state) ? "" : '<a href="/dashboard/contracts">Work &amp; milestones →</a>'}</article>`;
    }).join("") || '<article class="panel">No bookings in this view.</article>'}</div>
    ${m.page > 1 ? `<a href="${url(m.page-1)}">Previous</a>` : ""} ${m.more ? `<a href="${url(m.page+1)}">Next</a>` : ""}
    <p><a href="/dashboard/preferences#location">Manage location and booking preferences</a></p>
    ${client ? `<h2>Find a freelancer</h2><div class="market-list provider-list">${m.providers.map(p =>
      `<article class="panel" id="provider-${p.id}"><h2>${esc(p.name)}</h2>${privacy.link(p, esc, "View freelancer profile")}
        ${p.showRating ? `<p><strong>${m.ratings.get(p.id) || "No ratings yet"}</strong></p>` : ""}
        ${p.city ? `<p>${p.local ? "Recommended nearby · " : ""}${esc(p.city)}</p>` : ""}
        <p>${esc(p.jobSkills || "")}</p>${request(p,true)}${request(p,false)}</article>`).join("") ||
        "<p>No freelancers are accepting direct bookings yet.</p>"}</div>` : ""}
    </section>`;
}
module.exports = { load, submit, render, scores, reputation, cityKey };
