const stages = {
  active: ["Awaiting deposit", "In progress", "Revision requested"],
  review: ["Submitted"], disputes: ["Disputed"], rate: ["Completed"], finished: ["Completed", "Resolved"],
};

function searchFilter(filter, value, fields) {
  const text = typeof value === "string" ? value.trim().slice(0, 60) : "";
  if (text) {
    const pattern = new RegExp(text.replace(/[^a-zA-Z0-9 ]/g, char => "\\" + char), "i");
    filter.$or = fields.map(key => ({ [key]: pattern }));
  }
  return text;
}

function toolbar(section, market, esc) {
  const booking = section === "bookings";
  const choices = booking ? [["", "All"], ["today", "Same-day"], ["scheduled", "Scheduled"]] :
    [["", "All"], ["active", "Active"], ["review", "In review"], ["disputes", "Disputed"], ["rate", "To rate"], ["finished", "Finished"]];
  const filter = booking ? "mode" : "stage";
  const selected = market[filter] || "";
  const path = "/dashboard/" + section;
  const query = market.search ? "&amp;q=" + encodeURIComponent(market.search) : "";
  const hint = booking ? "Search booking titles" : "Search titles or skills";
  const url = (key, page = 1) => `${path}?${filter}=${key}${query}&amp;page=${page}`;
  const { page, more } = market;
  return {
    filters: `<div class="work-tools">
      <div class="work-tabs" role="group" aria-label="Filter ${section}">${choices.map(([key,label]) =>
        `<a href="${url(key)}" ${selected === key ? 'aria-current="page"' : ""}>${label}</a>`).join("")}</div>
      <form role="search" action="${path}"><input type="hidden" name="${filter}" value="${selected}">
        <input type="search" name="q" value="${esc(market.search || "")}" placeholder="${hint}" aria-label="${hint}" maxlength="60">
        <button>Search</button>${query ? `<a href="${path}?${filter}=${selected}">Clear</a>` : ""}</form></div>`,
    pagination: page > 1 || more ? `<div class="work-pages">${page > 1 ? `<a href="${url(selected,page-1)}">Previous</a>` : ""}
      <span>Page ${page}</span>${more ? `<a href="${url(selected,page+1)}">Next</a>` : ""}</div>` : "",
  };
}

function heading(job, kind, esc, config) {
  const state = job.state;
  const tone = ["Completed", "In progress", "Resolved"].includes(state) ? "success" :
    ["Disputed", "Revision requested"].includes(state) ? "attention" :
    ["Withdrawn", "Declined", "Expired"].includes(state) ? "muted" : "pending";
  return `<div class="work-heading"><div><div class="work-meta"><span class="work-status ${tone}">${esc(state)}</span>${kind}</div>
    <h2>${esc(job.title)}</h2></div><div class="work-money"><small>Budget</small>
    <strong>${esc(job.currency || config.currency)} ${job.budget.toLocaleString(config.language)}</strong></div></div>`;
}

function empty(section, market, client, icon) {
  const booking = section === "bookings";
  const filtered = market.search || market.mode || market.stage || market.page > 1;
  const message = filtered ? "Try a different search or filter." : booking ?
    (client ? "Find a verified freelancer and book them with escrow." : "Requests from clients will appear here.") :
    (client ? "Select an applicant or get a booking accepted to start." : "Your selected proposals and accepted bookings will appear here.");
  const [href, label] = filtered ? ["/dashboard/" + section, "Reset filters"] : booking ?
    (client ? ["/dashboard/talent","Find Verified Talent"] : ["/dashboard/preferences#location","Booking preferences"]) :
    (client ? ["/dashboard/postings","My job postings"] : ["/dashboard/board","Browse jobs"]);
  return `<article class="panel work-empty">${icon(booking ? "Calendar" : "Projects")}
    <h2>${filtered ? "No matching results" : booking ? "No bookings yet" : "No milestones yet"}</h2>
    <p>${message}</p><a href="${href}">${label} →</a></article>`;
}

module.exports = { stages, searchFilter, toolbar, heading, empty };
