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
    { $match: { state: "Completed", [side]: { $in: ids }, [field]: { $gte: 1, $lte: 5 } } },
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
  return new Map(rows.map(row => [row._id, Math.round(row.stars * 20) + "/100 · " + row.count + (row.count === 1 ? " rating" : " ratings")]));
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
  const rows = await Job.find(filter).select("title owner invited starts state budget currency brief bookingType files")
    .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 10).limit(11).lean();
  const more = rows.length > 10;
  if (more) rows.pop();
  const profiles = await privacy.profiles(Job, user, rows.map(row => client ? row.invited : row.owner), { directory: client });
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
  return { bookings: true, search, rows, providers, ratings, page, more, mode, profiles, prefill, files };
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
  if (client && body.action === "book") {
    const title = text(body.title, 90), brief = text(body.note, 1000);
    const { descriptionProblem, titleProblem } = require("./public/listing-rules");
    const problem = (title && titleProblem(title) && "Project title: " + titleProblem(title)) ||
      (brief && descriptionProblem(brief, { min: 10, max: 1000 }) && "Project details: " + descriptionProblem(brief, { min: 10, max: 1000 }));
    if (problem) return res.status(400).send(problem);
    const attachments = require("./attachments");
    const files = attachments.ids(body.files);
    if (!files || !await attachments.unclaimed(user.id, files)) return res.status(400).send("Attach the files again: one of them is no longer available.");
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
    const actions = row.state === "Requested" ? client ? action(row._id,"withdrawBooking","Withdraw request") :
      action(row._id,"acceptBooking","Accept booking") + action(row._id,"declineBooking","Decline") :
      ["Withdrawn","Expired","Declined"].includes(row.state) ? "" : '<a href="/dashboard/contracts">Work &amp; milestones →</a>';
    return `<article class="panel work-card">
      ${work.heading(row, row.bookingType === "today" ? "Same-day" : "Scheduled", esc, config)}
      <div class="work-meta"><span>${icon("Calendar")}<time datetime="${row.starts.toISOString()}">${when(row.starts)}</time></span>
        <span>${icon("profile")}${person ? privacy.link(person, esc) : "Private profile"}</span>
        ${person?.showRating ? m.ratings.get(id) || "No ratings yet" : ""}</div>
      <p class="work-brief">${esc(row.brief)}</p>${require("./attachments").links((row.files || []).map(id => m.files?.get(String(id))).filter(Boolean), esc, { from: person?.name || "Private profile", about: row.title })}
      ${actions ? `<div class="work-actions">${actions}</div>` : ""}</article>`;
  };
  const provider = p => `<article class="panel work-provider" id="provider-${p.id}">
    <div class="work-person"><span aria-hidden="true">${esc(p.name.charAt(0).toUpperCase())}</span>
      <div><h3>${esc(p.name)}</h3>${p.showRating ? m.ratings.get(p.id) || "No ratings yet" : ""}</div></div>
    ${p.city ? `<p>${p.local ? "Recommended nearby · " : ""}${esc(p.city)}</p>` : ""}
    ${p.jobSkills ? `<p>${esc(p.jobSkills)}</p>` : ""}
    <div class="work-actions">${privacy.link(p, esc, "View freelancer profile")}
      <button type="button" class="work-primary" data-provider="${p.id}" aria-haspopup="dialog">Request booking</button></div></article>`;
  return `<section class="market work-page">
    <div class="work-top"><p>${icon("clock")} All times are in Manila. Clients fund accepted bookings before work starts.</p>
      <a href="/dashboard/preferences#location">${icon("settings")} Booking preferences</a></div>
    ${filters}
    <div class="market-list">${m.rows.map(card).join("") || work.empty("bookings",m,client,icon)}</div>${pagination}
    ${client ? `<h2 id="freelancers">Find a freelancer</h2>
      ${m.providers.length ? `<div class="market-list provider-list">${m.providers.map(provider).join("")}</div>
      ${bookingDialog(config, csrf, icon, m.prefill, esc)}` : '<div class="panel">No freelancers are accepting direct bookings yet.</div>'}` : ""}
    </section>`;
}

function bookingDialog(config, csrf, icon, prefill, esc) {
  return `<dialog id="booking-request" aria-labelledby="booking-title" ${prefill ? `data-prefill="${esc(JSON.stringify(prefill))}"` : ""}>
    <div class="work-heading"><h2 id="booking-title">Request booking</h2><button type="button" data-dismiss aria-label="Close">${icon("close")}</button></div>
    <p id="booking-person"></p>
    <form class="grant" method="post" action="/dashboard/jobs">
      <input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="worker"><input type="hidden" name="offering">
      <label>Project title<input name="title" type="text" required maxlength="90" autofocus></label>
      <label>Deliverable and acceptance criteria<textarea name="note" required maxlength="1000" rows="3"></textarea></label>
      <label>Budget in ${config.currency} · test credits<input type="number" name="budget" required min="${Math.max(1,config.minBudget,config.minimumDeposit)}" max="${config.maxBudget}"></label>
      ${config.fee ? `<p>Service fee · ${config.fee}% of the freelancer’s award in test credits.</p>` : ""}
      <label>Booking type<select name="mode"><option value="today">Same-day booking</option><option value="scheduled">Schedule for later</option></select></label>
      <div class="work-time"><label hidden>Date<input type="date" name="date" required disabled min="${localDay(Date.now()+86400000)}"></label>
      <label>Start time (Manila)<input type="time" name="time" required></label></div>
      <div class="work-actions"><button type="button" data-dismiss>Cancel</button><button name="action" value="book">Request booking</button></div>
    </form></dialog>`;
}
module.exports = { load, submit, render, scores, reputation, workHistory, cityKey, ratingRows };
