const mongoose = require("mongoose");
const { profileCity } = require("./input-rules");
const privacy = require("./market-privacy");
const work = require("./work-ui");
const publicRoles = ["freelancer", "client"];
const cityKey = value => (value || "").normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
const localDay = date => new Date(+date + 8 * 3600000).toISOString().slice(0, 10);
const when = date => date.toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" });

async function ratingRows(Job, ids, client) {
  const side = client ? "owner" : "worker";
  const field = client ? "clientRating" : "rating";
  return Job.aggregate([
    // Ratings sit on completed or dropped work, and on a multi-milestone project ("Assigned").
    { $match: { state: { $in: ["Completed", "Dropped", "Assigned"] }, [side]: { $in: ids }, [field]: { $gte: 1, $lte: 5 } } },
    { $group: { _id: "$" + side, stars: { $avg: "$" + field }, count: { $sum: 1 } } },
  ]);
}

async function reputation(Job, id, client) {
  return (await ratingRows(Job, [id], client))[0];
}

async function workHistory(Job, id, client, requestedPage, showRating) {
  const size = 5;
  const page = typeof requestedPage === "string" && /^[1-9]\d{0,4}$/.test(requestedPage) ? Number(requestedPage) : 1;
  // Rating edits change updatedAt. The last escrow event records actual completion.
  const [result] = await Job.aggregate([
    { $match: { [client ? "owner" : "worker"]: id, state: "Completed" } },
    { $project: {
      title: 1, completed: { $arrayElemAt: ["$chain.at", -1] },
      kind: { $cond: ["$bookingType", "Booking", { $cond: ["$parent", "Milestone", "Project"] }] },
      ...(showRating ? { stars: client ? "$clientRating" : "$rating" } : {}),
    } },
    { $facet: {
      count: [{ $count: "total" }],
      rows: [{ $sort: { completed: -1, _id: -1 } }, { $skip: (page - 1) * size }, { $limit: size }, { $unset: "_id" }],
    } },
  ]);
  const total = result.count[0]?.total || 0;
  return { rows: result.rows, total, page, pages: Math.ceil(total / size) };
}

async function scores(Job, ids, client = false) {
  const rows = await ratingRows(Job, ids, client);
  return new Map(rows.map(row => [row._id, "★ " + (Math.round(row.stars * 10) / 10).toFixed(1) + "/5 · " + row.count + (row.count === 1 ? " rating" : " ratings")]));
}

async function load(Job, user, section, query, config) {
  const client = user.role === "client";
  if (section === "account") {
    const [score, history] = await Promise.all([
      reputation(Job, user.id, client), workHistory(Job, user.id, client, query.historyPage, true),
    ]);
    return { reputation: score, history };
  }
  const mode = ["today", "scheduled"].includes(query.mode) ? query.mode : "";
  const filter = { [client ? "owner" : "invited"]: user.id, starts: { $exists: true } };
  if (client) filter.invited = { $exists: true };
  if (mode) filter.bookingType = mode;
  const now = new Date();
  await Job.updateMany({ ...filter, state: "Requested", starts: { $lte: now } }, { $set: { state: "Expired" } });
  const search = work.searchFilter(filter, query.q, ["title"]);
  const page = /^[1-9]\d{0,4}$/.test(String(query.page)) ? Number(query.page) : 1;
  const rows = await Job.find(filter).select("title owner invited starts state budget currency brief bookingType files offering changeRequest edited")
    .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 10).limit(11).lean();
  const more = rows.length > 10;
  if (more) rows.pop();
  // The weekly timetable: Monday to Sunday in Manila, a few weeks back or ahead.
  const week = /^-?\d{1,2}$/.test(String(query.week)) ? Math.max(-8, Math.min(26, Number(query.week))) : 0;
  const monday = new Date(Date.now() + 8 * 3600000);
  monday.setUTCHours(0, 0, 0, 0);
  const weekStart = new Date(+monday - ((monday.getUTCDay() + 6) % 7) * 86400000 + week * 7 * 86400000 - 8 * 3600000);
  const weekEnd = new Date(+weekStart + 7 * 86400000);
  const { [client ? "owner" : "invited"]: me } = filter;
  const schedule = await Job.find({ [client ? "owner" : "invited"]: me, invited: { $exists: true }, starts: { $gte: weekStart, $lt: weekEnd },
    state: { $nin: ["Withdrawn", "Expired", "Declined"] } }).select("title owner invited starts state budget currency bookingType").sort({ starts: 1 }).limit(100).lean();
  const profiles = await privacy.profiles(Job, user, [...rows, ...schedule].map(row => client ? row.invited : row.owner), { directory: client });
  const providers = [...profiles.values()].filter(p => p.bookable);
  const local = p => config.recommendations && user.city && cityKey(user.city) === cityKey(p.city);
  for (const p of providers) p.local = !!local(p);
  providers.sort((a,b) => Number(b.local) - Number(a.local) || a.name.localeCompare(b.name));
  const ratings = await scores(Job, [...profiles.values()].filter(p => p.showRating).map(p => p.id), !client);
  // "Book with Escrow" on a skill offering opens the request form for that offering.
  let prefill = null;
  if (client && typeof query.offering === "string" && /^[a-f0-9]{24}$/.test(query.offering)) {
    const offering = await require("./offerings").Offering.findOne({ _id: query.offering, state: "Live" }).lean();
    const provider = offering && (profiles.get(offering.owner) || (await privacy.profiles(Job, user, [offering.owner], { directory: true })).get(offering.owner));
    if (provider?.bookable) {
      prefill = { offering: String(offering._id), worker: offering.owner, title: offering.title.slice(0, 90), budget: offering.price, name: provider.name };
      if (!providers.some(p => p.id === provider.id)) providers.unshift(provider);
    }
  }
  const files = new Map((await require("./attachments").describe(rows.flatMap(r => r.files || []))).map(f => [String(f.id), f]));
  return { bookings: true, search, rows, providers, ratings, page, more, mode, profiles, prefill, files, schedule, week, weekStart, query: { mode, q: query.q } };
}

