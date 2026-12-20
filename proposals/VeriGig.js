module.exports = {
  admin: {
    chart: {
      "title": "Case status",
      "unit": "Cases",
      "rows": [
        [
          "Open",
          2
        ],
        [
          "Closed",
          1
        ]
      ],
      "note": "Two of three cases remain open. One requires an escrow review."
    },
    verification: [["Professional credential","Pending","Issuer confirmation outstanding."],["Milestone receipt","Verified","The payment reference matches the completed milestone."]],
    "title": "Marketplace oversight",
    "metrics": [
      [
        "Open cases",
        2
      ],
      [
        "Escrow reviews",
        1
      ],
      [
        "Closed cases",
        1
      ]
    ],
    "records": [
      [
        "VG-205 · Escrow",
        "Flagged",
        "The client disputed delivery of the final build. Payment review is pending."
      ],
      [
        "VG-209 · Credential",
        "Pending",
        "The issuing organization has yet to confirm the credential."
      ],
      [
        "VG-214 · Listing",
        "Closed",
        "A duplicate listing was removed by the project owner."
      ]
    ],
    "guidance": "Refer disputes to the payments team and credentials to the issuer. This dashboard cannot release funds."
  },
  name: "VeriGig", icon: "Calendar", theme: "green",
};

const gigs = [
  { id: "booking", title: "Booking dashboard", client: "Bayline Travel", price: 24000, weeks: 3,
    score: 97, skills: ["React", "Figma"], brief: "Turn a Figma prototype into a responsive dashboard for reservations, cancellations and calendar availability." },
  { id: "portfolio", title: "Portfolio refresh", client: "Studio Sol", price: 9500, weeks: 1,
    score: 89, skills: ["CSS", "Figma"], brief: "Rebuild a photographer’s gallery with a flexible image grid and keyboard-friendly navigation." },
  { id: "catalog", title: "Product catalog", client: "Mango Market", price: 16000, weeks: 2,
    score: 85, skills: ["React", "CSS"], brief: "Create a searchable catalog with category filters and a mobile product details page." },
];
const projects = [
  { name: "Retail storefront", client: "North Coast Goods",
    steps: [
      ["Retail wireframes", 8000, "Dec 02"],
      ["Storefront UI", 16000, "Dec 10"],
      ["Checkout and mobile testing", 12000],
    ] },
  { name: "Travel app", client: "Isla Tours",
    steps: [
      ["Travel research", 8000, "Dec 15"],
      ["Interactive booking flow", 6000],
      ["Usability testing"],
      ["Design handoff"],
    ] },
];
const money = amount => "₱" + amount.toLocaleString("en-PH");
const payments = projects.flatMap(p => p.steps.map(([task, amount, date]) =>
  ({ task, amount, date, client: p.client }))).filter(row => row.amount);
const paid = payments.filter(row => row.date).sort((a,b) => b.date.localeCompare(a.date));
const escrow = payments.filter(row => !row.date);
const total = rows => money(rows.reduce((sum, row) => sum + row.amount, 0));

function projectList(expanded) {
  return projects.map(({name, client, steps}) => {
    const done = steps.filter(step => step[2]).length;
    return `<section class="vg-row">
      <div class="vg-line"><strong>${name}</strong><span>${done} of ${steps.length} complete</span></div>
      <progress aria-label="${name} milestones" max="${steps.length}" value="${done}"></progress>
      <p>Next · ${steps[done][0]}</p>
      ${expanded ? `<details><summary>Milestones · ${client}</summary>
        ${steps.map(([title, amount, date]) => `<div class="vg-line vg-step">
          ${title}<span>${date ? "Paid " + date : amount ? "In escrow" : "Upcoming"}${amount ? " · " + money(amount) : ""}</span>
        </div>`).join("")}</details>` : ""}
    </section>`;
  }).join("");
}

const credentials = [
  ["Figma", "Interface design", "Verified"], ["React", "Frontend development", "Verified"],
  ["CSS", "Responsive layouts", "Pending"],
];

