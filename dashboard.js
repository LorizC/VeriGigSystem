const { reasons } = require("./action-reasons");
const { emailPattern, workspacePattern, searchPattern, passwordCharacters } = require("./input-rules");
const { userWorkspace, greetingName } = require("./dashboard-pages");
const paths = {
  search: "M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0 M16 16l6 6",
  wallet: "M20 8V5H5a2 2 0 0 0 0 4h16v12H5a2 2 0 0 1-2-2V7 M21 13h-6v4h6",
  bookmark: "M6 3h12v18l-6-4-6 4z",
  people: "M2 20v-2a6 6 0 0 1 12 0v2 M8 4a3 3 0 1 0 .01 0 M16 4a3 3 0 0 1 0 6 M17 13q5 0 5 7",
  list: "M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1",
  shield: "M12 2L4 5v6q0 7 8 11 8-4 8-11V5z M8 12l3 3 5-6",
  lock: "M6 10h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2ZM7 10V7a5 5 0 0 1 10 0v3m-5 5v2",
  book: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
  clock: "M12 2a10 10 0 1 0 .01 0 M12 6v6l4 2",
  profile: "M12 3a4 4 0 1 0 .01 0 M4 21a8 8 0 0 1 16 0",

  menu: "M3 6h18M3 12h18M3 18h18",
  bell: "M5 10a7 7 0 0 1 14 0v4l2 3H3l2-3z M10 20q2 3 4 0",
  settings: "M10 2h4l.6 2.6 2 .9 2.4-1.2 2 3.5-2 2v4.4l2 2-2 3.5-2.4-1.2-2 .9L14 22h-4l-.6-2.6-2-.9L5 19.7l-2-3.5 2-2V9.8l-2-2 2-3.5 2.4 1.2 2-.9z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0",
  Dashboard: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  Projects: "M3 19V5a1 1 0 0 1 1-1h6l2 3h8a1 1 0 0 1 1 1v11z M3 10h18",
  Calendar: "M3 5h18v16H3z M7 3v4m10-4v4M3 10h18M8 15h2m4 0h2",
  Reports: "M3 3v18h18M8 16v-4m5 4V6m5 10V9",
  logout: "M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5",
  arrow: "M5 12h14m-6-6 6 6-6 6",
  check: "m5 12 4 4L19 6",
  camera: "M3 7h4l2-3h6l2 3h4a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1ZM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  edit: "m4 16 12-12a2.83 2.83 0 0 1 4 4L8 20l-5 1 1-5ZM14 6l4 4",
  phone: "M7 3H4a2 2 0 0 0-2 2c.8 9 8 16.2 17 17a2 2 0 0 0 2-2v-3l-5-2-2 2a18 18 0 0 1-7-7l2-2-2-5Z",
  chat: "M21 11.5a9 9 0 0 1-9 9 10 10 0 0 1-4-.9L3 21l1.4-4.8A9 9 0 1 1 21 11.5Z M8 10h8M8 14h5",
  mail: "M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM3 7l9 6 9-6",
  pin: "M20 10q0 5-8 12Q4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  swap: "M3 7h17l-4-4m5 14H4l4 4",
  flag: "M5 21V4m0 0h11l-2 4 2 4H5",
  close: "M6 6l12 12M18 6 6 18",
  plus: "M12 5v14M5 12h14",
  chevron: "m9 5 7 7-7 7",
  star: "m12 2 3.1 6.4 7 1-5 5 1.2 7L12 18l-6.3 3.4 1.2-7-5-5 7-1Z",
};
const icon = key => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[key]}"/></svg>`;

const roles = { systemadmin: "System Admin", moderator: "Moderator", freelancer: "Freelancer User", client: "Client", user: "Freelancer User", admin: "Moderator", superadmin: "System Admin" };

const sidebarCategories = [
  ["Platform", ["ai-matching", "matches", "escrow", "credential-review"]],
  ["Administration", ["access", "accounts", "users", "settings", "announcements"]],
  ["Moderation", ["cases", "queue", "verification", "guidance", "project-reports", "disputes"]],
  ["Security", ["auth-logs", "system-logs", "activity", "alerts"]],
  ["Hiring", ["job-posting", "applicants", "talent"]],
  ["Find work", ["board", "applications"]],
  ["Projects", ["postings", "projects", "contracts", "bookings", "spending"]],
  ["Freelancer tools", ["skills", "gigs", "earnings", "credentials"]],
  ["Personal", ["inbox", "my-log", "account", "preferences"]],
];

// The freelancer account menu leads with Personal, and reaches profile, settings and
// documents from its own links, so those entries are left out of the list.
// Client menus also reach their profile and settings from their own links.
const workspaceHidden = { freelancer: ["account", "preferences", "credentials", "earnings", "gigs", "skills"], client: ["account", "preferences", "spending", "preview", "edit-profile"] };
function personalExtras(section, mode) {
  const item = (href, glyph, label, current) => `<a href="${href}" ${current ? 'aria-current="page"' : ""}>${icon(glyph)}${label}</a>`;
  return item("/dashboard/account", "profile", "My Profile", ["account", "edit-profile", "preview"].includes(section)) +
    (mode === "client" ? item("/dashboard/wallet", "wallet", "Funding Wallet", section === "wallet") :
      item("/dashboard/wallet", "wallet", "Payout Wallet", section === "wallet") +
      item("/credentials", "shield", "Verified Documents", false));
}

// mode is "freelancer" or "client" in the redesigned workspaces, otherwise empty.
function sidebarLinks(pages, section, mode = "", badges = {}) {
  const freelancer = !!mode;
  const permitted = new Map(pages.filter(([key]) => !mode || !workspaceHidden[mode].includes(key)));
  function link(key) {
    const [label, glyph] = permitted.get(key);
    const badge = badges[key] ? `<span class="nav-badge" aria-label="${badges[key]} unread">${badges[key] > 9 ? "9+" : badges[key]}</span>` : "";
    return `<a href="${url(key)}" ${key === section ? 'aria-current="page"' : ""}>${icon(glyph)}${label}${badge}</a>`;
  }
  const categories = freelancer
    ? [...sidebarCategories.filter(([title]) => title === "Personal"), ...sidebarCategories.filter(([title]) => title !== "Personal")]
    : sidebarCategories;
  const groups = categories.map(([title, keys]) => {
    const visible = keys.filter(key => permitted.has(key));
    if (!visible.length) return "";
    const id = "category-" + visible[0];
    return `<div class="nav-category" role="group" aria-labelledby="${id}">
      <h2 id="${id}">${title}</h2>${freelancer && title === "Personal" ? personalExtras(section, mode) : ""}${visible.map(link).join("")}
    </div>`;
  });
  return link("overview") + groups.join("");
}

function chatWindow(user, full, peer) {
  return `<div id="staff-chat" data-staff-id="${user.id}" ${full ? `class="chat-page" data-peer-id="${peer?._id || ""}"` : ""}>
  <button class="chat-launch" aria-label="Open staff messages" aria-expanded="false" aria-controls="chat-window">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a9 9 0 0 1-9 9 10 10 0 0 1-4-.9L3 21l1.4-4.8A9 9 0 1 1 21 11.5Z"/><path d="M8 10h8M8 14h5"/></svg>
  </button>
  <section id="chat-window" aria-labelledby="chat-title" ${full ? "" : "hidden"}>
    <div class="chat-top"><button type="button" class="chat-back" aria-label="Back to contacts" hidden>←</button>
      <h2 id="chat-title">Staff messages</h2>
      <a class="chat-profile" hidden>View profile</a>
      <a class="chat-max" href="/dashboard/messages" title="Maximize chat" aria-label="Maximize chat">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/></svg>
      </a>
      <button class="chat-close" aria-label="Close messages">×</button></div>
    <div class="chat-contacts"></div>
    ${full ? '<div class="chat-welcome">Select a staff member to start messaging.</div>' : ""}
    <div class="chat-history" hidden><button class="chat-older" hidden>Load earlier messages</button>
      <div class="chat-log" role="log" aria-label="Conversation"></div></div>
    <div class="chat-status" role="status"></div>
    <form hidden><textarea aria-label="Message" rows="2" maxlength="1000" placeholder="Write a message…" required></textarea>
      <button>Send</button></form>
  </section>
</div>`;
}

