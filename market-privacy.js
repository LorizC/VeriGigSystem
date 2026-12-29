const mongoose = require("mongoose");
const { networks, profileUrl } = require("./social-links");

const roles = ["client", "freelancer"];
const audiences = ["market", "partners", "private"];
const labels = { freelancer: "Freelancer", client: "Client" };
const other = role => role === "client" ? "freelancer" : "client";
const fields = {
  name: "Full name", username: "Username", photo: "Profile photo", city: "City or municipality",
  rating: "Reputation and ratings", skills: "Freelance skills", credentials: "Verified credential titles",
  history: "Completed work history (titles, types and dates)",
};
const contact = { phone: "Contact number", shareSignInEmail: "Verified sign-in email" };
const visibility = { hidden: "Only me", profile: "Anyone who can view my profile", funded: "Active funded partners only" };
const freelancerOnly = ["skills", "credentials"];
const links = Object.fromEntries(Object.entries(networks).map(([key, network]) => [key, network.label]));

function preferences(user, role) {
  // Existing booking listings already share a freelancer's skills and city.
  const listed = role === "freelancer" && !!user.bookable;
  return { audience: "market", name: true, username: false, photo: false, city: listed,
    rating: true, skills: listed, history: true, phone: false, credentials: role === "freelancer", ...user.privacy?.[role] };
}

async function save(req, res) {
  if (!roles.includes(req.user.role)) return res.sendStatus(403);
  const { side, audience } = req.body;
  if (!roles.includes(side) || !audiences.includes(audience)) return res.sendStatus(400);
  if (req.body.fundedLinksOnly !== undefined && req.body.fundedLinksOnly !== "on") return res.sendStatus(400);
  const settings = { audience, profileLinks: req.body.fundedLinksOnly !== "on" };
  for (const field of Object.keys(contact)) {
    const value = req.body[field];
    const mode = value === "on" ? "funded" : value ?? "hidden";
    if (typeof mode !== "string" || !Object.hasOwn(visibility, mode)) return res.sendStatus(400);
    settings[field] = mode;
  }
  for (const field of Object.keys({ ...fields, ...links })) {
    if (req.body[field] !== undefined && req.body[field] !== "on") return res.sendStatus(400);
    settings[field] = req.body[field] === "on" && (side === "freelancer" || !freelancerOnly.includes(field));
  }
  const result = await mongoose.model("User").updateOne({
    _id: req.user._id, sessionVersion: req.session.version, role: req.baseRole, suspended: { $ne: true },
  }, { $set: { ["privacy." + side]: settings } });
  if (!result.matchedCount) return res.sendStatus(409);
  if (req.get("Accept") === "application/json") return res.sendStatus(204);
  req.session.notice = labels[side] + " profile privacy saved.";
  return res.redirect(303, "/dashboard/preferences#privacy-" + side);
}

function settings(user, csrf) {
  if (!roles.includes(user.role)) return "";
  return `<section class="privacy-settings">
    <h2>Profile privacy</h2>
    <p>Choose who can see each profile. People can switch roles. Access follows their current workspace.</p>
    <div class="privacy-grid">${[user.role, other(user.role)].map(side => {
      const prefs = preferences(user, side);
      // Preserve existing funded-only selections without restricting newly added links.
      const fundedOnly = prefs.profileLinks === false && Object.keys(links).some(key => prefs[key]);
      const audience = other(side) + "s";
      const choices = { market: "All " + audience + " on VeriGig", partners: "Current and past project partners", private: "Only me" };
      const checks = options => Object.entries(options).filter(([key]) => !freelancerOnly.includes(key) || side === "freelancer")
        .map(([key, text]) => `<label><input type="checkbox" name="${key}" ${prefs[key] ? "checked" : ""}>${text}</label>`).join("");
      return `<article class="panel" id="privacy-${side}">
        <h3>My ${side} profile</h3>
        <form action="/dashboard/privacy" method="post" class="grant">
          <input type="hidden" name="csrf" value="${csrf}">
          <input type="hidden" name="side" value="${side}">
          <label>Who can view this profile?
            <select name="audience">${audiences.map(key => `<option value="${key}" data-help="${explanation(side, key)}" ${prefs.audience === key ? "selected" : ""}>${choices[key]}</option>`).join("")}</select>
          </label>
          <p class="privacy-explanation" role="status">${explanation(side, prefs.audience)}</p>
          <fieldset><legend>Visible on this profile</legend>${checks(fields)}</fieldset>
          <fieldset><legend>Contact details</legend>
            <p>Profile viewers can see shared details before a project starts. Funded partner access ends on completion or dispute.</p>
            ${Object.entries(contact).map(([key, label]) => {
              const mode = contactMode(prefs[key]);
              return `<label class="contact-visibility">${label}<select name="${key}">
                ${Object.entries(visibility).map(([value, text]) => `<option value="${value}" ${mode === value ? "selected" : ""}>${text}</option>`).join("")}
              </select></label>`;
            }).join("")}
          </fieldset>
          <fieldset><legend>Social links</legend>
            <p>Anyone who can view this profile can see the links you select. <a href="/dashboard/account">Edit links</a></p>
            ${checks(links)}
            <label class="profile-link-audience"><input type="checkbox" name="fundedLinksOnly" ${fundedOnly ? "checked" : ""}>Limit selected links to active, funded work</label>
          </fieldset>
          <div class="privacy-actions"><button>Save ${side} privacy</button><span role="status"></span></div>
        </form></article>`;
    }).join("")}</div>
    <p>Contact details and links stay private unless you select them. These settings do not hide information you include in job posts or proposals.</p>
  </section>`;
}

