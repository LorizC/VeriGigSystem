const estimate = require("./estimate");
const { matches } = require("./marketplace");
const { profiles } = require("./market-privacy");
const { greetingName } = require("./dashboard-pages");
const { verified } = require("./credentials");
const { list } = require("./system-settings");
const { short } = require("./wallet");

const active = ["Awaiting deposit", "In progress", "Submitted", "Revision requested", "Disputed"];
const credits = value => ((value || 0) / 100).toLocaleString("en-PH", { maximumFractionDigits: 2 });
const budget = job => Number(job.budget || 0).toLocaleString("en-PH", {
  style: "currency", currency: job.currency || "PHP", minimumFractionDigits: 0,
});

function summary(Job, worker) {
  // Includes multi-milestone projects for their rating; they have no escrow chain of their own.
  const scope = { worker };
  return Job.aggregate([
      { $match: scope },
      { $project: { state: 1, rating: 1, parent: 1, last: { $arrayElemAt: ["$chain", -1] } } },
      { $group: {
        _id: null,
        projects: { $addToSet: { $cond: [{ $in: ["$state", active] }, { $ifNull: ["$parent", "$_id"] }, null] } },
        locked: { $sum: "$last.locked" }, released: { $sum: "$last.released" },
        rating: { $avg: "$rating" }, reviews: { $sum: { $cond: [{ $gt: ["$rating", 0] }, 1, 0] } },
        completed: { $sum: { $cond: [{ $eq: ["$state", "Completed"] }, 1, 0] } },
      } },
    ]);
}

function metrics(stats) {
  const metric = (label, value, detail, color, path) => `<a class="vg-card vg-metric" href="/dashboard/${path}">
    ${label}<strong>${value}</strong><span class="vg-pill ${color}">${detail}</span></a>`;
  return `<div class="vg-metrics">
      ${metric("Active projects", (stats.projects?.filter(Boolean).length || 0) + " Active", (stats.completed || 0) + " milestones completed", "blue", "projects")}
      ${metric("Locked in Escrow", credits(stats.locked), "Test credits", "mint", "contracts")}
      ${metric("Total Earnings", credits(stats.released), "Released credits", "violet", "earnings")}
      ${metric("Average Rating", stats.rating ? stats.rating.toFixed(1) + " ★" : "—", (stats.reviews || 0) + " client reviews", "gold", "account")}
    </div>`;
}

