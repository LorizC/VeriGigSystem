// Only aggregate counts leave the database. Marketplace examples share the freelancer catalog.
async function load(section, User, catalog) {
  if (section === "insights") {
    const rows = await User.aggregate([
      { $match: { role: { $in: ["freelancer", "client", "moderator", "systemadmin"] } } },
      { $group: { _id: "$role", count: { $sum: 1 }, suspended: { $sum: { $cond: ["$suspended", 1, 0] } } } },
    ]);
    return { rows };
  }
  if (section === "matches") {
    const counts = {};
    for (const { id } of catalog.gigs) {
      for (const value of ["yes", "no"]) {
        counts[id + value] = { $sum: { $cond: [{ $eq: ["$gigFeedback." + id, value] }, 1, 0] } };
      }
      counts[id + "saved"] = { $sum: { $cond: [
        { $in: [id, { $ifNull: ["$savedGigs", []] }] }, 1, 0,
      ] } };
    }
    const [result = {}] = await User.aggregate([
      { $match: { role: "freelancer" } }, { $group: { _id: null, ...counts } },
    ]);
    return { rows: catalog.gigs.map(({ id, title, score }) => ({
      title, score, yes: result[id + "yes"] || 0, no: result[id + "no"] || 0, saved: result[id + "saved"] || 0,
    })) };
  }
  if (section === "credential-review") {
    const coverage = await Promise.all(["credentials", "documents", "verification"].map(key =>
      User.countDocuments({ role: "moderator", suspended: { $ne: true }, permissions: key })));
    return { coverage, rows: catalog.credentials };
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

function render({ insights, stats, section }, { cards, bars, registrations }) {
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
    return heading("Recommendation feedback", "Live ratings on sample gigs") +
      cards([["Ratings", sum("yes") + sum("no"), "Reports"], ["Good match", rate(sum("yes"), sum("no")), "check"],
        ["Saved gigs", sum("saved"), "bookmark"]]) +
      `<article class="panel monitor"><h2>Freelancer feedback</h2>
      <p>Each freelancer’s latest rating counts once per gig. Good match is the share of Yes ratings. Sample scores are illustrative and do not measure model accuracy.</p>
      ${table(["Gig", "Sample score", "Saved", "Yes", "No", "Good match"],
        rows.map(r => [r.title, r.score + "%", r.saved, r.yes, r.no, rate(r.yes, r.no)]))}</article>`;
  }
  return heading("Credential oversight", "Live moderator access") +
    `<div class="panels"><article class="panel monitor"><h2>Review coverage</h2>
      <p>Active moderators with each permission. A moderator may cover more than one task.</p>
      ${table(["Task", "Moderators"], ["Review credentials", "Verify documents", "View verification records"].map((task, i) => [task, coverage[i]]))}
      <a href="/dashboard/access">Manage moderator access →</a></article>
      <article class="panel monitor"><small>Sample data</small><h2>Credential records</h2>
      ${table(["Skill", "Course", "Status"], rows)}</article></div>`;
}

module.exports = { load, render };