async function submit(Job, req, res, done) {
  const { user, config, body } = req;
  if (!publicRoles.includes(user.role)) return res.sendStatus(403);
  const client = user.role === "client";
  const User = mongoose.model("User");
  const text = (v, max) => typeof v === "string" && v.trim().length <= max ? v.trim() : "";
  const valid = id => typeof id === "string" && /^[a-f0-9]{24}$/.test(id);
  if (body.action === "preferences") {
    const city = profileCity(body.city);
    if (city === null) return res.sendStatus(400);
    const fields = { city };
    if (!client) fields.bookable = body.bookable === "on";
    await User.updateOne({ _id: user.id, role: { $in: publicRoles } }, { $set: fields, $unset: { matchCache: 1 } });
    return done("preferences#location", "Marketplace preferences saved.");
  }
  // Title, details, budget and start time: checked the same way for a new request and an edit.
  function terms() {
    const title = text(body.title, 90), brief = text(body.note, 1000);
    const { descriptionProblem, titleProblem } = require("./public/listing-rules");
    const problem = (title && titleProblem(title) && "Project title: " + titleProblem(title)) ||
      (brief && descriptionProblem(brief, { min: 10, max: 1000 }) && "Project details: " + descriptionProblem(brief, { min: 10, max: 1000 }));
    if (problem) return { error: [400, problem] };
    const budget = Number(text(body.budget, 8));
    if (!title || !brief || !Number.isInteger(budget) || budget < Math.max(config.minBudget, config.minimumDeposit, 1) || budget > config.maxBudget ||
      !["today", "scheduled"].includes(body.mode)) return { error: [400, "Fill in the title, details, a whole-number budget and the booking type."] };
    const now = new Date(), today = localDay(now);
    const date = body.mode === "today" ? today : text(body.date, 10);
    const time = text(body.time, 5);
    const starts = new Date(date + "T" + time + ":00+08:00");
    if (!/^\d{4}-\d\d-\d\d$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
      !(starts > now) || localDay(starts) !== date || (body.mode === "scheduled" && date <= today))
      return { error: [400, "Choose a future time today or a later scheduled date in Manila time."] };
    return { title, brief, budget, starts, now };
  }
  if (client && body.action === "editBooking") {
    if (!valid(body.job)) return res.sendStatus(400);
    const t = terms();
    if (t.error) return res.status(t.error[0]).send(t.error[1]);
    const current = await Job.findOne({ _id: body.job, owner: user.id, state: "Requested", starts: { $gt: t.now } }).select("offering invited").lean();
    if (!current) return res.status(409).send("This request can't be edited: it was already answered, withdrawn or has started.");
    if (current.offering) {
      const offering = await require("./offerings").Offering.findOne({ _id: current.offering }).select("price").lean();
      if (offering && t.budget < offering.price) return res.status(400).send("The budget must be at least the offering's starting price.");
    }
    let result;
    try {
      result = await Job.findOneAndUpdate({ _id: body.job, owner: user.id, state: "Requested", starts: { $gt: new Date() } },
        { $set: { title: t.title, brief: t.brief, budget: t.budget, starts: t.starts, bookingType: body.mode, edited: new Date() }, $unset: { changeRequest: 1 } },
        { returnDocument: "after" });
    } catch (error) {
      if (error.code === 11000) return res.status(409).send("You already have a booking at this start time.");
      throw error;
    }
    if (!result) return res.sendStatus(409);
    await req.notify(result.invited, "jobAlerts", "Booking request updated: " + result.title + " · " + when(result.starts));
    return done("bookings", "Booking request updated. The freelancer has been told.");
  }
  if (!client && body.action === "reviseBooking") {
    if (!valid(body.job)) return res.sendStatus(400);
    const note = text(body.note, 500);
    const problem = require("./public/listing-rules").descriptionProblem(note, { min: 10, max: 500 });
    if (!note || problem) return res.status(400).send("Changes: " + (problem || "Say what should change, in 10 to 500 characters."));
    const result = await Job.findOneAndUpdate({ _id: body.job, invited: user.id, state: "Requested", starts: { $gt: new Date() } },
      { $set: { changeRequest: { note, at: new Date() } } }, { returnDocument: "after" });
    if (!result) return res.status(409).send("This request can't be revised: it was already answered, withdrawn or has started.");
    await req.notify(result.owner, "jobAlerts", "Changes requested for " + result.title);
    return done("bookings", "Change request sent. The client can edit the booking and send it back.");
  }
  if (client && body.action === "book") {
    const t = terms();
    if (t.error) return res.status(t.error[0]).send(t.error[1]);
    const { title, brief, budget, starts, now } = t;
    const attachments = require("./attachments");
    const files = attachments.ids(body.files);
    if (!files || !await attachments.unclaimed(user.id, files)) return res.status(400).send("Attach the files again: one of them is no longer available.");
    if (!valid(body.worker) || body.worker === user.id) return res.sendStatus(400);
    const profiles = await privacy.profiles(Job, user, [body.worker]);
    if (!profiles.get(body.worker)?.bookable) return res.sendStatus(409);
    let offering;
    if (body.offering) {
      offering = typeof body.offering === "string" && /^[a-f0-9]{24}$/.test(body.offering) &&
        await require("./offerings").Offering.findOne({ _id: body.offering, owner: body.worker, state: "Live" }).lean();
      if (!offering) return res.status(409).send("This skill offering is no longer available.");
      if (budget < offering.price) return res.status(400).send("The budget must be at least the offering's starting price.");
    }
    if (config.maxJobs && await Job.countDocuments({ owner: user.id, $or: [{ state: "Requested", starts: { $gt: now } }, { state: "Open" }] }) >= config.maxJobs)
      return res.status(409).send("Close an open listing or withdraw a pending request first.");
    const created = await Job.create({ owner: user.id, invited: body.worker, title, brief, budget, currency: config.currency, files,
      fee: config.fee, skills: offering ? offering.category : "Direct booking", starts, bookingType: body.mode, state: "Requested",
      ...(offering && { offering: String(offering._id), category: offering.category }) });
    await attachments.claim(user.id, files, created._id);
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
  if (body.from === "dashboard") return done("", accepting ? "Booking accepted. The client can now fund escrow." : "Booking declined.");
  return done("bookings", "Booking updated.");
}

function render({ market: m, user, esc, csrf, config }, icon) {
  const client = user.role === "client";
  const { filters, pagination } = work.toolbar("bookings", m, esc);
  const action = (id, key, text) => `<form method="post" action="/dashboard/jobs">
    <input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="job" value="${id}">
    <button class="${key === "acceptBooking" ? "work-primary" : "work-secondary"}" name="action" value="${key}">${text}</button></form>`;
  const card = row => {
    const id = client ? row.invited : row.owner;
    const person = m.profiles.get(id);
    const open = row.state === "Requested" && row.starts > new Date();
    const actions = row.state === "Requested" ? client ? (open ? `<button type="button" class="work-secondary" data-dialog="edit-booking-${row._id}">Edit request</button>` : "") + action(row._id,"withdrawBooking","Withdraw request") :
      (open ? `<button type="button" class="work-secondary" data-dialog="revise-booking-${row._id}">Request changes</button>` : "") +
      action(row._id,"acceptBooking","Accept booking") + action(row._id,"declineBooking","Decline") :
      ["Withdrawn","Expired","Declined"].includes(row.state) ? "" : '<a href="/dashboard/contracts">Work &amp; milestones →</a>';
    return `<article class="panel work-card">
      ${work.heading(row, row.bookingType === "today" ? "Same-day" : "Scheduled", esc, config)}
      <div class="work-meta"><span>${icon("Calendar")}<time datetime="${row.starts.toISOString()}">${when(row.starts)}</time></span>
        <span>${icon("profile")}${person ? privacy.link(person, esc) : "Private profile"}</span>
        ${person?.showRating ? m.ratings.get(id) || "No ratings yet" : ""}</div>
      <p class="work-brief">${esc(row.brief)}</p>
      ${row.state === "Requested" && row.changeRequest?.note ? `<div class="work-revision"><b>${client ? "The freelancer asked for changes" : "You asked for changes"} · ${when(row.changeRequest.at)}</b><p>${esc(row.changeRequest.note)}</p>
        <small>${client ? "Edit the request to send it back. Your edit clears this note." : "Waiting for the client to edit the request."}</small></div>`
        : row.state === "Requested" && row.edited ? `<p class="work-edited">Edited by the client · ${when(row.edited)}</p>` : ""}${require("./attachments").links((row.files || []).map(id => m.files?.get(String(id))).filter(Boolean), esc, { from: person?.name || "Private profile", about: row.title })}
      ${actions ? `<div class="work-actions">${actions}</div>` : ""}
      ${open ? client ? editDialog(row, { config, csrf, icon, esc }) : reviseDialog(row, { csrf, icon, esc }) : ""}</article>`;
  };
  return `<section class="market work-page">
    ${timetable(m, client, esc)}
    <div class="work-top"><p>${icon("clock")} All times are in Manila. Clients fund accepted bookings before work starts.</p>
      <a href="/dashboard/preferences#location">${icon("settings")} Booking preferences</a></div>
    ${filters}
    <div class="market-list">${m.rows.map(card).join("") || work.empty("bookings",m,client,icon)}</div>${pagination}
    </section>`;
}

// The weekly timetable at the top of Bookings: one column a day, each booking at its start time.
const stateTone = { Requested: "gold", "Awaiting deposit": "blue", "In progress": "green", Submitted: "violet", "Revision requested": "gold", Disputed: "red", Completed: "grey" };
function timetable(m, client, esc) {
  if (!m.weekStart) return "";
  const link = week => { const q = new URLSearchParams(); if (m.query.mode) q.set("mode", m.query.mode); if (m.query.q) q.set("q", String(m.query.q).slice(0, 80));
    if (week) q.set("week", week); const t = q.toString(); return "/dashboard/bookings" + (t ? "?" + t : "") + "#schedule"; };
  const fmt = (d, o) => d.toLocaleDateString("en-PH", { timeZone: "Asia/Manila", ...o });
  const today = localDay(new Date());
  const days = Array.from({ length: 7 }, (_, i) => new Date(+m.weekStart + i * 86400000));
  const last = days[6];
  const sameMonth = fmt(days[0], { month: "short" }) === fmt(last, { month: "short" });
  const range = fmt(days[0], { month: "short", day: "numeric" }) + " – " + (sameMonth ? fmt(last, { day: "numeric" }) : fmt(last, { month: "short", day: "numeric" })) + ", " + fmt(last, { year: "numeric" });
  const column = day => {
    const key = localDay(day);
    const items = m.schedule.filter(row => localDay(row.starts) === key);
    return `<div class="tt-day${key === today ? " is-today" : ""}${key < today ? " is-past" : ""}">
      <div class="tt-date"><span>${fmt(day, { weekday: "short" })}</span><b>${fmt(day, { day: "numeric" })}</b></div>
      ${items.map(row => { const person = m.profiles.get(client ? row.invited : row.owner);
        return `<div class="tt-item tt-${stateTone[row.state] || "grey"}" title="${esc(row.title)} · ${esc(row.state)}">
          <time datetime="${row.starts.toISOString()}">${row.starts.toLocaleTimeString("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" })}</time>
          <b>${esc(row.title)}</b><small>${person ? esc(person.name) : "Private profile"}</small><span>${esc(row.state)}</span></div>`; }).join("") || '<p class="tt-free">Free</p>'}
    </div>`;
  };
  return `<div class="panel tt" id="schedule">
    <div class="tt-head"><div><h2>Schedule</h2><p>${range} · ${m.schedule.length} ${m.schedule.length === 1 ? "booking" : "bookings"} · Manila time</p></div>
      <nav class="tt-nav" aria-label="Week"><a href="${link(m.week - 1)}" aria-label="Previous week">‹</a>
        <a href="${link(0)}"${m.week === 0 ? ' aria-current="true"' : ""}>This week</a><a href="${link(m.week + 1)}" aria-label="Next week">›</a></nav></div>
    <div class="tt-grid">${days.map(column).join("")}</div>
    <div class="tt-legend">${["Requested", "Awaiting deposit", "In progress", "Submitted", "Completed"].map(s => `<span class="tt-${stateTone[s]}">${s}</span>`).join("")}</div>
  </div>`;
}

