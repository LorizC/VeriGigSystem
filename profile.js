const { usernamePattern, phonePattern } = require("./input-rules");
const { networks, profileUrl } = require("./social-links");
const { preferences } = require("./market-privacy");

function socialList(values, esc) {
  const items = Object.entries(networks).map(([key, network]) => {
    const url = profileUrl(key, values?.[key]);
    if (!url) return "";
    return `<li><a href="${esc(url)}" target="_blank" rel="noopener noreferrer nofollow ugc">
      <strong>${network.label}</strong><span>${esc(url.slice(8))}</span><span aria-hidden="true">↗</span>
    </a></li>`;
  }).join("");
  return items ? `<ul class="social-list">${items}</ul>` : "";
}

// page: the path pagination links stay on when it isn't a member page or the account page (the public preview).
function historyPanel(history, side, esc, memberId, prefs, page = "") {
  if (!history) return "";
  const { rows, total, page: current, pages } = history;
  const base = memberId ? `/dashboard/member?role=${side}&amp;id=${memberId}&amp;` : (page || "/dashboard/account") + "?";
  const link = (number, label) => `<a href="${base}historyPage=${number}#work-history">${label}</a>`;
  const shared = prefs?.history && prefs.audience !== "private";
  const date = value => value.toLocaleDateString("en-PH", { dateStyle: "medium", timeZone: "Asia/Manila" });
  return `<section class="profile-card work-history" id="work-history">
    <div class="profile-heading"><h2>Work history</h2><span>${total} completed</span></div>
    ${memberId || page ? "" : `<p class="profile-hint">${side === "client" ? "Work you hired freelancers for." : "Work you delivered."}
      <a href="/dashboard/preferences#privacy-${side}">${shared ? "Shared with profile viewers" : "Only you"} · Edit privacy</a></p>`}
    ${rows.length ? `<ol>${rows.map(item => `<li>
      <div><strong>${esc(item.title)}</strong>
      <small>${item.kind}${item.completed ? " · Completed " + date(item.completed) : ""}</small></div>
      ${item.stars >= 1 && item.stars <= 5 ? `<span aria-label="Rating received: ${item.stars} out of 5">★ ${item.stars}/5</span>` : ""}
    </li>`).join("")}</ol>` : `<p class="profile-hint">${total ? "No work on this page." : "No completed projects, bookings or milestones yet."}</p>`}
    ${current > pages && current > 1 ? link(1, "Back to latest") : pages > 1 ? `<div class="history-pages">
      ${current > 1 ? link(current - 1, "Newer") : ""}<span>Page ${current} of ${pages}</span>${current < pages ? link(current + 1, "Older") : ""}
    </div>` : ""}
  </section>`;
}

function reputationPanel(rating, role, icon) {
  const score = rating ? Math.round(rating.stars * 20) : 0;
  const summary = rating
    ? `<strong>${rating.stars.toFixed(1)} out of 5</strong> · ${rating.count} ${rating.count === 1 ? "rating" : "ratings"}`
    : "No ratings yet";
  return `<section class="profile-card profile-rating">
    <div class="profile-meter" ${rating ? `role="img" aria-label="Reputation score ${score}/100"` : 'aria-hidden="true"'}>
      <svg aria-hidden="true" viewBox="0 0 80 80">
        <circle cx="40" cy="40" r="35" />
        <circle cx="40" cy="40" r="35" pathLength="100" stroke-dasharray="${score} 100" transform="rotate(-90 40 40)" />
      </svg>
      ${rating ? `<span>${score}<span>/100</span></span>` : icon("star")}
    </div>
    <div><h2>${role} reputation</h2><p>${summary}</p>
      <p class="profile-hint">${rating ? "Your score is your average milestone rating multiplied by 20." : "Your score will appear after your first rated milestone."}</p>
    </div></section>`;
}