function staffHeader(pages, section, workspace, logo, role, avatar, unreadId, chatUnread = 0) {
  const labels = {
    overview: "Dashboard", accounts: "Accounts", access: "Moderators",
    settings: "Settings", "auth-logs": "Security", "system-logs": "System logs", escrow: "Escrow", users: "Accounts",
    matches: "Performance", disputes: "Disputes", "ai-matching": "Performance"
  };
  const primary = pages.filter(([key]) => !["notifications", "staff-profile", "messages", "my-log", "account", "preferences"].includes(key));
  const order = primary.some(([key]) => key === "accounts")
    ? ["overview", "accounts", "access", "auth-logs", "ai-matching"]
    : ["overview", "cases", "queue", "credential-review", "users", "escrow", "disputes", "project-reports"];
  const rank = ([key]) => order.includes(key) ? order.indexOf(key) : order.length;
  // Only the role's core pages sit in the top menu; every other page lives in the side menu.
  const tabs = primary.filter(([key]) => order.includes(key)).sort((a,b) => rank(a) - rank(b)).slice(0, 5);
  // The top menu stays the same on every page: a page opened from the side menu is highlighted there,
  // not swapped into the top menu.
  const brand = workspace === "Orbit" ? "VeriGig" : workspace;
  // A page from the side menu marks the account menu button instead.
  const fromMenu = section !== "messages" && !tabs.some(([key]) => key === section);
  return `<header class="vg-top">
    <a class="vg-logo" href="/dashboard"><b>V</b>${brand}</a>
    <nav aria-label="Primary">${tabs.map(([key,[title]]) =>
      `<a href="${url(key)}" ${key === section ? 'aria-current="page"' : ""}>${labels[key] || title}</a>`).join("")}</nav>
    <span class="vg-credit">${role}</span>
    <a class="vg-msg-link" href="/dashboard/messages" aria-label="Staff messages${chatUnread ? `, ${chatUnread} unread` : ""}" ${section === "messages" ? 'aria-current="page"' : ""}>${icon("chat")}${chatUnread ? `<span class="vg-msg-count" aria-hidden="true">${chatUnread > 9 ? "9+" : chatUnread}</span>` : ""}</a>
    <button popovertarget="notifications" aria-label="Notifications${unreadId ? ", unread updates" : ""}"
      ${unreadId ? `data-unread="${unreadId}"` : ""}>${icon("bell")}</button>
    <button id="menu" popovertarget="sidebar" aria-controls="sidebar" aria-label="Account and workspace menu"${fromMenu ? " data-current" : ""}>${avatar} &#9662;</button>
  </header>`;
}

const staffSubtitles = {
  announcements: "Send updates to the right audience and review past announcements.",
  matches: "See how freelancers and clients rate AI matches, which jobs freelancers save, and how well the AI skill suggestions and AI match perform.",
  "ai-matching": "How well VeriGig's AI skill suggestions and AI match perform: model accuracy, what it learned, hiring decisions and work outcomes.",
  escrow: "Track project progress, milestone payments and funds held in escrow.",
  accounts: "Find clients and freelancers, check account status and review deletion requests.",
  access: "Manage moderator permissions, access periods and assignments.",
  users: "Find client and freelancer accounts and check their current status.",
  cases: "Review moderation cases and credential submissions assigned to your role.",
  queue: "Check pending submissions and open the records that need review.",
  verification: "Check submitted credentials and their verification status.",
  "credential-review": "Review submitted documents and track credential decisions.",
  guidance: "Consult the review criteria before making a decision.",
  "project-reports": "Inspect flagged job postings, read each report and record an outcome.",
  disputes: "Review disputed milestones, evidence and resolution progress.",
  alerts: "Check accounts with repeated unsuccessful sign-in attempts.",
  activity: "Trace changes to account access and moderator permissions.",
  "auth-logs": "Filter sign-ins, failed attempts and other account events by date.",
  settings: "Configure platform defaults, security and moderator access.",
  "my-log": "Review your recent sign-ins and other account events.",
  "system-logs": "Trace account actions, moderator access, settings changes and data exports across VeriGig.",
  account: "View your staff profile and update your contact details.",
  preferences: "Manage your password, appearance and personal account preferences.",
  notifications: "Catch up on account notices and platform updates.",
  messages: "Choose a staff member to start or continue a conversation.",
  "staff-profile": "View this team member’s role and contact information."
};

// Client and freelancer page titles, with a one-line subtitle where the page has one.
const userSubtitles = {
  "my-log": "Review your recent sign-ins, password changes and other account events.",
  preferences: "Manage your password, appearance, notifications and other account preferences.",
  notifications: client => client
    ? "Catch up on proposals, bookings, escrow updates and messages from freelancers."
    : "Catch up on project invites, bookings, escrow payouts and messages from clients.",
};
function pageTitle(section, title, client) {
  const entry = userSubtitles[section];
  const subtitle = typeof entry === "function" ? entry(client) : entry;
  return subtitle ? `<div class="vg-page-head"><h1 class="vg-page-title">${title}</h1><p>${subtitle}</p></div>`
    : `<h1 class="vg-page-title">${title}</h1>`;
}

function staffHeading(section, title, role, owner) {
  const home = section === "overview";
  const trail = home ? '<span aria-current="page">Dashboard</span>' :
    `<a href="/dashboard">Dashboard</a><span aria-current="page">${title}</span>`;
  const subtitle = !owner && section === "access"
    ? "Assign moderator access to a verified account within your permissions."
    : staffSubtitles[section];
  return `<nav class="staff-path" aria-label="Breadcrumb"><span>${role}</span>${trail}</nav>
    ${home ? "" : `<div class="staff-heading"><h1>${title}</h1><p>${subtitle}</p></div>`}`;
}

// Success and failure messages after a form post, as a popup that closes itself after
// 10 seconds or when Continue is chosen. Without scripts the message stays inline.
// On the Escrow pages the popup closes after 5 seconds and shows a countdown bar.
function flashPopup(message, tone, esc, quick = false) {
  const error = tone === "error";
  return `<dialog id="flash" class="flash ${error ? "error" : "success"}" aria-labelledby="flash-title" aria-describedby="flash-text" data-seconds="${quick ? 5 : 10}"${quick ? " data-bar" : ""}>
    <span class="flash-icon" aria-hidden="true">${error ? "!" : "✓"}</span>
    <span class="flash-label">${error ? "Action required" : "Success"}</span>
    <h2 id="flash-title">${error ? "That didn’t go through" : "All set"}</h2>
    <p id="flash-text">${esc(message)}</p>
    <div class="flash-actions">
      <button type="button" data-flash-close autofocus>Continue</button></div>
    ${quick ? '<span class="vg-popup-bar" aria-hidden="true"><i data-flash-bar></i></span>' : ""}
  </dialog>
  <noscript><p class="notice" role="status">${esc(message)}</p></noscript>`;
}

