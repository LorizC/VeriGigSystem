const mongoose = require("mongoose");

const roles = ["client", "freelancer"];
const audiences = ["market", "partners", "private"];
const labels = { freelancer: "Freelancer", client: "Client" };
const other = role => role === "client" ? "freelancer" : "client";
const fields = {
  name: "Full name", username: "Username", photo: "Profile photo", city: "City or municipality",
  rating: "Reputation and ratings", skills: "Freelance skills",
};
const contact = { phone: "Contact number" };

function preferences(user, role) {
  // Existing booking listings already share a freelancer's skills and city.
  const listed = role === "freelancer" && !!user.bookable;
  return { audience: "market", name: true, username: false, photo: false, city: listed,
    rating: true, skills: listed, phone: false, ...user.privacy?.[role] };
}

async function save(req, res) {
  if (!roles.includes(req.user.role)) return res.sendStatus(403);
  const { side, audience } = req.body;
  if (!roles.includes(side) || !audiences.includes(audience)) return res.sendStatus(400);
  const settings = { audience };
  for (const field of Object.keys({ ...fields, ...contact })) {
    if (req.body[field] !== undefined && req.body[field] !== "on") return res.sendStatus(400);
    settings[field] = req.body[field] === "on" && (side === "freelancer" || field !== "skills");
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
      const audience = other(side) + "s";
      const choices = { market: "All " + audience + " on VeriGig", partners: "Current and past project partners", private: "Only me" };
      const checks = options => Object.entries(options).filter(([key]) => key !== "skills" || side === "freelancer")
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
          <fieldset><legend>Contact sharing</legend>
            <p>Only during active, funded work with that person. Sharing stops on completion or dispute.</p>${checks(contact)}
          </fieldset>
          <div class="privacy-actions"><button>Save ${side} privacy</button><span role="status"></span></div>
        </form></article>`;
    }).join("")}</div>
    <p>Your sign-in email is never displayed on a marketplace profile. Privacy settings do not hide job descriptions, public job locations or proposals you submit.</p>
  </section>`;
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
  }).select("name username bookable city jobSkills privacy" + (detail ? " contactPhone +profilePhoto" : "")).lean();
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
      jobSkills: side === "freelancer" && prefs.skills ? person.jobSkills : "",
      showRating: !!prefs.rating,
    };
    if (detail && prefs.photo) view.photo = person.profilePhoto;
    if (detail && prefs.phone && person.contactPhone && await Job.exists({
      ...assignment, [counterpart]: id, state: { $in: ["In progress","Submitted","Revision requested"] }, "chain.0": { $exists: true },
    })) {
      view.phone = person.contactPhone;
    }
    profiles.set(id, view);
  }
  return profiles;
}

function link(view, esc, text) {
  return `<a class="member-link" href="/dashboard/member?role=${view.side}&amp;id=${view.id}">${esc(text || view.name)}</a>`;
}

module.exports = { roles, labels, other, settings, save, profiles, link };
