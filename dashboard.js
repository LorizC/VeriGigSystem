const paths = {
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
};
const icon = key => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[key]}"/></svg>`;

module.exports = function dashboard(name, email, csrf) {
  const sections = ["Projects", "Calendar", "Reports"];
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Dashboard</title><link rel="stylesheet" href="/assets/dashboard.css">
<script defer src="/assets/dashboard.js"></script></head>
<body>
<aside id="sidebar">
  <strong class="brand"><i></i>Orbit</strong>
  <nav aria-label="Workspace">
    <small>Workspace</small>
    ${["Dashboard", ...sections].map(key => `<button data-page="${key}">${icon(key)}${key}</button>`).join("")}
  </nav>
  <form method="post" action="/logout"><input type="hidden" name="csrf" value="${csrf}">
    <button>${icon("logout")}Log out</button>
  </form>
</aside>
<button id="shade" aria-label="Close sidebar" tabindex="-1"></button>
<div id="workspace">
<header>
  <button id="menu" aria-label="Toggle sidebar" aria-controls="sidebar">${icon("menu")}</button>
  <h1>Dashboard</h1>
  <button popovertarget="notifications" aria-label="Notifications">${icon("bell")}</button>
  <button popovertarget="settings" aria-label="Settings">${icon("settings")}</button>
  <b class="avatar" aria-hidden="true">${name[0]}</b>
</header>
<section popover id="notifications"><h2>Notifications</h2><p>No new notifications.</p></section>
<section popover id="settings"><h2>Settings</h2>
  <label><input type="checkbox" id="dark"> Dark mode</label>
</section>
<main>
  <div id="home">
    <section class="hero">
      <small>My workspace</small>
      <h2>Welcome, ${name}!</h2>
      <p>Where would you like to start?</p>
      <div class="planet" aria-hidden="true"><i></i></div>
    </section>
    <h2>Quick access</h2>
    <div class="cards">
      ${sections.map(key => `<button data-page="${key}"><span>${icon(key)}</span>${key}${icon("arrow")}</button>`).join("")}
    </div>
    <h2>Account</h2>
    <section class="account">
      <b class="avatar">${name[0]}</b>
      <div><strong>${name}</strong><p>${email}</p></div>
      <span>${icon("check")}Email verified</span>
    </section>
  </div>
  <section id="placeholder" hidden>
    <h2></h2><p>This section is coming soon.</p>
    <button data-page="Dashboard">Back to dashboard</button>
  </section>
</main></div></body></html>`;
};