function renderDashboard(context) {
  const { user, csrf, esc, notice, workspace = "Orbit", pages, section } = context;
  const config = context.config || require("./system-settings").defaults;

  const avatar = user.profilePhoto ? `<img class="avatar" src="${esc(user.profilePhoto)}" alt="">` :
    `<b class="avatar" aria-hidden="true">${esc(["systemadmin","moderator","freelancer"].includes(user.role) ? user.name.trim().split(/\s+/).slice(0,2).map(word => word[0]).join("").toUpperCase() : user.name[0])}</b>`;
  const heading = roles[user.role] || "User";
  const staffChat = user.role === "systemadmin" || user.role === "moderator";
  const clientWs = user.role === "client" && !!userWorkspace();
  const freelancer = user.role === "freelancer" && userWorkspace();
  // Both marketplace roles share the redesigned workspace shell.
  const vg = !!freelancer || clientWs;
  const topNav = vg || staffChat;
  const title = pages.find(([key]) => key === section)[1][0];
  const links = sidebarLinks(pages, section, freelancer ? "freelancer" : clientWs ? "client" : "", { inbox: context.dmUnread });
  const latest = context.notifications?.[0];
  const logo = esc(require("./system-settings").logoUrl(config.logo));
  const seen = user.noticesSeen;
  const unread = latest && (!seen?.at || latest.at > seen.at ||
    (+latest.at === +seen.at && String(latest._id) > String(seen.id)));
  return `<!doctype html>
<html lang="${config.language}"><head>
<style>@media (prefers-reduced-motion:no-preference) { @view-transition { navigation:auto } }</style>
<link rel="icon" href="${logo}">
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} - ${esc(workspace)}</title><link rel="stylesheet" href="/assets/dashboard.css">
<link rel="stylesheet" href="/assets/loading.css"><script defer src="/assets/loading.js"></script>
${["bookings","contracts"].includes(section) ? '<link rel="stylesheet" href="/assets/work.css">' : ""}
${["account","member","staff-profile","preview","edit-profile"].includes(section) ? '<link rel="stylesheet" href="/assets/profile.css">' : ""}
${clientWs ? '<link rel="stylesheet" href="/assets/client.css">' : ""}
${vg ? '<link rel="stylesheet" href="/assets/skill-picker.css">' : ""}
${section === "account" ? '<script defer src="/assets/profile.js"></script>' : ""}
${section === "account" || section === "edit-profile" ? '<script defer src="/assets/profile-rules.js"></script>' : ""}
<script defer src="/assets/session.js" data-page="${context.pageId || ""}" data-idle="${context.idleMs || ""}"></script>
<script defer src="/assets/dashboard.js"></script>
${staffChat && section === "messages" ? '<link rel="stylesheet" href="/assets/staff-chat.css"><script defer src="/assets/staff-chat.js"></script>' : ""}
${section === "preferences" ? '<link rel="stylesheet" href="/assets/preferences.css"><script defer src="/assets/preferences.js"></script>' : ""}
${topNav || (section === "member" && context.market?.member?.side === "freelancer") ? '<link rel="stylesheet" href="/assets/freelancer.css">' : ""}
${vg ? require("./privy").head(user, esc) : ""}
${vg ? '<script defer src="/assets/freelancer.js"></script><script defer src="/assets/handoff.js"></script>' : ""}
${vg && require("./chain-escrow").enabled() ? '<script defer src="/assets/escrow-wallet.js"></script>' : ""}
${vg || section === "bookings" ? '<script defer src="/assets/listing-rules.js"></script>' : ""}<script defer src="/assets/attachments.js"></script>
${section === "inbox" && context.dm ? '<link rel="stylesheet" href="/assets/inbox.css"><script defer src="/assets/inbox.js"></script>' : ""}
${staffChat ? '<link rel="stylesheet" href="/assets/staff.css">' : ""}
<link rel="stylesheet" href="/assets/motion.css"><script defer src="/assets/motion.js"></script></head>
<body data-wallet-kind="${vg && user.wallet?.address ? (user.wallet.kind === "email" ? "email" : "metamask") : ""}" class="${vg ? "freelancer vg-shell" + (clientWs ? " client-shell" : "") : staffChat ? "staff vg-shell" : section === "member" && context.market?.member?.side === "freelancer" ? "vg-public-page" : ""}">
<aside id="sidebar" ${topNav ? 'popover' : ''}>
  ${topNav ? `<div class="vg-identity">${avatar}<div><strong>${esc(user.name)}</strong>
    ${freelancer ? `<span class="vg-verified">${context.extra?.verified ? "✓ Verified Freelancer" : "Freelancer"}</span>` :
      clientWs ? `<span class="vg-verified">${user.emailVerified !== false ? "✓ Verified Client" : "Client"}</span>` : ""}</div>
    ${staffChat ? `<a href="/dashboard/account" aria-label="Open my profile" title="Open my profile">${icon("profile")}</a>` :
      `<a href="/dashboard/preferences" aria-label="Settings" title="Settings" ${section === "preferences" ? 'aria-current="page"' : ""}>${icon("settings")}</a>`}
  </div>
` :
    `<strong class="brand"><img width="30" height="30" alt="" src="${logo}"><span>${esc(workspace)}</span></strong>`}
  <nav aria-label="Workspace">
    <small>${freelancer ? "VeriGig / Freelancer" : clientWs ? "VeriGig / Client workspace" : heading}</small>
    ${links}
  </nav>
  <form method="post" action="/logout"><input type="hidden" name="csrf" value="${csrf}">
    <button class="logout">${icon("logout")}Log out</button>
  </form>
</aside>
<button id="shade" aria-label="Close sidebar" tabindex="-1"></button>
<div id="workspace">
${freelancer ? require("./freelancer-home").header(context, avatar, icon, unread) :
  clientWs ? require("./client-pages").header(context, avatar, icon, unread) :
  staffChat ? staffHeader(pages, section, esc(workspace), config.logo === "Orbit" ? "" : logo, heading, avatar, unread && latest._id, context.chatUnread) : `<header>
  <button id="menu" aria-label="Toggle sidebar" aria-controls="sidebar">${icon("menu")}</button>
  <h1>${title}</h1>
  <button popovertarget="notifications" aria-label="Notifications${unread ? ", unread updates" : ""}"
    ${unread ? `data-unread="${latest._id}"` : ""}>${icon("bell")}</button>
  <button popovertarget="settings" aria-label="Settings">${icon("settings")}</button>
  <a href="/dashboard/account" aria-label="Account Profile">${avatar}</a>
</header>`}
<section popover id="notifications"><div class="notice-head"><h2>Notifications</h2>
    ${config.inApp && context.notifications?.length ? (n => n ? `<span class="notice-count">${n} new</span>` : "")(context.notifications.filter(x => noticeNew(x, seen)).length) : ""}</div>
  <div class="notice-preview">${noticeRows(context.notifications, config, esc, seen, user.role)}</div>
  <a class="notice-link" href="/dashboard/notifications">View all notifications ${icon("arrow")}</a>
</section>
${vg ? "" : `<section popover id="settings"><h2>Settings</h2>
  <a href="/dashboard/preferences">Personal settings</a>
  <p><a href="/dashboard/preferences#password">Change password</a></p>
  ${["client","freelancer"].includes(user.role) ? `<p><a href="/dashboard/preferences#privacy">Profile privacy</a></p><a href="/dashboard/preferences#location">Location and bookings</a>
    <form class="grant" method="post" action="/dashboard/switch">
      <input type="hidden" name="csrf" value="${csrf}">
      <button name="role" value="${user.role === "client" ? "freelancer" : "client"}">Switch to ${user.role === "client" ? "Freelancer" : "Client"}</button>
    </form>` : ""}
</section>`}
<main>
  ${staffChat ? staffHeading(section, title, heading, user.role === "systemadmin") :
    (freelancer && !["overview", "account", "skills", "edit-profile", "preview", "earnings", "contracts", "board", "applications", "projects", "inbox", "bookings", "wallet"].includes(section) ||
      clientWs && !["overview", "account", "job-posting", "postings", "applicants", "talent", "contracts", "bookings", "spending", "inbox", "preview", "edit-profile", "wallet"].includes(section)) &&
      !(section === "member" && (context.market?.member?.side === "freelancer" || context.market?.member?.public)) ? pageTitle(section, title, clientWs) : ""}
  ${config.maintenance ? '<p class="notice">Maintenance mode is active.</p>' : ""}
  ${config.announcement ? `<p class="notice">${esc(config.announcement)}</p>` : ""}
  ${config.support ? `<p>Support · ${esc(config.support)}</p>` : ""}
  ${freelancer && section === "overview" ? "" : context.credentialPanel || ""}
  ${user.role === "moderator" && user.accessUntil ? `<p class="notice">Moderator access ends ${accessDate(user.accessUntil)} (Manila).</p>` : ""}
  ${notice ? flashPopup(notice, context.noticeTone, esc, section === "contracts") : ""}
  ${section === "account" ? freelancer ? require("./freelancer-pages").account(context, icon) :
    clientWs && context.extra?.sums ? require("./client-pages").account(context, icon) :
      staffChat ? require("./profile").staffAccount(context, icon, heading) : require("./profile").render(context, icon, heading) : pageContent(context)}
</main></div>
<dialog id="confirm-action" aria-labelledby="confirm-title" aria-describedby="confirm-message">
  <h2 id="confirm-title"></h2>
  <p id="confirm-message"></p>
  <ul id="confirm-features"></ul>
  <form id="confirmation-form" method="post" action="/dashboard/access">
    <label id="delete-check" hidden>Type the account email to confirm deletion
      <input name="confirmEmail" type="email" autocomplete="off" maxlength="254" required disabled>
    </label>
    <label id="confirm-reason" hidden>Reason for this change
      <select name="reason" required disabled data-options="${esc(JSON.stringify(reasons))}">
        <option value="" disabled selected>Select a reason</option>
      </select>
      <span>Your selection will appear in the activity log.</span>
    </label>
    <label id="confirm-password" hidden>Your current password
      <input type="password" name="currentPassword" pattern="${passwordCharacters.source}" autocomplete="current-password" required disabled
        maxlength="50" aria-describedby="confirm-error">
    </label>
    <p id="confirm-error" role="alert"></p>
    <div class="actions">
      <button type="button" id="cancel-action" autofocus>Cancel</button>
      <button type="submit" id="accept-action"></button>
    </div>
  </form>
</dialog>
</body></html>`;
};