function gigList(items, saved, csrf, savedOnly, feedback = {}) {
  return items.map(gig => {
    const marked = saved.has(gig.id);
    return `<section class="vg-row">
      <div class="vg-line"><strong>${gig.title}</strong><span class="account-state">${gig.score}% match</span></div>
      <p>${gig.client} · ${money(gig.price)} · ${gig.weeks} week${gig.weeks === 1 ? "" : "s"}</p>
      ${csrf ? `<p>${gig.brief}</p>
        <div class="vg-line"><div class="vg-tags">${gig.skills.map(skill => `<span>${skill}</span>`).join("")}</div>
        <form action="/dashboard/gigs" method="post">
          <input type="hidden" name="csrf" value="${csrf}">
          <input type="hidden" name="gig" value="${gig.id}">
          <input type="hidden" name="saved" value="${savedOnly ? "1" : "0"}">
          <button name="action" value="${marked ? "remove" : "save"}"
            aria-label="${marked ? "Unsave" : "Save"} ${gig.title}">${marked ? "Unsave" : "Save gig"}</button>
        </form></div>
        <form class="vg-feedback" action="/dashboard/gigs" method="post">
          <input type="hidden" name="csrf" value="${csrf}">
          <input type="hidden" name="gig" value="${gig.id}">
          <input type="hidden" name="saved" value="${savedOnly ? "1" : "0"}">
          <span>Is this a good match?</span>
          ${["yes", "no"].map(answer => `<button name="action" value="${answer}" aria-pressed="${feedback[gig.id] === answer}">${answer === "yes" ? "Yes" : "No"}</button>`).join("")}
          ${feedback[gig.id] ? '<button name="action" value="clear">Clear rating</button>' : ""}
        </form>` : ""}
    </section>`;
  }).join("") || '<p>No saved gigs yet. Choose “Save gig” on an opportunity to keep it here.</p>';
}

function ledger(rows) {
  return rows.map(({task, amount, date, client}) => `<div class="vg-row vg-line">
    <div><strong>${task}</strong><p>${client}${date ? " · " + date : ""}</p></div>
    <strong>${money(amount)}</strong></div>`).join("");
}

function render({user, section, esc, csrf, savedOnly}, {cards, icon}) {
  const saved = new Set(user.savedGigs || []);
  const bookmarks = gigs.filter(gig => saved.has(gig.id));
  const summary = cards([["Paid in December", total(paid), "wallet"], ["In escrow", total(escrow), "shield"],
    ["Active projects", projects.length, "Projects"], ["Saved gigs", bookmarks.length, "bookmark"]]);
  const label = '<small class="vg-label">VeriGig · Sample data</small>';
  const panel = (title, body, link, action) => `<article class="panel">
    <div class="vg-line"><h2>${title}</h2>${link ? `<a href="/dashboard/${link}">${action}</a>` : ""}</div>
    ${body}</article>`;
  switch (section) {
    case "overview":
      return `<div class="vg-welcome"><div>${label}<h2>Welcome, ${esc(user.name)}!</h2>
        <p>Track your work and find your next freelance project.</p></div>
        <a href="/dashboard/board">Browse live jobs ${icon("arrow")}</a></div>
        ${summary}
        <div class="panels">
          ${panel("Active projects", projectList(false), "projects", "Milestones")}
          ${panel("Recommended gigs", gigList(gigs.slice(0,2), saved), "gigs", "View all")}
        </div>
        <div class="panels">
          ${panel("Recent payments", ledger(paid.slice(0,2)), "earnings", "Earnings")}
          ${panel("Skills", '<p>Figma · React · CSS</p><p>Two credentials verified, one pending review.</p>', "credentials", "Credentials")}
        </div>`;
    case "gigs":
      return `${label}<div class="period vg-tabs">
        <a href="/dashboard/gigs" ${savedOnly ? "" : 'aria-current="page"'}>All gigs</a>
        <a href="/dashboard/gigs?saved=1" ${savedOnly ? 'aria-current="page"' : ""}>Saved (${bookmarks.length})</a>
        </div>${panel(savedOnly ? "Saved gigs" : "Recommended for you",
          gigList(savedOnly ? bookmarks : gigs, saved, csrf, savedOnly, Object.fromEntries(user.gigFeedback || [])))}`;
    case "projects":
      return label + panel("Active projects", projectList(true), "earnings", "View payments");
    case "earnings":
      return `${label}${cards([["Paid in December", total(paid), "wallet"], ["In escrow", total(escrow), "shield"]])}
        <div class="panels">${panel("Payment history", ledger(paid))}
          ${panel("In escrow", "<p>Awaiting milestone approval</p>" + ledger(escrow))}</div>`;
    case "credentials":
      return label + panel("Skills and credentials", credentials.map(([skill, course, status]) => `<div class="vg-line vg-row">
        <div><strong>${skill}</strong><p>${course}</p></div>
        <span class="account-state ${status === "Pending" ? "paused" : ""}">${status}</span>
      </div>`).join(""), "gigs", "Find gigs");
  }
}

module.exports.freelancer = {
  gigs, projects, credentials, money,
  pages: {
    gigs: ["Find gigs", "search"],
    projects: ["My projects", "Projects"],
    earnings: ["Earnings", "wallet"],
    credentials: ["Credentials", "shield"],
  },
  gigIds: gigs.map(gig => gig.id),
  render,
};
