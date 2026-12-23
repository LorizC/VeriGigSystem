async function load(section, User, Job, Credential, totalsOnly = false) {
  if (section === "insights") {
    const rows = await User.aggregate([
      { $match: { role: { $in: ["freelancer", "client", "moderator", "systemadmin"] } } },
      { $group: { _id: "$role", count: { $sum: 1 }, suspended: { $sum: { $cond: ["$suspended", 1, 0] } } } },
    ]);
    return { rows };
  }
  if (section === "matches") {
    // Join feedback to existing jobs only. Old catalog identifiers are not job IDs.
    const rows = await User.aggregate([
      { $project: { votes: { $objectToArray: { $ifNull: ["$gigFeedback", {}] } }, saved: { $ifNull: ["$savedGigs", []] } } },
      { $project: { entries: { $concatArrays: ["$votes", { $map: { input: "$saved", as: "id", in: { k: "$$id", v: "saved" } } }] } } },
      { $unwind: "$entries" },
      { $match: { "entries.k": /^[a-f0-9]{24}$/ } },
      { $group: { _id: { $toObjectId: "$entries.k" },
        yes: { $sum: { $cond: [{ $eq: ["$entries.v","yes"] },1,0] } },
        no: { $sum: { $cond: [{ $eq: ["$entries.v","no"] },1,0] } },
        saved: { $sum: { $cond: [{ $eq: ["$entries.v","saved"] },1,0] } },
      } },
      { $lookup: { from: Job.collection.name, localField: "_id", foreignField: "_id",
        pipeline: [{ $match: { parent: null, invited: null } }, { $project: { title: 1 } }], as: "job" } },
      { $unwind: "$job" }, totalsOnly
        ? { $group: { _id: null, yes: { $sum: "$yes" }, no: { $sum: "$no" }, saved: { $sum: "$saved" } } }
        : { $sort: { _id: -1 } },
    ]);
    return { rows };
  }
  if (section === "credential-review") {
    const coverage = await Promise.all(["credentials", "documents", "verification"].map(key =>
      User.countDocuments({ role: "moderator", suspended: { $ne: true }, permissions: key })));
    const rows = await Credential.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]);
    return { coverage, rows };
  }
}

function table(headers, rows) {
  return `<div class="table-wrap"><table><thead><tr>${headers.map(h => `<th scope="col">${h}</th>`).join("")}</tr></thead>
    <tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

function tabs(section, key, choices, selected) {
  return `<div class="period">${choices.map(value =>
    `<a href="/dashboard/${section}?${key}=${encodeURIComponent(value)}" ${value === selected ? 'aria-current="page"' : ""}>${value}${key === "days" ? " days" : ""}</a>`).join("")}</div>`;
}

function render({ insights, stats, section, esc }, { cards, bars, registrations }) {
  const { rows, coverage } = insights;
  const heading = (title, source) => `<div class="intro"><div><small>VeriGig · ${source}</small><h2>${title}</h2></div>
    <button id="print-report">Print or save as PDF</button></div>`;
  const sum = key => rows.reduce((n, row) => n + (row[key] || 0), 0);
  if (section === "insights") {
    const days = stats.series.length;
    const roles = [["freelancer", "Freelancers"], ["client", "Clients"], ["moderator", "Moderators"], ["systemadmin", "System Admins"]];
    return heading("Platform analytics", "Live accounts") +
      `<div class="intro"><p>Last ${days} days · Manila time</p>${tabs(section, "days", [7, 30], days)}</div>` +
      cards([["Accounts", stats.total, "people"], ["New accounts", stats.series.reduce((n, r) => n + r[1], 0), "profile"],
        ["Signed in", stats.active, "clock"], ["Suspended", sum("suspended"), "shield"]]) +
      `<div class="analytics">${registrations(stats)}${bars("Accounts by role", "Current accounts including suspensions",
        roles.map(([key, label]) => [label, rows.find(r => r._id === key)?.count || 0]))}</div>`;
  }
  if (section === "matches") {
    const rate = (yes, no) => yes + no ? Math.round(100 * yes / (yes + no)) + "%" : "Unrated";
    return heading("Recommendation feedback", "Published jobs") +
      cards([["Ratings", sum("yes") + sum("no"), "Reports"], ["Good match", rate(sum("yes"), sum("no")), "check"],
        ["Saved gigs", sum("saved"), "bookmark"]]) +
      `<article class="panel monitor"><h2>Freelancer feedback</h2>
      <p>Each account’s latest vote counts once per job. Good match is the share of Yes votes.</p>
      ${rows.length ? table(["Job", "Saved", "Yes", "No", "Good match"],
        rows.map(r => [esc(r.job.title), r.saved, r.yes, r.no, rate(r.yes, r.no)])) : "<p>No feedback yet.</p>"}</article>`;
  }
  return heading("Verification summary", "Platform totals") +
    `<div class="panels"><article class="panel monitor"><h2>Moderator permissions</h2>
      <p>Active moderators with each permission. A moderator may cover more than one task.</p>
      ${table(["Task", "Moderators"], ["Review credentials", "Verify documents", "View verification records"].map((task, i) => [task, coverage[i]]))}
      </article>
      <article class="panel monitor"><h2>Submissions by status</h2>
      ${rows.length ? table(["Status", "Count"], rows.map(row => [esc(row._id), row.count])) : "<p>No credential submissions yet.</p>"}</article></div>`;
}

module.exports = { load, render };