async function load(Job, user, config, open) {

  const [suggestions, [stats = {}], rows, credential] = await Promise.all([
    matches(user, config),
    summary(Job, user.id),
    Job.find({ worker: user.id, state: { $in: active } }).sort({ updatedAt: -1 }).limit(40)
      .select("title owner budget currency state parent chain.locked chain.action chain.at applications.applicant applications.timeline worker hiredAt updatedAt bookingType starts offering milestones._id").lean(),
    verified(user.id),
  ]);
  const scores = new Map(suggestions.map(s => [s.id, s.score]));
  const parts = new Map(suggestions.filter(s => s.parts).map(s => [s.id, { ...s.parts, fit: s.fit }]));
  const available = { ...open, invited: null, "applications.applicant": { $ne: user.id },
    ["applications." + (config.maxProposals - 1)]: { $exists: false } };
  const select = "title owner brief skills budget currency milestones.title milestones.budget category city";
  let jobs = scores.size ? await Job.find({ ...available, _id: { $in: [...scores.keys()] } }).select(select).lean() : [];
  jobs.sort((a, b) => scores.get(String(b._id)) - scores.get(String(a._id)));
  jobs = jobs.slice(0, 5);  // the dashboard shows at most five recommended projects
  if (!jobs.length) jobs = await Job.find(available).select(select).sort({ createdAt: -1 }).limit(3).lean();
  // Active work grouped by project (a posting's milestones, or a single job or booking), newest first.
  const keys = [...new Set(rows.map(row => row.parent || String(row._id)))].slice(0, 10);
  const parentIds = keys.filter(key => rows.some(row => row.parent === key));
  const [heads, children] = await Promise.all([
    parentIds.length ? Job.find({ _id: { $in: parentIds }, worker: user.id }).select("owner title currency budget milestones applications.applicant applications.timeline worker hiredAt updatedAt").lean() : [],
    parentIds.length ? Job.find({ worker: user.id, parent: { $in: parentIds } }).select("parent state budget currency chain.locked chain.action chain.at").lean() : [],
  ]);
  const offerIds = rows.filter(row => !row.parent && row.offering).map(row => row.offering);
  const offers = offerIds.length ? new Map((await require("./offerings").Offering.find({ _id: { $in: offerIds } }).select("delivery").lean()).map(o => [String(o._id), o])) : new Map();
  const projects = keys.map(key => {
    const head = heads.find(job => String(job._id) === key);
    if (head) {
      const own = children.filter(row => row.parent === key);
      const byId = new Map(own.map(row => [String(row._id), row]));
      const plan = estimate.project(head, own);
      head.estimate = plan;
      const steps = head.milestones.flatMap((item, index) => {
        const row = byId.get(String(item._id));
        return row ? [{ ...row, title: "M" + (index + 1) + " · " + item.title, due: plan?.milestone(index) }] : [];
      });
      return { head, steps };
    }
    const single = rows.find(row => String(row._id) === key);
    if (!single) return null;
    // A single-payment project or booking: the offering gives a booking's delivery estimate.
    const plan = estimate.project(single, [single], offers);
    return { head: { ...single, estimate: plan }, steps: [{ ...single, title: single.bookingType ? "Booking" : "Full project payment", due: plan?.due }] };
  }).filter(Boolean);
  const [toRate, requests] = await Promise.all([require("./rate-card").pending(user),
    // Booking requests waiting for this freelancer's answer.
    Job.find({ invited: user.id, state: "Requested", starts: { $gt: new Date() } }).sort({ starts: 1 }).limit(5)
      .select("title owner budget currency starts bookingType offering note").lean()]);
  const clients = await profiles(Job, user, [...jobs, ...projects.map(p => p.head), ...toRate, ...requests].map(job => job.owner));
  const wallet = await require("./wallet-page").load(Job, user, 5, config);
  return { jobs, clients, scores, parts, steps: projects.flatMap(p => p.steps), projects, toRate, requests, stats, wallet, verified: !!credential };
}

function header({ user, esc, section, notifications, dmUnread = 0 }, avatar, icon, unread) {
  const links = [["overview","Dashboard"],["board","Find Projects"],["skills","My Skills"],
    ["contracts","Escrow"],["earnings","Analytics"]];
  // Pages opened from the account menu (My Applications, My Projects, Bookings…) aren't top menu
  // pages: they mark the account menu button instead, and their own item inside the menu.
  const current = ({ gigs:"board" })[section] || section;
  const fromMenu = !links.some(([id]) => id === current) && !["inbox", "notifications"].includes(section);
  const address = user.wallet?.address;
  return `<header class="vg-top">
    <a class="vg-logo" href="/dashboard"><b>V</b>VeriGig</a>
    <nav aria-label="Main navigation">${links.map(([id,label]) =>
      `<a href="${id === "overview" ? "/dashboard" : id === "credentials" ? "/credentials" : "/dashboard/" + id}" data-section="${id}" ${current === id ? 'aria-current="page"' : ""}>${label}</a>`).join("")}</nav>
    <a class="vg-credit ${address ? "" : "off"}" href="/dashboard/wallet"${section === "wallet" ? ' aria-current="page"' : ""} title="${address ? esc(address) : "Link a wallet"}">${address ? (user.wallet?.kind === "email" ? "Privy · " : "MetaMask · ") + esc(short(address)) : "Connect wallet"}</a>
    <a class="vg-msg-link" href="/dashboard/inbox" aria-label="Messages${dmUnread ? `, ${dmUnread} unread` : ""}" ${section === "inbox" ? 'aria-current="page"' : ""}>${icon("chat")}${dmUnread ? `<span class="vg-msg-count" aria-hidden="true">${dmUnread > 9 ? "9+" : dmUnread}</span>` : ""}</a>
    <button popovertarget="notifications" aria-label="Notifications${unread ? ", unread updates" : ""}"${section === "notifications" ? " data-current" : ""} ${unread ? `data-unread="${notifications[0]._id}"` : ""}>${icon("bell")}</button>
    <button id="menu" popovertarget="sidebar" aria-label="Account menu for ${esc(user.name)}" aria-controls="sidebar"${fromMenu ? " data-current" : ""}>${avatar}<span aria-hidden="true">▾</span></button>
  </header>`;
}