const features = require("./features");
const { permissionGroups, presets, presetFor, manilaInput } = require("./access-policy");

function categoryRows(role, selected, available) {
  return permissionGroups(available).map(({title, keys}) => {
    const count = keys.filter(key => selected.includes(key)).length;
    return `<div class="permission-group">
      <label class="category-choice">
        <input type="checkbox" class="group-toggle" ${count === keys.length ? "checked" : ""}>
        <strong>${title}</strong><span class="group-count">${count} / ${keys.length}</span>
        <span class="category-description">${keys.map(key => features[role][key]).join(" · ")}</span>
      </label>
      <div hidden>${keys.map(key => `<input type="checkbox" name="permissions" value="${key}" data-label="${features[role][key]}" ${selected.includes(key) ? "checked" : ""}>`).join("")}</div>
    </div>`;
  }).join("");
}

function featureFields(role, selected = [], available = Object.keys(features[role])) {
  const choices = Object.values(presets).filter(p => p.keys.every(key => available.includes(key)));
  return `<label>Permission preset<select class="preset">
      <option value="">Custom</option>
      ${choices.map(p => `<option value="${p.keys.join(",")}" ${presetFor(selected) === p.name ? "selected" : ""}>${p.name}</option>`).join("")}
    </select></label>
    <button type="button" class="open-categories" aria-haspopup="dialog">
      Access categories <span data-access-count>${selected.length} of ${available.length} permissions</span>
    </button>
    <dialog class="category-picker" aria-label="Access categories">
      <div class="picker-heading"><h2>Access categories</h2>
        <button type="button" data-cancel-categories aria-label="Close without applying">${icon("close")}</button>
      </div>
      <p>Select a category to include all its permissions. A dash indicates a partial selection.</p>
      <div class="permission-tools">
        <button type="button" data-permissions="all">Select all access</button>
        <button type="button" data-permissions="none">Clear</button>
      </div>
      <fieldset class="permission-groups" aria-label="Available categories">
        ${categoryRows(role, selected, available)}
        <p>Only System Admins can grant settlement authorization. Escrow uses local test credits only.</p>
      </fieldset>
      <div class="picker-footer">
        <span data-access-count role="status"></span>
        <button type="button" data-cancel-categories>Cancel</button>
        <button type="button" data-apply-categories>Apply selection</button>
      </div>
    </dialog>`;
}

function durationField(current, ceiling, days = 0) {
  const date = current || ceiling;
  return `<label>Access ends (Manila time)
    <input type="datetime-local" name="until" data-days="${days}" value="${date ? manilaInput(date) : ""}"
      ${ceiling ? `required max="${manilaInput(ceiling)}"` : ""}>
    <span>${ceiling ? "Access must end by your own deadline." : days ? "Leave blank for " + days + " days of access." : "Leave blank for permanent access."}</span>
  </label>`;
}

function promotionForm(csrf, available, delegated, ceiling, paused, days) {
  if (paused) return '<article class="panel"><h2>Assign a Moderator</h2><p>New assignments are paused in System settings.</p></article>';
  return `<article class="panel promotion"><h2>Assign a Moderator</h2>
      <p>${delegated ? "Promote a verified freelancer or client. You can share your enabled features except the ability to promote users." : "Choose the features this verified freelancer or client can access across all dashboards."}</p>
      <form class="grant" method="post" action="/dashboard/access">
        <input type="hidden" name="role" value="moderator">
        <input type="hidden" name="csrf" value="${csrf}"><label>Account email<input required type="email" name="email" maxlength="254" pattern="${emailPattern.source}" title="Enter a valid account email, such as name@example.com." placeholder="admin@example.com"></label>
        ${available.length ? featureFields("moderator", [], available) : "<p>This Moderator will start with no permissions.</p>"}
        ${durationField(null, ceiling, days)}
        <button name="action" value="grant">Grant Moderator access</button>
      </form>
    </article>`;
}

function accessPanel({ monitoring, csrf, esc, available, config, history, historyPage }) {
  const categories = [
    ["directory", "Directory", "people", monitorPanel(monitoring, esc, "access", csrf, [], available)],
    ["assign", "Assign moderator", "shield", promotionForm(csrf, available, false, null, !available.length, config?.grantDays)],
    ["activity", "Access activity", "clock", activityPanel(history, esc, historyPage, monitoring)],
  ];
  return categoryPanels(categories, "Moderator categories");
}

