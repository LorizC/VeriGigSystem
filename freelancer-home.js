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
  const scope = { worker, state: { $ne: "Assigned" } };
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

  const [suggestions, [stats = {}], steps, credential] = await Promise.all([
    matches(user, config),
    summary(Job, user.id),
    Job.find({ worker: user.id, state: { $in: active } }).sort({ updatedAt: -1 }).limit(3)
      .select("title owner budget currency state parent chain.locked").lean(),
    verified(user.id),
  ]);
  const scores = new Map(suggestions.map(s => [s.id, s.score]));
  const available = { ...open, invited: null, "applications.applicant": { $ne: user.id },
    ["applications." + (config.maxProposals - 1)]: { $exists: false } };
  const select = "title owner brief skills budget currency milestones.title category";
  let jobs = scores.size ? await Job.find({ ...available, _id: { $in: [...scores.keys()] } }).select(select).lean() : [];
  jobs.sort((a, b) => scores.get(String(b._id)) - scores.get(String(a._id)));
  if (!jobs.length) jobs = await Job.find(available).select(select).sort({ createdAt: -1 }).limit(3).lean();
  const [clients, project] = await Promise.all([
    profiles(Job, user, [...jobs, ...steps].map(job => job.owner)),
    steps[0]?.parent ? Job.findOne({ _id: steps[0].parent, worker: user.id }).select("owner title currency budget milestones").lean() : null,
  ]);
  let milestones = steps;
  if (project) {
    const rows = await Job.find({ worker: user.id, parent: String(project._id) }).select("state budget currency chain.locked").lean();
    const byId = new Map(rows.map(row => [String(row._id), row]));
    milestones = project.milestones.flatMap((item, index) => {
      const row = byId.get(String(item._id));
      return row ? [{ ...row, title: "M" + (index + 1) + " · " + item.title }] : [];
    });
  }
  return { jobs, clients, scores, steps: milestones, project, stats, verified: !!credential };
}

function header({ user, esc, section, notifications, dmUnread = 0 }, avatar, icon, unread) {
  const links = [["overview","Dashboard"],["board","Find Projects"],["skills","My Skills"],
    ["contracts","Escrow"],["earnings","Analytics"]];
  const current = ({ gigs:"board", applications:"board", projects:"contracts", bookings:"contracts" })[section] || section;
  const address = user.wallet?.address;
  return `<header class="vg-top">
    <a class="vg-logo" href="/dashboard"><b>V</b>VeriGig</a>
    <nav aria-label="Main navigation">${links.map(([id,label]) =>
      `<a href="${id === "overview" ? "/dashboard" : id === "credentials" ? "/credentials" : "/dashboard/" + id}" data-section="${id}" ${current === id ? 'aria-current="page"' : ""}>${label}</a>`).join("")}</nav>
    <a class="vg-credit ${address ? "" : "off"}" href="/dashboard/edit-profile#wallet" title="${address ? esc(address) : "Link a MetaMask wallet"}">${address ? "MetaMask · " + esc(short(address)) : "Connect MetaMask"}</a>
    <a class="vg-msg-link" href="/dashboard/inbox" aria-label="Messages${dmUnread ? `, ${dmUnread} unread` : ""}" ${section === "inbox" ? 'aria-current="page"' : ""}>${icon("chat")}${dmUnread ? `<span class="vg-msg-count" aria-hidden="true">${dmUnread > 9 ? "9+" : dmUnread}</span>` : ""}</a>
    <button popovertarget="notifications" aria-label="Notifications${unread ? ", unread updates" : ""}" ${unread ? `data-unread="${notifications[0]._id}"` : ""}>${icon("bell")}</button>
    <button id="menu" popovertarget="sidebar" aria-label="Account menu for ${esc(user.name)}" aria-controls="sidebar">${avatar}<span aria-hidden="true">▾</span></button>
  </header>`;
}