function render({ user, work, csrf, esc, config, credentialPanel, extra }) {
  const { stats, jobs, scores, parts, steps, clients } = work;
  const { money, credits: amount, walletCard, aiTag, voteOf } = require("./freelancer-pages");
  const currency = config.currency;
  const items = extra?.offerings || [];
  const skills = [...new Set(items.flatMap(item => list(item.state === "Live" ? item.skills || "" : "")))];
  const client = job => esc(clients.get(job.owner)?.name || "Private client");
  const badge = work.verified ? '<a class="vg-pill mint" href="/dashboard/credentials">✓ Verified Credentials</a>' :
    credentialPanel ? '<a class="vg-pill gold credential-reminder" href="/credentials">Step 2 of 3 · Credential Verification Required</a>' :
      '<a class="vg-pill gold" href="/dashboard/credentials">Credentials in review</a>';
  const hidden = (name, value) => `<input type="hidden" name="${name}" value="${esc(String(value))}">`;
  const modal = (id, title, fields, action) => `<dialog class="vg-modal" id="${id}" aria-labelledby="${id}-title">
    <h2 id="${id}-title">${title}</h2>
    <form method="post" action="/dashboard/jobs">${hidden("csrf", csrf)}${fields}
      <div><button type="button" class="vg-btn light" data-close>Cancel</button><button class="vg-btn">${action}</button></div>
    </form></dialog>`;
  const projects = jobs.map(job => {
    const score = scores.get(String(job._id));
    const count = job.milestones?.length || 1;
    const id = "apply-" + job._id, gig = String(job._id);
    const ai = score ? aiTag({ key: gig, score, esc, need: list(job.skills || ""), have: skills,
      line: parts?.get(gig)?.fit ? `Fits your offering <b>${esc(parts.get(gig).fit)}</b>` : "Matched on your offering tags", parts: parts?.get(gig) && { ...parts.get(gig), ranking: true }, config,
      vote: voteOf(user.gigFeedback, gig), action: "/dashboard/gigs", fields: hidden("csrf", csrf) + hidden("gig", gig) + hidden("return", "/dashboard") }) : null;
    const applyAction = config.requireCredential && !work.verified ? '<a class="vg-btn" href="/credentials">Verify to apply</a>' :
      `<button type="button" class="vg-btn" data-open="${id}">Apply Now</button>`;
    return `<article class="vg-card vg-project">
      <div class="vg-rowline"><div><h2>${esc(job.title)}</h2><p>${client(job)}${job.category ? " · " + esc(job.category) : ""}</p></div>
        <div class="vg-pill-row">${ai ? ai.tag : ""}<span class="vg-pill mint">Escrow Protected</span></div></div>
      ${ai ? ai.dialog : ""}
      <p class="vg-brief is-short">${esc(job.brief || "")}</p>
      <div class="vg-rowline"><div class="vg-tags">${list(job.skills || "").slice(0,4).map(s => `<span class="vg-pill">${esc(s)}</span>`).join("")}</div>
        <b>${budget(job)} · ${count} Milestone${count === 1 ? "" : "s"}</b>
        <button type="button" class="vg-btn light" data-open="view-${gig}">View</button>${applyAction}</div>
      ${require("./freelancer-pages").projectCard(job, { esc, config }, clients.get(job.owner)?.name || "Private client", applyAction)}
      ${config.requireCredential && !work.verified ? "" : require("./freelancer-pages").applyCard(job, { csrf, esc, config }, clients.get(job.owner)?.name || "Private client", "/dashboard")}
    </article>`;
  }).join("");
  const offeringList = `<article class="vg-card vg-skills">
    <div class="vg-rowline"><h2>My Published Skill Offerings</h2><a class="vg-link" href="/dashboard/skills">Manage all →</a></div>
    ${items.map(item => `<div class="vg-skill"><div><b>${esc(item.title)}</b>
        <small>Starting at ${money(item.price, currency)} · ${item.views} client ${item.views === 1 ? "view" : "views"} · ${item.hires} ${item.hires === 1 ? "booking" : "bookings"}</small>
        <div class="vg-tags vg-skill-tags">${item.category ? `<span class="vg-pill violet">${esc(item.category)}</span>` : ""}${list(item.skills || "").map(s => `<span class="vg-pill">${esc(s)}</span>`).join("") || '<span class="vg-skill-none">No skill tags yet</span>'}</div></div>
        <span class="vg-pill ${item.state === "Live" ? "mint" : "gold"}">${item.state === "Live" ? "Live &amp; Verified" : "Paused"}</span></div>`).join("") ||
      `<p>No skill offerings yet. <a class="vg-link" href="/dashboard/skills">Publish your first service →</a></p>`}
  </article>`;
  const next = steps.find(step => ["In progress", "Revision requested"].includes(step.state));
  const [previous, current] = (extra?.months || []).map(m => m.total);
  const change = previous ? Math.round((current - previous) / previous * 100) : null;
  const reviewing = steps.filter(step => step.state === "Submitted").length;
  return `<section class="vg-home">
    <div class="vg-intro"><div><div class="vg-rowline"><h1>Welcome back, ${esc(greetingName(user))}</h1>${badge}</div>
      <p>Manage your skill offerings, apply to AI-matched client posts, and track escrow payouts.</p></div>
      <a class="vg-btn black" href="/dashboard/skills">+ Post a Skill</a></div>
    <div class="vg-metrics">
      ${metricCard("Active projects", (stats.projects?.filter(Boolean).length || 0) + " Active", reviewing ? `${reviewing} ${reviewing === 1 ? "milestone" : "milestones"} in client review` : (stats.completed || 0) + " milestones completed", "blue", "contracts")}
      ${metricCard("Locked in Escrow", amount(stats.locked, currency), "Simulated escrow · Test credits", "mint", "contracts")}
      ${metricCard("Total Earnings", amount(stats.released, currency), change == null ? "Released credits" : `${change >= 0 ? "+" : ""}${change}% vs last month`, change < 0 ? "gold" : "violet", "earnings")}
      ${metricCard("Average Rating", stats.rating ? stats.rating.toFixed(1) + " ★" : "—", (stats.reviews || 0) + " verified client " + (stats.reviews === 1 ? "review" : "reviews"), "gold", "account")}
    </div>
    <div class="vg-columns"><div class="vg-feed">
      <div class="vg-rowline"><div class="vg-tabs">
        <a href="#projects" data-feed="projects">${jobs.some(j => scores.has(String(j._id))) ? "AI-Recommended Projects" : "Open Projects"} (${jobs.length})</a>
        <a href="#skills" data-feed="skills">My Skill Offerings (${items.length})</a></div>
        <a class="vg-pill violet" href="/dashboard/board">${skills.length ? "Matched to your verified skills" : "Find more projects"} →</a></div>
      <div id="projects" data-feed-panel>${projects || '<article class="vg-card"><h2>No open projects yet</h2><p>Check the job board for new client postings.</p><a class="vg-link" href="/dashboard/board">Browse projects →</a></article>'}</div>
      <div id="skills" class="vg-feed-panel" data-feed-panel hidden>${offeringList}</div>
      ${(work.requests || []).length ? `<article class="vg-card vg-rate-card vg-requests" data-feed-only="projects">
        <div class="vg-rowline vg-between"><h2>Booking requests</h2><span class="vg-pill violet">${work.requests.length} waiting</span></div>
        <p class="vg-hint">Accept to let the client fund escrow, or decline. Requests expire at their start time.</p>
        ${work.requests.map(job => `<div class="vg-line"><div><b title="${esc(job.title)}">${esc(job.title)}</b>
            <small>${client(job)} · ${budget(job)} · ${job.bookingType === "same-day" ? "Same day" : "Starts"} ${new Date(job.starts).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" })}</small></div>
          <div class="vg-request-actions">
            <a class="vg-btn light small" href="/dashboard/bookings">View</a>
            <form method="post" action="/dashboard/jobs"><input type="hidden" name="csrf" value="${esc(csrf)}"><input type="hidden" name="job" value="${job._id}"><input type="hidden" name="from" value="dashboard">
              <button class="vg-btn light small" name="action" value="declineBooking" data-confirm="Decline this booking request from ${esc(clients.get(job.owner)?.name || "this client")}?">Decline</button>
              <button class="vg-btn small" name="action" value="acceptBooking">Accept</button></form></div></div>`).join("")}
        ${work.requests.length >= 5 ? '<a class="vg-link" href="/dashboard/bookings">See all booking requests →</a>' : ""}
      </article>` : ""}
      ${require("./rate-card").card(work.toRate || [], { esc, csrf, client: false, names: clients, money: (v, c) => money(v, c || currency), tab: "projects" })}
      ${require("./wallet-page").recent({ esc }, work.wallet, "projects")}
    </div>
    <div class="vg-side"><h2>Active Milestones</h2>
      ${(() => {
        // One project at a time; more than one becomes a carousel, like the client's Active Projects.
        const slide = ({ head, steps: rows }) => {
          const next = rows.find(step => ["In progress", "Revision requested"].includes(step.state));
          const review = rows.some(step => step.state === "Submitted");
          return `<article class="vg-card vg-dark vg-slide"><span class="vg-pill mint">${rows.some(step => step.chain?.at(-1)?.locked) ? "Escrow Locked · Simulated" : "Milestone escrow"}</span>
          <h2 title="${esc(head.title)}">${esc(head.title)}</h2>
          <p>Client: ${client(head)} · ${budget(head)} Total</p>
          ${head.estimate ? `<p class="vg-due">${head.estimate.starts && !head.estimate.due ? "Starts " + estimate.format(head.estimate.starts) : "Estimated delivery · <b>" + estimate.format(head.estimate.due) + "</b>" + (head.estimate.text ? " · " + esc(head.estimate.text) : "")}</p>` : ""}
          ${rows.map(step => `<div><span>${esc(step.title)}${step.due ? `<small>${esc(estimate.label(step.due, ["Completed", "Resolved", "Submitted"].includes(step.state)))}</small>` : ""}</span><b data-state="${esc(step.state)}">${esc(step.state)} · ${budget(step)}</b></div>`).join("")}
          <a class="vg-btn" href="/dashboard/contracts?project=${esc(String(head._id))}">${next ? "Submit Milestone Deliverable" : review ? "Waiting for client review" : "Manage milestones"} →</a>
        </article>`;
        };
        const list = work.projects || [];
        if (list.length > 1) return require("./client-pages").carousel(list.map(slide), 0, 1, "Active milestones", "projects").replace("data-carousel ", "data-carousel data-fit ");
        if (list.length) return slide(list[0]);
        return `<article class="vg-card vg-dark"><span class="vg-pill mint">Milestone escrow</span><h2>No active milestones</h2>
          <p>When a client selects your proposal, your next milestone will appear here.</p>
          <a class="vg-btn" href="/dashboard/applications">View applications →</a></article>`;
      })()}
      ${walletCard(user, csrf, esc, { title: "Payout Wallet" })}
    </div></div>
  </section>`;
}

function metricCard(label, value, detail, color, path) {
  return `<a class="vg-card vg-metric" href="/dashboard/${path}">${label}<strong>${value}</strong><span class="vg-pill ${color}">${detail}</span></a>`;
}

module.exports = { header, load, render, summary, metrics };
