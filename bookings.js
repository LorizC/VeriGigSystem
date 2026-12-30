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
  // Whole projects and bookings, never single milestones: a multi-milestone project counts once,
  // after every milestone is completed. The last escrow event records actual completion, since
  // rating edits change updatedAt.
  const finishedStates = ["Completed", "Resolved"];
  const [result] = await Job.aggregate([
    { $match: { [client ? "owner" : "worker"]: id, parent: null, state: { $in: ["Completed", "Assigned"] } } },
    { $lookup: { from: Job.collection.name, let: { project: { $toString: "$_id" } }, as: "parts", pipeline: [
      { $match: { $expr: { $eq: ["$parent", "$$project"] } } },
      { $project: { state: 1, rating: 1, clientRating: 1, at: { $arrayElemAt: ["$chain.at", -1] } } }] } },
    { $match: { $or: [{ state: "Completed" },
      { "parts.0": { $exists: true }, parts: { $not: { $elemMatch: { state: { $nin: finishedStates } } } } }] } },
    { $project: {
      title: 1,
      completed: { $cond: [{ $eq: ["$state", "Assigned"] }, { $max: "$parts.at" }, { $arrayElemAt: ["$chain.at", -1] }] },
      kind: { $cond: ["$bookingType", "Booking", { $cond: [{ $gt: [{ $size: "$parts" }, 1] },
        { $concat: ["Project · ", { $toString: { $size: "$parts" } }, " milestones"] }, "Project"] }] },
      // A project's own rating, or the average of ratings given to its milestones before projects were rated.
      ...(showRating ? { stars: { $round: [{ $ifNull: [client ? "$clientRating" : "$rating", { $avg: client ? "$parts.clientRating" : "$parts.rating" }] }, 1] } } : {}),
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
  // Summary numbers and the next booking, for the page's metrics and side card.
  const mine = { [client ? "owner" : "invited"]: me, invited: { $exists: true }, starts: { $exists: true } };
  const running = ["Awaiting deposit", "In progress", "Submitted", "Revision requested", "Disputed"];
  const [[stats = {}], next] = await Promise.all([
    Job.aggregate([{ $match: mine }, { $group: { _id: null,
      requested: { $sum: { $cond: [{ $eq: ["$state", "Requested"] }, 1, 0] } },
      active: { $sum: { $cond: [{ $in: ["$state", running] }, 1, 0] } },
      completed: { $sum: { $cond: [{ $eq: ["$state", "Completed"] }, 1, 0] } },
      value: { $sum: { $cond: [{ $in: ["$state", [...running, "Completed"]] }, "$budget", 0] } } } }]),
    Job.findOne({ ...mine, starts: { $gt: now }, state: { $in: ["Requested", "Awaiting deposit", "In progress"] } })
      .select("title owner invited starts state budget currency").sort({ starts: 1 }).lean()]);
  if (next && !profiles.has(client ? next.invited : next.owner))
    for (const [id, view] of await privacy.profiles(Job, user, [client ? next.invited : next.owner], { directory: client })) profiles.set(id, view);
  // With the Sepolia escrow on, accepting a booking needs both wallets linked (chain-escrow.hireWallets).
  const wallets = await require("./chain-escrow").linked([user.id, ...rows.map(row => client ? row.invited : row.owner)]);
  return { bookings: true, wallets, search, rows, providers, ratings, page, more, mode, profiles, prefill, files, schedule, week, weekStart, stats, next, query: { mode, q: query.q } };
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
  // Accepting is the hire: with the Sepolia escrow on, both wallets are saved now (chain-escrow.js).
  let wallets = { set: {} };
  if (accepting) {
    const request = await Job.findOne({ _id: body.job, invited: user.id, state: "Requested" }).select("owner").lean();
    if (!request) return res.sendStatus(409);
    wallets = await require("./chain-escrow").hireWallets(request.owner, user.id);
    if (wallets.problem) return res.status(409).send(wallets.problem);
  }
  let result;
  try {
    result = await Job.findOneAndUpdate({ _id: body.job, state: "Requested", starts: { $gt: new Date() },
      [client ? "owner" : "invited"]: user.id }, { $set: { state, ...(accepting && { worker: user.id, ...wallets.set }) } }, { returnDocument: "after" });
  } catch (error) {
    if (error.code === 11000) return res.status(409).send("You already have a booking at this start time.");
    throw error;
  }
  if (!result) return res.sendStatus(409);
  // TESTING ONLY, NOT FINAL: an accepted booking teaches the AI (skill-learning.js).
  if (accepting) await require("./skill-learning").booked(config, result);
  await req.notify(client ? result.invited : result.owner, "jobAlerts", result.title + " · " + state);
  if (body.from === "dashboard") return done("", accepting ? "Booking accepted. The client can now fund escrow." : "Booking declined.");
  return done("bookings", "Booking updated.");
}

function render({ market: m, user, esc, csrf, config }, icon) {
  const client = user.role === "client";
  const fp = require("./freelancer-pages");
  const { pill, intro, metric } = fp.helpers;
  const currency = config.currency;
  const money = (value, cur) => fp.money(value || 0, cur || currency);
  const stats = m.stats || {};
  const hidden = (name, value) => `<input type="hidden" name="${name}" value="${esc(String(value))}">`;
  const action = (id, key, text, cls, confirm) => `<form method="post" action="/dashboard/jobs">${hidden("csrf", csrf)}${hidden("job", id)}
    <button class="vg-btn small ${cls}" name="action" value="${key}"${confirm ? ` data-confirm="${esc(confirm)}"` : ""}>${text}</button></form>`;
  const tone = { Requested: "gold", "Awaiting deposit": "blue", "In progress": "blue", Submitted: "gold", "Revision requested": "gold",
    Disputed: "red", Completed: "mint", Withdrawn: "", Declined: "", Expired: "" };
  const label = row => row.state === "Requested" ? (client ? "Waiting for the freelancer" : "Waiting for your answer") : row.state;
  // Sepolia escrow: accepting opens the escrow, so both wallets must be linked first.
  const accept = row => !m.wallets ? action(row._id, "acceptBooking", "Accept booking", "")
    : !m.wallets.has(String(user.id)) ? '<a class="vg-btn small" href="/dashboard/account#wallet">Link a wallet to accept →</a>'
    : !m.wallets.has(String(row.owner)) ? '<span class="vg-btn small" aria-disabled="true">Accept booking</span><small class="vg-hint">Waiting for the client to link a wallet.</small>'
    : action(row._id, "acceptBooking", "Accept booking", "");
  const clientWalletHint = row => client && row.state === "Requested" && m.wallets && !m.wallets.has(String(user.id))
    ? '<p class="vg-hint">Link a wallet (MetaMask or email) on your <a href="/dashboard/account#wallet">account page</a> so the freelancer can accept: escrow runs on Sepolia.</p>' : "";
  const card = row => {
    const id = client ? row.invited : row.owner;
    const person = m.profiles.get(id);
    const open = row.state === "Requested" && row.starts > new Date();
    const ended = ["Withdrawn", "Expired", "Declined"].includes(row.state);
    const actions = row.state === "Requested"
      ? client ? (open ? `<button type="button" class="vg-btn light small" data-dialog="edit-booking-${row._id}">Edit request</button>` : "") +
          action(row._id, "withdrawBooking", "Withdraw request", "light danger", "Withdraw this booking request?")
        : (open ? `<button type="button" class="vg-btn light small" data-dialog="revise-booking-${row._id}">Request changes</button>` : "") +
          action(row._id, "declineBooking", "Decline", "light", "Decline this booking request?") + accept(row)
      : ended || ["Completed", "Resolved", "Dropped"].includes(row.state) ? "" : '<a class="vg-btn light small" href="/dashboard/contracts">Open in Escrow →</a>';
    return `<article class="vg-card vg-booking${ended ? " is-ended" : ""}" id="booking-${row._id}">
      <div class="vg-rowline vg-between"><div class="vg-booking-title"><small>${row.bookingType === "today" ? "Same-day booking" : "Scheduled booking"}</small>
        <h2 title="${esc(row.title)}">${esc(row.title)}</h2></div>
        <div class="vg-booking-money"><b>${money(row.budget, row.currency)}</b>${pill(esc(label(row)), tone[row.state] ?? "blue")}</div></div>
      <div class="vg-booking-meta"><span>${icon("Calendar")}<time datetime="${row.starts.toISOString()}">${when(row.starts)}</time></span>
        <span>${icon("profile")}${client ? "Freelancer" : "Client"}: ${person ? privacy.link(person, esc) : "Private profile"}</span>
        ${person?.showRating ? `<span>${m.ratings.get(id) || "No ratings yet"}</span>` : ""}</div>
      ${row.brief ? `<p class="vg-booking-brief">${esc(row.brief)}</p>` : ""}
      ${clientWalletHint(row)}
      ${row.state === "Requested" && row.changeRequest?.note ? `<div class="work-revision"><b>${client ? "The freelancer asked for changes" : "You asked for changes"} · ${when(row.changeRequest.at)}</b><p>${esc(row.changeRequest.note)}</p>
        <small>${client ? "Edit the request to send it back. Your edit clears this note." : "Waiting for the client to edit the request."}</small></div>`
        : row.state === "Requested" && row.edited ? `<p class="work-edited">Edited by the client · ${when(row.edited)}</p>` : ""}${require("./attachments").links((row.files || []).map(id => m.files?.get(String(id))).filter(Boolean), esc, { from: person?.name || "Private profile", about: row.title })}
      ${actions ? `<div class="vg-booking-actions">${actions}</div>` : ""}
      ${open ? client ? editDialog(row, { config, csrf, icon, esc }) : reviseDialog(row, { csrf, icon, esc }) : ""}</article>`;
  };
  // Filters: booking type chips and a title search, like the other workspace pages.
  const q = m.search ? "&q=" + encodeURIComponent(m.search) : "";
  const tabs = [["", "All"], ["today", "Same-day"], ["scheduled", "Scheduled"]].map(([key, text]) =>
    `<a class="vg-chip" href="/dashboard/bookings?mode=${key}${esc(q)}" ${m.mode === key ? 'aria-current="page"' : ""}>${text}</a>`).join("");
  const filters = `<div class="vg-card vg-booking-tools"><div class="vg-chips" role="group" aria-label="Filter bookings">${tabs}</div>
    <form role="search" action="/dashboard/bookings">${hidden("mode", m.mode || "")}
      <input type="search" name="q" value="${esc(m.search || "")}" placeholder="Search booking titles" aria-label="Search booking titles" maxlength="60">
      <button class="vg-btn small">Search</button>${m.search ? `<a class="vg-btn light small" href="/dashboard/bookings?mode=${m.mode || ""}">Clear</a>` : ""}</form></div>`;
  const pageLink = (page, text) => `<a class="vg-btn light small" href="/dashboard/bookings?mode=${m.mode || ""}${esc(q)}&amp;page=${page}">${text}</a>`;
  const pagination = m.page > 1 || m.more ? `<nav class="vg-booking-pages" aria-label="Pages">${m.page > 1 ? pageLink(m.page - 1, "← Previous") : "<span></span>"}
    <small>Page ${m.page}</small>${m.more ? pageLink(m.page + 1, "Next →") : "<span></span>"}</nav>` : "";
  const filtered = m.search || m.mode || m.page > 1;
  const empty = `<article class="vg-card vg-empty-card"><h2>${filtered ? "No matching results" : "No bookings yet"}</h2>
    <p class="vg-empty">${filtered ? "Try a different search or filter." : client ? "Find a verified freelancer and book them with escrow." : "Requests from clients will appear here."}</p>
    <a class="vg-btn small" href="${filtered ? "/dashboard/bookings" : client ? "/dashboard/talent" : "/dashboard/preferences#location"}">${filtered ? "Reset filters" : client ? "Find Verified Talent" : "Booking preferences"}</a></article>`;
  // Right column: the next booking, how bookings work, and preferences.
  const next = m.next, nextPerson = next && m.profiles.get(client ? next.invited : next.owner);
  const nextCard = `<article class="vg-card vg-next-booking"><h2>Next booking</h2>${next ? `
      <div class="vg-next-when"><b>${next.starts.toLocaleDateString("en-PH", { timeZone: "Asia/Manila", weekday: "short", month: "short", day: "numeric" })}</b>
        <span>${next.starts.toLocaleTimeString("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" })} · Manila</span></div>
      <p><b title="${esc(next.title)}">${esc(next.title)}</b><small>${nextPerson ? esc(nextPerson.name) : "Private profile"} · ${money(next.budget, next.currency)}</small></p>
      ${pill(esc(label(next)), tone[next.state] ?? "blue")}
      <a class="vg-btn light small" href="#booking-${next._id}">View booking</a>` : '<p class="vg-hint">No upcoming bookings.</p>'}</article>`;
  const steps = client
    ? ["Request a booking from a freelancer’s profile or Find Verified Talent.", "The freelancer accepts, declines or asks for changes.", "Fund the booking in escrow with test credits.", "Approve the delivery to release payment, then rate the freelancer."]
    : ["Clients request a time, budget and details.", "Accept, decline, or ask for changes before accepting.", "The client funds escrow before you start.", "Deliver the work; approval releases your payout."];
  const side = `${nextCard}
    <article class="vg-card"><h2>How bookings work</h2><ol class="vg-steps-list">${steps.map(t => `<li>${t}</li>`).join("")}</ol></article>
    <article class="vg-card"><h2>Booking preferences</h2><p class="vg-hint">All times are in Manila. ${client ? "Set your city so nearby freelancers show first." : "Choose whether clients can book you, and where you work."}</p>
      <a class="vg-btn light small" href="/dashboard/preferences#location">Open preferences</a>
      ${client ? '<a class="vg-btn small" href="/dashboard/talent">Find Verified Talent</a>' : ""}</article>`;
  return `<section class="vg-home vg-page vg-bookings">
    ${intro("Bookings", client ? "Book verified freelancers for a set time. Accepted bookings are funded in escrow before work starts." : "Booking requests from clients. Accept the ones that fit; clients fund escrow before you start.", pill("Manila time", "mint"))}
    <div class="vg-metrics three">
      ${metric(client ? "Waiting for Freelancers" : "Waiting for Your Answer", String(stats.requested || 0), `${stats.requested === 1 ? "request" : "requests"} not answered yet`, "gold")}
      ${metric("Active Bookings", String(stats.active || 0), "Accepted and running in escrow", "blue", "/dashboard/contracts")}
      ${metric(client ? "Booked Value" : "Booking Earnings", money(stats.value), `${stats.completed || 0} completed ${stats.completed === 1 ? "booking" : "bookings"}`, "mint")}
    </div>
    <div class="vg-columns">
      <div class="vg-booking-main">${timetable(m, client, esc)}${filters}
        <div class="vg-booking-list">${m.rows.map(card).join("") || empty}</div>${pagination}</div>
      <div class="vg-side">${side}</div>
    </div>${fp.helpers.confirmDialog()}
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
