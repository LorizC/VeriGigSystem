const privacy = require("./market-privacy");

// Topics for Report a problem in Settings; account-reports.js accepts the same list.
const issueTopics = require("./account-reports").issueTopics;

function render({ user, csrf, esc, config, removal }, icon, role) {
  const member = privacy.roles.includes(user.role);
  const freelancer = user.role === "freelancer";
  const token = `<input type="hidden" name="csrf" value="${csrf}">`;
  const tabs = [
    ["general", "General", "settings"],
    ["privacy", "Privacy", "lock"],
    ...(member ? [["location", "Location & bookings", "pin"]] : []),
    ["password", "Security", "shield"],
  ];

  const general = `<section class="panel pref-identity">
    ${user.profilePhoto ? `<img class="avatar" alt="" src="${esc(user.profilePhoto)}">` :
      `<span class="avatar" aria-hidden="true">${esc(user.name[0])}</span>`}
    <div><h2>${esc(user.name)}</h2><p>${user.username ? "@" + esc(user.username) + " · " : ""}${freelancer ? "Freelancer" : role}</p></div>
    <a href="/dashboard/account">View profile ${icon("arrow")}</a>
  </section>
  ${member ? `<section class="panel pref-workspace" aria-labelledby="workspace-heading">
    <div><h2 id="workspace-heading">Workspace</h2>
      <p>You're using VeriGig as a <strong>${freelancer ? "Freelancer" : "Client"}</strong>. ${freelancer
        ? "Switch to Client to post projects, hire freelancers and fund escrow."
        : "Switch to Freelancer to find projects, send proposals and offer your skills."} You can switch back at any time.</p></div>
    <form method="post" action="/dashboard/switch">${token}
      <button class="pref-switch" name="role" value="${freelancer ? "client" : "freelancer"}">${icon("swap")}Switch to ${freelancer ? "Client" : "Freelancer"}</button></form>
  </section>` : ""}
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
  </section>
  <section class="panel pref-form pref-help">
    <h2>Help and policies</h2>
    <details><summary>Terms and Conditions</summary>
      <p><strong>Draft for review</strong></p>
      <p>Keep your account details accurate and your password private. Use VeriGig respectfully. Do not impersonate others, post misleading work or share anyone’s private information without permission.</p>
      <p>Before starting work, clients and freelancers should agree on the scope, price, deadlines and milestones. Check funding status before starting each milestone and review the delivered work before approving payment.</p>
      <p>Staff should use account information only for authorized tasks. Report suspected misuse with Report a problem.</p>
    </details>
    <details><summary>FAQs</summary>
      <h3>How do I change my password?</h3>
      <p>Open <a href="#password">Security</a> in Personal settings and enter your current and new passwords.</p>
      <h3>Who can see my contact details?</h3>
      <p>Open <a href="#privacy">Privacy</a> to review and change what you share.</p>
      ${member ? `<h3>How do I report a specific account?</h3>
      <p>Open the member’s profile and use the report option. For a problem with VeriGig itself, use Report a problem.</p>` : ""}
    </details>
  </section>
  <section class="panel pref-form pref-report">
    <div><h2>Report a problem</h2>
      <p>Something not working, or a safety concern about VeriGig itself? Send it to the moderators for review.</p></div>
    <button type="button" class="pref-report-open" data-dialog="issue-report">${icon("flag")}Report a problem</button>
  </section>
  <dialog class="vg-modal vg-card-form" id="issue-report" aria-labelledby="issue-report-title">
    <div class="vg-form-head"><div><small>Moderator review</small><h2 id="issue-report-title">Report a problem</h2>
      <p>Tell us what went wrong. Leave out passwords, verification codes and payment details.</p></div>
      <button type="button" class="vg-x" data-dismiss aria-label="Close">×</button></div>
    <form class="vg-form" method="post" action="/dashboard/issue-reports">${token}
      <label>Topic<select name="topic" required>
        <option value="">Choose a topic</option>
        ${issueTopics.map(topic => `<option>${topic}</option>`).join("")}</select></label>
      <label>Page or feature (optional)<input type="text" name="page" maxlength="80" placeholder="For example: Escrow, Bookings, Sign-in"></label>
      <label>What happened?<textarea name="reason" rows="5" maxlength="400" minlength="10" required placeholder="What were you trying to do, and what happened instead?"></textarea></label>
      <p class="vg-hint">One open report at a time. A moderator reviews it and may follow up by notification.</p>
      <div class="vg-form-actions"><button type="button" class="vg-btn light" data-dismiss>Cancel</button><button class="vg-btn">Submit report</button></div>
    </form>
  </dialog>`;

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
      `<p>A System Admin or a moderator must approve your request within seven days. Approval permanently removes your account and credentials. Audit and work records remain.</p>
        <label>Current password<input type="password" required name="currentPassword" autocomplete="current-password" maxlength="50"></label>
        <button class="request-deletion" name="action" value="request">Request account deletion</button>`}
      </form>` : ""}
  </section>`;

  const sharing = member ? privacy.settings(user, csrf) : `<section class="panel pref-form">
    <h2>Share with System Admin and moderators</h2>
    <p>Choose which contact details other staff can see on your profile.</p>
    <form method="post" action="/dashboard/staff-privacy">${token}
      <label class="staff-choice"><input type="checkbox" name="staffEmail" ${user.privacy?.staff?.email === true ? "checked" : ""}>Verified email</label>
      <label class="staff-choice"><input type="checkbox" name="staffPhone" ${user.privacy?.staff?.phone === true ? "checked" : ""}>Contact number</label>
      <label class="staff-choice"><input type="checkbox" name="staffCity" ${user.privacy?.staff?.city === true ? "checked" : ""}>City or municipality</label>
      <button>Save privacy settings</button>
    </form>
  </section>`;
  const panels = { general, privacy: sharing, location, password: security };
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