function staff(person, esc, icon, role) {
  const name = [person.firstName, person.lastName].filter(Boolean).join(" ") || person.name || person.username || "Staff member";
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
  const row = (glyph, label, value) => `<div class="profile-row"><dt>${icon(glyph)}${label}</dt><dd>${esc(value)}</dd></div>`;
  return `<div class="profile-page">
    <section class="profile-card profile-identity">
      <div class="profile-cover" aria-hidden="true"></div>
      <div class="profile-portrait">
        ${person.profilePhoto ? `<img src="${esc(person.profilePhoto)}" class="avatar" alt="">` : `<span class="avatar" aria-hidden="true">${esc(initials)}</span>`}
      </div>
      <h2>${esc(name)}</h2>
      ${person.username ? `<p>@${esc(person.username)}</p>` : ""}
      <span class="profile-role">${role}</span>
      <a class="profile-primary" href="/dashboard/messages?peer=${person._id}">Message</a>
    </section>
    <div class="profile-column">
      <section class="profile-card profile-contact">
        <h2>Account details</h2><dl>
          ${row("profile", "Full name", name)}
          ${row("shield", "Role", role)}
          ${person.createdAt ? row("clock", "Member since", person.createdAt.toLocaleDateString("en-PH", { dateStyle: "long", timeZone: "Asia/Manila" })) : ""}
        </dl>
      </section>
      <section class="profile-card profile-contact">
        <h2>Contact information</h2><dl>
          ${row("mail", "Email", person.email || "Not shared")}
          ${row("phone", "Contact number", person.contactPhone || "Not shared")}
          ${row("pin", "City or municipality", person.city || "Not shared")}
        </dl>
      </section>
    </div>
  </div>`;
}

function editor(user, csrf, esc, icon, member, initials) {
  return `    <dialog id="profile-dialog" aria-labelledby="profile-edit-title">
      <form id="profile-editor" action="/dashboard/profile" method="post">
        <div class="profile-heading">
          <h2 id="profile-edit-title">Edit profile</h2>
          <button type="button" data-cancel aria-label="Close editor">${icon("close")}</button>
        </div>
        <input type="hidden" name="csrf" value="${csrf}">
        <input type="hidden" name="photo">
        <input type="hidden" name="removePhoto">
        <div id="profile-details">
        <div class="photo-controls">
          <div class="avatar" aria-hidden="true">${initials}<img hidden alt=""></div>
          <div>
            <input type="file" hidden accept="image/jpeg,image/png,image/webp">
            <div class="photo-actions">
              <button type="button" id="pick-photo">${icon("camera")}Change photo</button>
              <button type="button" id="remove-photo" ${user.profilePhoto ? "" : "hidden"}>Remove</button>
            </div>
            <p class="profile-hint">JPG, PNG or WebP up to 5 MB. Cropped to a square.</p>
          </div>
        </div>
        <div>
          <label for="profile-username">Username</label>
          <input id="profile-username" type="text" name="username" minlength="3" maxlength="30" pattern="${usernamePattern.source}" value="${esc(user.username || "")}" aria-describedby="username-help" autocomplete="username" autocapitalize="none" spellcheck="false">
          <p id="username-help" class="profile-hint">Use 3–30 letters (A–Z) or digits. No spaces or symbols.</p>
        </div>
        <div>
          <label for="profile-city">City or municipality (optional)</label>
          <input id="profile-city" type="text" name="city" autocomplete="address-level2" maxlength="80" placeholder="e.g. Baguio City" value="${esc(user.city || "")}" aria-describedby="city-help">
          <p id="city-help" class="profile-hint">${user.role === "moderator"
            ? "You can monitor users in your city and users without a city. Leave blank to monitor all cities."
            : member ? "Without a city, your account appears to all moderators with monitoring access."
            : "Your city does not limit system administrator access."}</p>
        </div>
        <div>
          <label for="profile-phone">Contact number</label>
          <input id="profile-phone" type="tel" name="contactPhone" inputmode="numeric" autocomplete="tel-national" minlength="11" maxlength="11" pattern="${phonePattern.source}" placeholder="09123456789" value="${esc(user.contactPhone || "")}" aria-describedby="phone-help">
          <p id="phone-help" class="profile-hint">Enter exactly 11 digits without spaces or symbols.</p>
        </div>
        ${member ? `<button type="button" class="editor-switch" id="edit-links" aria-controls="profile-links">Edit links ${icon("chevron")}</button>` : ""}
        </div>
        ${member ? `<fieldset class="social-editor" id="profile-links" aria-label="Social links" hidden>
          <button type="button" class="editor-switch" id="edit-details" aria-controls="profile-details">${icon("chevron")} Back to profile details</button>
          <p class="profile-hint">Paste full HTTPS profile links. Clear a field to remove it. Sharing is controlled in Privacy settings.</p>
          ${Object.entries(networks).map(([key, network]) => `<div>
            <label for="social-${key}">${network.label}</label>
            <input type="url" name="${key}" id="social-${key}" maxlength="500" spellcheck="false" autocapitalize="none"
              placeholder="https://${network.example}" value="${esc(user.socialLinks?.[key] || "")}">
          </div>`).join("")}
        </fieldset>` : ""}
        <p role="status"></p>
        <div class="profile-actions"><button type="button" data-cancel>Cancel</button>
          <button class="profile-primary" type="submit">Save changes</button>
        </div>
      </form>
    </dialog>`;
}