// Manila date and time of a booking's start, for the edit form.
const manila = d => { const t = new Date(d.getTime() + 8 * 3600000).toISOString(); return [t.slice(0, 10), t.slice(11, 16)]; };

function editDialog(row, { config, csrf, icon, esc }) {
  const [date, time] = manila(row.starts);
  const scheduled = row.bookingType === "scheduled";
  return `<dialog class="booking-edit" id="edit-booking-${row._id}" aria-labelledby="edit-booking-${row._id}-title">
    <div class="work-heading"><h2 id="edit-booking-${row._id}-title">Edit booking request</h2><button type="button" data-dismiss aria-label="Close">${icon("close")}</button></div>
    ${row.changeRequest?.note ? `<div class="work-revision"><b>The freelancer asked for changes</b><p>${esc(row.changeRequest.note)}</p></div>` : ""}
    <form class="grant" method="post" action="/dashboard/jobs">
      <input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="job" value="${row._id}"><input type="hidden" name="return" value="/dashboard/bookings">
      <label>Project title<input name="title" type="text" required minlength="5" maxlength="90" value="${esc(row.title)}" data-listing-rules="title" data-min="5" data-max="90"></label>
      <label>Project details<textarea name="note" required maxlength="1000" rows="4" data-listing-rules data-min="10" data-max="1000">${esc(row.brief)}</textarea></label>
      <label>Budget in ${config.currency} · test credits<input type="number" name="budget" required step="1" min="${Math.max(1, config.minBudget, config.minimumDeposit)}" max="${config.maxBudget}" value="${row.budget}"></label>
      <label>Booking type<select name="mode"><option value="today"${scheduled ? "" : " selected"}>Same-day booking</option><option value="scheduled"${scheduled ? " selected" : ""}>Schedule for later</option></select></label>
      <div class="work-time"><label${scheduled ? "" : " hidden"}>Date<input type="date" name="date" required${scheduled ? "" : " disabled"} min="${localDay(Date.now() + 86400000)}" value="${date}"></label>
      <label>Start time (Manila)<input type="time" name="time" required value="${time}"></label></div>
      <p>The freelancer is told about the change and answers the updated request. Files you attached stay with it.</p>
      <div class="work-actions"><button type="button" class="work-secondary" data-dismiss>Cancel</button><button class="work-primary" name="action" value="editBooking">Save changes</button></div>
    </form></dialog>`;
}

function reviseDialog(row, { csrf, icon, esc }) {
  return `<dialog class="booking-edit" id="revise-booking-${row._id}" aria-labelledby="revise-booking-${row._id}-title">
    <div class="work-heading"><h2 id="revise-booking-${row._id}-title">Request changes</h2><button type="button" data-dismiss aria-label="Close">${icon("close")}</button></div>
    <p>${esc(row.title)} · ${when(row.starts)}</p>
    <form class="grant" method="post" action="/dashboard/jobs">
      <input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="job" value="${row._id}"><input type="hidden" name="return" value="/dashboard/bookings">
      <label>What should change<textarea name="note" required maxlength="500" rows="4" data-listing-rules data-min="10" data-max="500"
        placeholder="For example a later start time, a higher budget for this scope, or details you need.">${esc(row.changeRequest?.note || "")}</textarea></label>
      <p>The request stays open. The client edits it and sends it back, then you accept or decline.</p>
      <div class="work-actions"><button type="button" class="work-secondary" data-dismiss>Cancel</button><button class="work-primary" name="action" value="reviseBooking">Send to client</button></div>
    </form></dialog>`;
}

module.exports = { load, submit, render, scores, reputation, workHistory, cityKey, ratingRows };