function accountManagement(ctx) {
  const { user, section, monitoring, csrf, esc, available } = ctx;
  if (section === "accounts") {
    const { total, html, page } = monitoring.removals;
    return categoryPanels([
      ["accounts", "User accounts", "people", monitorPanel(monitoring, esc, section, csrf, ["monitor","suspendUsers","deleteUsers"])],
      ["deletions", "Deletion requests (" + total + ")", "list", html],
      ...(ctx.accountActivity ? [["account-activity", "Account activity", "clock", require("./system-logs").accountPanel(ctx.accountActivity, esc)]] : []),
    ], "Account management", page > 1 ? "deletions" : "accounts");
  }
  const categories = [];
  if (section === "users") categories.push(["users", "User monitoring", "people",
    monitorPanel(monitoring, esc, section, csrf, user.permissions || [])]);
  if (section === "users" && monitoring?.removals) categories.push(["deletions", `Deletion requests (${monitoring.removals.total})`, "list", monitoring.removals.html]);
  if (available) categories.push(["assign", "Assign moderator", "shield",
    promotionForm(csrf, available, true, user.accessUntil, ctx.grantsPaused, ctx.config?.grantDays)]);
  return categoryPanels(categories, "Account management", ctx.requested === "access" ? "assign" : monitoring?.removals?.page > 1 ? "deletions" : "users");
}

function securityLogs({ user, events, alerts, history, historyPage, requested, esc }) {
  const categories = [];
  if (user.permissions.includes("authLogs")) categories.push(["auth-logs", "Authentication logs", "shield",
    require("./auth-events").renderAuthLog(events, esc, user.role)]);
  if (user.permissions.includes("activity")) categories.push(["activity", "Access activity", "clock",
    activityPanel(history, esc, historyPage, null, events)]);
  if (user.permissions.includes("alerts")) categories.push(["alerts", "Sign-in alerts", "bell", alerts]);
  return categoryPanels(categories, "Security logs", requested);
}

function categoryPanels(categories, title, initial = categories[0][0]) {
  if (!categories.some(([key]) => key === initial)) initial = categories[0][0];
  const multiple = categories.length > 1;
  return `<section class="moderator-hub">
    ${multiple ? `<div role="tablist" aria-label="${title}" class="moderator-tabs" data-initial="${initial}">
      ${categories.map(([key, label, glyph]) => `<button type="button" role="tab"
        id="moderator-tab-${key}" aria-controls="moderator-panel-${key}" data-category="${key}"
        aria-selected="${key === initial}" tabindex="${key === initial ? 0 : -1}">${icon(glyph)}${label}</button>`).join("")}
    </div>` : ""}
    ${categories.map(([key,,,content]) => `<div id="moderator-panel-${key}"
      ${multiple ? `role="tabpanel" aria-labelledby="moderator-tab-${key}" tabindex="0" ${key === initial ? "" : "hidden"}` : ""}>${content}</div>`).join("")}
  </section>`;
}

function settingsPanel(ctx, workspace) {
  const { csrf, esc, available } = ctx;
  const token = `<input type="hidden" name="csrf" value="${csrf}">`;
  const workspacePanel = `<article class="panel system-settings"><h2>Workspace name</h2>
    <form class="grant" action="/dashboard/settings" method="post">
      ${token}<label>Workspace name<input name="workspace" pattern="${esc(workspacePattern.source)}" title="Use letters, numbers, spaces, periods, underscores, ampersands, apostrophes or single hyphens." type="text" required maxlength="24" value="${esc(workspace)}"></label>
      <button>Save name</button>
    </form>
  </article>`;
  const grantPanel = `<article class="panel system-settings"><h2>Access grants</h2>
    <p>Choose which permissions System Admins and Moderators can grant. Moderators can only share permissions they hold and cannot delegate promotion rights.</p>
    <p>Existing access stays in effect. Clear all permissions and save to pause new assignments.</p>
    <form class="grant" action="/dashboard/settings/grants" method="post">
      ${token}${featureFields("moderator", available)}
      <label>Confirm with your current password
        <input type="password" name="currentPassword" pattern="${passwordCharacters.source}" maxlength="50" autocomplete="current-password" required>
      </label>
      <button>Save access grants</button>
    </form>
  </article>`;
  return require("./system-settings").render(ctx, workspacePanel, grantPanel);
}

// The freelancer account menu as data, for pages outside the dashboard (the React credentials page):
// the same groups and order as sidebarLinks, each item with its icon markup.
function accountMenu(pages, current, badges = {}) {
  const mode = "freelancer";
  const permitted = new Map(pages.filter(([key]) => !workspaceHidden[mode].includes(key)));
  const item = (href, label, glyph, extra = {}) => ({ href, label, icon: icon(glyph), current: href === current, ...extra });
  const groups = [];
  if (permitted.has("overview")) groups.push({ title: "", items: [item("/dashboard", permitted.get("overview")[0], permitted.get("overview")[1])] });
  const categories = [...sidebarCategories.filter(([title]) => title === "Personal"), ...sidebarCategories.filter(([title]) => title !== "Personal")];
  for (const [title, keys] of categories) {
    const items = keys.filter(key => permitted.has(key)).map(key => item(url(key), permitted.get(key)[0], permitted.get(key)[1], badges[key] ? { badge: badges[key] } : {}));
    if (title === "Personal") items.unshift(item("/dashboard/account", "My Profile", "profile"),
      item("/dashboard/wallet", "Payout Wallet", "wallet"), item("/credentials", "Verified Documents", "shield"));
    if (items.length) groups.push({ title, items });
  }
  return { groups, settings: icon("settings"), logout: icon("logout"), chat: icon("chat"), bell: icon("bell") };
}

module.exports = { renderDashboard, accountMenu, noticeRows: (...a) => noticeRows(...a), noticeNew: (...a) => noticeNew(...a) };

const accessDate = value => value ? value.toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" }) : "Permanent";
const verbs = { suspend: "Suspended", reactivate: "Reactivated", delete: "Deleted", expire: "Expired", grant: "Granted", update: "Updated", revoke: "Revoked", migrate: "Migrated Auditor to" };
function activityPanel(history, esc, page = 1, directory, events) {
  const link = number => directory
    ? `/dashboard/access?q=${encodeURIComponent(directory.query)}&amp;page=${directory.page}&amp;history=${number}#activity`
    : events ? require("./auth-events").logUrl(events, events.page, number) + "#activity"
    : "/dashboard/activity?page=" + number;
  return `<article class="panel" id="activity"><h2>Access activity</h2>
    <p>Role, permission and account changes · Manila time</p>
    ${history.length ? history.slice(0, 30).map(({ _id, email, role, accessHistory: event }) => {
      const labels = keys => esc(keys.map(key => features.moderator[key] || key).join(", ") || "None");
      const before = event.before;
      const after = event.permissions;
      const ended = ["expire", "revoke"].includes(event.action);
      const when = event.at.toLocaleString("en-PH", { timeZone: "Asia/Manila" });
      const account = role === "deleted" ? "Deleted account" : email || "Email unavailable";
      return `<details><summary>${verbs[event.action]} ${event.role === "auditor" ? "Auditor" : roles[event.role]} · ${esc(account)} · ${when}</summary>
        <p>Account ID · ${esc(_id)}</p><p>Changed by · ${esc(event.actor)}</p>
        ${event.reason ? `<p><strong>Reason</strong> &middot; ${esc(event.reason)}</p>` : ""}
        ${before ? `<p>Before &middot; ${labels(before)}</p>
          <p>Added &middot; ${labels(after.filter(key => !before.includes(key)))}</p>
          <p>Removed &middot; ${labels(before.filter(key => !after.includes(key)))}</p>
          <p>Access end &middot; ${event.action === "grant" ? "No prior access" : accessDate(event.previousUntil)}
            &rarr; ${ended ? "Ended" : accessDate(event.until)}</p>` : ""}
        ${["freelancer", "client", "user"].includes(event.role) ? "" : `<p>Enabled features &middot; ${labels(after)}</p>`}</details>`;
    }).join("") : "<p>No changes recorded yet.</p>"}
    <div class="results">
      ${page > 1 ? `<a href="${link(page - 1)}">Previous</a>` : ""}
      Page ${page}
      ${history.length > 30 ? `<a href="${link(page + 1)}">Next</a>` : ""}
    </div>
  </article>`;
}