function render({ user, csrf, esc, market }, icon, role) {
  const client = user.role === "client";
  const member = client || user.role === "freelancer";
  const social = member ? socialList(user.socialLinks, esc) : "";
  const label = user.role === "freelancer" ? "Freelancer" : role;
  const audience = user.privacy?.freelancer?.audience;
  const bookingStatus = !user.bookable ? "Direct booking requests are off." :
    audience === "private" ? "Your private profile hides your booking listing." :
    audience === "partners" ? "Only current and past clients can request bookings." : "Direct booking requests are on.";
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.name;
  const parts = fullName.trim().split(/\s+/);
  const initials = esc((parts[0][0] + (parts.length > 1 ? parts.at(-1)[0] : "")).toUpperCase());
  const openEditor = key => `type="button" data-edit="${key}" aria-haspopup="dialog" aria-controls="profile-dialog"`;
  const shortcut = (glyph, path, text) => `<a href="/dashboard/${path}">${icon(glyph)}${text}${icon("chevron")}</a>`;
  const shortcuts = `<section class="profile-card profile-links" aria-label="Account shortcuts">
    ${shortcut("settings", "preferences", "Personal settings")}
    ${shortcut("profile", "preferences#privacy", "Profile privacy")}
    ${shortcut("shield", "preferences#password", "Change password")}
    ${shortcut("clock", "my-log", "My activity")}
  </section>`;
  const row = (glyph, title, value, field, text) => `<div class="profile-row">
    <dt>${icon(glyph)}${title}</dt>
    <dd>${value ? esc(value) : `<button ${openEditor(field)}>${text}</button>`}</dd>
  </div>`;
  return `<div class="profile-page">
    <div class="profile-column">
    <section class="profile-card profile-identity">
      <div class="profile-cover" aria-hidden="true"></div>
      <div class="profile-portrait">
        ${user.profilePhoto ? `<img src="${esc(user.profilePhoto)}" class="avatar" alt="">` : `<span class="avatar" aria-hidden="true">${initials}</span>`}
        <button ${openEditor("photo")} aria-label="Change profile photo">${icon("camera")}</button>
      </div>
      <h2>${esc(fullName)}</h2>
      ${user.username ? `<p>@${esc(user.username)}</p>` : `<button class="profile-add" ${openEditor("username")}>Add username</button>`}
      <span class="profile-role">${label}</span>
      <button class="profile-primary" ${openEditor("username")}>${icon("edit")}Edit profile</button>
      ${member ? `<form action="/dashboard/switch" method="post">
        <input type="hidden" name="csrf" value="${csrf}">
        <button name="role" value="${client ? "freelancer" : "client"}">${icon("swap")}Switch to ${client ? "Freelancer" : "Client"}</button>
      </form>` : ""}
    </section>
    ${member ? shortcuts : ""}
    </div>
    <div class="profile-column">
    <section class="profile-card profile-contact">
      <h2>Contact information</h2>
      <dl>
        <div class="profile-row">
          <dt>${icon("mail")}Sign-in email</dt>
          <dd>${esc(user.email)}${user.emailVerified !== false ? `<span class="profile-verified">${icon("check")}Verified</span>` : ""}</dd>
        </div>
        ${row("phone","Contact number",user.contactPhone,"contactPhone","Add phone number")}
        <div class="profile-row">
          <dt>${icon("pin")}City or municipality</dt>
          <dd>${esc(user.city || "")} <button ${openEditor("city")}>${user.city ? "Edit city" : "Add city"}</button></dd>
        </div>
      </dl>
      <p class="profile-hint">${icon("shield")}Your sign-in email cannot be changed here.</p>
    </section>
    ${member ? `<section class="profile-card profile-social">
      <div class="profile-heading"><h2>Social links</h2>
        <button class="profile-add" ${openEditor("facebook")}>${social ? "Edit links" : "Add links"}</button>
      </div>
      ${social || "<p>Add a social profile to show your work or stay in touch.</p>"}
      <p class="profile-hint">Choose who can see your contact details and links in <a href="/dashboard/preferences#privacy-${user.role}">Privacy settings</a>.</p>
    </section>` : ""}
    ${member ? `<section class="profile-card profile-market">
      <div class="profile-heading"><h2>Location and bookings</h2>
        <a href="/dashboard/preferences#location">Manage${icon("chevron")}</a>
      </div>
      <p>${preferences(user, user.role).city ? "Your shared profile includes your city when provided." : "Your city is hidden on your shared profile."}</p>
      ${client ? "" : `<p>${bookingStatus}</p>`}
    </section>
    ${reputationPanel(market?.reputation, label, icon)}
    ${historyPanel(market?.history, user.role, esc, null, preferences(user, user.role))}` : shortcuts}
    </div>
    ${editor(user, csrf, esc, icon, member, initials)}
  </div>`;
}

