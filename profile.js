const { usernamePattern, phonePattern } = require("./input-rules");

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

function render({ user, csrf, esc, market }, icon, role) {
  const client = user.role === "client";
  const member = client || user.role === "freelancer";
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
    ${member ? shortcut("profile", "preferences#privacy", "Profile privacy") : ""}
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
      </dl>
      <p class="profile-hint">${icon("shield")}Your sign-in email stays private and cannot be changed here.</p>
    </section>
    ${member ? `<section class="profile-card profile-market">
      <div class="profile-heading"><h2>Location and bookings</h2>
        <a href="/dashboard/preferences#location">Manage${icon("chevron")}</a>
      </div>
      <div class="profile-location">${icon("pin")}${esc(user.city || "No city added")}</div>
      ${client ? "" : `<p>${bookingStatus}</p>`}
    </section>
    ${reputationPanel(market?.reputation, label, icon)}` : shortcuts}
    </div>
    <dialog id="profile-dialog" aria-labelledby="profile-edit-title">
      <form id="profile-editor" action="/dashboard/profile" method="post">
        <div class="profile-heading">
          <h2 id="profile-edit-title">Edit profile</h2>
          <button type="button" data-cancel aria-label="Close editor">${icon("close")}</button>
        </div>
        <input type="hidden" name="csrf" value="${csrf}">
        <input type="hidden" name="photo">
        <input type="hidden" name="removePhoto">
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
          <label for="profile-phone">Contact number</label>
          <input id="profile-phone" type="tel" name="contactPhone" inputmode="numeric" autocomplete="tel-national" minlength="11" maxlength="11" pattern="${phonePattern.source}" placeholder="09123456789" value="${esc(user.contactPhone || "")}" aria-describedby="phone-help">
          <p id="phone-help" class="profile-hint">Enter exactly 11 digits without spaces or symbols.</p>
        </div>
        <p role="status"></p>
        <div class="profile-actions"><button type="button" data-cancel>Cancel</button>
          <button class="profile-primary" type="submit">Save changes</button>
        </div>
      </form>
    </dialog>
  </div>`;
}

function member(view, esc, icon) {
  const role = view.side === "client" ? "Client" : "Freelancer";
  const details = [
    ["pin", "City or municipality", view.city],
    ["Projects", "Skills", view.jobSkills],
    ["phone", "Contact number", view.phone],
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
    </section>
    <div class="profile-column">
      ${details.length || !view.showRating ? `<section class="profile-card profile-contact">
        <h2>Shared details</h2>
        ${details.length ? `<dl>${details.map(([glyph,title,value]) =>
          `<div class="profile-row"><dt>${icon(glyph)}${title}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl>`
        : "<p>No other details shared.</p>"}
        ${view.phone ? '<p class="profile-hint">Contact number shared for your active project.</p>' : ""}
      </section>` : ""}
      ${view.showRating ? reputationPanel(view.reputation, role, icon) : ""}
    </div>
  </div>`;
}

module.exports = { render, member };