function directoryIdentity(row, esc, date, linkProfile = false) {
  const name = esc(row.name || "Unnamed");
  const identity = linkProfile ? `<a href="/dashboard/staff-profile?peer=${row._id}">${name}</a>` : name;
  return `<div><strong>${identity}</strong><p>${esc(row.email)}</p>
    <p class="directory-city">${icon("pin")}${esc(row.city?.trim() || "No city set")}</p>
    ${row._id ? `<span>Account ID</span> <code>${esc(row._id)}</code>` : ""}</div>
    ${date ? `<div><span>Registered</span><p>${date(row.createdAt)}</p></div>
    <div><span>Last sign-in</span><p>${date(row.lastLoginAt)}</p></div>` : ""}`;
}

function directoryActions(email, controls) {
  return `<details class="entry-menu" name="account-actions">
    <summary aria-label="Actions for ${email}">Actions <span aria-hidden="true">&#9662;</span></summary>
    <div class="entry-options">${controls}</div>
  </details>`;
}

function userControls(row, csrf, permissions, esc, path) {
  return `<form method="post" action="${path}" class="user-controls" data-account="${esc(row.email)}">
    <input type="hidden" name="csrf" value="${csrf}">
    <input type="hidden" name="id" value="${row._id}">
    <input type="hidden" name="version" value="${row.sessionVersion ?? 0}">
    ${permissions.includes("suspendUsers") ? `<button name="action" aria-haspopup="dialog" value="${row.suspended ? "reactivate" : "suspend"}">${row.suspended ? "Reactivate" : "Suspend"}</button>` : ""}
    ${permissions.includes("deleteUsers") ? '<button name="action" aria-haspopup="dialog" value="delete">Delete</button>' : ""}
  </form>`;
}

function monitorPanel({ rows, total, query, page, pages, roleFilter, status, city }, esc, section, csrf, permissions, available) {
  const accounts = section === "accounts";
  const manage = accounts || (section === "users" && (permissions.includes("suspendUsers") || permissions.includes("deleteUsers")));
  const dates = permissions.includes("monitor");
  const adminView = section === "access";
  const path = url(section);
  const prompt = adminView || accounts ? "Search by name, email or account ID" : "Search by name or email";
  const date = value => value ? value.toLocaleString("en-PH", {
    timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short",
  }) : "Not recorded";
  const link = (number, label) =>
    `<a href="${path}?q=${encodeURIComponent(query)}&amp;page=${number}${roleFilter ? "&amp;role=" + roleFilter : ""}${status ? "&amp;status=" + status : ""}">${label}</a>`;
  return `<article class="panel monitor">
    <h2>${adminView ? "Access directory" : accounts ? "User accounts" : "User monitoring"}</h2>
    ${section === "users" ? `<div class="monitor-location">${icon("pin")}
      <span>${city?.trim() ? esc(city) + " and users without a city" : "All cities · No moderator city set"}</span>
      <a href="/dashboard/account">Edit profile</a></div>` : ""}
    <p>${adminView ? "Current Moderators" : "Standard accounts only"} ${manage || adminView ? "" : "&middot; Read only"} ${dates || adminView ? "&middot; Manila time" : ""}</p>
    <form method="get" action="${path}" class="search-users">
      <input type="search" name="q" pattern="${esc(searchPattern.source)}" title="Enter a name, email or account ID. Double hyphens and special operators are not allowed." maxlength="100" aria-label="${prompt}"
        placeholder="${prompt}" value="${esc(query)}">
      ${adminView ? "" : `<select name="role" aria-label="Account type"><option value="">All users</option>
        <option value="client" ${roleFilter === "client" ? "selected" : ""}>Clients</option>
        <option value="freelancer" ${roleFilter === "freelancer" ? "selected" : ""}>Freelancers</option></select>`}
      ${accounts ? `<select name="status" aria-label="Account status"><option value="">All statuses</option>
        <option value="active" ${status === "active" ? "selected" : ""}>Active</option>
        <option value="suspended" ${status === "suspended" ? "selected" : ""}>Suspended</option></select>` : ""}
      <button>Search</button>${query || roleFilter || status ? `<a href="${path}">Clear</a>` : ""}
    </form>
    <div class="results"><strong>${total} matching accounts</strong>
      ${page > 1 ? link(page - 1, "Previous") : ""} Page ${page} of ${pages}
      ${page < pages ? link(page + 1, "Next") : ""}
    </div>
    ${adminView ? adminAccounts(rows, date, esc, csrf, available) : rows.map(row => `
      <section class="access-entry">
        <div class="entry-info admin-record">
          ${directoryIdentity(row, esc, dates ? date : null)}
          <div><span>Role</span><p>${roles[row.role] || "Freelancer User"}</p></div>
          <div><span>Status</span><p><span class="account-state ${row.suspended ? "paused" : ""}">${row.suspended ? "Suspended" : "Active"}</span></p></div>
        </div>
        ${manage ? directoryActions(esc(row.email), userControls(row, csrf, permissions, esc, path)) : ""}
      </section>`).join("") || "<p>No users found.</p>"}
  </article>`;
}
function adminAccounts(rows, date, esc, csrf, available) {
  if (!rows.length) return "<p>No matching Moderators.</p>";
  const token = `<input type="hidden" name="csrf" value="${csrf}">`;
  return rows.map(row => {
    const enabled = Object.keys(features.moderator).filter(key => row.permissions?.includes(key));
    const retained = enabled.filter(key => !available.includes(key));
    const active = !row.suspended && (!row.accessUntil || row.accessUntil > new Date());
    const permissionCards = permissionGroups(enabled).map(({ title, icon: glyph, keys }) =>
      `<section><h3>${icon(glyph)}${esc(title)}</h3>
        ${keys.map(key => `<p>${icon("check")}${esc(features.moderator[key])}</p>`).join("")}
      </section>`).join("");
    return `<section class="access-entry" id="admin-${row._id}">
      <div class="entry-info admin-record">
      ${directoryIdentity(row, esc, date, active)}
      <div><span>Access ends</span><p>${accessDate(row.accessUntil)}</p></div>
      <button class="view-permissions" type="button" aria-haspopup="dialog" aria-controls="permissions-${row._id}">
        ${icon("shield")}Permissions (${enabled.length})
      </button>
      </div>
        <dialog class="permission-view" id="permissions-${row._id}" aria-labelledby="permissions-title-${row._id}">
          <div class="permission-heading">
            <div><h2 id="permissions-title-${row._id}">Permissions for ${esc(row.name || "Unnamed")}</h2>
              <p>${esc(row.email)}</p></div>
            <button type="button" aria-label="Close permissions" autofocus>${icon("close")}</button>
          </div>
          <div class="permission-cards">${permissionCards || "<p>No permissions enabled.</p>"}</div>
        </dialog>
        <dialog class="permission-editor" aria-labelledby="edit-title-${row._id}" aria-describedby="edit-account-${row._id}">
          <h2 id="edit-title-${row._id}">Edit permissions</h2>
          <p id="edit-account-${row._id}">${esc(row.email)}</p>
          <form id="edit-${row._id}" class="grant" method="post" action="/dashboard/access" data-account="${esc(row.email)}">
            ${token}<input type="hidden" name="id" value="${row._id}">
            <input type="hidden" name="version" value="${row.sessionVersion}">
            <input type="hidden" name="role" value="${row.role}">
            ${available.length ? featureFields(row.role, enabled, available) : ""}
            ${retained.length ? `<fieldset><legend>Existing restricted access</legend>
              <p>Uncheck to remove. These permissions cannot be granted again or extended while restricted.</p>
              ${categoryRows(row.role, retained, retained)}
            </fieldset>` : ""}
            ${durationField(row.accessUntil)}
            <div class="actions">
              <button type="button" class="cancel-edit">Cancel</button>
              <button name="action" value="update">Save permissions</button>
            </div>
          </form>
        </dialog>
        ${directoryActions(esc(row.email), `
            <button type="button" class="open-edit" aria-haspopup="dialog">Edit permissions</button>
            <button form="edit-${row._id}" name="action" value="revoke" formnovalidate aria-haspopup="dialog">Restore original role</button>
        `)}
    </section>`;
  }).join("");
}