// Previously a checked contact field was limited to funded partners.
function contactMode(value) {
  if (value === true || value === "funded") return "funded";
  return value === "profile" ? "profile" : "hidden";
}

function explanation(side, value) {
  if (value === "private") return "Your profile is hidden, including from project partners." +
    (side === "freelancer" ? " Your booking listing is hidden too." : "");
  if (value === "partners") return "Access starts when a freelancer is selected or a booking is accepted. Requests and proposals alone do not count.";
  return side === "client" ? "Freelancers can open your profile from your job posts, applications and bookings." :
    "Clients can open your profile from your proposals and bookings. Listing yourself for bookings is optional.";
}

// The caller supplies participants from the viewer's own marketplace pages.
// Direct links also have to prove that the profile appears in that workspace.
async function profiles(Job, viewer, ids, { directory = false, detail = false } = {}) {
  const client = viewer.role === "client";
  const side = other(viewer.role);
  const profiles = new Map();
  if (!roles.includes(viewer.role)) return profiles;
  const scope = [{ _id: { $in: ids } }];
  if (directory && client) scope.push({ bookable: true });
  const people = await mongoose.model("User").find({
    $or: scope, _id: { $ne: viewer.id }, role: { $in: roles }, suspended: { $ne: true },
  }).select("name username bookable city jobSkills privacy headline bio availability rate" + (detail ? " contactPhone email emailVerified +socialLinks +profilePhoto" : "")).lean();
  const partners = people.filter(person => preferences(person, side).audience === "partners").map(p => String(p._id));
  const counterpart = client ? "worker" : "owner";
  const assignment = { [client ? "owner" : "worker"]: viewer.id };
  const assigned = new Set(partners.length ? await Job.distinct(counterpart, { ...assignment, [counterpart]: { $in: partners } }) : []);
  for (const person of people) {
    const id = String(person._id);
    const prefs = preferences(person, side);
    if (prefs.audience !== "market" && !(prefs.audience === "partners" && assigned.has(id))) continue;
    if (detail && prefs.audience === "market" && !(client && person.bookable)) {
      const related = client
        ? { owner: viewer.id, $or: [{ worker: id }, { invited: id }, { "applications.applicant": id }] }
        : { owner: id, $or: [{ worker: viewer.id }, { invited: viewer.id }, { "applications.applicant": viewer.id },
            { state: "Open", $or: [{ expires: null }, { expires: { $gt: new Date() } }] }] };
      if (!await Job.exists(related)) continue;
    }
    const handle = prefs.username && person.username ? "@" + person.username : "";
    const view = {
      id, side, bookable: side === "freelancer" && person.bookable,
      name: prefs.name ? person.name : handle || labels[side],
      handle: prefs.name ? handle : "", city: prefs.city ? person.city : "",
      jobSkills: "",   // filled below from the freelancer's live skill offerings
      showRating: !!prefs.rating,
      showHistory: detail && prefs.history === true,
      ...(side === "freelancer" && { headline: person.headline || "", bio: person.bio || "", availability: person.availability || "",
        rate: person.rate || 0, showCredentials: prefs.credentials !== false }),
    };
    if (detail && prefs.photo) view.photo = person.profilePhoto;
    if (detail) view.emailVerified = person.emailVerified !== false;
    if (detail) {
      const selected = Object.keys(networks).filter(key => prefs[key] === true && person.socialLinks?.[key]);
      const phone = contactMode(prefs.phone);
      const email = contactMode(prefs.shareSignInEmail);
      const needsWork = phone === "funded" || email === "funded" || (selected.length && prefs.profileLinks === false);
      const active = needsWork && await Job.exists({
        ...assignment, [counterpart]: id, state: { $in: ["In progress","Submitted","Revision requested"] }, "chain.0": { $exists: true },
      });
      const visible = mode => mode === "profile" || (mode === "funded" && active);
      if (visible(phone)) view.phone = person.contactPhone;
      if (visible(email) && person.emailVerified === true) view.email = person.email;
      if (active || prefs.profileLinks !== false) {
        for (const key of selected) {
          const url = profileUrl(key, person.socialLinks[key]);
          if (url) (view.socialLinks ??= {})[key] = url;
        }
      }
    }
    profiles.set(id, view);
  }
  if (side === "freelancer" && profiles.size) {
    const tags = await require("./offerings").skillTags([...profiles.keys()]);
    for (const [id, view] of profiles) view.jobSkills = tags.get(id) || "";
  }
  return profiles;
}

function link(view, esc, text) {
  return `<a class="member-link" href="/dashboard/member?role=${view.side}&amp;id=${view.id}">${esc(text || view.name)}</a>`;
}

module.exports = { roles, labels, other, preferences, settings, save, profiles, link };
