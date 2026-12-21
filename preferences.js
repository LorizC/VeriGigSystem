const privacy = require("./market-privacy");

function render({ user, csrf, esc, config, removal }, icon, role) {
  const member = privacy.roles.includes(user.role);
  const freelancer = user.role === "freelancer";
  const token = `<input type="hidden" name="csrf" value="${csrf}">`;
  const tabs = [
    ["general", "General", "settings"],
    ...(member ? [["privacy", "Privacy", "lock"], ["location", "Location & bookings", "pin"]] : []),
    ["password", "Security", "shield"],
  ];

  const general = `<section class="panel pref-identity">
    ${user.profilePhoto ? `<img class="avatar" alt="" src="${esc(user.profilePhoto)}">` :
      `<span class="avatar" aria-hidden="true">${esc(user.name[0])}</span>`}
    <div><h2>${esc(user.name)}</h2><p>${user.username ? "@" + esc(user.username) + " · " : ""}${freelancer ? "Freelancer" : role}</p></div>
    <a href="/dashboard/account">View profile ${icon("arrow")}</a>
  </section>
  <section class="panel pref-appearance">
    <h2 id="theme-heading">Appearance</h2>
    <p>Choose a theme for this browser. System follows your device settings.</p>
    <div class="theme-options" role="radiogroup" aria-labelledby="theme-heading">
      ${[["light","Light"],["dark","Dark"],["system","System"]].map(([value, title]) =>
        `<label>
          <span class="theme-preview theme-${value}" aria-hidden="true">
            <span class="theme-window"><i></i><i></i><i></i></span>
          </span>
          <span class="theme-label"><input type="radio" name="dashboard-theme" value="${value}">${title}</span>
        </label>`).join("")}
    </div>
  </section>`;

  const location = member ? `<section class="panel pref-form">
    <h2>Location and bookings</h2>
    <p>${freelancer ? "Give nearby jobs a higher match score." : "See freelancers in your city first when browsing bookings."}</p>
    <form method="post" action="/dashboard/jobs">${token}
      <label>City or municipality (optional)
        <input type="text" name="city" maxlength="80" value="${esc(user.city || "")}" placeholder="e.g. Baguio City" autocomplete="address-level2">
      </label>
      <p>Enter a city name only. Leave it blank to turn off local recommendations.</p>
      ${freelancer ? `<label class="booking-choice">
        <input type="checkbox" name="bookable" ${user.bookable ? "checked" : ""}>
        Accept direct booking requests
      </label><p>Clients can request same-day and scheduled work. Your privacy choices determine who sees your listing.</p>` : ""}
      <button name="action" value="preferences">Save preferences</button>
    </form>
  </section>
  <div class="pref-side">
    <section class="panel">
      <h2>${icon("lock")}Profile visibility</h2>
      <p>${freelancer ? "Booking listings share your city and skills by default. Choose which details clients can see." : "Your saved city is separate from the public location on each job post."}</p>
      <a href="#privacy">Manage privacy ${icon("arrow")}</a>
    </section>
    <section class="panel">
      <h2>${icon("Calendar")}Bookings</h2>
      <p>${freelancer ? "Review requests and upcoming work." : "Find freelancers or check your requests."}</p>
      <a href="/dashboard/bookings">Open bookings ${icon("arrow")}</a>
    </section>
  </div>` : "";

  const security = `<section class="panel pref-form">
    <h2>Change password</h2>
    <p>Changing your password signs you out on all devices.</p>
    <form method="post" action="/dashboard/password">${token}
      <label>Current password<input type="password" required name="currentPassword" autocomplete="current-password" maxlength="50"></label>
      <label>New password<input type="password" required name="password" autocomplete="new-password" minlength="${config.passwordMin}" maxlength="50" aria-describedby="password-guide"></label>
      <p id="password-guide">Use ${config.passwordMin}–50 characters with a letter, a digit and a symbol from <strong>! @ ^ ~ .</strong></p>
      <label>Confirm new password<input type="password" required name="confirm" autocomplete="new-password" minlength="${config.passwordMin}" maxlength="50"></label>
      <button>Change password</button>
    </form>
  </section>
  <section class="panel pref-side pref-form">
    <h2>${icon("clock")}Sign-in activity</h2>
    <p>Review recent sign-ins and activity on your account.</p>
    <a href="/dashboard/my-log">View my activity ${icon("arrow")}</a>
    ${member ? `<hr><h2>Account deletion</h2>
      <form method="post" action="/dashboard/deletion-request">${token}
      ${removal ? `<p>Your request is pending System Admin review. You can withdraw it before approval.</p>
        <button name="action" value="withdraw">Withdraw request</button>` :
      `<p>A System Admin must approve your request within seven days. Approval permanently removes your account and credentials. Audit and work records remain.</p>
        <label>Current password<input type="password" required name="currentPassword" autocomplete="current-password" maxlength="50"></label>
        <button class="request-deletion" name="action" value="request">Request account deletion</button>`}
      </form>` : ""}
  </section>`;

  const panels = { general, privacy: privacy.settings(user, csrf), location, password: security };
  return `<div class="personal-settings">
    <div class="pref-tabs" role="tablist" aria-label="Settings categories">
      ${tabs.map(([key, label, glyph], i) => `<button type="button" role="tab" id="tab-${key}" aria-controls="pref-${key}"
        aria-selected="${i === 0}" tabindex="${i ? -1 : 0}" data-category="${key}">${icon(glyph)}
        ${key === "location" ? "<span><span class=\"long-label\">Location &amp; </span>Bookings</span>" : label}</button>`).join("")}
    </div>
    ${tabs.map(([key]) => `<div class="pref-content" role="tabpanel" tabindex="0" aria-labelledby="tab-${key}" id="pref-${key}">
      ${panels[key]}</div>`).join("")}
  </div>`;
}
module.exports = { render };