const url = key => key === "overview" ? "/dashboard" : "/dashboard/" + key;

function announcements({ posts, user, csrf, esc, config }) {
  const audiences = { all: "Everyone", client: "Clients", freelancer: "Freelancers", moderator: "Moderators" };
  return `<div class="panels announcement-board"><article class="panel"><h2>Post a notification</h2>
    ${config.inApp ? `<p>Posts appear in the notification bell for up to 30 days. Targeted posts use the registered account type.</p>
    <form method="post" action="/dashboard/announcements" class="grant">
      <input type="hidden" name="csrf" value="${csrf}">
      <fieldset class="audience-options"><legend>Audience</legend>
      ${Object.entries(audiences).map(([key,label]) => `<label><input type="checkbox" name="audience" value="${key}">${label}</label>`).join("")}</fieldset>
      <label>Message<textarea name="message" rows="5" maxlength="500" required placeholder="Write up to 500 characters"></textarea></label>
      <button>Post notification</button>
    </form>` : "<p>In-app notifications are disabled in System Settings.</p>"}</article>
    <article class="panel"><h2>${user.role === "moderator" ? "My recent posts" : "Recent posts"}</h2>
    ${posts.map(post => `<div><strong>${[].concat(post.audience).map(key => audiences[key]).join(", ")}</strong><p>${esc(post.message)}</p>
      <small>${roles[post.authorRole]} · ${post.at.toLocaleString(config.language, { timeZone: config.zone })}</small></div>`).join("") || "<p>No announcements yet.</p>"}</article></div>`;
}