function member(view, esc, icon, csrf) {
  const role = view.side === "client" ? "Client" : "Freelancer";
  const social = socialList(view.socialLinks, esc);
  const details = [
    ["pin", "City or municipality", view.city],
    ["Projects", "Skills", view.jobSkills],
    ["phone", "Contact number", view.phone],
    ["mail", "Email", view.email],
  ].filter(([, , value]) => value);
  return `<div class="profile-page">
    <section class="profile-card profile-identity">
      <div class="profile-cover" aria-hidden="true"></div>
      <div class="profile-portrait">${view.photo ? `<img src="${esc(view.photo)}" class="avatar" alt="">` :
        `<span class="avatar" aria-hidden="true">${esc(view.name[0].toUpperCase())}</span>`}</div>
      <h2>${esc(view.name)}</h2>
      ${view.handle ? `<p>${esc(view.handle)}</p>` : ""}
      <span class="profile-role">${role}</span>
      ${view.bookable ? `<a class="profile-primary" href="/dashboard/bookings#provider-${view.id}">${icon("Calendar")}Request a booking</a>` : ""}
      <a class="profile-primary" href="/dashboard/inbox?with=${view.id}">${icon("chat")}Message</a>
      <details class="member-report"><summary>Report account</summary>
        <form action="/dashboard/account-reports" method="post">
          <input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="account" value="${view.id}">
          <label>Reason for reporting<textarea name="reason" maxlength="500" rows="4" required></textarea></label>
          <button>Send to moderators</button>
        </form>
      </details>
    </section>
    <div class="profile-column">
      ${details.length || (!view.showRating && !social && !view.history) ? `<section class="profile-card profile-contact">
        <h2>Shared details</h2>
        ${details.length ? `<dl>${details.map(([glyph,title,value]) =>
          `<div class="profile-row"><dt>${icon(glyph)}${title}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl>`
        : "<p>No other details shared.</p>"}
      </section>` : ""}
      ${social ? `<section class="profile-card profile-social"><h2>Social links</h2>${social}</section>` : ""}
      ${view.showRating ? reputationPanel(view.reputation, role, icon) : ""}
      ${historyPanel(view.history, view.side, esc, view.id)}
    </div>
  </div>`;
}

// My Profile for System Admins and Moderators, in the same card layout as the freelancer and client
// profiles (freelancer.css): a hero card, access details on the left, account details on the right.
function staffAccount({ user, csrf, esc }, icon, role) {
  const features = require("./features");
  const { permissionGroups } = require("./access-policy");
  const { pill, avatar } = require("./freelancer-pages").helpers;
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.name;
  const parts = fullName.trim().split(/\s+/);
  const initials = esc((parts[0][0] + (parts.length > 1 ? parts.at(-1)[0] : "")).toUpperCase());
  const day = value => value ? new Date(value).toLocaleDateString("en-PH", { dateStyle: "long", timeZone: "Asia/Manila" }) : "";
  const openEditor = key => `type="button" data-edit="${key}" aria-haspopup="dialog" aria-controls="profile-dialog"`;
  const shortcut = (glyph, path, text) => `<a href="/dashboard/${path}">${icon(glyph)}${text}${icon("chevron")}</a>`;
  const admin = user.role === "systemadmin";
  const granted = admin ? [] : (user.permissions || []).filter(key => Object.hasOwn(features.moderator, key));
  const groups = admin ? [] : permissionGroups(granted);
  const since = user.createdAt || user._id?.getTimestamp?.();
  const sub = [user.city && esc(user.city), since && "Staff since " + day(since)].filter(Boolean);
  return `<section class="vg-home vg-page staff-account">
    <article class="vg-card vg-hero">
      <div class="profile-portrait vg-portrait">${avatar(user.profilePhoto, fullName, esc, "xl")}
        <button ${openEditor("photo")} aria-label="Change profile photo">${icon("camera")}</button></div>
      <div class="vg-hero-text">
        <div class="vg-rowline"><h1>${esc(fullName)}</h1>${pill("✓ " + esc(role), "mint")}</div>
        <p class="vg-sub">${sub.join(" · ") || `<button class="vg-link" ${openEditor("city")}>Add your city</button>`}</p>
        <p class="vg-sub">${user.username ? "@" + esc(user.username) : `<button class="vg-link" ${openEditor("username")}>Add a username</button>`}</p>
      </div>
      <div class="vg-actions"><button class="vg-btn black" ${openEditor("username")}>Edit Profile</button></div>
    </article>
    <div class="vg-columns">
      <div class="vg-feed">
        <article class="vg-card"><div class="vg-rowline vg-between"><h2>Access &amp; Permissions</h2>
          ${admin ? pill("Full access", "blue") : pill(`${granted.length} of ${Object.keys(features.moderator).length} permissions`, "blue")}</div>
          ${admin ? `<p class="vg-empty">System Admins can manage accounts, moderators, settings, announcements and every review area.</p>` :
            groups.map(({ title, keys }) => `<div class="vg-line"><div><b>${esc(title)}</b><small>${keys.map(key => esc(features.moderator[key])).join(" · ")}</small></div>
              ${pill(keys.length + (keys.length === 1 ? " permission" : " permissions"))}</div>`).join("") ||
            '<p class="vg-empty">No permissions granted yet. A System Admin can grant them in Moderator management.</p>'}
          ${!admin && user.accessUntil ? `<div class="vg-line"><div><small>Access ends</small><b>${esc(day(user.accessUntil))}</b></div>${pill("Temporary", "gold")}</div>` : ""}
        </article>
      </div>
      <div class="vg-side">
        <article class="vg-card"><h2>Account Details</h2>
          <div class="vg-line"><div><small>Sign-in email</small><b>${esc(user.email)}</b></div>${user.emailVerified !== false ? pill("✓ Verified", "mint") : ""}</div>
          <div class="vg-line"><div><small>Contact Number</small><b>${user.contactPhone ? esc(user.contactPhone) : "Not added"}</b></div>
            <button class="vg-link" ${openEditor("contactPhone")}>${user.contactPhone ? "Edit" : "Add"}</button></div>
          <div class="vg-line"><div><small>City or municipality</small><b>${user.city ? esc(user.city) : "Not added"}</b></div>
            <button class="vg-link" ${openEditor("city")}>${user.city ? "Edit" : "Add"}</button></div>
          <div class="vg-line"><div><small>Role</small><b>${esc(role)}</b></div></div>
          <p class="vg-hint">Your sign-in email can't be changed here.</p>
        </article>
        <nav class="vg-card profile-links" aria-label="Account shortcuts">
          ${shortcut("settings", "preferences", "Personal settings")}${shortcut("shield", "preferences#password", "Change password")}
          ${shortcut("clock", "my-log", "My activity")}${shortcut("chat", "messages", "Staff messages")}
        </nav>
      </div>
    </div>
    ${editor(user, csrf, esc, icon, false, initials)}
  </section>`;
}

module.exports = { render, member, staff, editor, socialList, historyPanel, reputationPanel, staffAccount };
