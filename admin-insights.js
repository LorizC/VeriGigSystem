async function load(section, User, Job, Credential, totalsOnly = false) {
  if (section === "matches") {
    // Join feedback to existing jobs only. Old catalog identifiers are not job IDs.
    const rows = await User.aggregate([
      // Freelancers' ratings (gigFeedback, keyed by project) and saves; clients' AI match ratings
      // (matchFeedback, keyed "<project>-<freelancer>") are counted as cyes / cno.
      { $match: { role: { $ne: "deleted" } } },
      { $project: { votes: { $objectToArray: { $ifNull: ["$gigFeedback", {}] } }, saved: { $ifNull: ["$savedGigs", []] },
        client: { $map: { input: { $objectToArray: { $ifNull: ["$matchFeedback", {}] } }, as: "x",
          in: { k: { $substrCP: ["$$x.k", 0, 24] }, v: { $concat: ["c", "$$x.v"] } } } } } },
      { $project: { entries: { $concatArrays: ["$votes", "$client", { $map: { input: "$saved", as: "id", in: { k: "$$id", v: "saved" } } }] } } },
      { $unwind: "$entries" },
      { $match: { "entries.k": /^[a-f0-9]{24}$/ } },
      { $group: { _id: { $toObjectId: "$entries.k" },
        yes: { $sum: { $cond: [{ $eq: ["$entries.v","yes"] },1,0] } },
        no: { $sum: { $cond: [{ $eq: ["$entries.v","no"] },1,0] } },
        cyes: { $sum: { $cond: [{ $eq: ["$entries.v","cyes"] },1,0] } },
        cno: { $sum: { $cond: [{ $eq: ["$entries.v","cno"] },1,0] } },
        saved: { $sum: { $cond: [{ $eq: ["$entries.v","saved"] },1,0] } },
      } },
      { $lookup: { from: Job.collection.name, localField: "_id", foreignField: "_id",
        pipeline: [{ $match: { parent: null, invited: null } }, { $project: { title: 1 } }], as: "job" } },
      { $unwind: "$job" }, totalsOnly
        ? { $group: { _id: null, yes: { $sum: "$yes" }, no: { $sum: "$no" }, cyes: { $sum: "$cyes" }, cno: { $sum: "$cno" }, saved: { $sum: "$saved" } } }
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

function render({ insights, section, esc }, { cards }) {
  const { rows, coverage } = insights;
  const heading = (title, source) => `<div class="intro"><div><small>VeriGig · ${source}</small><h2>${title}</h2></div>
    <button id="print-report">Print or save as PDF</button></div>`;
  const sum = key => rows.reduce((n, row) => n + (row[key] || 0), 0);
  if (section === "matches") {
    const rate = (yes, no) => yes + no ? Math.round(100 * yes / (yes + no)) + "%" : "Unrated";
    // The page title and tabs already name this report, so only the print button stays.
    return `<div class="intro rec-print"><button id="print-report">Print or save as PDF</button></div>` +
      cards([["Freelancer ratings", sum("yes") + sum("no"), "Reports"], ["Client ratings", sum("cyes") + sum("cno"), "Reports"],
        ["Rated good", rate(sum("yes") + sum("cyes"), sum("no") + sum("cno")), "check"], ["Saved gigs", sum("saved"), "bookmark"]]) +
      `<article class="panel monitor"><h2>AI match ratings by project</h2>
      <p>Freelancers and clients rate a project’s AI match from its AI Match tag. Each account’s latest rating counts once; a client rates each freelancer matched to their project separately. Rated good is the share of Good match ratings.</p>
      ${rows.length ? table(["Job", "Saved", "Freelancers good", "Freelancers poor", "Clients good", "Clients poor", "Rated good"],
        rows.map(r => [esc(r.job.title), r.saved, r.yes, r.no, r.cyes, r.cno, rate(r.yes + r.cyes, r.no + r.cno)])) : "<p>No feedback yet.</p>"}</article>`;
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