// Notifications: each row gets an icon for its kind (from its title), a short time ("3h ago",
// full date on hover) and a dot while it's newer than what the person last opened.
const noticeKinds = [
  [/message/i, "chat", "blue"], [/booking/i, "Calendar", "violet"], [/dispute|overdue/i, "flag", "red"],
  [/milestone|payment|funded|released|deposit/i, "wallet", "green"], [/credential/i, "shield", "green"],
  [/proposal|offer|hired|selected|listing|project/i, "Projects", "violet"], [/drop/i, "close", "amber"],
  [/announcement/i, "bell", "amber"], [/sign-in|deletion|locked/i, "lock", "amber"],
];
function noticeWhen(at, config) {
  const mins = Math.floor((Date.now() - at) / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return mins + "m ago";
  if (mins < 24 * 60) return Math.floor(mins / 60) + "h ago";
  if (mins < 48 * 60) return "Yesterday";
  if (mins < 7 * 24 * 60) return Math.floor(mins / 1440) + "d ago";
  return at.toLocaleDateString(config.language, { timeZone: config.zone, month: "short", day: "numeric", year: "numeric" });
}
const noticeNew = (n, seen) => !seen?.at || n.at > seen.at || (+n.at === +seen.at && String(n._id) > String(seen.id));
function noticeRows(rows, config, esc, seen, role) {
  if (!config.inApp) return '<p class="notice-empty">In-app notifications are turned off.</p>';
  return rows?.map(n => {
    const title = require("./operations").noticeTitle(n);
    const [, glyph, tone] = noticeKinds.find(([pattern]) => pattern.test(title)) || [null, "bell", "gray"];
    const fresh = noticeNew(n, seen);
    const href = require("./operations").noticeLink(n, role);
    const tag = href ? "a" : "article";
    return `<${tag} class="notice-item${fresh ? " is-new" : ""}${href ? " is-link" : ""}"${href ? ` href="${esc(href)}"` : ""} data-notice="${n._id}">
    <span class="notice-icon tone-${tone}" aria-hidden="true">${icon(glyph)}</span>
    <div class="notice-body"><div class="notice-top"><strong>${esc(title)}</strong>
      <time datetime="${n.at.toISOString()}" title="${esc(n.at.toLocaleString(config.language, { timeZone: config.zone, dateStyle: "medium", timeStyle: "short" }))}">${noticeWhen(n.at, config)}</time></div>
      <p>${esc(n.message)}</p></div>${fresh ? '<span class="notice-dot" aria-label="New"></span>' : ""}</${tag}>`;
  }).join("") || `<div class="notice-empty">${icon("bell")}<b>You're all caught up</b><p>Updates about your projects, escrow and messages appear here.</p></div>`;
}
// The inbox page groups rows by day: Today, Yesterday, then the date.
function noticeGroups(rows, config, esc, seen, role) {
  if (!config.inApp || !rows?.length) return noticeRows(rows, config, esc, seen, role);
  const day = d => d.toLocaleDateString("en-CA", { timeZone: config.zone });
  const today = day(new Date()), yesterday = day(new Date(Date.now() - 864e5));
  const groups = new Map();
  for (const n of rows) { const key = day(n.at); groups.set(key, [...(groups.get(key) || []), n]); }
  return [...groups].map(([key, list]) => `<section class="notice-day"><h3>${key === today ? "Today" : key === yesterday ? "Yesterday" :
    esc(list[0].at.toLocaleDateString(config.language, { timeZone: config.zone, weekday: "long", month: "long", day: "numeric" }))}</h3>
    ${noticeRows(list, config, esc, seen, role)}</section>`).join("");
}

function pageContent(ctx) {
  if (ctx.section === "messages") return chatWindow(ctx.user, true, ctx.staffProfile);
  if (ctx.section === "staff-profile") {
    return require("./profile").staff(ctx.staffProfile, ctx.esc, icon, roles[ctx.staffProfile.role]);
  }
  if (ctx.section === "notifications") {
    const { page, pages, rows } = ctx.inbox;
    const seen = ctx.inbox.seen ?? ctx.user.noticesSeen;
    const fresh = ctx.config.inApp ? rows.filter(n => noticeNew(n, seen)).length : 0;
    return `<section class="panel notice-inbox"><div class="notice-head"><h2>All notifications</h2>
        ${fresh ? `<span class="notice-count">${fresh} new</span>` : ""}</div>
      ${noticeGroups(rows, ctx.config, ctx.esc, seen, ctx.user.role)}
      ${pages > 1 ? `<nav aria-label="Notification pages">
        ${page > 1 ? `<a href="?page=${page - 1}">← Newer</a>` : "<span></span>"}
        <span>Page ${page} of ${pages}</span>
        ${page < pages ? `<a href="?page=${page + 1}">Older →</a>` : "<span></span>"}
      </nav>` : ""}</section>`;
  }
  const workspaceUser = ctx.user.role === "freelancer" && userWorkspace();
  if (ctx.section === "member") return ctx.market.member.side === "freelancer" ? require("./freelancer-pages").member(ctx, icon) :
    ctx.market.member.public ? require("./client-pages").publicProfile(ctx, icon) :
    require("./profile").member(ctx.market.member, ctx.esc, icon, ctx.csrf);
  if (workspaceUser && ctx.section === "board" && ctx.market?.board) return require("./freelancer-pages").board(ctx, icon);
  if (ctx.user.role === "client" && userWorkspace() && ctx.extra) {
    const cp = require("./client-pages");
    if (ctx.section === "overview" && ctx.extra.sums) return cp.home(ctx);
    if (ctx.section === "talent" && ctx.extra.filters) return cp.talent(ctx);
    if (ctx.section === "postings" && ctx.extra.counts) return cp.postings(ctx);
    if (ctx.section === "job-posting" && ctx.extra.listings) return cp.jobPosting(ctx);
    if (ctx.section === "applicants" && ctx.extra.stats && ctx.market) return cp.applicants(ctx);
    if (ctx.section === "spending" && ctx.extra.series) return cp.spending(ctx);
    if (ctx.section === "wallet" && ctx.extra.wallet) return require("./wallet-page").render(ctx);
    if (ctx.section === "edit-profile") return cp.editProfile(ctx);
    if (ctx.section === "preview" && ctx.extra.view) return cp.publicProfile(ctx, icon, { view: ctx.extra.view, preview: true });
    if (ctx.section === "contracts" && ctx.extra.sums && ctx.market) return cp.contracts(ctx, require("./marketplace").render({ ...ctx, escrowParts: true }, cards, icon));
  }
  if (workspaceUser && ctx.section === "applications" && ctx.market) return require("./freelancer-pages").applications(ctx);
  if (workspaceUser && ctx.section === "contracts" && ctx.extra?.escrow)
    return require("./freelancer-pages").contracts(ctx, require("./marketplace").render({ ...ctx, escrowParts: true }, cards, icon));
  if (ctx.market) return require("./marketplace").render(ctx, cards, icon);
  // Performance: AI match ratings and saves (Recommendation feedback) and the AI performance report, as
  // two tabs in the same tab bar as the other staff pages. Only the System Admin can reset the learning.
  if (["matches", "ai-matching"].includes(ctx.section) && (ctx.insights || ctx.aiMatching)) {
    const ai = !ctx.insights, admin = ctx.section === "ai-matching";
    const links = admin ? ["/dashboard/ai-matching?view=feedback", "/dashboard/ai-matching"] : ["/dashboard/matches", "/dashboard/matches?view=ai"];
    const tab = (href, glyph, label, on) => `<a href="${href}"${on ? ' aria-current="page"' : ""}>${icon(glyph)}${label}</a>`;
    return `<nav class="moderator-tabs log-categories perf-tabs" aria-label="Performance">${tab(links[0], "list", "Recommendation feedback", !ai)}${tab(links[1], "Reports", "AI performance", ai)}</nav>` +
      (ai ? require("./skill-learning").render(ctx.aiMatching, { esc: ctx.esc, cards, csrf: ctx.csrf, on: !!ctx.config?.skillLearning, owner: admin && ctx.user.role === "systemadmin" })
        : require("./admin-insights").render({ ...ctx, section: "matches" }, { cards }));
  }
  if (ctx.insights) return require("./admin-insights").render(ctx, { cards });
  const { section, user, csrf, esc, history, monitoring, workspace = "Orbit" } = ctx;
  const freelancer = user.role === "freelancer" && userWorkspace();
  if (freelancer && (section === "overview" || Object.hasOwn(freelancer.pages, section)))
    return freelancer.render(ctx, { cards, icon });
  switch (section) {
    case "overview":
      if (user.role === "freelancer") return `<section class="hero"><small>My workspace</small>
        <h2>Welcome back, ${esc(greetingName(user))}!</h2><p>Your email is verified. Open Account Profile to see your details.</p>
        <div class="planet" aria-hidden="true"><i></i></div></section>`;
      return require("./staff-overview").render(ctx, { bars, moderatorCoverage, icon, url, verbs, roles });
    case "access": return user.role === "systemadmin" ? accessPanel(ctx) : accountManagement(ctx);
    case "preferences": return require("./preferences").render(ctx, icon, roles[user.role]);
    case "settings": return settingsPanel(ctx, workspace);
    case "inbox": return ctx.dm ? require("./messages").render(ctx) : "<p>Messages are available in the marketplace workspace.</p>";
    case "system-logs": return ctx.logs ? require("./system-logs").render(ctx.logs, ctx.esc, icon) : "";
    case "ai-matching": return ctx.aiMatching ? require("./skill-learning").render(ctx.aiMatching,
      { esc, cards, csrf: ctx.csrf, on: !!ctx.config?.skillLearning, owner: user.role === "systemadmin" }) : "";
    case "my-log": return require("./auth-events").renderAuthLog(ctx.events, esc, user.role);
    case "auth-logs":
    case "alerts":
    case "activity": return user.role === "moderator" ? securityLogs(ctx) :
      require("./auth-events").renderAuthLog(ctx.events, esc, user.role, icon);
    case "accounts":
    case "users": return accountManagement(ctx);
    case "announcements": return announcements(ctx);
    case "queue":
    case "verification":
    case "guidance":
    case "cases": {
      const { cases, credentials } = require("./moderation").render(ctx);
      const summary = ctx.review.credentialInsights ? require("./admin-insights").render({
        ...ctx, section: "credential-review", insights: ctx.review.credentialInsights,
      }, { cards }) : "";
      const tabs = [];
      if (cases) tabs.push(["cases", "Case overview", "list", cases]);
      const verification = (ctx.review.documents || "") + credentials + summary;
      if (verification) tabs.push(["credential-review", "Credential verification", "shield", verification]);
      return categoryPanels(tabs, "Reviews", ctx.requested === "cases" ? "cases" : "credential-review");
    }
    default: return "";
  }
}

function cards(items) {
  return `<div class="kpis">${items.map(([label, value, glyph]) => `
    <article class="panel"><span>${icon(glyph)}</span>${label}<strong>${value.toLocaleString("en-PH")}</strong></article>`).join("")}</div>`;
}

function bars(title, description, rows, max) {
  const ceiling = max || Math.max(1, ...rows.map(row => row[1]));
  return `<article class="panel breakdown">
    <h2>${title}</h2><p>${description}</p>
    ${rows.map(([label, count]) => `<div class="bar"><span>${label}</span><strong>${count.toLocaleString("en-PH")}</strong>
      <progress aria-label="${label}" value="${count}" max="${ceiling}"></progress></div>`).join("")}</article>`;
}

function moderatorCoverage(admins) {
  const groups = permissionGroups(Object.keys(features.moderator));
  return `<article class="panel permission-summary"><h2>Moderator permissions</h2>
    <p>Each moderator counts once per category if they have any permission in it.</p>
    ${groups.map(({ title, keys }) => {
      const count = admins.filter(a => keys.some(key => a.permissions?.includes(key))).length;
      return `<div class="permission-row"><span>${title}</span>
        <progress aria-hidden="true" value="${count}" max="${admins.length || 1}"></progress>
        <strong>${count} / ${admins.length}</strong></div>`;
    }).join("")}</article>`;
}