function render({ user, work, csrf, esc, config, credentialPanel, extra }) {
  const { stats, jobs, scores, steps, clients } = work;
  const { money, credits: amount, walletCard } = require("./freelancer-pages");
  const currency = config.currency;
  const skills = list(user.jobSkills || "");
  const items = extra?.offerings || [];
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
    const id = "apply-" + job._id;
    return `<article class="vg-card vg-project">
      <div class="vg-rowline"><div><h2>${esc(job.title)}</h2><p>${client(job)}${job.category ? " · " + esc(job.category) : ""}</p></div>
        ${score ? `<span class="vg-pill violet">${score}% AI Match</span>` : ""}<span class="vg-pill mint">Escrow Protected</span></div>
      <p class="vg-brief">${esc(job.brief || "")}</p>
      <div class="vg-rowline"><div class="vg-tags">${list(job.skills || "").slice(0,4).map(s => `<span class="vg-pill">${esc(s)}</span>`).join("")}</div>
        <b>${budget(job)} · ${count} Milestone${count === 1 ? "" : "s"}</b>
        ${config.requireCredential && !work.verified ? '<a class="vg-btn" href="/credentials">Verify to apply</a>' :
          `<button class="vg-btn" data-open="${id}">Apply Now</button>`}</div>
      ${modal(id, esc(job.title), hidden("action", "apply") + hidden("job", job._id) +
        '<label>Describe your approach and timeline<textarea name="note" maxlength="1000" rows="5" required></textarea></label>', "Send proposal")}
    </article>`;
  }).join("");
  const offeringList = `<article class="vg-card vg-skills">
    <div class="vg-rowline"><h2>My Published Skill Offerings</h2><a class="vg-link" href="/dashboard/skills">Manage all →</a></div>
    ${items.map(item => `<div class="vg-skill"><div><b>${esc(item.title)}</b>
        <small>Starting at ${money(item.price, currency)} · ${item.views} client ${item.views === 1 ? "view" : "views"} · ${item.hires} ${item.hires === 1 ? "booking" : "bookings"}</small></div>
        <span class="vg-pill ${item.state === "Live" ? "mint" : "gold"}">${item.state === "Live" ? "Live &amp; Verified" : "Paused"}</span></div>`).join("") ||
      `<p>No skill offerings yet. <a class="vg-link" href="/dashboard/skills">Publish your first service →</a></p>`}
  </article>
  <article class="vg-card vg-skills">
    <div class="vg-rowline"><h2>Skill tags for AI matching</h2><button data-open="edit-skills">Edit tags →</button></div>
    ${skills.length ? `<div class="vg-tags">${skills.map(skill => `<span class="vg-pill blue vg-skill-tag">${esc(skill)}</span>`).join("")}</div>` :
      "<p>Add your skills to get personalized project recommendations.</p>"}
  </article>`;
  const milestone = work.project || steps[0];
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
      <div id="projects">${projects || '<article class="vg-card"><h2>No open projects yet</h2><p>Check the job board for new client postings.</p><a class="vg-link" href="/dashboard/board">Browse projects →</a></article>'}</div>
      <div id="skills">${offeringList}</div>
    </div>
    <div class="vg-side"><h2>Active Milestones</h2>
      <article class="vg-card vg-dark"><span class="vg-pill mint">${steps.some(step => step.chain?.at(-1)?.locked) ? "Escrow Locked · Simulated" : "Milestone escrow"}</span>
        <h2>${milestone ? esc(milestone.title) : "No active milestones"}</h2>
        <p>${milestone ? "Client: " + client(milestone) + " · " + budget(milestone) + " Total" : "When a client selects your proposal, your next milestone will appear here."}</p>
        ${steps.map(step => `<div><span>${esc(step.title)}</span><b data-state="${esc(step.state)}">${esc(step.state)} · ${budget(step)}</b></div>`).join("")}
        <a class="vg-btn" href="/dashboard/${milestone ? "contracts" : "applications"}">${next ? "Submit Milestone Deliverable" : milestone ? "Manage milestones" : "View applications"} →</a>
      </article>
      ${walletCard(user, csrf, esc, { title: "Payout Wallet (MetaMask)" })}
    </div></div>
    ${modal("edit-skills", "Manage my skill tags", hidden("action","skills") + hidden("source","overview") +
      `<label>Skills, separated by commas<textarea name="skills" rows="4" maxlength="250" placeholder="Web design, React, Figma">${esc(user.jobSkills || "")}</textarea></label>
      <p>Used for AI recommendations. Your profile privacy settings control who can see them.</p>`, "Save skills")}
  </section>`;
}

function metricCard(label, value, detail, color, path) {
  return `<a class="vg-card vg-metric" href="/dashboard/${path}">${label}<strong>${value}</strong><span class="vg-pill ${color}">${detail}</span></a>`;
}

module.exports = { header, load, render, summary, metrics };
