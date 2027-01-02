const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const base = "http://127.0.0.1:3219";
const server = spawn(process.execPath, ["server.js"], {
  env: {
    ...process.env,
    SESSION_SECRET: randomUUID(),
    NODE_ENV: "development",
    PORT: "3219",
    BASE_URL: base,
    MAIL_MODE: "console",
    MONGODB_URI: process.env.TEST_URI || "mongodb://127.0.0.1:27017/auth_test",
  },
});
let logs = "",
  cookie = "",
  csrf = "";
server.stdout.on("data", (chunk) => (logs += chunk));
server.stderr.pipe(process.stderr);
async function request(path, data, expected, headers = {}) {
  const r = await fetch(base + path, {
    redirect: "manual",
    headers: { cookie, ...headers },
    ...(data
      ? { method: "POST", body: new URLSearchParams(Object.entries({ csrf, ...data }).flatMap(([key, value]) =>
        [value].flat().map(entry => [key, entry]))) }
      : {}),
  });
  if (process.argv.includes("--sessions") && r.headers.has("set-cookie") &&
      r.headers.get("location") === "/dashboard")
    assert.doesNotMatch(r.headers.get("set-cookie"), /expires=|max-age=/i);
  cookie = r.headers.get("set-cookie")?.split(";")[0] ?? cookie;
  const body = await r.text();
  csrf = body.match(/data-csrf="(.*?)"/)?.[1] ?? body.match(/name="csrf" value="(.*?)"/)?.[1] ?? csrf;
  if (expected) return assert.equal(r.status, expected);
  assert.ok(r.status < 400, path + " " + body.slice(0, 120));
  return r.headers.get("location") || body;
}
async function completeLogin(email, password, wrongCode = false, replacingSession = false) {
  const before = logs.length;
  assert.equal(await request("/login", { email, password }), "/verify");
  if (!replacingSession) assert.equal(await request("/dashboard"), "/login");
  assert.match(await request("/verify"), /Verify your login/);
  const code = logs.slice(before).match(/login code is (\d{6})/)[1];
  const digits = Object.fromEntries([...code].map((d, i) => ["digit" + i, d]));
  if (wrongCode) {
    const wrong = { ...digits, digit0: (Number(digits.digit0) + 1) % 10 };
    assert.match(await request("/verify", wrong), /Incorrect code/);
  }
  assert.equal(await request("/verify", digits), "/dashboard");
}
async function run() {
  for (let i = 0; i < 120 && !logs.includes("Server ready"); i++)
    await new Promise((resolve) => setTimeout(resolve, 250));
  assert.match(logs, /Server ready/);
  const email = randomUUID() + "@example.com",
    password = "Abcd.123";
  const signupPage = await request("/signup");
  assert.match(signupPage, /<div id="account-picker"[\s\S]*class="account-choice"[\s\S]*<\/div>[\s\S]*name="firstName"/);
  assert.doesNotMatch(signupPage, /name="role"[^>]*checked/);
  assert.match(signupPage, /id="freelancer-description">Find projects, send proposals/);
  assert.match(signupPage, /id="client-description">Post jobs, hire freelancers/);
  if (process.argv.includes("--duplicate-mail")) {
    const twice = async (path, data, pattern) => {
      const before = logs.length;
      await Promise.all([request(path, data), request(path, data)]);
      const matches = [...logs.slice(before).matchAll(pattern)];
      assert.equal(matches.length, 1, path);
      return matches[0][1];
    };
    const verifyCode = async (code, destination) => {
      await request("/verify");
      const digits = Object.fromEntries([...code].map((d, i) => ["digit" + i, d]));
      assert.equal(await request("/verify", digits), destination);
    };
    const signupCode = await twice("/signup", { firstName: "Juan", lastName: "Cruz",
      email, password, confirm: password }, /signup code is (\d{6})/g);
    await verifyCode(signupCode, "/credentials");
    await request("/credentials");
    await request("/logout", {});
    await request("/login");
    const loginCode = await twice("/login", { email, password }, /login code is (\d{6})/g);
    await verifyCode(loginCode, "/dashboard");
    await request("/forgot-password");
    const resetCode = await twice("/forgot-password", { email }, /reset code is (\d{6})/g);
    await verifyCode(resetCode, "/reset-password");
    await request("/reset-password", null, 200);
    console.log("Concurrent email submission tests passed");
    return;
  }
  assert.equal(
    await request("/signup", {
      firstName: "juan",
      role: process.argv.includes("--client") ? "client" : "systemadmin",
      permissions: "activity",
      lastName: "dela Cruz",
      email,
      password,
      confirm: password,
    }),
    "/verify",
  );
  assert.equal(
    (await request("/verify")).match(/aria-label="Digit/g).length,
    6,
  );
  const code = logs.match(/code is (\d{6})/)[1];
  const fields = Object.fromEntries([...code].map((d, i) => ["digit" + i, d]));
  assert.match(
    await request("/verify", { ...fields, digit0: (Number(code[0]) + 1) % 10 }),
    /Incorrect code/,
  );
  if (process.argv.includes("--client")) {
    assert.equal(await request("/verify", fields), "/login");
    assert.match(await request("/login"), /class="success-toast"/);
    assert.doesNotMatch(await request("/login"), /success-toast/);
  } else {
    assert.equal(await request("/verify", fields), "/credentials");
    assert.match(await request("/credentials"), /data-welcome="yes"/);
    assert.doesNotMatch(await request("/credentials"), /data-welcome="yes"/);
    assert.equal(await request("/logout", {}), "/login");
    await request("/login");
  }
  if (process.argv.includes("--login-lock")) {
    const mongoose = require("mongoose");
    await mongoose.connect(process.env.TEST_URI || "mongodb://127.0.0.1:27017/auth_test");
    const users = mongoose.connection.collection("users");
    const other = randomUUID() + "@example.com";
    try {
      const { passwordHash } = await users.findOne({ email });
      await users.insertOne({ email: other, passwordHash, role: "client", sessionVersion: 0, emailVerified: true });
      const wrong = { email, password: "Wrong.123" };
      for (let i = 0; i < 4; i++) assert.match(await request("/login", wrong), /Invalid email or password/);
      const start = Date.now();
      await request("/login", { ...wrong, email: " " + email.toUpperCase() + " " }, 429);
      const { lockedUntil } = await users.findOne({ email });
      assert.ok(lockedUntil >= start + 599000 && lockedUntil <= Date.now() + 601000);
      await request("/login", { email, password }, 429);
      assert.deepEqual((await users.findOne({ email })).lockedUntil, lockedUntil);
      assert.equal(await request("/login", { email: other, password }), "/verify");
      await users.updateOne({ email }, { $set: { lockedUntil: new Date(Date.now() - 1000) } });
      await request("/login", wrong, 200);
      assert.equal((await users.findOne({ email })).passwordFailures, 1);
      assert.equal(await request("/login", { email, password }), "/verify");
      assert.equal((await users.findOne({ email })).passwordFailures, undefined);
      console.log("Per-email password cooldown tests passed");
    } finally {
      await users.deleteMany({ email: { $in: [email, other] } });
      await mongoose.disconnect();
    }
    return;
  }
  if (process.argv.includes("--duplicate-signup")) {
    const before = logs.length;
    const response = await request("/signup", {
      firstName: "Jane",
      lastName: "Smith",
      email: " " + email.toUpperCase() + " ",
      password,
      confirm: password,
    });
    assert.match(response, /<dialog [^>]*class="error-toast"><span role="alert">Email already registered/);
    assert.doesNotMatch(logs.slice(before), /signup code is/);
    assert.equal(await request("/verify"), "/login");
    console.log("Duplicate signup test passed");
    return;
  }
  await completeLogin(email, password, process.argv.includes("--logs"));
  if (process.argv.includes("--sessions") || process.argv.includes("--missed-close"))
    return testSessions(email, password);
  const dashboard = await request("/dashboard");
  assert.equal(dashboard.includes("Step 2 of 3 · Credential Verification Required"), !process.argv.includes("--client"));
  if (process.argv.includes("--settings")) return testSettings(email, password);
  if (process.argv.includes("--messages")) return testMessages(email, password);
  assert.match(dashboard, /Welcome back, Juan!?<\/h[12]>/);
  assert.match(dashboard, /aria-controls="sidebar"/);
  assert.match(dashboard, /<h2 id="category-(my-log|inbox)">Personal<\/h2>/);
  assert.doesNotMatch(dashboard, /class="nav-category"[^>]*>\s*<h2[^>]*>Administration/);
  assert.match(dashboard, /popovertarget="notifications"/);
  // Both marketplace menus open Settings from the gear beside the name.
  assert.match(dashboard, /<a href="\/dashboard\/preferences" aria-label="Settings"/);
  if (process.argv.includes("--client")) assert.match(dashboard, /href="\/dashboard\/talent"[^>]*>Find Talent</);
  else {
    // The freelancer list leads with Personal without Settings or Account Profile.
    assert.ok(dashboard.indexOf('id="category-my-log"') < dashboard.indexOf('id="category-board"'));
    assert.doesNotMatch(dashboard, /id="sidebar"[\s\S]*href="\/dashboard\/credentials"[\s\S]*<\/aside>/);
    assert.doesNotMatch(dashboard, /data-section="credentials"/);
    assert.match(dashboard, /href="\/credentials"[^>]*>[\s\S]{0,400}?Verified Documents</);
  }
  assert.match(dashboard, /action="\/logout"/);
  assert.doesNotMatch(dashboard, /Review queue|Access directory/);
  if (process.argv.includes("--client")) {
    assert.doesNotMatch(dashboard, /id="staff-chat"/);
    await request("/dashboard/staff-profile?peer=123", null, 403);
    await request("/dashboard/messages", null, 403);
    await request("/dashboard/chat/contacts", null, 403);
    await request("/dashboard/chat/thread/123", { text: "Denied" }, 403);
    assert.match(dashboard, /Client workspace/);
    assert.match(dashboard, /id="category-job-posting">Hiring/);
    for (const page of ["insights", "matches", "escrow", "credential-review"])
      await request("/dashboard/" + page, null, 403);
    await request("/dashboard/gigs", null, 403);
    await request("/dashboard/gigs", { action: "save", gig: "booking" }, 403);
    await request("/dashboard/access", null, 403);
    await request("/dashboard/activity", null, 403);
    assert.match(await request("/dashboard/account"), /Account Profile/);
    const personal = await request("/dashboard/preferences");
    assert.match(personal, /Location and bookings/);
    assert.match(personal, /href="\/dashboard\/notifications">View all notifications/);
    assert.match(await request("/dashboard/notifications"), /All notifications/);
    assert.deepEqual([...personal.matchAll(/role="tab" id="tab-([a-z]+)"/g)].map(m => m[1]),
      ["general", "privacy", "location", "password"]);
    assert.match(personal, /name="dashboard-theme" value="system"/);
    await request("/dashboard/settings", null, 403);
    await testJobs(email, password);
    console.log("Client signup and permissions passed");
    return;
  }
  if (require("./dashboard-pages").userWorkspace()) {
    assert.match(dashboard, /VeriGig/);
    assert.match(dashboard, /id="category-board">Find work/);
    assert.match(dashboard, /Active projects/);
    assert.doesNotMatch(dashboard, /Sample data|Paid in December/);
    assert.match(await request("/dashboard/projects"), /No projects yet/);
    assert.match(await request("/dashboard/earnings"), /Payment history/);
    assert.match(await request("/dashboard/credentials"), /Skills and credentials/);
    assert.match(await request("/dashboard/gigs?saved=1"), /No saved gigs/);
    await request("/dashboard/gigs", { action: "save", gig: "booking" }, 400);
    await request("/dashboard/gigs", { action: "save", gig: "booking", csrf: "bad" }, 403);
  }
  const personal = await request("/dashboard/my-log");
  assert.match(personal, /data-event="signup"/);
  assert.match(personal, /data-event="login"/);
  await request("/dashboard/auth-logs", null, 403);
  if (process.argv.includes("--logs")) {
    assert.match(personal, /Incorrect verification code/);
    assert.ok(personal.includes(email));
    assert.equal(await request("/logout", {}), "/login");
    assert.equal(await request("/dashboard/my-log"), "/login");
    await request("/login");
    await completeLogin(email, password);
    const afterLogout = await request("/dashboard/my-log?type=logout");
    assert.match(afterLogout, /data-event="logout"/);
    assert.doesNotMatch(afterLogout, /data-event="login"/);
    console.log("Logout and verification logs passed");
    return;
  }
  if (process.argv.includes("--accounts")) return testAccounts(email, password);
  if (process.argv.includes("--access")) {
    await testAccess(email, password);
    return;
  }
  assert.equal(await request("/forgot-password", { email }), "/verify");
  await request("/reset-password", null, 403);
  const navigation = /href="\/forgot-password">Back<\/a>.*href="\/login">Back to login/;
  const recovery = await request("/verify");
  assert.match(recovery, /Verify your reset code/);
  assert.match(recovery, navigation);
  const resetCode = logs.match(/reset code is (\d{6})/)[1];
  const digits = Object.fromEntries([...resetCode].map((d, i) => ["digit" + i, d]));
  assert.match(await request("/verify", { ...digits, digit0: (Number(digits.digit0) + 1) % 10 }), /Incorrect code/);
  await request("/reset-password", null, 403);
  assert.equal(await request("/verify", digits), "/reset-password");
  const resetForm = await request("/reset-password");
  assert.match(resetForm, navigation);
  assert.match(resetForm, /data-screen="reset-password"/);
  assert.doesNotMatch(resetForm, /name="token"/);
  // A mismatched password keeps the verified code; going back to Forgot password drops it.
  assert.match(await request("/reset-password", { password: "Short.1", confirm: "Other.1" }), /data-screen="reset-password"/);
  await request("/forgot-password");
  // Without a verified code the new-password step answers 403 and shows the request-a-code screen.
  await request("/reset-password", null, 403);
  await request("/reset-password", { password: "ñ".repeat(48) + "7.", confirm: "ñ".repeat(48) + "7." }, 403);
  assert.match(await (await fetch(base + "/reset-password", { headers: { cookie } })).text(), /data-screen="forgot-password"[\s\S]*verify the reset code/);
  await new Promise(done => setTimeout(done, 31000)); // reset emails have a 30-second cooldown
  assert.equal(await request("/forgot-password", { email }), "/verify");
  const secondCode = [...logs.matchAll(/reset code is (\d{6})/g)].at(-1)[1];
  assert.equal(await request("/verify", Object.fromEntries([...secondCode].map((d, i) => ["digit" + i, d]))), "/reset-password");
  assert.equal(
    await request("/reset-password", {
      password: "ñ".repeat(48) + "7.",
      confirm: "ñ".repeat(48) + "7.",
    }),
    "/login",
  );
  await request("/reset-password", null, 403);
  await request("/login");
  assert.match(await request("/login", { email, password }), /<dialog [^>]*class="error-toast"><span role="alert">Invalid email or password\./);
  await completeLogin(email, "ñ".repeat(48) + "7.");
  const events = await request("/dashboard/my-log");
  assert.match(events, /data-event="password"/);
  assert.match(events, /Invalid credentials/);
  assert.ok(!events.includes(resetCode) && !events.includes(password));
  console.log("Authentication tests passed");
}
run().finally(() => server.kill());

// Run inside --client --messages, whose client account has room under the per-minute job action limit.
async function testBookingEdits(jobs, client, freelancer, other, tag, as) {
  // A pending booking: the freelancer asks for changes, the client edits it, and the edit clears the note.
  const manila = days => new Date(Date.now() + days * 86400000 + 8 * 3600000).toISOString().slice(0, 10);
  const starts = new Date(manila(3) + "T10:00:00+08:00");
  const { insertedId } = await jobs.insertOne({ title: "Booking edit " + tag, owner: client.id, invited: freelancer.id, state: "Requested",
    brief: "Refresh the landing page copy", budget: 5000, currency: "PHP", bookingType: "scheduled", starts, files: [], skills: "Direct booking" });
  const job = String(insertedId);
  as(freelancer);
  assert.match(await request("/dashboard/bookings"), new RegExp(`id="revise-booking-${job}"`));
  await request("/dashboard/jobs", { action: "reviseBooking", job, note: "short" }, 400);
  await request("/dashboard/jobs", { action: "reviseBooking", job, note: "Please move it a day later <b>" }, 400);
  await request("/dashboard/jobs", { action: "editBooking", job, title: "Mine now", note: "Trying to edit as freelancer", budget: "9000", mode: "scheduled", date: manila(4), time: "10:00" }, 403);
  await request("/dashboard/jobs", { action: "reviseBooking", job, note: "Could we start a day later please" }, 303);
  assert.equal((await jobs.findOne({ _id: insertedId })).changeRequest.note, "Could we start a day later please");
  as(other);
  await request("/dashboard/jobs", { action: "reviseBooking", job, note: "Not my booking to change" }, 409);
  as(client);
  assert.match(await request("/dashboard/bookings"), /The freelancer asked for changes[\s\S]*Could we start a day later please/);
  const edit = { action: "editBooking", job, title: "Booking edit " + tag, note: "Refresh the landing page copy and images", budget: "6000", mode: "scheduled", date: manila(4), time: "11:30" };
  await request("/dashboard/jobs", { ...edit, budget: "12.5" }, 400);
  await request("/dashboard/jobs", { ...edit, date: manila(-1) }, 400);
  await request("/dashboard/jobs", { ...edit, title: "Bad <title>" }, 400);
  await request("/dashboard/jobs", edit, 303);
  let saved = await jobs.findOne({ _id: insertedId });
  assert.deepEqual([saved.budget, saved.brief, saved.starts.toISOString(), !!saved.changeRequest, !!saved.edited],
    [6000, "Refresh the landing page copy and images", new Date(manila(4) + "T11:30:00+08:00").toISOString(), false, true]);
  // Once answered, the request can't be edited or revised.
  await jobs.updateOne({ _id: insertedId }, { $set: { state: "Declined" } });
  await request("/dashboard/jobs", edit, 409);
  as(freelancer);
  await request("/dashboard/jobs", { action: "reviseBooking", job, note: "Could we start a day later please" }, 409);
  await jobs.deleteOne({ _id: insertedId });
}

async function testDecisions(jobs, client, freelancer, other, tag, as, users) {
  // Proposals: the client rejects one and makes an offer on another; accepting it sets the hire price.
  const title = "Decision test " + tag;
  const now = new Date();
  const { insertedId } = await jobs.insertOne({ title, owner: client.id, state: "Open", budget: 10000, currency: "PHP", createdAt: now, updatedAt: now,
    milestones: [{ title: "Design", budget: 4000 }, { title: "Build", budget: 6000 }],
    applications: [{ applicant: freelancer.id, pitch: "I can do this well", bid: 9000, timeline: "5–7 Days" },
      { applicant: other.id, pitch: "I can also help here", bid: 11000, timeline: "7–10 Days" }] });
  const job = String(insertedId);
  as(client);
  const page = await request("/dashboard/applicants");
  assert.match(page, new RegExp(`id="reject-${job}-${other.id}"`));
  assert.match(page, new RegExp(`id="offer-${job}-${freelancer.id}"`));
  // The client rates an AI match: saved on their account, cleared again, and only for their own projects.
  await request("/dashboard/match-feedback", { job, worker: freelancer.id, action: "maybe" }, 400);
  await request("/dashboard/match-feedback", { job, worker: freelancer.id, action: "yes", back: "/dashboard/applicants" }, 303);
  assert.equal((await users.findOne({ _id: new (require("mongodb").ObjectId)(client.id) })).matchFeedback?.[job + "-" + freelancer.id], "yes");
  await request("/dashboard/match-feedback", { job, worker: freelancer.id, action: "clear" }, 303);
  assert.equal((await users.findOne({ _id: new (require("mongodb").ObjectId)(client.id) })).matchFeedback?.[job + "-" + freelancer.id], undefined);
  as(freelancer);
  await request("/dashboard/match-feedback", { job, worker: freelancer.id, action: "yes" }, 403);
  // Freelancers rate a project's AI match from the same popup; it's saved as their gig feedback.
  assert.equal(await request("/dashboard/gigs", { gig: job, action: "no", return: "/dashboard" }), "/dashboard");
  assert.equal((await users.findOne({ _id: new (require("mongodb").ObjectId)(freelancer.id) })).gigFeedback?.[job], "no");
  assert.equal(await request("/dashboard/gigs", { gig: job, action: "clear", back: "" }), "/dashboard/board");
  assert.equal((await users.findOne({ _id: new (require("mongodb").ObjectId)(freelancer.id) })).gigFeedback?.[job], undefined);
  as(client);
  await request("/dashboard/jobs", { action: "rejectProposal", job, worker: other.id, reason: "Not a reason" }, 400);
  await request("/dashboard/jobs", { action: "rejectProposal", job, worker: other.id, reason: "Budget doesn't fit", message: "Thanks <b>" }, 400);
  await request("/dashboard/jobs", { action: "rejectProposal", job, worker: other.id, reason: "Budget doesn't fit", message: "Thanks for applying" }, 303);
  let saved = await jobs.findOne({ _id: insertedId });
  assert.deepEqual([saved.applications[1].status, saved.applications[1].reason], ["Rejected", "Budget doesn't fit"]);
  // A rejected proposal can't be rejected, offered or hired.
  await request("/dashboard/jobs", { action: "offerProposal", job, worker: other.id, amount: "9000", timeline: "7–10 Days", note: "Would this work for you" }, 409);
  await request("/dashboard/jobs", { action: "select", job, worker: other.id, block: "0" }, 409);
  await request("/dashboard/jobs", { action: "offerProposal", job, worker: freelancer.id, amount: "12.5", timeline: "7–10 Days", note: "Would this work for you" }, 400);
  await request("/dashboard/jobs", { action: "offerProposal", job, worker: freelancer.id, amount: "8000", timeline: "Someday", note: "Would this work for you" }, 400);
  await request("/dashboard/jobs", { action: "offerProposal", job, worker: freelancer.id, amount: "8000", timeline: "7–10 Days", note: "short" }, 400);
  await request("/dashboard/jobs", { action: "offerProposal", job, worker: freelancer.id, amount: "8000", timeline: "7–10 Days", note: "Would 8000 work, with two revisions" }, 303);
  assert.match(await request("/dashboard/applicants"), /Offer sent · ₱8,000/);
  as(other);
  assert.match(await request("/dashboard/notifications"), /<strong>Proposal not selected<\/strong>/);
  as(client);
  // The rejected freelancer sees the reason; the other freelancer sees the offer and accepts it.
  as(other);
  assert.match(await request("/dashboard/applications"), /didn(&#39;|')t select this proposal[\s\S]*Budget doesn(&#39;|')t fit/);
  await request("/dashboard/jobs", { action: "answerOffer", job, decision: "accept" }, 409);
  as(freelancer);
  assert.match(await request("/dashboard/applications"), /The client made an offer · ₱8,000/);
  await request("/dashboard/jobs", { action: "answerOffer", job, decision: "maybe" }, 403);
  await request("/dashboard/jobs", { action: "answerOffer", job, decision: "accept" }, 303);
  await request("/dashboard/jobs", { action: "answerOffer", job, decision: "decline" }, 409);
  saved = await jobs.findOne({ _id: insertedId });
  assert.deepEqual([saved.applications[0].offer.state, saved.applications[0].bid], ["Accepted", 8000]);
  // Hiring uses the accepted amount, split across the milestones in the same proportions.
  as(client);
  assert.match(await request("/dashboard/applicants"), /Hire at ₱8,000/);
  await request("/dashboard/jobs", { action: "select", job, worker: freelancer.id, block: "0" }, 303);
  saved = await jobs.findOne({ _id: insertedId });
  assert.deepEqual([saved.state, saved.budget, saved.milestones.map(m => m.budget)], ["Assigned", 8000, [3200, 4800]]);
  // The milestone submission form: summary rules, an https link and the acceptance checkbox.
  const first = await jobs.findOne({ parent: job }, { sort: { _id: 1 } });
  await request("/dashboard/jobs", { action: "fund", job: String(first._id), block: "0" }, 303);
  as(freelancer);
  const deliver = { action: "deliver", form: "submission", job: String(first._id), block: "1", note: "Wireframes for all three pages are ready to review", link: "https://preview.example.com/site", confirm: "on" };
  assert.match(await request("/dashboard/contracts"), new RegExp(`id="deliver-${first._id}"`));
  await request("/dashboard/jobs", { ...deliver, note: "Done" }, 400);
  await request("/dashboard/jobs", { ...deliver, link: "javascript:alert(1)" }, 400);
  await request("/dashboard/jobs", { ...deliver, link: "http://preview.example.com" }, 400);
  await request("/dashboard/jobs", { ...deliver, confirm: "" }, 400);
  await request("/dashboard/jobs", deliver, 303);
  const delivered = await jobs.findOne({ _id: first._id });
  assert.deepEqual([delivered.state, delivered.delivery, delivered.deliveryLink, !!delivered.deliveredAt],
    ["Submitted", deliver.note, "https://preview.example.com/site", true]);
  as(client);
  assert.match(await request("/dashboard/contracts"), /Submitted work[\s\S]*preview\.example\.com\/site/);
  // Disputes: a View popup, evidence with files, editing and withdrawing by the party who opened it.
  const m = String(first._id);
  await request("/dashboard/jobs", { action: "dispute", job: m, block: "2", note: "The pages are missing the agreed contact form" }, 303);
  let d = await jobs.findOne({ _id: first._id });
  assert.deepEqual([d.state, d.dispute.from, d.dispute.openedBy, !!d.dispute.openedAt], ["Disputed", "Submitted", "client", true]);
  let disputePage = await request("/dashboard/contracts");
  assert.match(disputePage, new RegExp(`data-dialog="dispute-view-${m}"[\\s\\S]*id="dispute-view-${m}"`));
  assert.match(disputePage, new RegExp(`id="dispute-edit-${m}"`));
  const edit = { action: "editDispute", form: "dispute", job: m, block: "3", version: "0" };
  await request("/dashboard/jobs", { ...edit, note: "Too short" }, 400);
  await request("/dashboard/jobs", { ...edit, note: "The contact form and the footer links are missing" }, 303);
  d = await jobs.findOne({ _id: first._id });
  assert.deepEqual([d.dispute.reason, d.dispute.version, !!d.dispute.editedAt], ["The contact form and the footer links are missing", 1, true]);
  as(freelancer);
  disputePage = await request("/dashboard/contracts");
  assert.doesNotMatch(disputePage, new RegExp(`id="dispute-edit-${m}"`));
  await request("/dashboard/jobs", { ...edit, version: "1", note: "Changing the client's dispute text" }, 403);
  await request("/dashboard/jobs", { action: "withdrawDispute", job: m, block: "3", version: "1" }, 403);
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF").toString("base64");
  const up = await fetch(base + "/dashboard/attachments", { method: "POST", headers: { cookie, "Content-Type": "application/json" },
    body: JSON.stringify({ csrf, file: pdf, name: "Contact form.pdf" }) });
  assert.equal(up.status, 201);
  const file = (await up.json()).id;
  const evidence = { action: "evidence", form: "dispute", job: m, block: "3", version: "1", files: file };
  await request("/dashboard/jobs", { ...evidence, note: "Short" }, 400);
  await request("/dashboard/jobs", { ...evidence, note: "The contact form was delivered on page two, see the attached screenshot" }, 303);
  d = await jobs.findOne({ _id: first._id });
  assert.deepEqual([d.dispute.workerFiles, d.dispute.version], [[file], 2]);
  // Saving again keeps the same file without claiming it twice.
  await request("/dashboard/jobs", { ...evidence, version: "2", note: "The contact form is on page two and the footer links are in the handover file" }, 303);
  assert.deepEqual((await jobs.findOne({ _id: first._id })).dispute.workerFiles, [file]);
  as(client);
  assert.match(await request("/dashboard/contracts"), /Freelancer’s evidence[\s\S]*Contact form\.pdf/);
  assert.equal((await fetch(base + "/dashboard/attachments/" + file, { headers: { cookie }, redirect: "manual" })).status, 200);
  as(freelancer);
  await request("/dashboard/jobs", { action: "removeEvidence", job: m, block: "3", version: "3" }, 303);
  d = await jobs.findOne({ _id: first._id });
  assert.deepEqual([d.dispute.workerEvidence, d.dispute.workerFiles], ["", []]);
  as(client);
  await request("/dashboard/jobs", { action: "withdrawDispute", job: m, block: "3", version: "3" }, 409);
  await request("/dashboard/jobs", { action: "withdrawDispute", job: m, block: "3", version: "4" }, 303);
  d = await jobs.findOne({ _id: first._id });
  assert.deepEqual([d.state, d.chain.length, d.chain.at(-1).action], ["Submitted", 4, "withdrawDispute"]);
  // A moderator views the dispute in a popup and can close it without a settlement.
  await request("/dashboard/jobs", { action: "dispute", job: m, block: "4", note: "Still missing the agreed contact form" }, 303);
  const { ObjectId } = require("mongodb");
  const before = await users.findOne({ _id: new ObjectId(other.id) });
  await users.updateOne({ _id: before._id }, { $set: { role: "moderator", permissions: ["disputes", "evidence", "authorizeEscrow"] } });
  try {
    as(other);
    const queue = await request("/dashboard/disputes");
    assert.match(queue, new RegExp(`data-dialog="mod-dispute-${m}"[\\s\\S]*id="mod-dispute-${m}"[\\s\\S]*Resolve without settlement`));
    await request("/dashboard/jobs", { action: "dismiss", job: m, block: "5", version: "0" }, 303);
    d = await jobs.findOne({ _id: first._id });
    assert.deepEqual([d.state, d.chain.length, d.chain.at(-1).action, d.dispute.closedBy], ["Submitted", 6, "dismiss", other.id]);
    // Finished disputes stay listed under History, with how they ended.
    const past = await request("/dashboard/disputes?status=History");
    assert.match(past, new RegExp(`Closed without settlement[\\s\\S]*id="mod-dispute-${m}"`));
    assert.doesNotMatch(past, /Resolve without settlement<\/button>/);
  } finally {
    await users.updateOne({ _id: before._id }, { $set: { role: before.role, permissions: before.permissions || [] } });
  }
  // Dropping by agreement: one party asks, the other declines or agrees. Milestones aren't rated alone;
  // the project is, once, after it was dropped. Wait out the 30-a-minute job action limit first.
  await new Promise(resolve => setTimeout(resolve, 61000));
  as(client);
  await request("/dashboard/jobs", { action: "rate", job: m, rating: "5" }, 409);
  await request("/dashboard/jobs", { action: "rate", job, rating: "5" }, 409);
  as(freelancer);
  await request("/dashboard/jobs", { action: "requestDrop", job, note: "short" }, 400);
  await request("/dashboard/jobs", { action: "requestDrop", job, note: "The client's scope changed, so we should stop here" }, 303);
  await request("/dashboard/jobs", { action: "requestDrop", job, note: "Asking a second time for no reason" }, 409);
  let head = await jobs.findOne({ _id: insertedId });
  assert.equal(head.drop.requestedBy, "freelancer");
  await request("/dashboard/jobs", { action: "agreeDrop", job, at: head.drop.at.toISOString() }, 403);
  as(client);
  assert.match(await request("/dashboard/contracts?project=" + job), /The freelancer asked to drop this project[\s\S]*Agree &amp; drop project/);
  await request("/dashboard/jobs", { action: "cancelDrop", job }, 403);
  await request("/dashboard/jobs", { action: "declineDrop", job }, 303);
  assert.equal((await jobs.findOne({ _id: insertedId })).drop, undefined);
  await request("/dashboard/jobs", { action: "requestDrop", job, note: "We agreed to stop after the first milestone" }, 303);
  head = await jobs.findOne({ _id: insertedId });
  as(freelancer);
  await request("/dashboard/jobs", { action: "agreeDrop", job, at: new Date(0).toISOString() }, 409);
  await request("/dashboard/jobs", { action: "agreeDrop", job, at: head.drop.at.toISOString() }, 303);
  d = await jobs.findOne({ _id: first._id });
  assert.deepEqual([d.state, d.droppedFrom, d.chain.length, d.chain.at(-1).action, d.chain.at(-1).locked, d.chain.at(-1).refunded],
    ["Dropped", "Submitted", 8, "dropRefund", 0, d.budget * 100]);
  assert.ok((await jobs.find({ parent: job }).toArray()).every(row => row.state === "Dropped"));
  assert.ok((await jobs.findOne({ _id: insertedId })).drop.agreedAt);
  assert.match(await request("/dashboard/notifications"), /Drop requested/);
  await request("/dashboard/jobs", { action: "requestDrop", job, note: "Trying to drop it a second time" }, 409);
  await request("/dashboard/jobs", { action: "rate", job: m, rating: "4" }, 409);
  await request("/dashboard/jobs", { action: "rate", job, rating: "4" }, 303);
  as(client);
  assert.match(await request("/dashboard/postings?status=dropped"), /Dropped by agreement/);
  await request("/dashboard/jobs", { action: "rate", job, rating: "5" }, 303);
  await request("/dashboard/jobs", { action: "rate", job, rating: "3" }, 409);
  head = await jobs.findOne({ _id: insertedId });
  assert.deepEqual([head.rating, head.clientRating, head.state], [5, 4, "Assigned"]);
  await jobs.deleteMany({ $or: [{ _id: insertedId }, { parent: job }] });
}

async function testCardForms(jobs, client, freelancer, other, tag, as) {
  // Apply and booking card forms: file uploads, offer terms, and who can open the files.
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF").toString("base64");
  const upload = async (body, status) => {
    const r = await fetch(base + "/dashboard/attachments", { method: "POST", headers: { cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ csrf, ...body }) });
    assert.equal(r.status, status);
    return status === 201 ? r.json() : null;
  };
  const view = async (id, status) => assert.equal((await fetch(base + "/dashboard/attachments/" + id, { headers: { cookie }, redirect: "manual" })).status, status);
  const title = "Card form test " + tag;
  as(client);
  await request("/dashboard/jobs", { action: "publish", title, skills: "CSS", budget: "1000", note: "Landing page with a contact form" }, 303);
  const job = await jobs.findOne({ title });
  as(freelancer);
  await upload({ file: Buffer.from("not a real file").toString("base64"), name: "notes.txt" }, 400);
  const sample = await upload({ file: pdf, name: "Portfolio <sample>.pdf" }, 201);
  assert.equal(sample.format, "PDF");
  assert.ok(!/[<>]/.test(sample.name));
  const apply = { job: String(job._id), action: "apply", note: "I can build this landing page in a week", timeline: "5–7 Days" };
  await request("/dashboard/jobs", { ...apply, bid: "12.5", files: sample.id }, 400);
  await request("/dashboard/jobs", { ...apply, bid: "900", files: "000000000000000000000000" }, 400);
  await request("/dashboard/jobs", { ...apply, bid: "900", files: sample.id }, 303);
  const sent = (await jobs.findOne({ _id: job._id })).applications[0];
  assert.deepEqual([sent.bid, sent.timeline, sent.files], [900, "5–7 Days", [sample.id]]);
  assert.match(await request("/dashboard/applications"), /Portfolio sample\.pdf/);
  await view(sample.id, 200);
  as(client);
  await view(sample.id, 200);
  assert.match(await request("/dashboard/applicants"), /Portfolio sample\.pdf/);
  as(other);
  await view(sample.id, 403);
  // A claimed file can't be attached to a second proposal.
  as(freelancer);
  const second = { title: title + " two", owner: client.id, state: "Open", applications: [], budget: 1000, skills: "CSS", brief: "x", createdAt: new Date() };
  const { insertedId } = await jobs.insertOne(second);
  await request("/dashboard/jobs", { ...apply, job: String(insertedId), files: sample.id }, 400);
  await jobs.deleteMany({ _id: { $in: [job._id, insertedId] } });
}

async function testPrefund(jobs, client, freelancer, tag, as, owner) {
  const path = "/dashboard/jobs";
  const title = "Prefund test " + tag;
  as(client);
  await request(path, { action: "publish", title, skills: "CSS", budget: "6000", note: "Prefunded work", prefund: "1" }, 303);
  const prefunded = await jobs.findOne({ title });
  assert.ok(prefunded.prefund.state === "Held" && prefunded.prefund.amount === 6000);
  assert.match(await request("/dashboard/job-posting"), /✓ Escrow prefunded · [^<]*6,000 held for the first milestone/);
  // Milestone rows: amounts must add up to the budget, and blank amounts split it evenly.
  assert.match(await request("/dashboard/job-posting"), /data-milestones data-max="5"[\s\S]*data-ms-add/);
  const rows = { action: "publish", skills: "CSS", budget: "6000", note: "Phased build", title: "Rows " + title, stepTitle: ["Design", "Build"] };
  await request(path, { ...rows, stepBudget: ["2000", "3000"] }, 400);
  await request(path, { ...rows, stepTitle: ["Design"], stepBudget: ["6000"], title: "Single row " + title }, 303);
  assert.deepEqual((await jobs.findOne({ title: "Single row " + title })).milestones.map(m => [m.title, m.budget]), [["Design", 6000]]);
  await request(path, { ...rows, stepBudget: ["2000", "4000"] }, 303);
  assert.deepEqual((await jobs.findOne({ title: "Rows " + title })).milestones.map(m => [m.title, m.budget]), [["Design", 2000], ["Build", 4000]]);
  await jobs.deleteMany({ title: { $in: ["Rows " + title, "Single row " + title] } });
  // Tasks and a deadline per milestone: checked on posting, copied onto each milestone at hire with a
  // due date, shown in the proposal card, and ticked off by the freelancer on the Escrow page.
  const planned = { ...rows, title: "Planned " + title, stepBudget: ["2000", "4000"], stepTasks: ["Wireframes\nStyle guide", "Homepage\nMobile layout"], stepDue: ["7", "21"] };
  await request(path, { ...planned, stepDue: ["21", "7"] }, 400);
  await request(path, { ...planned, stepDue: ["7", "400"] }, 400);
  await request(path, { ...planned, stepTasks: ["ok", "Homepage"] }, 400);
  await request(path, { ...planned, stepTasks: ["<script>", "Homepage"] }, 400);
  await request(path, planned, 303);
  const plannedJob = await jobs.findOne({ title: "Planned " + title });
  assert.deepEqual(plannedJob.milestones.map(m => [m.title, m.tasks, m.dueDays]), [["Design", ["Wireframes", "Style guide"], 7], ["Build", ["Homepage", "Mobile layout"], 21]]);
  as(freelancer);
  const plannedBoard = await request("/dashboard/board?q=" + encodeURIComponent("Planned " + title));
  assert.match(plannedBoard, /Due 7 days after hire<\/small><ul class="vg-deal-tasks"><li>Wireframes<\/li><li>Style guide<\/li>/);
  await request(path, { job: String(plannedJob._id), action: "apply", note: "Planned proposal for this project" }, 303);
  as(client);
  await request(path, { action: "select", job: String(plannedJob._id), worker: freelancer.id }, 303);
  const plannedSteps = await jobs.find({ parent: String(plannedJob._id) }).sort({ _id: 1 }).toArray();
  assert.deepEqual(plannedSteps.map(step => step.tasks.map(t => [t.text, t.done])), [[["Wireframes", false], ["Style guide", false]], [["Homepage", false], ["Mobile layout", false]]]);
  const hiredAt = (await jobs.findOne({ _id: plannedJob._id })).hiredAt;
  assert.equal(Math.round((plannedSteps[0].due - hiredAt) / 86400000), 7);
  assert.equal(Math.round((plannedSteps[1].due - hiredAt) / 86400000), 21);
  as(freelancer);
  const taskForm = { job: String(plannedSteps[0]._id), task: "1", done: "1" };
  await request("/dashboard/milestone-task", taskForm, 409); // not funded yet
  await jobs.updateOne({ _id: plannedSteps[0]._id }, { $set: { state: "In progress" } });
  await request("/dashboard/milestone-task", { ...taskForm, task: "5" }, 409);
  await request("/dashboard/milestone-task", taskForm, 303);
  assert.equal((await jobs.findOne({ _id: plannedSteps[0]._id })).tasks[1].done, true);
  const plannedEscrow = await request("/dashboard/contracts?project=" + plannedJob._id);
  assert.match(plannedEscrow, /Tasks · 1 of 2 done/);
  assert.match(plannedEscrow, /action="\/dashboard\/milestone-task"/);
  assert.match(plannedEscrow, /class="vg-ms-deadline[^"]*">Due [A-Z][a-z]{2} \d{1,2}, \d{4} · (6|7) days left/);
  as(client);
  await request("/dashboard/milestone-task", taskForm, 403);
  const clientEscrow = await request("/dashboard/contracts?project=" + plannedJob._id);
  assert.match(clientEscrow, /Tasks · 1 of 2 done/);
  assert.doesNotMatch(clientEscrow, /action="\/dashboard\/milestone-task"/);
  await jobs.deleteMany({ $or: [{ _id: plannedJob._id }, { parent: String(plannedJob._id) }] });
  // Find Client Projects searches by meaning as well as words: a project about the same kind of work is
  // listed (after word matches) and marked as related.
  const { insertedId: candles } = await jobs.insertOne({ owner: String(owner._id), title: "Handmade candle storefront " + tag, skills: "Shopify", budget: 6000,
    brief: "An online store for my handmade candle business with checkout and delivery options.", category: "Tech & Web", state: "Open", applications: [], milestones: [], createdAt: new Date() });
  try {
    as(freelancer);
    const meaningBoard = await request("/dashboard/board?q=" + encodeURIComponent("sell scented wax products on the internet"));
    assert.match(meaningBoard, new RegExp("≈ Related to your search[\\s\\S]*?Handmade candle storefront " + tag));
    const wordBoard = await request("/dashboard/board?q=" + encodeURIComponent("candle storefront " + tag));
    assert.ok(wordBoard.includes("Handmade candle storefront " + tag) && !/Related to your search<\/span>[^]*?Handmade candle storefront/.test(wordBoard.split("Handmade candle storefront")[0] + "Handmade candle storefront"));
    as(client);
  } finally { await jobs.deleteOne({ _id: candles }); }
  const fixture = (name, extra = {}) => ({ owner: String(owner._id), title: name + " " + title, skills: "CSS", budget: 6000, brief: name,
    state: "Open", applications: [], milestones: [], createdAt: new Date(), ...extra });
  const held = { prefund: { amount: 6000, at: new Date(), state: "Held" } };
  const { insertedId: closed } = await jobs.insertOne(fixture("Closed", held));
  const { insertedId: expired } = await jobs.insertOne(fixture("Expired", { ...held, expires: new Date(Date.now() - 60000) }));
  const { insertedId: unfunded } = await jobs.insertOne(fixture("Unfunded"));
  const { insertedId: phased } = await jobs.insertOne(fixture("Phased", { budget: 9000,
    milestones: [{ title: "One", budget: 4500 }, { title: "Two", budget: 4500 }] }));
  try {
    await request(path, { action: "close", job: String(closed) }, 303);
    assert.equal((await jobs.findOne({ _id: closed })).prefund.state, "Refunded");
    as(freelancer);
    const board = await request("/dashboard/board?prefunded=1&q=" + encodeURIComponent(title));
    assert.equal((await jobs.findOne({ _id: expired })).prefund.state, "Refunded");
    assert.ok(board.includes(title) && !board.includes("Closed " + title) && !board.includes("Expired " + title) && !board.includes("Unfunded " + title));
    assert.match(board, /✓ Escrow Prefunded/);
    assert.match(board, /name="prefunded" value="1" checked/);
    const phasedBoard = await request("/dashboard/board?milestones=1&q=" + encodeURIComponent(title));
    assert.ok(phasedBoard.includes("Phased " + title) && !phasedBoard.includes("Unfunded " + title));
    assert.match(phasedBoard, /Milestone Protected · 2/);
    assert.match(await request("/dashboard/board?q=" + encodeURIComponent("Unfunded " + title)), /Escrow on hire/);
    await request(path, { job: String(prefunded._id), action: "apply", note: "Prefund proposal for this project" }, 303);
    as(client);
    await request(path, { action: "select", job: String(prefunded._id), worker: freelancer.id }, 303);
    const hired = await jobs.findOne({ _id: prefunded._id });
    assert.ok(hired.state === "In progress" && hired.chain.length === 1 && hired.chain[0].locked === 600000);
    assert.ok(hired.prefund.state === "Applied" && hired.prefund.contract === String(prefunded._id));
  } finally {
    await jobs.deleteMany({ _id: { $in: [prefunded._id, closed, expired, unfunded, phased] } });
  }
}

async function testMessages(email, password) {
  const mongoose = require("mongoose");
  await mongoose.connect(process.env.TEST_URI || "mongodb://127.0.0.1:27017/auth_test");
  const db = mongoose.connection, users = db.collection("users");
  const owner = await users.findOne({ email });
  const ids = [];
  const json = { Accept: "application/json" };
  // Run with --client: the signed-in owner is the client. Few sign-ins, to stay under the code limit.
  async function member(role, name, extra = {}, login = true) {
    const address = randomUUID() + "@example.com";
    const { insertedId } = await users.insertOne({ email: address, name, role, sessionVersion: 0, emailVerified: true,
      passwordHash: owner.passwordHash, permissions: [], ...extra });
    ids.push(insertedId);
    if (!login) return { id: String(insertedId) };
    cookie = csrf = "";
    await request("/login");
    await completeLogin(address, password);
    await request("/dashboard");
    return { cookie, csrf, id: String(insertedId) };
  }
  const as = who => ({ cookie, csrf } = who);
  const send = async (to, text, expected) => {
    const r = await fetch(base + "/dashboard/inbox/send", { method: "POST", headers: { cookie, ...json },
      body: new URLSearchParams({ csrf, to, text }) });
    const body = await r.json();
    if (expected) assert.equal(r.status, expected, JSON.stringify(body));
    return body;
  };
  const getJson = async path => (await fetch(base + path, { headers: { cookie, ...json } })).json();
  try {
    const tag = randomUUID().slice(0, 8);
    await users.updateOne({ _id: owner._id }, { $set: { name: "Mara Client " + tag } });
    const client = { cookie, csrf, id: String(owner._id) };
    const freelancer = await member("freelancer", "Rico Freelancer " + tag);
    const other = await member("freelancer", "Lia Freelancer " + tag);
    const hidden = await member("client", "Hidden Client " + tag, { privacy: { client: { audience: "private" } } }, false);
    const partner = await member("freelancer", "Partner Only " + tag, { privacy: { freelancer: { audience: "partners" } } }, false);

    // Client to freelancer: the page, the header link and the message itself.
    as(client);
    const empty = await request("/dashboard/inbox");
    assert.match(empty, /<h1>Messages<\/h1>/);
    assert.match(empty, /href="\/dashboard\/inbox"[^>]*aria-label="Messages"/);
    assert.match(empty, /id="ib-new"/);
    const sent = await send(freelancer.id, "Hi Rico, are you free next week?", 200);
    assert.equal(sent.message.mine, true);
    await send(freelancer.id, "  ", 400);
    await send(freelancer.id, "x".repeat(2001), 400);
    await send(client.id, "Talking to myself", 400);
    await send("not-an-id", "Hello", 400);

    // The freelancer sees one unread conversation, reads it and replies.
    as(freelancer);
    const home = await request("/dashboard");
    assert.match(home, /aria-label="Messages, 1 unread"/);
    const thread = await request("/dashboard/inbox?with=" + client.id);
    assert.match(thread, /Hi Rico, are you free next week\?/);
    assert.match(thread, /Mara Client/);
    // No project together yet, so the client's profile isn't open to this freelancer.
    assert.doesNotMatch(thread, /View profile/);
    assert.doesNotMatch(await request("/dashboard"), /Messages, 1 unread/);
    const reply = await send(client.id, "Yes, I can start Monday.", 200);
    as(client);
    const polled = await getJson(`/dashboard/inbox/poll?with=${freelancer.id}&after=${sent.message.id}`);
    assert.deepEqual(polled.messages.map(m => [m.text, m.mine]), [["Yes, I can start Monday.", false]]);
    assert.equal(polled.messages[0].id, reply.message.id);
    assert.equal((await getJson(`/dashboard/inbox/poll?with=${freelancer.id}&after=${reply.message.id}`)).messages.length, 0);

    // Profile photos in Messages: only when the member shares their photo (privacy), and never for strangers.
    const jpeg = "data:image/jpeg;base64," + Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString("base64");
    const photoStatus = async id => (await fetch(base + "/dashboard/inbox/photo/" + id, { headers: { cookie } })).status;
    await users.updateOne({ _id: new mongoose.Types.ObjectId(freelancer.id) }, { $set: { profilePhoto: jpeg } });
    assert.equal(await photoStatus(freelancer.id), 404);
    assert.doesNotMatch(await request("/dashboard/inbox?with=" + freelancer.id), /inbox\/photo\//);
    await users.updateOne({ _id: new mongoose.Types.ObjectId(freelancer.id) }, { $set: { "privacy.freelancer.photo": true } });
    assert.equal(await photoStatus(freelancer.id), 200);
    assert.match(await request("/dashboard/inbox"), new RegExp("/dashboard/inbox/photo/" + freelancer.id));
    await users.updateOne({ _id: new mongoose.Types.ObjectId(hidden.id) }, { $set: { profilePhoto: jpeg, "privacy.client.photo": true } });
    assert.equal(await photoStatus(hidden.id), 404);
    assert.equal(await photoStatus("not-an-id"), 404);

    // Freelancer to freelancer and client to client.
    as(freelancer);
    await send(other.id, "Want to team up on a bigger project?", 200);
    as(other);
    assert.match(await request("/dashboard/inbox"), /Rico Freelancer/);
    as(client);
    await send(hidden.id, "Hello", 400);
    const found = await getJson("/dashboard/inbox/search?q=" + tag);
    const names = found.map(p => p.name);
    assert.ok(names.includes("Rico Freelancer " + tag) && names.includes("Lia Freelancer " + tag));
    assert.ok(!names.some(n => n.startsWith("Hidden Client") || n.startsWith("Partner Only")));
    assert.ok(!names.includes("Mara Client " + tag));
    // Partners-only members need a project together first.
    await send(partner.id, "Hello", 400);
    const job = await db.collection("jobs").insertOne({ title: "Messages " + tag, owner: client.id, state: "Open",
      applications: [{ applicant: partner.id, pitch: "Interested" }], budget: 1000 });
    await send(partner.id, "Thanks for applying!", 200);
    await db.collection("jobs").deleteOne({ _id: job.insertedId });

    // Blocking stops both sides until unblocked; reports reach moderators.
    as(freelancer);
    await request("/dashboard/inbox/block", { with: client.id, action: "block" }, 303);
    assert.match(await request("/dashboard/inbox?with=" + client.id), /You blocked this member/);
    await send(client.id, "Still there?", 400);
    as(client);
    await send(freelancer.id, "Hello again", 400);
    as(freelancer);
    await request("/dashboard/inbox/block", { with: client.id, action: "unblock" }, 303);
    await send(client.id, "Unblocked now", 200);
    await request("/dashboard/inbox/report", { with: client.id, reason: "Asked to pay outside escrow" }, 303);
    assert.ok(await db.collection("accountreports").findOne({ account: client.id, reporter: freelancer.id, reason: /outside escrow/ }));
    await request("/dashboard/inbox/report", { with: hidden.id, reason: "Never messaged" }, 303);
    assert.equal(await db.collection("accountreports").countDocuments({ account: hidden.id }), 0);

    // The Edit Client Profile page saves names with the other profile fields; bad names are refused.
    as(client);
    assert.match(await request("/dashboard/edit-profile"), /id="client-profile"[\s\S]*name="firstName"[\s\S]*name="facebook"/);
    assert.equal(await request("/dashboard/profile", { form: "client", firstName: "Mara", lastName: "Santos", username: "", contactPhone: "09123456789", city: "Baguio City", facebook: "" }), "/dashboard/account");
    const renamed = await users.findOne({ _id: owner._id });
    assert.equal(renamed.name, "Mara Santos");
    assert.equal(renamed.contactPhone, "09123456789");
    assert.equal(await request("/dashboard/profile", { form: "client", firstName: "1", lastName: "Santos", username: "", contactPhone: "" }), "/dashboard/edit-profile");
    assert.equal((await users.findOne({ _id: owner._id })).name, "Mara Santos");
    as(freelancer);
    await request("/dashboard/profile", { form: "client", firstName: "Rico", lastName: "Reyes", username: "", contactPhone: "" }, 403);
    // Escrow prefunding: held while the listing is open, applied to escrow on hire, refunded on close.
    await testPrefund(db.collection("jobs"), client, freelancer, tag, as, owner);
    await testCardForms(db.collection("jobs"), client, freelancer, other, tag, as);
    await testDecisions(db.collection("jobs"), client, freelancer, other, tag, as, users);
    await testBookingEdits(db.collection("jobs"), client, freelancer, other, tag, as);
    as(freelancer);
    // Message buttons, and staff cannot use member messages.
    const listing = await db.collection("jobs").insertOne({ title: "Messages open " + tag, owner: client.id, state: "Open", applications: [], budget: 500 });
    assert.match(await request("/dashboard/inbox?with=" + client.id), /View profile/);
    assert.match(await request(`/dashboard/member?role=client&id=${client.id}`), new RegExp(`/dashboard/inbox\\?with=${client.id}`));
    await db.collection("jobs").deleteOne({ _id: listing.insertedId });
    await users.updateOne({ _id: ids[0] }, { $set: { role: "moderator" } });
    await request("/dashboard/inbox/search?q=abc", null, 403);
    console.log("messages ok");
  } finally {
    const text = [...ids.map(String), String(owner._id)];
    const conversations = await db.collection("conversations").find({ members: { $in: text } }).toArray();
    await db.collection("directmessages").deleteMany({ conversation: { $in: conversations.map(c => c._id) } });
    await db.collection("conversations").deleteMany({ members: { $in: text } });
    await db.collection("accountreports").deleteMany({ $or: [{ account: { $in: text } }, { reporter: { $in: text } }] });
    await db.collection("notices").deleteMany({ account: { $in: text } }).catch(() => {});
    await users.deleteMany({ _id: { $in: ids } });
    await mongoose.disconnect();
  }
}

async function testSettings(email, password) {
  const mongoose = require("mongoose");
  const { tabs, defaults } = require("./system-settings");
  await mongoose.connect(process.env.TEST_URI || "mongodb://127.0.0.1:27017/auth_test");
  const db = mongoose.connection;
  const users = db.collection("users"), settings = db.collection("settings");
  const original = await settings.findOne({ _id: "dashboard" });
  const me = await users.findOne({ email });
  const self = String(me._id);
  const setRole = (role, permissions = []) => users.updateOne({ email }, { $set: { role, permissions } });
  const path = "/dashboard/settings";
  const title = "Settings test " + randomUUID().replaceAll("-", "");
  try {
    await request(path + "/report", null, 403);
    await request(path + "/options", { currentPassword: password }, 403);
    await setRole("systemadmin");
    for (const tab of Object.keys(tabs)) {
      const page = await request(path + "?tab=" + tab);
      assert.ok(page.includes(tabs[tab][1]));
      assert.match(page, /Restore defaults/);
    }
    const save = async (tab, changes, expected = 303) => {
      const current = await settings.findOne({ _id: "dashboard" });
      const values = { ...defaults, ...current?.options, ...changes };
      const body = { tab, intent: "save", revision: current?.revision || 0, currentPassword: password };
      for (const key of Object.keys(tabs[tab][2])) {
        if (values[key] !== false) body[key] = values[key] === true ? "on" : values[key];
      }
      await request(path + "/options", body, expected);
    };
    assert.match(await request(path + "?tab=general"), /id="logo-file" type="file"/);
    await save("general", { logo: "data:image/png;base64,AAAA" }, 400);
    const logo = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAAAAADmVT4XAAAAJklEQVR4nO3BAQEAAACCIP+vbkhAAQAAAAAAAAAAAAAAAAAAAO8GQIAAAfnHrWYAAAAASUVORK5CYII=";
    await save("general", { logo });
    await save("general", { logo: "", announcement: "<example>", support: "help@example.org" });
    const branded = await request("/dashboard");
    assert.ok(branded.includes('rel="icon" href="' + logo + '"'));
    assert.match(branded, /<a class="vg-logo" href="\/dashboard"><b>V<\/b>/);
    await save("general", { logo: defaults.logo });
    assert.ok((await request("/dashboard")).includes('rel="icon" href="/assets/VeriGig.svg"'));
    assert.match(await request("/dashboard"), /&lt;example&gt;/);
    await save("security", { idleMinutes: 9, passwordMin: 10, loginAttempts: 4, lockMinutes: 7 });
    const security = (await settings.findOne({ _id: "dashboard" })).options;
    assert.equal(security.loginAttempts, 4);
    assert.equal(security.lockMinutes, 7);
    assert.match(await request("/dashboard"), /data-idle="540000"/);
    await save("accounts", { clients: false, requireCredential: true, freelancerDescription: "Find <work> here" });
    const restricted = await request("/signup");
    assert.match(restricted, /Find &lt;work&gt; here/);
    assert.doesNotMatch(restricted, /id="client-description"/);
    await request("/signup", { role: "client" }, 403);
    await save("projects", { maxBudget: 5, minBudget: 100 }, 400);
    await save("projects", { maxBudget: 1500, milestones: 2, skills: "CSS, React" });
    await save("escrow", { pauseEscrow: true });
    await save("access", { delegation: false });
    assert.match(await request(path + "?tab=data"), /Platform announcement/);
    assert.ok(JSON.parse(await request(path + "/report")).accounts.length);
    const passphrase = randomUUID();
    const backup = await fetch(base + path + "/backup", {
      method: "POST", headers: { cookie }, body: new URLSearchParams({ csrf, currentPassword: password, passphrase }),
    });
    assert.equal(backup.status, 200);
    const bytes = Buffer.from(await backup.arrayBuffer());
    const { restore } = require("./backup");
    const restored = [];
    const empty = { listCollections: () => ({ hasNext: async () => false }),
      collection: name => ({ insertOne: async row => restored.push([name, row]) }) };
    await assert.rejects(restore(bytes, randomUUID(), empty));
    await assert.rejects(restore(bytes, passphrase, { listCollections: () => ({ hasNext: async () => true }) }), /empty database/);
    assert.equal(restored.length, 0);
    await restore(bytes, passphrase, empty);
    assert.ok(restored.some(([name, row]) => name === "users" && row.email === email));
    assert.ok(!restored.some(([name, row]) => name === "sessions" || row.resetHash));
    const ownerSession = { cookie, csrf };
    await setRole("client");
    // TESTING ONLY, NOT FINAL: the experimental skill tagger returns suggestions and changes nothing.
    const suggested = JSON.parse(await request("/dashboard/skill-suggest", { text: "Build a responsive WordPress website with PHP and HTML" }));
    assert.equal(suggested.status, "test");
    assert.ok(Array.isArray(suggested.suggestions) && suggested.suggestions.length <= 5);
    await request("/dashboard/skill-suggest", { text: "x".repeat(1201) }, 400);
    const posting = { action: "publish", title, note: "Review this", skills: "CSS", steps: "First\nSecond", budget: 1201 };
    await request("/dashboard/jobs", { ...posting, budget: 2000 }, 400);
    await request("/dashboard/jobs", posting, 303);
    const job = await db.collection("jobs").findOne({ title });
    assert.deepEqual(job.milestones.map(m => m.budget), [601, 600]);
    const workerEmail = randomUUID() + "@example.com";
    const { insertedId } = await users.insertOne({ email: workerEmail, role: "freelancer", sessionVersion: 0,
      passwordHash: me.passwordHash, name: "Test worker", permissions: [] });
    const worker = String(insertedId);
    try {
      cookie = csrf = "";
      await request("/login");
      await completeLogin(workerEmail, password);
      await request("/dashboard");
      const apply = { job: String(job._id), action: "apply", note: "Test proposal for this job" };
      await request("/dashboard/jobs", apply, 403);
      // Matching reads live offering tags (and descriptions); the AI Match blends them with meaning and credentials.
      await db.collection("offerings").insertOne({ owner: worker, title: "CSS styling", category: "Tech & Web", description: "Clean CSS for any site.",
        skills: "CSS", state: "Live", price: 1000, createdAt: new Date(), updatedAt: new Date() });
      assert.match(await request("/dashboard/board"), /✦ \d+% AI Match/);
      await db.collection("offerings").deleteMany({ owner: worker });
      // Profile skill tags (Edit Profile, used for AI recommendation) count too, with no offering.
      const edit = { form: "freelancer", firstName: "Test", lastName: "Worker", headline: "", bio: "", contactPhone: "", jobSkills: "CSS" };
      await request("/dashboard/profile", { ...edit, jobSkills: Array.from({ length: 13 }, (_, i) => "Skill" + i).join(", ") }, 422, { Accept: "application/json" });
      await request("/dashboard/profile", edit, 204, { Accept: "application/json" });
      assert.equal((await users.findOne({ _id: insertedId })).jobSkills, "CSS");
      assert.match(await request("/dashboard/board"), /✦ \d+% AI Match/);
      const upload = await fetch(base + "/dashboard/documents", { method: "POST",
        headers: { cookie, "Content-Type": "application/json" }, body: JSON.stringify({
          csrf, title: "Certificate", format: "PDF", file: Buffer.from("%PDF-1.4\n%%EOF").toString("base64"),
        }) });
      assert.equal(upload.status, 201);
      // W3C Verifiable Credentials upload as VC whatever document formats are allowed.
      const vcIssuer = require("./credential-fixtures").issuerKey();
      const vcUpload = file => fetch(base + "/dashboard/documents", { method: "POST", headers: { cookie, "Content-Type": "application/json" },
        body: JSON.stringify({ csrf, title: "Degree VC", format: "VC", file: Buffer.from(file).toString("base64") }) });
      assert.equal((await vcUpload(require("./credential-fixtures").asJwt(require("./credential-fixtures").credential(vcIssuer), vcIssuer))).status, 201);
      assert.equal((await vcUpload("%PDF-1.4 not a credential")).status, 400);
      assert.match((await db.collection("credentials").findOne({ owner: worker, format: "VC" })).sha256, /^[a-f0-9]{64}$/);
      await db.collection("credentials").deleteMany({ owner: worker, format: "VC" });
      const workerSession = { cookie, csrf };
      const doc = await db.collection("credentials").findOne({ owner: worker });
      ({ cookie, csrf } = ownerSession);
      await setRole("moderator", ["documents", "assignAdmins"]);
      await request("/dashboard/access", null, 403);
      // Verifying needs a public badge title from the list; the badge replaces the file name publicly.
      await request("/dashboard/document-review", { id: String(doc._id), decision: "Verified" }, 400);
      await request("/dashboard/document-review", { id: String(doc._id), decision: "Verified", badge: "My own title" }, 400);
      assert.equal((await db.collection("credentials").findOne({ _id: doc._id })).status, "Pending");
      await request("/dashboard/document-review", { id: String(doc._id), decision: "Verified", badge: "Course Completion" }, 303);
      assert.equal((await db.collection("credentials").findOne({ _id: doc._id })).badge, "Course Completion");
      const [waiting, decisions] = (await request("/dashboard/cases?outcome=Verified")).split("<h2>Activity history");
      assert.ok(!waiting.includes('data-credential-result="' + doc._id));
      assert.ok(decisions.includes('data-credential-result="' + doc._id + '"'));
      assert.match(decisions, /Reviewed by You/);
      assert.match(decisions, /Badge: Course Completion/);
      ({ cookie, csrf } = workerSession);
      // Only pending credentials can be replaced; reviewed ones (verified or rejected) can still be removed.
      const swap = id => ({ title: "Swap", format: "PDF", file: Buffer.from("%PDF-1.4\n%%EOF").toString("base64"), replace: String(id) });
      await request("/dashboard/documents", swap(doc._id), 409);
      assert.equal((await db.collection("credentials").findOne({ _id: doc._id })).status, "Verified");
      const { insertedIds: extra } = await db.collection("credentials").insertMany([
        { owner: worker, title: "Old badge", format: "PDF", status: "Verified", badge: "Diploma" },
        { owner: worker, title: "Turned down", format: "PDF", status: "Rejected" },
        { owner: worker, title: "Waiting", format: "PDF", status: "Pending" }]);
      await request("/dashboard/documents", swap(extra[1]), 409);
      await request("/dashboard/documents", swap(extra[2]), 200);
      for (const id of [extra[0], extra[1]]) await request("/dashboard/document-review", { id: String(id), decision: "remove", respond: "json" }, 204);
      assert.equal(await db.collection("credentials").countDocuments({ _id: { $in: [extra[0], extra[1]] } }), 0);
      await db.collection("credentials").deleteOne({ _id: extra[2] });
      // Skill offering descriptions follow the listing rules: long enough and no contact details.
      const offer = { action: "save", title: "I can build a responsive business website", category: "Tech & Web", price: "1000",
        delivery: require("./offerings").deliveries[0], milestones: "2", credential: String(doc._id), skills: "React, CSS" };
      const offers = db.collection("offerings");
      for (const description of ["Too short", "I build sites <script>alert(1)</script> fast", "Logo work {{7*7}} and more", "I build fast business websites with React. Call me on 0917 123 4567 to talk about your project.",
        "I build fast business websites with React. Email me at someone@example.com to talk about your project."])
        await request("/dashboard/skills", { ...offer, description }, 303);
      assert.equal(await offers.countDocuments({ owner: worker }), 0);
      await request("/dashboard/skills", { ...offer, description: "I build a fast three page business website with React and Tailwind. Includes a contact form and two revisions!" }, 303);
      assert.equal(await offers.countDocuments({ owner: worker }), 1);
      // The public landing page lists live offerings from market-visible freelancers only.
      const publicList = async () => JSON.parse(await request("/api/public-offerings?q=three%20page%20business"));
      const listed = (await publicList()).offerings.find(o => o.owner === worker);
      assert.ok(listed && listed.credential === "Course Completion" && !("email" in listed));
      // AI match: a search naming a skill the offering covers scores it; one naming none is scored by meaning.
      assert.ok(typeof listed.match === "number" && listed.match > 0 && !listed.related);
      // A search by meaning finds the offering without its words, marked as related.
      const byMeaning = JSON.parse(await request("/api/public-offerings?q=" + encodeURIComponent("site for my bakery"))).offerings.find(o => o.owner === worker);
      assert.ok(byMeaning && byMeaning.related === true, JSON.stringify(byMeaning));
      const matched = JSON.parse(await request("/api/public-offerings?q=react%20three%20page")).offerings.find(o => o.owner === worker);
      assert.equal(matched.match, 100);
      assert.equal(JSON.parse(await request("/api/public-offerings?q=react%20three%20page")).matchedOn, "search");
      await users.updateOne({ _id: insertedId }, { $set: { "privacy.freelancer.audience": "private" } });
      assert.ok(!(await publicList()).offerings.some(o => o.owner === worker));
      await users.updateOne({ _id: insertedId }, { $unset: { "privacy.freelancer.audience": 1 } });
      await offers.deleteMany({ owner: worker });
      await request("/dashboard/jobs", apply, 303);
      ({ cookie, csrf } = ownerSession);
      await setRole("client");
      await request("/dashboard/jobs", { job: apply.job, action: "select", worker }, 303);
      // A client who can open the freelancer's profile can open the file behind the verified badge.
      await request("/dashboard/documents/" + doc._id + "?view=1", null, 200);
      await request("/dashboard/documents/" + doc._id, null, 403);
      const stages = await db.collection("jobs").find({ parent: apply.job }).toArray();
      assert.equal(stages.length, 2);
      await request("/dashboard/jobs", { job: String(stages[0]._id), action: "fund", block: 0 }, 409);
    } finally {
      await db.collection("credentials").deleteMany({ owner: worker });
      await db.collection("jobs").deleteMany({ parent: String(job._id), owner: self });
      await users.deleteOne({ _id: insertedId });
    }
    await setRole("systemadmin");
    await request(path + "/options", { currentPassword: password, intent: "reset", tab: "general",
      revision: (await settings.findOne({ _id: "dashboard" })).revision }, 303);
    assert.doesNotMatch(await request("/dashboard"), /&lt;example&gt;/);
    console.log("Settings, recommendations, credentials and milestone policy tests passed");
  } finally {
    if (original) await settings.replaceOne({ _id: "dashboard" }, original);
    else await settings.deleteOne({ _id: "dashboard" });
    await db.collection("jobs").deleteMany({ title, owner: self });
    await users.deleteOne({ _id: me._id });
    await mongoose.disconnect();
  }
}

async function testJobs(email, password) {
  const mongoose = require("mongoose");
  await mongoose.connect(process.env.TEST_URI || "mongodb://127.0.0.1:27017/auth_test");
  const users = mongoose.connection.collection("users");
  const jobs = mongoose.connection.collection("jobs");
  const client = { cookie, csrf };
  const owner = await users.findOne({ email });
  const fixtureIds = [];
  async function signIn(role) {
    const email = randomUUID() + "@example.com";
    const { insertedId } = await users.insertOne({ email, name: role, role, sessionVersion: 0,
      passwordHash: owner.passwordHash, permissions: [] });
    fixtureIds.push(insertedId);
    cookie = csrf = "";
    await request("/login");
    await completeLogin(email, password);
    await request("/dashboard");
    return { cookie, csrf, id: String(insertedId) };
  }
  const path = "/dashboard/jobs";
  const title = "Test " + randomUUID().replaceAll("-", "");
  try {
    await request("/dashboard/board", null, 403);
    const emptyPostings = await request("/dashboard/postings");
    assert.match(emptyPostings, /<a class="vg-btn" href="\/dashboard\/job-posting">Post a Project<\/a>[\s\S]*No published jobs yet/);
    assert.doesNotMatch(emptyPostings, /<dialog id="publish-work"/);
    const postingPage = await request("/dashboard/job-posting");
    assert.match(postingPage, /<a href="\/dashboard\/job-posting" data-section="job-posting" aria-current="page">Job Posting<\/a>/);
    assert.doesNotMatch(postingPage, /data-section="postings"/);
    assert.match(postingPage, /<form class="vg-card vg-form" id="job-form"[\s\S]*name="action" value="publish"[\s\S]*name="source" value="job-posting"[\s\S]*No job postings yet/);
    const handle = "vg" + randomUUID().slice(0, 8);
    const github = "https://github.com/" + handle;
    const instagram = "https://instagram.com/" + handle;
    const profile = { username: handle, contactPhone: "09123456789", github, instagram };
    for (const invalid of ["javascript:alert(1)", "http://github.com/user", "https://github.com.evil.invalid/me",
      "https://github.com@evil.invalid/me", "https://github.com/user/repository", "https://instagram.com/me"])
      await request("/dashboard/profile", { ...profile, github: invalid }, 422, { Accept: "application/json" });
    // Usernames are no longer used: one sent by an old page is ignored, never checked or saved.
    await request("/dashboard/profile", { ...profile, username: "a;b" }, 204, { Accept: "application/json" });
    assert.equal((await users.findOne({ _id: owner._id })).username, undefined);
    for (const contactPhone of ["0912345678", "091234567890", "09123456xyz", "09123-56789", "+639123456789"])
      await request("/dashboard/profile", { ...profile, contactPhone }, 422, { Accept: "application/json" });
    const otherEmail = "other@example.com";
    const photo = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAACAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD8qqKKKAP/2Q==";
    await request("/dashboard/profile", { ...profile, city: "x".repeat(81) }, 422, { Accept: "application/json" });
    await request("/dashboard/profile", { ...profile, city: "  Baguio   City ", photo, email: otherEmail, contactEmail: otherEmail }, 303);
    const stored = await users.findOne({ _id: owner._id });
    assert.equal(stored.email, email);
    assert.equal(stored.contactEmail, undefined);
    assert.equal(stored.city, "Baguio City");
    const savedProfile = await request("/dashboard/account");
    // Clients edit on the Edit Client Profile page, linked from the profile.
    assert.match(savedProfile, /href="\/dashboard\/edit-profile#photo"/);
    assert.match(savedProfile, /class="vg-card profile-links"[\s\S]*Profile privacy[\s\S]*My activity/);
    assert.doesNotMatch(savedProfile, /Switch to Freelancer/);
    assert.match(savedProfile, /No ratings yet/);
    assert.ok(savedProfile.includes(photo));
    assert.ok(!savedProfile.includes("@" + handle) && savedProfile.includes(email));
    assert.ok(savedProfile.includes(profile.contactPhone));
    assert.match(savedProfile, /No completed projects or bookings yet/);
    assert.match(savedProfile, /Shared with profile viewers/);
    assert.equal((await request("/dashboard/preferences")).match(/name="history" checked/g)?.length, 2);
    assert.ok(savedProfile.includes('href="' + github + '"'));
    assert.ok(savedProfile.includes('href="' + instagram + '"'));
    assert.doesNotMatch(savedProfile, /Contact email|contactEmail|other@example\.com/i);
    assert.doesNotMatch(await request("/dashboard/preferences"), /Contact email/i);
    assert.match(savedProfile, /Juan Dela Cruz/i);
    await request("/dashboard/profile", { ...profile, removePhoto: "on" }, 303);
    assert.ok(!(await request("/dashboard/account")).includes(photo));
    // Deliverables are plain text: markup and injection symbols, and too-short text, are refused.
    const { descriptionProblem } = require("./public/listing-rules");
    for (const note of ["Build {{7*7}} pages", "Run `rm` then $HOME", "x'; DROP TABLE jobs", "Two pages (one form)", "Too short"])
      assert.ok(descriptionProblem(note, { min: 10, max: 1000 }), note);
    assert.equal(descriptionProblem("Responsive layout. A contact page! Diseño rápido ^_^", { min: 10, max: 1000 }), "Use only letters, numbers, spaces and the symbols . ! @ ^ ~ , ' & /");
    assert.equal(descriptionProblem("Responsive layout. A contact page! Diseño rápido ^^", { min: 10, max: 1000 }), "");
    const { titleProblem } = require("./public/listing-rules");
    for (const bad of ["Logo", "Site <b>", "Web site; fast", "e-commerce store", "Site \"pro\""]) assert.ok(titleProblem(bad), bad);
    assert.equal(titleProblem("Build a landing page! Diseño rápido"), "");
    assert.equal(titleProblem("Logo, UI/UX & brand kit for Juan's café"), "");
    await request(path, { action: "publish", title, city: "Baguio", skills: "CSS", budget: "7500", note: "<layout>" }, 400);
    assert.equal(await jobs.countDocuments({ title }), 0);
    await request(path, { action: "publish", title, city: "Baguio", skills: "CSS", budget: "7500", note: "Responsive layout with a contact page!" }, 303);
    const job = String((await jobs.findOne({ title }))._id);
    const privacyPath = "/dashboard/privacy";
    const clientPage = "/dashboard/member?role=client&id=" + owner._id;
    assert.match(await request("/dashboard/preferences"), /My freelancer profile/);
    await request(privacyPath, { side: "moderator", audience: "market" }, 400);
    await request(privacyPath, { side: "client", audience: "everyone" }, 400);
    await request(clientPage, null, 404);
    await request("/dashboard/account-reports", { account: String(owner._id), reason: "Hidden profile" }, 404);
    assert.match(await request("/dashboard/postings"), /Responsive layout with a contact page!/);
    const posted = await request("/dashboard/postings");
    assert.ok(posted.includes(title) && posted.includes("My Projects"));
    const duplicate = { action: "publish", title, skills: "CSS", budget: "7500", note: "Close this listing" };
    await request(path, duplicate, 303);
    const closing = await jobs.findOne({ title, brief: duplicate.note });
    await request(path, { action: "close", job: String(closing._id) }, 303);
    assert.match(await request("/dashboard/postings"), />Closed<\/span>/);
    // Owners edit open listings and delete listings nobody was hired for.
    const draft = { action: "publish", title: "Edit me " + title, skills: "CSS", budget: "7500", note: "First draft" };
    await request(path, draft, 303);
    const editing = String((await jobs.findOne({ title: draft.title }))._id);
    assert.match(await request("/dashboard/postings"), new RegExp('href="/dashboard/job-posting\\?edit=' + editing + '#job-form"'));
    const editPage = await request("/dashboard/job-posting?edit=" + editing);
    assert.match(editPage, /Edit Job Posting[\s\S]*name="action" value="edit"/);
    assert.match(editPage, new RegExp('Your Open Job Postings[\\s\\S]*Edit me ' + title));
    // Job postings sit in a carousel, two listings per slide, starting at the listing being edited.
    const slides = editPage.split('class="vg-carousel-slide"').slice(1);
    assert.ok(slides.every(slide => (slide.match(/vg-listing"/g) || []).length <= 2));
    assert.match(slides[Number(editPage.match(/data-carousel data-start="(\d+)"/)[1])], new RegExp("<h3>Edit me " + title));
    // Forms on the Job Posting page bring the client back there.
    assert.equal(await request(path, { ...draft, action: "edit", job: editing, note: "Edited from the page", source: "job-posting" }), "/dashboard/job-posting");
    await request(path, { ...draft, action: "edit", job: editing, note: "Second draft", budget: "8000", city: "Baguio" }, 303);
    const edited = await jobs.findOne({ title: draft.title });
    assert.ok(edited.brief === "Second draft" && edited.budget === 8000 && edited.city === "Baguio" && edited.state === "Open");
    await request(path, { ...draft, action: "edit", job: String(closing._id) }, 409);
    await request(path, { action: "delete", job: String(closing._id) }, 303);
    await request(path, { action: "delete", job: editing }, 303);
    assert.equal(await jobs.countDocuments({ title: { $in: [draft.title] } }) + await jobs.countDocuments({ _id: closing._id }), 0);
    await request(path, { action: "delete", job: editing }, 409);
    const worker = await signIn("freelancer");
    await request("/dashboard/postings", null, 403);
    const gigs = "/dashboard/gigs";
    await request(gigs, { gig: job, action: "save" }, 303);
    assert.ok((await request(gigs + "?saved=1")).includes(title));
    for (const action of ["yes", "no", "clear"]) {
      await request(gigs, { action, gig: job, saved: "1" }, 303);
      const rated = await request(gigs + "?saved=1");
      if (action === "clear") assert.doesNotMatch(rated, /aria-pressed="true"/);
      else assert.ok(rated.includes('value="' + action + '" aria-pressed="true"'));
    }
    await request(gigs, { gig: job, action: "remove" }, 303);
    assert.match(await request(gigs + "?saved=1"), /No saved gigs/);
    const freelancerPage = "/dashboard/member?role=freelancer&id=" + worker.id;
    const shared = await request(clientPage);
    assert.match(shared, /Report account/);
    const accountReport = { account: String(owner._id), reason: "Concern about <account>" };
    await request("/dashboard/account-reports", accountReport, 303);
    await request("/dashboard/account-reports", accountReport, 303);
    const accountReports = mongoose.connection.collection("accountreports");
    assert.equal(await accountReports.countDocuments({ account: accountReport.account }), 1);
    const reportDecision = { id: String((await accountReports.findOne({ account: accountReport.account }))._id), status: "Reviewed" };
    await request("/dashboard/account-reports/review", reportDecision, 403);
    assert.ok(shared.includes('id="work-history"'));
    assert.match(shared, /Juan Dela Cruz/i);
    for (const hidden of [handle, profile.contactPhone, email, github, instagram, 'id="profile-editor"'])
      assert.ok(!shared.includes(hidden));
    ({ cookie, csrf } = client);
    await request(freelancerPage, null, 404);
    await request(privacyPath, { side: "client", audience: "market", github: "on", phone: "on", shareSignInEmail: "on" }, 303);
    ({ cookie, csrf } = worker);
    const beforeWork = await request(clientPage);
    assert.ok(beforeWork.includes(github));
    for (const hidden of [instagram, profile.contactPhone, email]) assert.ok(!beforeWork.includes(hidden));
    ({ cookie, csrf } = client);
    await request(privacyPath, { side: "client", audience: "market", phone: "everyone" }, 400);
    for (const [phone, shareSignInEmail] of [["profile","funded"], ["hidden","profile"], ["profile","profile"]]) {
      await request(privacyPath, { side: "client", audience: "market", phone, shareSignInEmail }, 303);
      ({ cookie, csrf } = worker);
      const visible = await request(clientPage);
      assert.equal(visible.includes(profile.contactPhone), phone === "profile");
      assert.equal(visible.includes(email), shareSignInEmail === "profile");
      ({ cookie, csrf } = client);
    }
    const partnerPrefs = { side: "client", audience: "partners", username: "on", phone: "on", email: "on", github: "on" };
    await request(privacyPath, partnerPrefs, 303);
    assert.match(await request("/dashboard/account"), /Only you · Edit privacy/);
    ({ cookie, csrf } = worker);
    await request(clientPage, null, 404);
    assert.ok(!(await request("/dashboard/board?q=" + encodeURIComponent(title))).includes(String(owner._id)));
    await request("/dashboard/profile", { ...profile, photo: "data:image/svg+xml,invalid" }, 303);
    assert.match(await request("/dashboard/account"), /valid profile photo/);
    await request(path, { action: "preferences", city: "Baguio" }, 303);
    assert.match(await request("/dashboard/board"), /In your city/);
    assert.ok((await request("/dashboard/board?q=" + encodeURIComponent(title))).includes(title));
    await request(path, { job, action: "apply", note: "My private proposal for the job" }, 303);
    await request(path, { job, action: "apply", note: "Duplicate proposal for the job" }, 409);
    await request(path, { job, action: "report", note: "Check this listing" }, 303);
    await request(path, { job, action: "select", worker: worker.id }, 403);
    const moderator = await signIn("moderator");
    const staffSettings = await request("/dashboard/preferences");
    assert.match(staffSettings, /id="tab-password"/);
    assert.match(staffSettings, /id="tab-privacy"[\s\S]*action="\/dashboard\/staff-privacy"/);
    assert.doesNotMatch(staffSettings, /id="tab-location"|action="\/dashboard\/privacy"/);
    await request(privacyPath, { side: "client", audience: "market" }, 403);
    await request(clientPage, null, 403);
    const unchanged = { currentPassword: password, password, confirm: password };
    await request("/dashboard/password", unchanged, 303);
    assert.match(await request("/dashboard/preferences"), /Choose a different password/);
    await request("/dashboard/project-reports", null, 403);
    await request("/dashboard/account-reports/review", reportDecision, 403);
    await users.updateOne({ _id: fixtureIds[1] }, { $set: { permissions: ["reportedUsers"] } });
    assert.match(await request("/dashboard"), /Reported accounts<strong>1<\/strong>/);
    assert.match(await request("/dashboard/cases"), /Concern about &lt;account&gt;/);
    await request("/dashboard/account-reports/review", reportDecision, 303);
    await request("/dashboard/account-reports/review", reportDecision, 409);
    assert.match(await request("/dashboard"), /Reported accounts<strong>0<\/strong>[\s\S]*Account reports closed<\/th><td>1<\/td>/);
    await users.updateOne({ _id: fixtureIds[1] }, { $set: { permissions: ["reportedProjects"] } });
    const queue = await request("/dashboard/project-reports");
    assert.match(queue, /Check this listing/);
    assert.doesNotMatch(queue, /My private proposal/);
    const report = String((await jobs.findOne({ title })).reports[0]._id);
    await request(path, { action: "review", job, report, outcome: "Dismissed" }, 303);
    assert.ok(!(await request("/dashboard/project-reports?status=pending")).includes(title));
    await request(path, { action: "review", job, report, outcome: "Needs investigation" }, 409);
    await users.updateOne({ _id: fixtureIds[1] }, { $set: { role: "client" } });
    await request(path, { action: "close", job }, 409);
    ({ cookie, csrf } = client);
    assert.match(await request("/dashboard/applicants"), /My private proposal/);
    assert.match(await request(freelancerPage), /Freelancer profile/);
    await request(path, { action: "select", job, worker: worker.id }, 303);
    ({ cookie, csrf } = worker);
    const assignedProfile = await request(clientPage);
    assert.ok(!assignedProfile.includes('id="work-history"'));
    assert.match(await request("/dashboard/account"), /0 completed/);
    assert.ok(!assignedProfile.includes("@" + handle) && !assignedProfile.includes(profile.contactPhone));
    assert.ok(assignedProfile.includes(github));
    assert.doesNotMatch(assignedProfile, /Juan Dela Cruz/i);
    ({ cookie, csrf } = client);
    await request(path, { action: "accept", job }, 409);
    await request(path, { action: "fund", job, block: 0 }, 303);
    await request(path, { action: "rate", job, rating: 5 }, 409);
    await request(path, { action: "fund", job, block: 0 }, 409);
    let block = 1;
    for (const action of ["revise", "accept"]) {
      ({ cookie, csrf } = worker);
      const activeProfile = await request(clientPage);
      assert.ok(activeProfile.includes(profile.contactPhone) && !activeProfile.includes(otherEmail));
      assert.ok(activeProfile.includes(github) && !activeProfile.includes(instagram));
      assert.equal(activeProfile.includes(email), action === "accept");
      await request(path, { action: "deliver", job, block: block++, note: "Layout complete" }, 303);
      ({ cookie, csrf } = client);
      assert.match(await request("/dashboard/contracts"), /Layout complete/);
      assert.match(await request("/dashboard/contracts?stage=review&q=" + encodeURIComponent(title)), /Layout complete/);
      await request(path, { action, job, block: block++, note: "Adjust spacing" }, 303);
      if (action === "revise") await request(privacyPath, { ...partnerPrefs, shareSignInEmail: "on", fundedLinksOnly: "on" }, 303);
    }
    assert.equal((await jobs.findOne({ title })).state, "Completed");
    assert.equal((await jobs.findOne({ title })).chain.at(-1).released, 750000);
    ({ cookie, csrf } = worker);
    const completedProfile = await request(clientPage);
    assert.ok(!completedProfile.includes('id="work-history"'));
    for (const hidden of [profile.contactPhone, email, github, instagram]) assert.ok(!completedProfile.includes(hidden));
    ({ cookie, csrf } = client);
    assert.match(await request("/dashboard/preferences"), /name="fundedLinksOnly" checked/);
    await request(privacyPath, partnerPrefs, 303);
    ({ cookie, csrf } = worker);
    const visibleLinks = await request(clientPage);
    assert.ok(visibleLinks.includes(github) && !visibleLinks.includes(instagram) && !visibleLinks.includes(profile.contactPhone));
    ({ cookie, csrf } = client);
    await request("/dashboard/profile", { ...profile, github: "" }, 303);
    assert.ok(!(await request("/dashboard/account")).includes(github));
    const disputeJob = { title, owner: String(owner._id), worker: worker.id, budget: 7500,
      state: "Awaiting deposit", brief: "Deliver design", skills: "CSS", applications: [], reports: [] };
    const disputed = String((await jobs.insertOne(disputeJob)).insertedId);
    await request(path, { job: disputed, action: "fund", block: 0 }, 303);
    const originalHash = (await jobs.findOne({ _id: disputeJob._id })).chain[0].blockHash;
    await jobs.updateOne({ _id: disputeJob._id }, { $set: { "chain.0.blockHash": "invalid" } });
    await request(path, { job: disputed, action: "dispute", block: 1, note: "Test failure" }, 503);
    assert.equal((await jobs.findOne({ _id: disputeJob._id })).state, "In progress");
    await jobs.updateOne({ _id: disputeJob._id }, { $set: { "chain.0.blockHash": originalHash } });
    ({ cookie, csrf } = worker);
    await request(path, { job: disputed, action: "dispute", block: 1, note: "Changed scope" }, 303);
    await request(path, { job: disputed, action: "evidence", block: 2, version: 0, note: "Private work evidence" }, 303);
    ({ cookie, csrf } = moderator);
    const setRole = (role, permissions) => users.updateOne({ _id: fixtureIds[1] }, { $set: { role, permissions } });
    await setRole("moderator", ["disputes", "resolutions"]);
    assert.doesNotMatch(await request("/dashboard/disputes"), /Private work evidence/);
    const decision = { job: disputed, block: 2, version: 1, percent: 35 };
    await request(path, { ...decision, action: "recommend", note: "Partial delivery" }, 303);
    const resolve = { ...decision, action: "resolve", version: 2 };
    await request(path, resolve, 403);
    await request("/dashboard/switch", { role: "freelancer" }, 403);
    assert.match(await request("/dashboard/account"), /Change password/);
    ({ cookie, csrf } = client);
    await request("/dashboard/switch", { role: "systemadmin" }, 403);
    await request("/dashboard/switch", { role: "freelancer" }, 303);
    await request("/dashboard/password", unchanged, 303);
    await request("/dashboard/board");
    await request("/dashboard/postings", null, 403);
    await request("/dashboard/switch", { role: "client" }, 303);
    // Clients rate freelancers from My Projects, with an optional review for the freelancer's profile.
    const toRate = "/dashboard/postings?status=completed";
    assert.match(await request(toRate), /Rate freelancer[\s\S]*name="rating"[\s\S]*name="review"/);
    await request(path, { action: "rate", job, rating: 4 }, 303);
    await request(path, { action: "rate", job, rating: 1 }, 409);
    assert.doesNotMatch(await request(toRate), /name="rating"/);
    assert.match(await request(toRate), /Your rating · ★ 4\/5/);
    await request(path, { action: "preferences", city: "Baguio" }, 303);
    ({ cookie, csrf } = worker);
    const workerAccount = await request("/dashboard/account");
    // The freelancer profile shows the star rating (4/5 equals the old 80/100 score).
    assert.match(workerAccount, /4\.0 ★ \(1 Review\)/);
    assert.ok(workerAccount.includes(title) && workerAccount.includes("★ 4/5"));
    assert.match(workerAccount, /Project · Completed /);
    // Freelancers rate the client from My projects; Escrow lists only work still in progress.
    const completedProjects = "/dashboard/projects?status=completed";
    assert.doesNotMatch(await request("/dashboard/contracts"), /work-status success">Completed</);
    assert.match(await request(completedProjects), /Rate client[\s\S]*name="rating"/);
    await request(path, { action: "rate", job, rating: 5 }, 303);
    await request(path, { action: "rate", job, rating: 2 }, 409);
    assert.match(await request(completedProjects), /Your rating · ★ 5\/5/);
    assert.doesNotMatch(await request(completedProjects), /name="rating"/);
    await request(path, { action: "preferences", city: "baguio", bookable: "on" }, 303);
    ({ cookie, csrf } = client);
    const clientAccount = await request("/dashboard/account");
    assert.match(clientAccount, /100\/100/);
    assert.ok(clientAccount.includes(title) && clientAccount.includes("★ 5/5"));
    assert.doesNotMatch(await request("/dashboard/bookings"), /Find a freelancer/);
    const booking = { action: "book", title, worker: worker.id, mode: "scheduled", time: "13:00",
      date: "2099-02-03", budget: "7500", note: "Booking test for this freelancer" };
    ({ cookie, csrf } = worker);
    const linkedin = "https://linkedin.com/in/" + handle;
    await request("/dashboard/profile", { username: "", contactPhone: "", linkedin: linkedin + "?trk=profile" }, 303);
    const freelancerLinks = { side: "freelancer", linkedin: "on", history: "on" };
    await request(privacyPath, { ...freelancerLinks, audience: "private" }, 204, { Accept: "application/json" });
    ({ cookie, csrf } = client);
    await request(freelancerPage, null, 404);
    assert.ok(!(await request("/dashboard/bookings")).includes("provider-" + worker.id));
    await request(path, booking, 409);
    ({ cookie, csrf } = worker);
    await request(privacyPath, { ...freelancerLinks, audience: "partners", name: "on" }, 303);
    ({ cookie, csrf } = client);
    // Bookings no longer lists freelancers to book; clients find them on Find Verified Talent.
    assert.doesNotMatch(await request("/dashboard/bookings"), /Find a freelancer|id="provider-/);
    const partnerProfile = await request(freelancerPage);
    const historySection = html => html.split('id="work-history">')[1].split("</section>")[0];
    assert.ok(historySection(partnerProfile).includes(title) && !partnerProfile.includes("★ 4/5"));
    assert.ok(!partnerProfile.includes("Layout complete"));
    assert.doesNotMatch(partnerProfile, /80\/100|baguio/i);
    assert.ok(partnerProfile.includes('href="' + linkedin + '"'));
    // Work history lists whole projects and bookings. A multi-milestone project counts once, when all
    // its milestones are done; its milestones aren't listed on their own.
    const multi = new (require("mongodb").ObjectId)();
    const older = await jobs.insertMany([...Array.from({ length: 5 }, (_, index) => ({
      owner: String(owner._id), worker: worker.id, state: "Completed", title: "Older <gig> " + index,
      ...(index === 4 ? { bookingType: "today" } : {}),
      chain: [{ at: new Date(Date.UTC(2020, 0, index + 1)) }], updatedAt: new Date(),
    })), { _id: multi, owner: String(owner._id), worker: worker.id, state: "Assigned", title: "Multi milestone project", updatedAt: new Date() },
    ...[1, 2].map(n => ({ owner: String(owner._id), worker: worker.id, state: "Completed", parent: String(multi), title: "Milestone only " + n,
      rating: 4, chain: [{ at: new Date(Date.UTC(2019, 0, n)) }], updatedAt: new Date() }))]);
    try {
      const firstPage = historySection(await request(freelancerPage));
      assert.ok(firstPage.includes("7 completed") && firstPage.includes("Booking · Completed"));
      assert.ok(firstPage.includes("Older &lt;gig&gt; 4") && !firstPage.includes("Older &lt;gig&gt; 0"));
      assert.ok(firstPage.includes("historyPage=2#work-history"));
      const lastPage = historySection(await request(freelancerPage + "&historyPage=2"));
      assert.ok(lastPage.includes("Older &lt;gig&gt; 0") && lastPage.includes("Project · 2 milestones · Completed"));
      assert.ok(lastPage.includes("Multi milestone project") && !lastPage.includes("Milestone only"));
      assert.ok(!lastPage.includes("Older &lt;gig&gt; 4") && !lastPage.includes(title));
      // While a milestone is still open, the project isn't in the history yet.
      await jobs.updateOne({ parent: String(multi), title: "Milestone only 2" }, { $set: { state: "In progress" } });
      assert.ok(historySection(await request(freelancerPage)).includes("6 completed"));
    } finally {
      await jobs.deleteMany({ _id: { $in: Object.values(older.insertedIds) } });
    }
    await request(path, { ...booking, date: "2025-02-30" }, 400);
    if (new Date(Date.now() + 8 * 3600000).toISOString().slice(11,16) < "23:58") {
      await request(path, { ...booking, mode: "today", time: "23:59" }, 303);
      assert.match(await request("/dashboard/bookings?mode=today"), /Booking test/);
      const today = await jobs.findOne({ title, bookingType: "today" });
      await request(path, { action: "withdrawBooking", job: String(today._id) }, 303);
    }
    await request(path, booking, 303);
    const invited = String((await jobs.findOne({ title, invited: worker.id, state: "Requested" }))._id);
    await request(path, { action: "acceptBooking", job: invited }, 403);
    ({ cookie, csrf } = worker);
    assert.match(await request("/dashboard/bookings?mode=scheduled"), /Booking test/);
    assert.match(await request("/dashboard/bookings?mode=scheduled&q=" + encodeURIComponent(title)), /Booking test/);
    assert.match(await request("/dashboard/bookings?mode=scheduled&q=nomatch"), /No matching results/);
    await request(path, { action: "acceptBooking", job: invited }, 303);
    await request(path, { action: "acceptBooking", job: invited }, 409);
    // The redesigned Escrow page lists the accepted booking as a project (by its title) with its milestone card.
    const escrowPage = await request("/dashboard/contracts");
    assert.ok(escrowPage.includes(title) && escrowPage.includes("vg-milestone"));
    assert.ok(!escrowPage.includes("Escrow uses test credits"));
    const change = { currentPassword: password, password: "Changed.12345", confirm: "Changed.12345" };
    await request("/dashboard/password", { ...change, currentPassword: "Invalid.12345" }, 401);
    assert.equal(await request("/dashboard/password", change), "/login");
    assert.equal(await request("/dashboard"), "/login");
    ({ cookie, csrf } = moderator);
    await setRole("moderator", ["evidence", "authorizeEscrow", "resolutionHistory"]);
    assert.match(await request("/dashboard/disputes"), /Private work evidence/);
    await request(path, { ...resolve, percent: 100 }, 409);
    await request(path, resolve, 303);
    await request(path, resolve, 409);
    assert.match(await request("/dashboard/disputes?status=History"), /Authorized settlement/);
    const settlement = (await jobs.findOne({ _id: disputeJob._id })).chain.at(-1);
    assert.deepEqual([settlement.released, settlement.refunded, settlement.locked], [262500, 487500, 0]);
    await setRole("systemadmin", []);
    await request("/dashboard/password", unchanged, 303);
    assert.match(await request("/dashboard/preferences"), /Choose a different password/);
    await request("/dashboard/escrow", null, 403);
    await setRole("moderator", ["escrowMonitor"]);
    const monitor = await request("/dashboard/escrow?status=Settled");
    assert.match(monitor, /Escrow history mismatch/);
    assert.ok(monitor.includes(settlement.hash));
    assert.doesNotMatch(monitor, /Private work evidence|Confirm settlement/);
    await request(path, resolve, 403);
    console.log("Job posting, reporting, selection and milestone tests passed");
  } finally {
    const jobIds = await jobs.distinct("_id", { title, owner: String(owner._id) });
    await mongoose.connection.collection("escrowfailures").deleteMany({ job: { $in: jobIds.map(String) } });
    await jobs.deleteMany({ title, owner: String(owner._id) });
    await mongoose.connection.collection("accountreports").deleteMany({ account: String(owner._id) });
    await users.deleteMany({ _id: { $in: fixtureIds } });
    await mongoose.disconnect();
  }
}

async function testAccess(email, password) {
  const mongoose = require("mongoose");
  const target = randomUUID() + "@example.com";
  const unknown = "Missing-" + randomUUID() + "@example.com";
  const path = "/dashboard/access";
  const { manilaInput, permissionGroups } = require("./access-policy");
  const keys = Object.keys(require("./features").moderator);
  const moderatorReports = ["matches", "escrow", "credential-review"];
  for (const page of ["insights", ...moderatorReports]) await request("/dashboard/" + page, null, 403);
  const groups = permissionGroups(keys);
  assert.deepEqual(groups.flatMap(group => group.keys).sort(), keys.sort());
  assert.equal(groups.length, 11);
  assert.deepEqual(permissionGroups(["metrics"]).flatMap(group => group.keys), ["metrics"]);
  const future = manilaInput(new Date(Date.now() + 86400000));
  const grant = { reason: "Project assignment", until: "", currentPassword: password, action: "grant", role: "moderator", email: target, permissions: ["metrics", "guidance"] };
  await request(path, grant, 403);
  await request("/dashboard/users", null, 403);
  await request("/dashboard/admins", null, 403);
  await request("/dashboard/access", null, 403);
  await request("/dashboard/settings", { workspace: "Test" }, 403);
  await mongoose.connect(process.env.TEST_URI || "mongodb://127.0.0.1:27017/auth_test");
  const users = mongoose.connection.collection("users");
  try {
    const registered = await users.findOne({ email });
    assert.equal(registered.role, "freelancer");
    await request("/dashboard/staff-privacy", { staffEmail: "on" }, 403);
    await request("/dashboard/staff-profile?peer=123", null, 403);
    await request("/dashboard/messages", null, 403);
    await request("/dashboard/chat/contacts", null, 403);
    await request("/dashboard/chat/thread/123", { text: "Denied" }, 403);
    assert.match(await request("/dashboard/notifications"), /All notifications/);
    const deletionPath = "/dashboard/deletion-request";
    const ask = { action: "request", currentPassword: password };
    assert.match(await request("/dashboard/preferences"), /Request account deletion/);
    await request(deletionPath, ask, 303);
    assert.match(await request("/dashboard/preferences"), /Withdraw request/);
    await request(deletionPath, ask, 409);
    await request(deletionPath, { action: "withdraw" }, 303);
    const publish = "/dashboard/announcements";
    const post = { audience: "all", message: "Staff <update>" };
    await request(publish, post, 403);
    assert.ok(registered.lastLoginAt instanceof Date);
    assert.deepEqual(registered.permissions, []);
    const { insertedId } = await users.insertOne({
      email: target, name: "Test <user>", sessionVersion: 0, passwordHash: "hidden-test-value",
    });
    const events = mongoose.connection.collection("authevents");
    await request("/login", { email: unknown, password });
    const attempt = await events.findOne({ submittedEmail: unknown });
    assert.equal(attempt.type, "failed");
    assert.equal(attempt.account, undefined);
    assert.ok(!JSON.stringify(attempt).includes(password));
    assert.ok(!(await request("/dashboard/my-log")).includes(unknown));
    await events.insertMany([
      { account: insertedId, type: "login", role: "freelancer", at: new Date(), detail: "Separate account fixture" },
      { account: insertedId, type: "login", role: "moderator", at: new Date(), detail: "Privileged fixture" },
    ]);
    assert.doesNotMatch(await request("/dashboard/my-log?account=" + insertedId), /fixture/);
    await users.updateOne({ email }, { $set: { role: "moderator", permissions: ["authLogs"] } });
    const thread = "/dashboard/chat/thread/" + insertedId;
    const chat = mongoose.connection.collection("staffmessages");
    const self = String(registered._id);
    const peer = String(insertedId);
    const profilePath = "/dashboard/staff-profile?peer=" + peer;
    const messagesPath = "/dashboard/messages?peer=" + peer;
    try {
      const staffHome = await request("/dashboard");
      assert.match(staffHome, /class="vg-msg-link" href="\/dashboard\/messages" aria-label="Staff messages/);
      assert.doesNotMatch(staffHome, /id="staff-chat"|chat-launch/);
      await request(profilePath, null, 404);
      await request(messagesPath, null, 404);
      await request("/dashboard/staff-profile?peer=" + self, null, 404);
      assert.match(await request("/dashboard/messages"), /class="chat-page"/);
      await request(thread, { text: "Not staff" }, 403);
      await users.updateOne({ _id: insertedId }, { $set: { role: "moderator" } });
      const contacts = async () => JSON.parse(await request("/dashboard/chat/contacts"));
      const directory = await contacts();
      assert.ok(directory.some(p => p.id === peer && p.role === "moderator"));
      const staffCard = await request(profilePath);
      assert.ok(staffCard.includes('href="' + messagesPath + '">Message</a>'));
      assert.ok(!staffCard.includes(target));
      const staffPhoto = "data:image/jpeg;base64,/9j/2Q==";
      await users.updateOne({ _id: insertedId }, { $set: { profilePhoto: staffPhoto } });
      const photoContacts = JSON.parse(await request("/dashboard/chat/contacts?photos=1"));
      assert.equal(photoContacts.find(p => p.id === peer).profilePhoto, staffPhoto);
      assert.equal((await contacts()).find(p => p.id === peer).profilePhoto, undefined);
      await users.updateOne({ _id: insertedId }, { $unset: { profilePhoto: 1 } });
      assert.match(staffCard, /Test &lt;user&gt;/);
      assert.match(staffCard, /Account details[\s\S]*Contact information[\s\S]*Not shared/);
      assert.doesNotMatch(staffCard, /id="profile-editor"/);
      assert.doesNotMatch(await request("/dashboard/account"), /name="staffEmail"/);
      assert.match(await request("/dashboard/preferences"), /Share with System Admin and moderators/);
      assert.equal(await request("/dashboard/staff-privacy", { staffEmail: "on" }), "/dashboard/preferences#privacy");
      const savedPrivacy = await request("/dashboard/preferences");
      assert.match(savedPrivacy, /name="staffEmail" checked/);
      assert.doesNotMatch(savedPrivacy, /name="staffPhone" checked/);
      await request("/dashboard/staff-privacy", {}, 303);
      assert.doesNotMatch(await request("/dashboard/preferences"), /name="staffEmail" checked/);
      await users.updateOne({ _id: insertedId }, { $set: {
        firstName: "Staff", lastName: "Member", contactPhone: "09123456789",
        createdAt: new Date(), "privacy.staff": { email: true, phone: true },
      } });
      const shared = await request(profilePath);
      assert.match(shared, /Staff Member[\s\S]*Member since[\s\S]*09123456789/);
      assert.ok(shared.includes(target));
      await users.updateOne({ _id: insertedId }, { $unset: {
        firstName: 1, lastName: 1, contactPhone: 1, createdAt: 1, privacy: 1,
      } });
      assert.ok((await request(messagesPath)).includes('data-peer-id="' + peer + '"'));
      assert.ok(!directory.some(p => p.id === self));
      await request("/dashboard/chat/thread/" + self, { text: "Self" }, 400);
      await request(thread, { text: "Moderator message" }, 201);
      const [moderator, moderatorPeer] = [peer, self].sort();
      const modPair = { moderator, moderatorPeer };
      assert.equal((await chat.findOne(modPair)).sender, self);
      const reply = await chat.insertOne({ ...modPair, sender: peer, text: "Moderator reply", sentAt: new Date(), unread: true });
      await chat.insertOne({ moderator: "other", moderatorPeer: peer, sender: peer, text: "Private", sentAt: new Date(), unread: true });
      const modMessages = JSON.parse(await request(thread)).messages;
      assert.equal(modMessages.length, 2);
      assert.ok(modMessages.some(m => !m.mine && m.text === "Moderator reply"));
      assert.ok((await contacts()).find(p => p.id === peer).unread);
      await request(thread + "/seen", { id: String(reply.insertedId) }, 204);
      assert.equal((await contacts()).find(p => p.id === peer).unread, false);
      await users.updateOne({ _id: insertedId }, { $set: { role: "systemadmin" } });
      assert.match(await request(profilePath), /class="profile-role">System Admin<\/span>/);
      assert.ok((await contacts()).some(p => p.id === peer));
      await request(thread, { text: "   " }, 400);
      await request(thread, { text: "Hello <admin>", sender: peer }, 201);
      const pair = { systemadmin: peer, moderator: self };
      assert.equal((await chat.findOne(pair)).sender, self);
      await chat.insertOne({ ...pair, sender: peer, text: "Reply", sentAt: new Date(), unread: true });
      await chat.insertOne({ ...pair, moderator: "other", sender: peer, text: "Private", sentAt: new Date() });
      const messages = JSON.parse(await request(thread)).messages;
      assert.equal(messages.length, 2);
      assert.ok(messages.some(m => m.mine && m.text === "Hello <admin>"));
      assert.ok((await contacts()).find(p => p.id === peer).unread);
      await request(thread + "/seen", { id: messages.find(m => !m.mine).id }, 204);
      assert.equal((await contacts()).find(p => p.id === peer).unread, false);
      await users.updateOne({ _id: insertedId }, { $set: { suspended: true } });
      await request(profilePath, null, 404);
      await request(messagesPath, null, 404);
      await request(thread, null, 403);
      await users.updateOne({ _id: insertedId }, { $set: { role: "moderator" }, $unset: { suspended: 1 } });
      await users.updateOne({ email }, { $set: { role: "systemadmin" } });
      await request("/dashboard/chat/thread/" + self, { text: "Self" }, 400);
      await request(thread, { text: "Admin message" }, 201);
      assert.match(await request(profilePath), /class="profile-role">Moderator<\/span>/);
      await request(messagesPath, null, 200);
      assert.equal(JSON.parse(await request(thread)).messages.length, 1);
      await users.updateOne({ _id: insertedId }, { $set: { accessUntil: new Date(0) } });
      await request(thread, null, 403);
    } finally {
      await chat.deleteMany({ $or: [{ systemadmin: peer }, { systemadmin: self }, { moderatorPeer: { $in: [peer, self] } }] });
      await users.updateOne({ _id: insertedId }, { $set: { sessionVersion: 0 },
        $unset: { role: 1, suspended: 1, accessUntil: 1, accessHistory: 1, permissions: 1 } });
      await users.updateOne({ email }, { $set: { role: "moderator", permissions: ["authLogs"] } });
    }
    const adminLogs = await request("/dashboard/auth-logs");
    assert.doesNotMatch(await request("/dashboard/auth-logs?category=moderators"), /Privileged fixture|log-categories/);
    assert.match(adminLogs, /Separate account fixture/);
    assert.ok(!adminLogs.includes(unknown));
    assert.doesNotMatch(adminLogs, /Privileged fixture/);
    const start = Date.parse("2025-05-01T00:00:00+08:00");
    const times = [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 86399999, 86400000];
    const testRows = [registered._id, insertedId].flatMap((account, index) =>
      times.map(ms => ({ account, type: "login", role: index ? "freelancer" : "moderator",
        at: new Date(start + ms), detail: "Log.[test] " + (index ? "other" : "mine") + " " + ms })));
    const fixtures = await events.insertMany(testRows);
    try {
      const filters = "?q=log.%5Btest%5D&type=login&from=2025-05-01&to=2025-05-01";
      for (const [route, expected, forbidden] of [["my-log", "mine", "other"], ["auth-logs", "other", "mine"]]) {
        const url = "/dashboard/" + route + filters;
        const first = await request(url);
        assert.equal((first.match(/data-event="login"/g) || []).length, 10);
        assert.ok(first.includes(expected + " 86399999") && !first.includes(expected + " 86400000"));
        assert.ok(!first.includes("Log.[test] " + forbidden));
        assert.ok(first.includes(filters.replaceAll("&", "&amp;") + "&amp;page=2"));
        const second = await request(url + "&page=2");
        assert.equal((second.match(/data-event="login"/g) || []).length, 1);
        assert.ok(second.includes(expected + " 0") && !second.includes(expected + " -1"));
        assert.match(await request("/dashboard/" + route + "?from=2025-05-02&to=2025-05-01"), /Choose valid dates/);
      }
      const accountSearch = await request("/dashboard/auth-logs?q=" + encodeURIComponent(target.toUpperCase()));
      assert.match(accountSearch, /Separate account fixture/);
      assert.doesNotMatch(accountSearch, /Privileged fixture/);
    } finally {
      await events.deleteMany({ _id: { $in: Object.values(fixtures.insertedIds) } });
    }
    await request("/dashboard/cases", null, 403);
    await request("/dashboard/alerts", null, 403);
    await users.updateOne({ email }, { $set: { permissions: ["documents"] } });
    const documents = await request("/dashboard/cases");
    await request(publish, post, 403);
    await request(deletionPath, ask, 403);
    assert.match(documents, /Pending credential documents/);
    assert.doesNotMatch(documents, /Verification summary|moderator-tab-credential-review/);
    await request("/dashboard/credential-review", null, 403);
    assert.doesNotMatch(documents, /WD-1248|VG-205|Save sample review/);
    const credentialRows = mongoose.connection.collection("credentials");
    const pdf = Buffer.from("%PDF-1.4\n%%EOF");
    const batchDocs = await credentialRows.insertMany(Array.from({ length: 22 }, (_, i) => ({
      owner: String(insertedId), title: "Credential fixture " + i, format: "PDF", file: pdf,
      createdAt: new Date(1000 + i), updatedAt: new Date(1000 + i),
      status: i < 11 ? "Pending" : "Verified", reviewer: i < 11 ? undefined : String(registered._id)
    })));
    try {
      // Assisted verification: the Result button and its checks.
      const fixtures = require("./credential-fixtures");
      const vcKey = fixtures.issuerKey();
      const holder = (await users.findOne({ _id: insertedId })).name;
      const signed = fixtures.asJwt(fixtures.credential(vcKey, { holder }), vcKey);
      const forged = signed.slice(0, -4) + (signed.endsWith("AAAA") ? "BBBB" : "AAAA");
      const vcDocs = await credentialRows.insertMany([signed, forged].map((file, i) => ({ owner: String(insertedId), title: "VC fixture " + i,
        format: "VC", file: Buffer.from(file), status: "Pending", createdAt: new Date(500 + i), updatedAt: new Date(500 + i) })));
      const { insertedId: copy } = await credentialRows.insertOne({ owner: String(registered._id), title: "Same PDF", format: "PDF", file: pdf,
        status: "Verified", createdAt: new Date(400), updatedAt: new Date(400) });
      try {
        const checkJson = async id => (await fetch(base + "/dashboard/documents/" + id + "/check", { headers: { cookie } })).json();
        const queue = await request("/dashboard/cases");
        assert.match(queue, /class="credential-result-open" data-credential-result="[a-f0-9]{24}">Result<\/button>[\s\S]*<dialog class="credential-result cr-card" id="credential-result"[^>]*data-from="cases"[\s\S]*credential-result\.js/);
        assert.doesNotMatch(queue, /download>Download|View file ↗/);
        // The Result card: file viewer and the decision buttons.
        const card = id => request("/dashboard/documents/" + id + "/result?from=cases");
        const resultHtml = await card(vcDocs.insertedIds[0]);
        assert.match(resultHtml, /data-result-id="[a-f0-9]{24}"[\s\S]*<pre class="cr-source">[\s\S]*VC-JWT payload[\s\S]*data-result-body/);
        assert.match(resultHtml, /name="from" value="cases"[\s\S]*<select name="badge" required>[\s\S]*<option>Course Completion<\/option>[\s\S]*value="Rejected" formnovalidate>✗ Reject[\s\S]*value="Verified">✓ Verify credential/);
        assert.doesNotMatch(resultHtml, /Case overview/);
        const good = await checkJson(vcDocs.insertedIds[0]);
        assert.equal(good.vc.verdict, "valid");
        assert.equal(good.vc.fields.holder, holder);
        assert.equal(good.vc.fields.title, "Bachelor of Science in Computer Science");
        assert.equal(good.vc.fields.issuer, "Example State University");
        assert.equal(good.nameMatch, true);
        assert.equal(good.compare.find(row => row.label === "Holder name").ok, true);
        assert.deepEqual(good.compare.map(row => row.label), ["Holder name", "Credential title"]);
        assert.deepEqual(good.info.map(row => row.label), ["Document type", "Name", "Credential / course", "Issued by", "Date issued"]);
        assert.equal(good.info.find(row => row.label === "Issued by").value, "Example State University");
        // Text read from a PDF, compared with the submitter.
        const zlib = require("node:zlib");
        const content = zlib.deflateSync(`BT /F1 24 Tf 72 700 Td (Certificate of Completion) Tj 0 -40 Td (This certifies that) Tj 0 -30 Td [(${holder.split(" ")[0]}) -250 (${holder.split(" ").slice(1).join(" ")})] TJ 0 -30 Td (completed Web Development on June 12, 2024) Tj 0 -30 Td (Philippine Tech Institute) Tj ET`);
        const textPdf = Buffer.concat([Buffer.from("%PDF-1.4\n1 0 obj << /Type /Page /Resources << /Font << /F1 2 0 R >> >> /Contents 3 0 R >> endobj\n2 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n3 0 obj << /Length " + content.length + " /Filter /FlateDecode >>\nstream\n"), content, Buffer.from("\nendstream\nendobj\n%%EOF")]);
        const { insertedId: textDoc } = await credentialRows.insertOne({ owner: String(insertedId), title: "Web Development Certificate", format: "PDF", file: textPdf,
          status: "Pending", createdAt: new Date(300), updatedAt: new Date(300) });
        vcDocs.insertedIds[2] = textDoc;
        const read = await checkJson(textDoc);
        assert.match(read.fileData.text, /Certificate of Completion/);
        assert.deepEqual(read.fileData.dates, ["June 12, 2024"]);
        assert.equal(read.fileData.issuer, "Philippine Tech Institute");
        const scanned = Object.fromEntries(read.info.map(row => [row.label, row.value]));
        assert.equal(scanned["Document type"], "Certificate of Completion");
        assert.equal(scanned.Name, holder);
        assert.equal(scanned["Credential / course"], "Web Development");
        assert.equal(scanned["Date issued"], "June 12, 2024");
        assert.equal(scanned["Issued by"], "Philippine Tech Institute");
        assert.deepEqual(Object.keys(scanned), ["Document type", "Name", "Credential / course", "Issued by", "Date issued"]);
        assert.equal(read.compare.find(row => row.label === "Name on document").ok, true);
        assert.equal(read.compare.find(row => row.label === "Credential title").ok, true);
        assert.match(await card(textDoc), /<iframe class="cr-frame" src="\/dashboard\/documents\/[a-f0-9]{24}\?view=1#view=FitH"/);
        assert.ok(Array.isArray(read.skills) && read.scan === null);
        // An image certificate is read with OCR; the text, its fields and its skills come back, and the
        // result is cached on the record.
        const certificatePng = require("node:fs").readFileSync(require("node:path").join(__dirname, "test-fixtures", "ocr-certificate.png"));
        const { insertedId: imageDoc } = await credentialRows.insertOne({ owner: String(insertedId), title: "Full-Stack Web Development", format: "PNG", file: certificatePng,
          status: "Pending", createdAt: new Date(400), updatedAt: new Date(400) });
        vcDocs.insertedIds[3] = imageDoc;
        const seen = await checkJson(imageDoc);
        assert.ok(seen.scan.ocr && seen.scan.read && seen.scan.confidence > 60, JSON.stringify(seen.scan));
        assert.match(seen.fileData.text, /CERTIFICATE OF COMPLETION/);
        const ocrFields = Object.fromEntries(seen.info.map(row => [row.label, row.value]));
        assert.equal(ocrFields["Credential / course"], "Full-Stack Web Development with React and Node.js");
        assert.equal(ocrFields["Issued by"], "Code Academy Philippines");
        assert.ok(seen.info.every(row => row.source === "Read by OCR"));
        assert.equal(seen.compare.find(row => row.label === "Credential title").ok, true);
        for (const skill of ["React", "Node.js", "MongoDB", "REST API"]) assert.ok(seen.skills.some(s => s.skill === skill && s.source === "Named in the file"), skill);
        assert.match((await credentialRows.findOne({ _id: imageDoc })).scan.text, /Code Academy/);
        // Verifying saves the skills the certificate shows, which AI Match counts (ai-match.js).
        assert.equal(await request("/dashboard/document-review", { id: String(imageDoc), decision: "Verified", badge: "Course Completion", from: "cases" }), "/dashboard/cases#credential-review");
        const savedSkills = (await credentialRows.findOne({ _id: imageDoc })).skills;
        for (const skill of ["react", "node.js", "mongodb"]) assert.ok(savedSkills.includes(skill), skill + " in " + savedSkills);
        assert.ok((await require("./credentials").verifiedSkills([String(insertedId)])).get(String(insertedId)).includes("react"));
        // Deciding from the Result page returns to the queue; a second decision is refused there.
        assert.equal(await request("/dashboard/document-review", { id: String(textDoc), decision: "Rejected", from: "cases" }), "/dashboard/cases#credential-review");
        assert.equal((await credentialRows.findOne({ _id: textDoc })).status, "Rejected");
        assert.equal(await request("/dashboard/document-review", { id: String(textDoc), decision: "Verified", badge: "Diploma", from: "cases" }), "/dashboard/cases#credential-review");
        assert.match(await card(textDoc), /Rejected by you/);
        assert.equal((await checkJson(vcDocs.insertedIds[1])).vc.verdict, "invalid");
        const plain = await checkJson(batchDocs.insertedIds[0]);
        assert.ok(plain.vc === null && plain.cids === undefined && plain.ipfs === undefined);
        assert.ok(plain.duplicates >= 1);
        assert.ok(Array.isArray(plain.info) && plain.info.every(row => ["Document type", "Name", "Credential / course", "Issued by", "Date issued"].includes(row.label)));
      } finally {
        await credentialRows.deleteMany({ _id: { $in: [...Object.values(vcDocs.insertedIds), copy] } });
      }
      const preview = "/dashboard/documents/" + batchDocs.insertedIds[0] + "?view=1";
      const response = await fetch(base + preview, { headers: { cookie } });
      assert.equal(response.status, 200);
      assert.match(response.headers.get("content-type"), /^application\/pdf/);
      assert.match(response.headers.get("content-disposition"), /^inline/);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), pdf);
      const first = await request("/dashboard/cases");
      assert.ok(first.includes('data-credential-result="' + batchDocs.insertedIds[0] + '"'));
      assert.match(first, /pendingPage=2#credential-review/);
      assert.match(first, /historyPage=2#credential-review/);
      const second = await request("/dashboard/cases?pendingPage=2&historyPage=2&outcome=Verified");
      assert.match(second, /Credential fixture 10<\/strong>/);
      assert.doesNotMatch(second, /Credential fixture 0<\/strong>/);
      assert.match(second, /Reviewed by You/);
      assert.match(second, /pendingPage=2&amp;outcome=Verified#credential-review/);
      await users.updateOne({ email }, { $set: { permissions: ["queue"] } });
      await request(preview, null, 403);
      await request("/dashboard/documents/" + batchDocs.insertedIds[0] + "/check", null, 403);
      assert.doesNotMatch(await request("/dashboard/queue"), /View file|Credential fixture/);
      await request("/dashboard/documents/" + batchDocs.insertedIds[0] + "/result", null, 403);
      await users.updateOne({ email }, { $set: { permissions: ["credentials"] } });
      await request(preview, null, 200);
      await request("/dashboard/document-review", { id: String(batchDocs.insertedIds[0]), decision: "Verified" }, 403);
    } finally {
      await credentialRows.deleteMany({ _id: { $in: Object.values(batchDocs.insertedIds) } });
    }
    await users.updateOne({ email }, { $set: { permissions: ["alerts"] } });
    await users.updateOne({ _id: insertedId }, { $set: { role: "client" } });
    await events.insertMany(Array.from({ length: 3 }, () => ({
      account: insertedId, type: "failed", role: "client", at: new Date(),
    })));
    const alertOnly = await request("/dashboard/alerts");
    assert.ok(alertOnly.includes(target));
    assert.doesNotMatch(alertOnly, /moderator-panel-auth-logs|moderator-panel-activity|role="tablist"/);
    await request("/dashboard/auth-logs", null, 403);
    await users.updateOne({ _id: insertedId }, { $unset: { role: 1 } });
    assert.doesNotMatch(adminLogs, /id="activity"/);
    await users.updateOne({ email }, { $set: { permissions: keys } });
    await request(publish, { ...post, audience: "unknown" }, 400);
    await request(publish, post, 303);
    assert.match(await request(publish), /Staff &lt;update&gt;/);
    await request(publish, { audience: "client", message: "Only for clients" }, 303);
    assert.doesNotMatch(await request("/dashboard"), /Only for clients/);
    assert.match(await request(publish), /type="checkbox" name="audience" value="moderator">Moderators/);
    await request(publish, { message: "No audience" }, 400);
    await request(publish, { ...post, audience: ["all", "client"] }, 400);
    await request(publish, { audience: ["client", "moderator"], message: "Shared update" }, 303);
    assert.match(await request(publish), /Clients, Moderators<\/strong><p>Shared update/);
    assert.match(await request("/dashboard"), /Shared update/);
    await request(publish, { audience: "moderator", message: "Only for moderators" }, 303);
    assert.match(await request("/dashboard"), /Only for moderators/);
    const seenPath = "/dashboard/notifications/seen";
    const latestId = (await request("/dashboard")).match(/data-unread="([a-f0-9]{24})"/)[1];
    await request(seenPath, { id: latestId }, 204);
    assert.doesNotMatch(await request("/dashboard"), /data-unread=/);
    const notices = mongoose.connection.collection("notices");
    const batch = await notices.insertMany(Array.from({ length: 11 }, (_, i) => ({
      account: String(registered._id), at: new Date(Date.now() + i + 1000), message: "Inbox entry " + i,
    })));
    try {
      const first = await request("/dashboard/notifications");
      assert.ok(first.includes('data-unread="' + batch.insertedIds[10] + '"'));
      await request(seenPath, { id: String(batch.insertedIds[10]) }, 204);
      await request(seenPath, { id: latestId }, 204);
      assert.doesNotMatch(await request("/dashboard"), /data-unread=/);
      assert.match(first, /Inbox entry 10<\/p>/);
      assert.doesNotMatch(first, /Inbox entry 0<\/p>/);
      assert.match(first, /href="\?page=2">Older →/);
      const second = await request("/dashboard/notifications?page=2");
      assert.match(second, /Inbox entry 0<\/p>/);
      assert.match(second, /Only for moderators/);
      assert.doesNotMatch(second, /Only for clients/);
    } finally {
      await notices.deleteMany({ _id: { $in: Object.values(batch.insertedIds) } });
    }
    await request("/dashboard/insights", null, 403);
    const credentialTab = await request("/dashboard/credential-review");
    assert.match(credentialTab, /Verification summary/);
    assert.match(credentialTab, /id="moderator-tab-credential-review"[^>]*aria-selected="true"/);
    const ledger = await request("/dashboard/escrow?status=Locked");
    assert.match(ledger, /Escrow monitor/);
    assert.doesNotMatch(ledger, /Retail wireframes|Interactive booking flow/);
    const submitted = mongoose.connection.collection("jobs");
    const example = await submitted.insertOne({ owner: String(insertedId), title: "Live <job>", state: "Open" });
    try {
      const jobId = String(example.insertedId);
      await users.updateOne({ email: target }, { $set: { role: "freelancer", gigFeedback: { [jobId]: "yes", booking: "yes" },
        matchFeedback: { [jobId + "-" + "a".repeat(24)]: "no" } } });
      const feedback = await request("/dashboard/matches");
      // Job · saved · freelancers good/poor · clients good/poor · rated good.
      assert.match(feedback, /Live &lt;job&gt;<\/td><td>0<\/td><td>1<\/td><td>0<\/td><td>0<\/td><td>1<\/td><td>50%<\/td>/);
      assert.ok(!feedback.includes(target) && !feedback.includes("Booking dashboard"));
      // AI performance is a tab of the Performance page for moderators, without the System Admin's reset.
      assert.match(feedback, /href="\/dashboard\/matches\?view=ai"/);
      const aiTab = await request("/dashboard/matches?view=ai");
      assert.match(aiTab, /Trained models/);
      assert.match(aiTab, /aria-current="page">(?:<svg[^]*?<\/svg>)?AI performance</);
      assert.doesNotMatch(aiTab, /ai-reset|AI match ratings by project/);
      assert.match(aiTab, /<h2>Match ratings<\/h2>/);
      assert.match(aiTab, /<td>Clients<\/td><td>0<\/td><td>1<\/td>/);
    } finally {
      await submitted.deleteOne({ _id: example.insertedId });
      await users.updateOne({ email: target }, { $unset: { gigFeedback: 1, matchFeedback: 1 } });
    }
    const grouped = await request("/dashboard");
    assert.match(grouped, /aria-label="Breadcrumb"><span>Moderator<\/span><span aria-current="page">Dashboard/);
    await request("/dashboard/accounts", null, 403);
    await request("/dashboard/accounts", { action: "suspend" }, 403);
    await request("/dashboard/accounts/removals", { decision: "approve" }, 403);
    for (const label of ["Priority queue", "Escrow monitoring", "Dispute resolution", "My performance", "Recommendation feedback", "Verification status"])
      assert.ok(grouped.includes(label));
    assert.doesNotMatch(grouped, /System health|Moderator performance/);
    assert.match(grouped, /id="category-cases">Moderation/);
    for (const label of ["Account management", "Analytics", "Reviews", "Security logs"])
      assert.ok(grouped.includes(label));
    assert.doesNotMatch(grouped, /href="\/dashboard\/(metrics|verification|guidance|activity|access)"/);
    const management = await request("/dashboard/users");
    assert.match(management, /aria-label="Breadcrumb"[\s\S]*href="\/dashboard">Dashboard<\/a><span aria-current="page">Account management/);
    assert.match(management, /<h1>Account management<\/h1><p>[^<]+<\/p>/);
    assert.match(management, /User monitoring[\s\S]*Assign a Moderator/);
    assert.match(management, /id="moderator-tab-users"[^>]*aria-selected="true"/);
    assert.match(management, /id="moderator-tab-assign"[^>]*aria-selected="false"/);
    assert.match(await request("/dashboard/access"), /id="moderator-tab-assign"[^>]*aria-selected="true"/);
    assert.match(grouped, /id="analytics"[\s\S]*Print or save as PDF[\s\S]*Published jobs<strong>/);
    assert.doesNotMatch(grouped, /Published jobs by status|href="#jobs"/);
    assert.equal(await request("/dashboard/metrics"), "/dashboard#analytics");
    assert.match(await request("/dashboard/queue"), /id="moderator-tab-credential-review"[^>]*aria-selected="true"[\s\S]*Review queue[\s\S]*Review guidance/);
    const logsPage = await request("/dashboard/auth-logs");
    assert.match(logsPage, /role="tablist" aria-label="Security logs"/);
    assert.match(logsPage, /id="moderator-tab-auth-logs"[^>]*aria-selected="true"/);
    for (const key of ["activity", "alerts"]) {
      assert.ok(logsPage.includes('aria-controls="moderator-panel-' + key + '"'));
      assert.match(await request("/dashboard/" + key), new RegExp('id="moderator-tab-' + key + '"[^>]*aria-selected="true"'));
    }
    assert.match(logsPage, /Sign-in alerts/);
    const cases = await request("/dashboard/cases");
    assert.match(cases, /id="moderator-tab-cases"[^>]*aria-selected="true"/);
    assert.match(cases, /Case overview[\s\S]*Credential verification/);
    assert.match(cases, /aria-label="Case queues"[\s\S]*href="\/dashboard\/project-reports"/);
    const [reportsPanel, verificationPanel] = cases.split('id="moderator-panel-credential-review"');
    assert.doesNotMatch(reportsPanel, /Review queue|Pending credential documents|Review guidance/);
    assert.doesNotMatch(verificationPanel, /Review project reports|Reported accounts|Escrow disputes and resolution history/);
    assert.match(cases, /id="moderator-panel-credential-review"[^>]*hidden>[\s\S]*Pending credential documents/);
    assert.doesNotMatch(cases, /href="\/dashboard\/credential-review"/);
    assert.match(cases, /Review project reports/);
    assert.doesNotMatch(cases, /VG-205|Sample cases/);
    await users.updateOne({ email }, { $set: { permissions: ["resolutionHistory"] } });
    const historyOnly = await request("/dashboard/cases");
    assert.match(historyOnly, /Escrow disputes and resolution history/);
    assert.doesNotMatch(historyOnly, /Save sample review|Milestone evidence/);
    assert.match(logsPage, /Separate account fixture[\s\S]*id="activity"/);
    assert.doesNotMatch(logsPage, /Privileged fixture/);
    assert.doesNotMatch(await request("/dashboard/my-log"), /fixture/);
    // Switch the test fixture's role directly to exercise live authorization.
    await users.updateOne({ email }, { $set: { role: "moderator", permissions: [], proposal: "VeriGig" } });
    assert.match(await request("/dashboard"), /No features enabled/);
    await request("/dashboard/gigs", null, 403);
    await request("/dashboard/gigs", { action: "save", gig: "booking" }, 403);
    await request("/dashboard/auth-logs", null, 403);
    await request(path, grant, 403);
    await request("/dashboard/settings", { workspace: "Test" }, 403);
    for (let mask = 0; mask < 8; mask++) {
      const permissions = ["metrics", "queue", "guidance"].filter((_, i) => mask & (1 << i));
      await users.updateOne({ email }, { $set: { permissions } });
      const page = await request("/dashboard");
      assert.doesNotMatch(page, /Access directory/);
      const queue = permissions.includes("queue") ? await request("/dashboard/queue") : "";
      const guidance = permissions.includes("guidance") ? await request("/dashboard/guidance") : "";
      for (const key of ["metrics", "queue", "guidance"])
        await request("/dashboard/" + key, null, permissions.includes(key) ? (key === "metrics" ? 302 : 200) : 403);
      {
        assert.doesNotMatch(page, /href="\/dashboard\/metrics"/);
        assert.equal(page.includes('id="analytics"'), permissions.includes("metrics"));
        assert.equal(queue.includes("Review queue"), permissions.includes("queue"));
        assert.equal(guidance.includes("Review guidance"), permissions.includes("guidance"));
      }
    }
    await request(path, grant, 403);
    await request("/dashboard/settings", { workspace: "Test" }, 403);
    for (let mask = 0; mask < 8; mask++) {
      const permissions = ["reports", "verification", "activity"].filter((_, i) => mask & (1 << i));
      await users.updateOne({ email }, { $set: { role: "moderator", permissions } });
      const page = await request("/dashboard");
      assert.doesNotMatch(page, /Access directory|Review queue|Review guidance/);
      assert.doesNotMatch(page, /User monitoring/);
      assert.ok(!page.includes(target));
      assert.equal(page.includes("Access activity"), permissions.includes("activity"));
      const verification = permissions.includes("verification") ? await request("/dashboard/verification") : "";
      for (const key of ["verification", "reports", "activity"])
        await request("/dashboard/" + key, null, permissions.includes(key) ? (key === "reports" ? 302 : 200) : 403);
      {
        assert.doesNotMatch(page, /href="\/dashboard\/reports"/);
        assert.equal(page.includes('id="analytics"'), permissions.includes("reports"));
        assert.equal(verification.includes("Verification records"), permissions.includes("verification"));
        assert.doesNotMatch(page, /Sample data/);
      }
    }
    await request(path, grant, 403);
    await request("/dashboard/settings", { workspace: "Test" }, 403);
    await users.updateOne({ email }, { $set: { permissions: ["monitor"] } });
    await request("/dashboard/admins", null, 403);
    const monitored = await request("/dashboard?days=30");
    const todayOverview = await request("/dashboard?days=1");
    assert.equal(todayOverview.match(/class="column"/g).length, 1);
    const customOverview = await request("/dashboard?from=2024-02-28&to=2024-03-01&interval=daily");
    assert.equal(customOverview.match(/class="column"/g).length, 3);
    assert.match(customOverview, /Feb 29/);
    assert.doesNotMatch(monitored, /Escrow monitoring|Pending credentials|Reported accounts|My performance/);
    assert.match(await request("/dashboard?days=90"), /Weekly registrations/);
    assert.match(await request("/dashboard?from=2025-01-01&to=2025-03-31&interval=monthly"), /Monthly registrations/);
    assert.match(await request("/dashboard?from=2025-02-30&to=2025-03-01"), /Use a valid date range/);
    assert.match(await request("/dashboard/users?role=client"), /value="client" selected/);
    assert.match(monitored, /Daily registrations/);
    assert.match(monitored, /Clients<strong>[\d,]+<\/strong>/);
    assert.match(monitored, /Freelancers<strong>[\d,]+<\/strong>/);
    assert.equal(monitored.match(/class="column"/g).length, 30);
    assert.doesNotMatch(monitored, /Moderator permissions|hidden-test-value/);
    await request("/dashboard/settings", null, 403);
    const monitor = await request("/dashboard/users?q=" + encodeURIComponent(target));
    assert.match(monitor, /User monitoring/);
    assert.match(monitor, /Test &lt;user&gt;/);
    assert.ok(monitor.includes(target));
    const citySearch = "/dashboard/users?q=" + encodeURIComponent(target);
    const saveCity = city => request("/dashboard/profile", {
      username: registered.username || "", contactPhone: registered.contactPhone || "", city
    }, 303);
    assert.match(await request("/dashboard/account"), /name="city"/);
    await saveCity("  Baguio   City ");
    assert.ok((await request(citySearch)).includes(target)); // Missing user city
    await users.updateOne({ _id: insertedId }, { $set: { city: "baguio city" } });
    assert.match(await request(citySearch), /Test &lt;user&gt;/);
    const monitoredCount = async () => Number((await request("/dashboard")).match(/Total users<strong>([\d,]+)/)[1].replaceAll(",", ""));
    const beforeMove = await monitoredCount();
    await users.updateOne({ _id: insertedId }, { $set: { city: "Dagupan" } });
    assert.match(await request(citySearch), /No users found/);
    assert.equal(await monitoredCount(), beforeMove - 1);
    await users.updateOne({ email }, { $set: { permissions: ["monitor", "suspendUsers"] } });
    await request("/dashboard/users", { id: String(insertedId), version: "0", action: "suspend",
      reason: "Pending account review", currentPassword: password }, 409);
    await saveCity("");
    assert.match(await request(citySearch), /Dagupan/);
    await users.updateOne({ _id: insertedId }, { $unset: { city: 1 } });
    await users.updateOne({ email }, { $set: { permissions: ["monitor"] } });
    assert.doesNotMatch(monitor, /hidden-test-value|Access activity|Review queue|Sample data/);
    assert.match(await request("/dashboard/users?q=" + encodeURIComponent(email)), /No users found/);
    for (const invalid of ["'", "=", ".*", "test;", "test--", "test=", "test$", "a".repeat(101)]) {
      await request("/dashboard/users?q=" + encodeURIComponent(invalid), null, 400);
    }
    await request("/dashboard/users?q=O%27Connor", null, 200);
    await request("/dashboard/users?q=foo&q=bar", null, 400);
    await users.updateOne({ email }, { $set: { role: "systemadmin" }, $unset: { proposal: 1 } });
    const overview = await request("/dashboard");
    assert.match(overview, /aria-label="Breadcrumb"><span>System Admin<\/span><span aria-current="page">Dashboard/);
    await request(publish, post, 303);
    assert.match(overview, /Staff &lt;update&gt;/);
    assert.doesNotMatch(overview, /Only for moderators/);
    await request(seenPath, { id: latestId }, 404);
    assert.doesNotMatch(await request("/dashboard/notifications"), /Only for moderators|Only for clients/);
    assert.doesNotMatch(overview, /Shared update/);
    const removals = mongoose.connection.collection("removals");
    const { insertedId: memberId } = await users.insertOne({ role: "client", email: "closure-" + randomUUID() + "@example.com", sessionVersion: 0 });
    const account = String(memberId);
    const entry = { account, requestedBy: account, version: 0, reason: "Voluntary account closure", at: new Date() };
    const decide = (id, decision, status) => request("/dashboard/accounts/removals", { id: String(id), currentPassword: password, decision }, status);
    try {
      assert.match(overview, /href="\/dashboard\/accounts"/);
      assert.match(overview, /href="\/dashboard\/accounts#deletions"/);
      const accountsPath = "/dashboard/accounts";
      const change = { currentPassword: password, id: account, action: "suspend", reason: "Pending account review", version: "0" };
      await request(accountsPath, { ...change, id: String(registered._id) }, 403);
      await request(accountsPath, change, 204);
      const directory = await request(accountsPath + "?status=suspended&role=client&q=" + account);
      assert.match(directory, /1 matching accounts/);
      assert.match(directory, /value="reactivate"/);
      await request(accountsPath, { ...change, action: "reactivate", reason: "Review completed", version: "1" }, 204);
      entry.version = 2;
      const rejected = await removals.insertOne({ ...entry });
      const queuePage = await request(accountsPath);
      assert.match(queuePage, /id="moderator-tab-deletions"/);
      assert.match(queuePage, /Requested by account owner/);
      assert.doesNotMatch(await request("/dashboard/settings?tab=access"), /Requested by account owner/);
      await decide(rejected.insertedId, "reject", 303);
      assert.equal((await users.findOne({ _id: memberId })).role, "client");
      const pending = await removals.insertOne({ ...entry });
      await submitted.insertOne({ owner: account, state: "Disputed" });
      await request(accountsPath, { ...change, action: "delete", version: "2", reason: "Test account cleanup",
        confirmEmail: (await users.findOne({ _id: memberId })).email }, 422);
      await decide(pending.insertedId, "approve", 409);
      await submitted.deleteMany({ owner: account });
      await decide(pending.insertedId, "approve", 303);
      assert.equal((await users.findOne({ _id: memberId })).role, "deleted");
      // System logs list each account action; Account management shows them under Account activity.
      const logged = await request("/dashboard/system-logs?category=accounts&q=" + account);
      for (const label of ["Account suspended", "Account reactivated", "Deletion request rejected", "Account deleted"])
        assert.ok(logged.includes(label), label);
      assert.match(logged, /Pending account review/);
      assert.doesNotMatch(await request("/dashboard/system-logs?category=settings&q=" + account), /Account suspended/);
      assert.match(await request("/dashboard/system-logs?action=suspend&q=" + account), /Account suspended/);
      const activityTab = await request(accountsPath);
      assert.match(activityTab, /id="moderator-tab-account-activity"[\s\S]*id="account-activity"/);
      const csv = await fetch(base + "/dashboard/system-logs/export?category=accounts&q=" + account, { headers: { cookie } });
      assert.equal(csv.status, 200);
      const csvText = await csv.text();
      assert.match(csvText, /^Date,Category,Event/);
      assert.ok(csvText.includes(account) && csvText.includes("Account deleted"));
      assert.match(await request("/dashboard/system-logs"), /<h2>System logs<\/h2>/);
    } finally {
      await submitted.deleteMany({ owner: account });
      await removals.deleteMany({ account });
      await users.deleteOne({ _id: memberId });
    }
    assert.doesNotMatch(overview, /href="\/dashboard\/insights|Published jobs by status/);
    assert.match(overview, /id="category-access">Administration/);
    assert.equal(await request("/dashboard/insights?days=30"), "/dashboard?days=30#analytics");
    assert.match(overview, /id="analytics"><h2>Platform analytics<\/h2>/);
    for (const label of ["All accounts", "New accounts", "Signed in", "Suspended"])
      assert.ok(overview.includes("<dt>" + label + "</dt>"));
    for (const page of moderatorReports) await request("/dashboard/" + page, null, 403);
    assert.match(overview, /Daily registrations/);
    for (const chart of ["trend-line", "role-ring", "split-track", "decision-totals"])
      assert.ok(overview.includes('class="' + chart + '"'));
    for (const label of ["Active users", "Accounts by role", "System Admins", "Pending deletions", "Authentication trends", "Moderator performance", "System health", "Priority queue"])
      assert.ok(overview.includes(label));
    assert.doesNotMatch(overview, /Escrow monitoring|My performance|Verification status/);
    assert.equal(overview.match(/class="column"/g).length, 7);
    assert.match(overview, /Moderator permissions/);
    const coverage = overview.split('class="panel permission-summary"')[1].split("</article>")[0];
    assert.doesNotMatch(coverage, /<details|<summary/);
    assert.equal(coverage.match(/class="permission-row"/g).length, groups.length);
    for (const group of groups) assert.ok(coverage.includes("<span>" + group.title + "</span>"));
    assert.doesNotMatch(overview, /Moderators with each feature enabled/);
    assert.doesNotMatch(overview, /Moderator monitoring/);
    assert.equal(await request("/dashboard/admins?q=Test"), "/dashboard/access?q=Test");
    const findAdmin = q => request("/dashboard/access?q=" + encodeURIComponent(q));
    assert.match(await findAdmin(target), /No matching Moderators/);
    assert.doesNotMatch(overview, /Without features|Access directory|Sample data/);
    await request("/dashboard/users", null, 403);
    await request("/dashboard/settings", null, 200);
    const defaultLogs = await request("/dashboard/auth-logs");
    // Report a problem is its own card; its form opens in a popup.
    assert.match(await request("/dashboard/preferences"), /Terms and Conditions[\s\S]*FAQs[\s\S]*<\/section>\s*<section class="panel pref-form pref-report">[\s\S]*data-dialog="issue-report"[\s\S]*<dialog[^>]*id="issue-report"[\s\S]*Submit report/);
    await request("/dashboard/issue-reports", { reason: "  " }, 400);
    await request("/dashboard/issue-reports", { reason: "x".repeat(501) }, 400);
    await request("/dashboard/issue-reports", { reason: "Problem with settings", topic: "Not a topic" }, 400);
    await request("/dashboard/issue-reports", { reason: "Problem with settings", topic: "Other", page: "x".repeat(81) }, 400);
    assert.equal(await request("/dashboard/issue-reports", { reason: "Problem with <settings>", topic: "Something isn't working", page: "Settings" }), "/dashboard/preferences");
    assert.match(await request("/dashboard/preferences"), /Report sent to moderators/);
    assert.doesNotMatch(defaultLogs, /All accounts|category=all/);
    assert.match(defaultLogs, /name="category" value="moderators"/);
    const modsLog = await request("/dashboard/auth-logs?category=moderators&q=fixture&type=login");
    assert.match(modsLog, /Privileged fixture/);
    assert.doesNotMatch(modsLog, /Separate account fixture/);
    assert.match(modsLog, /name="category" value="moderators"/);
    assert.ok(modsLog.includes("category=users&amp;q=fixture&amp;type=login&amp;page=1"));
    const usersLog = await request("/dashboard/auth-logs?category=users&q=fixture&type=login");
    assert.match(usersLog, /Separate account fixture/);
    assert.doesNotMatch(usersLog, /Privileged fixture/);
    assert.ok(usersLog.includes('href="/dashboard/auth-logs?category=users">Clear'));
    assert.ok(!(await request("/dashboard/auth-logs?category=all&type=failed")).includes(unknown));
    assert.match(await request("/dashboard/my-log"), /data-event="signup"/);
    const panel = await request("/dashboard/access");
    for (const key of ["directory", "assign", "activity"]) {
      assert.ok(panel.includes('aria-controls="moderator-panel-' + key + '"'));
      assert.ok(panel.includes('aria-labelledby="moderator-tab-' + key + '"'));
    }
    assert.match(panel, /Access directory/);
    assert.match(panel, /Search by name, email or account ID/);
    assert.match(panel, /Assign a Moderator/);
    assert.doesNotMatch(panel, /href="\/dashboard\/admins"/);
    assert.doesNotMatch(panel, /Assign Auditor|User monitoring/);
    assert.match(panel, /value="monitor"/);
    assert.match(panel, /value="assignAdmins"/);
    assert.match(panel, /value="deleteUsers"/);
    assert.match(panel, /value="suspendUsers"/);
    assert.match(panel, /System settings/);
    await request("/dashboard/settings", { workspace: " " }, 400);
    for (const workspace of ["Test <brand>", "Test;", "Test--", "Test$"]) {
      await request("/dashboard/settings", { workspace }, 400);
    }
    await request(path, { ...grant, email: "bad;name@example.com" }, 400);
    const settings = mongoose.connection.collection("settings");
    const original = await settings.findOne({ _id: "dashboard" });
    try {
      await request("/dashboard/settings", { workspace: "Test & Co." }, 303);
      assert.match(await request("/dashboard"), /Test &amp; Co./);
      const policy = "/dashboard/settings/grants";
      assert.match(await request("/dashboard/settings?tab=access"), /Save access grants/);
      await request(policy, { permissions: "unknown", currentPassword: password }, 400);
      await request(policy, { permissions: ["metrics", "assignAdmins"], currentPassword: password }, 303);
      const limited = await request(path);
      assert.match(limited, /value="metrics"/);
      assert.doesNotMatch(limited, /value="guidance"/);
      await request(path, grant, 403);
      await users.updateOne({ email }, { $set: { role: "moderator", permissions: ["metrics", "guidance", "assignAdmins"] } });
      const delegated = await request(path);
      assert.match(delegated, /value="metrics"/);
      assert.doesNotMatch(delegated, /value="guidance"|value="assignAdmins"/);
      await request(policy, { currentPassword: password }, 403);
      await request(path, grant, 403);
      await request("/dashboard/guidance", null, 200);
      await users.updateOne({ email }, { $set: { role: "systemadmin" } });
      await request(policy, { currentPassword: password }, 303);
      assert.match(await request(path), /New assignments are paused/);
      await request(path, { ...grant, permissions: [] }, 403);
    } finally {
      if (original) await settings.replaceOne({ _id: "dashboard" }, original);
      else await settings.deleteOne({ _id: "dashboard", workspace: "Test & Co." });
    }
    assert.doesNotMatch(panel, /Review queue/);
    assert.doesNotMatch(panel, /name="proposal"/);
    await request(path, { ...grant, permissions: "manageAdmins" }, 400);
    await request(path, { ...grant, proposal: "Removed" }, 400);
    await request(path, { ...grant, csrf: "bad" }, 403);
    await request(path, { ...grant, role: "systemadmin" }, 400);
    await request(path, { ...grant, role: "auditor" }, 400);
    assert.match(panel, /Monitoring Moderator/);
    assert.equal((panel.match(/class="group-toggle"/g) || []).length, groups.length);
    for (const group of groups) assert.ok(panel.includes(group.title));
    await request(path, { ...grant, reason: "  " }, 400);
    await request(path, { ...grant, reason: "Assignment completed" }, 400);
    await request(path, { ...grant, reason: "Free text" }, 400);
    assert.match(panel, /<select name="reason" required disabled/);
    await request(path, { ...grant, until: "2020-01-01T00:00" }, 400);
    await request(path, { ...grant, until: "2099-02-31T14:30" }, 400);
    const { currentPassword, ...missingPassword } = grant;
    await request(path, missingPassword, 401);
    assert.equal((await users.findOne({ email: target })).sessionVersion, 0);
    await request(path, { ...grant, until: future }, 303);
    const admin = await users.findOne({ email: target });
    assert.equal(admin.role, "moderator");
    assert.deepEqual(admin.permissions, grant.permissions);
    assert.equal(admin.sessionVersion, 1);
    assert.equal(manilaInput(admin.accessUntil), future);
    assert.equal(admin.accessHistory.at(-1).reason, grant.reason);
    assert.deepEqual(admin.accessHistory.at(-1).before, []);
    for (const query of [target, String(insertedId), "Test"]) {
      const accounts = await findAdmin(query);
      assert.ok(accounts.includes('href="/dashboard/staff-profile?peer=' + insertedId + '">Test &lt;user&gt;</a>'));
      assert.ok(accounts.includes('aria-controls="permissions-' + insertedId + '"'));
      assert.match(accounts, /<dialog class="permission-view"[\s\S]*class="permission-cards"[\s\S]*View dashboard metrics/);
      assert.doesNotMatch(accounts, /<summary>Permissions \(|>View profile<\/a><\/div>/);
      assert.match(accounts, /Test &lt;user&gt;/);
      assert.ok(accounts.includes(target));
      assert.ok(accounts.includes("<code>" + insertedId + "</code>"));
      assert.ok(accounts.includes('id="edit-' + insertedId + '"'));
      assert.match(accounts, /Last sign-in/);
      assert.match(accounts, /Restore original role/);
      assert.match(accounts, /Assign a Moderator/);
      assert.match(accounts, /View dashboard metrics/);
      assert.doesNotMatch(accounts, /hidden-test-value|passwordHash|resetHash|sessionVersion/);
    }
    assert.ok((await request("/dashboard/access")).includes('id="admin-' + insertedId + '"'));
    const edit = { reason: "Change in responsibilities", until: "", currentPassword: password, action: "update", role: "moderator", id: String(insertedId), version: "1" };
    await request(path, { ...edit, currentPassword: "Wrong!123" }, 401);
    await request(path, { ...edit, permissions: "queue" }, 303);
    const updated = await users.findOne({ email: target });
    assert.equal(updated.accessUntil, undefined);
    assert.deepEqual(updated.accessHistory.at(-1).before, grant.permissions);
    assert.equal(manilaInput(updated.accessHistory.at(-1).previousUntil), future);
    const activity = await request("/dashboard/access");
    assert.match(activity, /Assign a Moderator[\s\S]*Select all access[\s\S]*>Clear<\/button>[\s\S]*<h2>Access activity/);
    assert.doesNotMatch(activity, /href="\/dashboard\/activity"/);
    assert.match(activity, /Change in responsibilities/);
    assert.ok(activity.split('<h2>Access activity</h2>')[1].includes(" · " + target + " · "));
    assert.match(activity, /Removed &middot; View dashboard metrics/);
    assert.equal(await request("/dashboard/activity?page=2"), "/dashboard/access?history=2#activity");
    assert.match(await request("/dashboard/access?history=2"), /Page 2/);
    await request(path, { ...edit, permissions: "metrics" }, 303);
    assert.deepEqual((await users.findOne({ email: target })).permissions, ["queue"]);
    await request(path, { ...edit, version: "2" }, 303);
    assert.deepEqual((await users.findOne({ email: target })).permissions, []);
    await request(path, { ...edit, action: "revoke", reason: "Assignment completed", version: "3", currentPassword: "" }, 401);
    assert.equal((await users.findOne({ email: target })).role, "moderator");
    await request(path, { ...edit, action: "revoke", reason: "Assignment completed", version: "3" }, 303);
    const revoked = await users.findOne({ email: target });
    assert.equal(revoked.role, "freelancer");
    assert.match(await findAdmin(target), /No matching Moderators/);
    assert.equal(revoked.sessionVersion, 4);
    assert.deepEqual(revoked.permissions, []);
    assert.equal(revoked.proposal, undefined);
    const combined = keys;
    await request(path, { ...grant, permissions: combined }, 303);
    const audit = await users.findOne({ email: target });
    assert.equal(audit.role, "moderator");
    assert.deepEqual(audit.permissions, combined);
    await users.updateOne({ email: target }, { $set: { role: "auditor" } });
    const fixture = { updateMany: (filter, update) => users.updateMany({ ...filter, email: target }, update) };
    const migrate = require("./migrate-auditors");
    assert.equal((await migrate(fixture)).modifiedCount, 1);
    assert.equal((await migrate(fixture)).modifiedCount, 0);
    const migrated = await users.findOne({ email: target });
    assert.equal(migrated.role, "moderator");
    assert.equal(migrated.sessionVersion, 6);
    assert.deepEqual(migrated.permissions.sort(), ["activity", "reports", "verification"]);
    assert.match(await request("/dashboard/access"), /Migrated Auditor to Moderator/);
    await request(path, { ...edit, version: "6", action: "revoke", reason: "Assignment completed" }, 303);
    assert.equal((await users.findOne({ email: target })).role, "freelancer");
    await users.updateOne({ email }, { $set: { role: "moderator", permissions: ["assignAdmins", "metrics"] } });
    await request("/dashboard/admins", null, 403);
    await users.updateOne({ email }, { $set: { accessUntil: new Date(future + "+08:00") } });
    await request(path, { ...grant, permissions: "metrics" }, 400);
    await request(path, { ...grant, permissions: "metrics", until: "2099-01-01T00:00" }, 400);
    const temporaryPage = await request("/dashboard/access");
    assert.ok(temporaryPage.includes('max="' + future + '"'));
    await users.updateOne({ email }, { $unset: { accessUntil: 1 } });
    const delegate = await request("/dashboard/access");
    assert.match(delegate, /Assign a Moderator/);
    assert.doesNotMatch(delegate, /moderator-panel-users|moderator-tab-users/);
    assert.doesNotMatch(delegate, /Account management|Security logs/);
    assert.match(delegate, /class="group-toggle"[^>]*>\s*<strong>Analytics/);
    assert.match(delegate, /value="metrics"/);
    assert.doesNotMatch(delegate, /Access directory|System settings|value="assignAdmins"|value="monitor"/);
    await request(path, grant, 403);
    await request(path, { ...grant, permissions: "assignAdmins" }, 403);
    await request(path, { ...grant, permissions: "metrics", role: "systemadmin" }, 400);
    await request(path, { ...grant, permissions: "metrics", csrf: "bad" }, 403);
    await request(path, { ...grant, permissions: "metrics", currentPassword: "Wrong!123" }, 401);
    await request(path, { ...grant, permissions: "metrics" }, 204, { Accept: "application/json" });
    assert.match(await request("/dashboard/access"), /Role granted/);
    const promoted = await users.findOne({ email: target });
    assert.equal(promoted.role, "moderator");
    assert.deepEqual(promoted.permissions, ["metrics"]);
    assert.equal(promoted.accessHistory.at(-1).actor, String(registered._id));
    const change = { ...edit, version: String(promoted.sessionVersion) };
    await request(path, change, 403);
    await request(path, { ...change, action: "revoke", reason: "Assignment completed" }, 403);
    await request(path, { ...grant, permissions: [] }, 303);
    assert.deepEqual((await users.findOne({ email: target })).permissions, ["metrics"]);
    await users.updateOne({ email }, { $set: { permissions: ["metrics"] } });
    await request(path, { ...grant, permissions: "metrics" }, 403);
    await users.updateOne({ email }, { $set: { permissions: ["assignAdmins", "metrics"] } });
    await request(path, { ...grant, permissions: "metrics", currentPassword: "" }, 401);
    await request(path, { ...grant, permissions: "metrics" }, 429);
    await users.updateOne({ email }, { $set: { permissions: ["metrics"] } });
    await request("/dashboard/access", null, 403);
    await users.updateOne({ email }, { $set: { accessUntil: new Date(Date.now() - 1000) } });
    assert.equal(await request("/dashboard/metrics"), "/login");
    const expired = await users.findOne({ email });
    assert.equal(expired.role, "freelancer");
    assert.deepEqual(expired.permissions, []);
    assert.equal(expired.accessHistory.at(-1).action, "expire");
    assert.deepEqual(expired.accessHistory.at(-1).before, ["metrics"]);
    console.log("Dashboard access tests passed");
  } finally {
    await mongoose.connection.collection("authevents").deleteMany({ submittedEmail: unknown });
    const ids = await users.distinct("_id", { email: { $in: [email, target] } });
    await mongoose.connection.collection("authevents").deleteMany({ account: { $in: ids } });
    await users.deleteMany({ email: { $in: [email, target] } });
    await mongoose.disconnect();
  }
}

async function testAccounts(email, password) {
  const mongoose = require("mongoose");
  await mongoose.connect(process.env.TEST_URI || "mongodb://127.0.0.1:27017/auth_test");
  const users = mongoose.connection.collection("users");
  const account = await users.findOne({ email });
  const adminEmail = randomUUID() + "@example.com";
  const { insertedId } = await users.insertOne({
    email: adminEmail, name: "Test Moderator", role: "moderator", sessionVersion: 0,
    passwordHash: account.passwordHash, permissions: ["monitor"],
  });
  const path = "/dashboard/users";
  const body = { action: "suspend", id: String(account._id), version: "0",
    reason: "Pending account review", currentPassword: password };
  const asAdmin = permissions => users.updateOne({ _id: insertedId }, { $set: { permissions } });
  const userSession = { cookie, csrf };
  try {
    await request(path, body, 403);
    cookie = csrf = "";
    await request("/login");
    await completeLogin(adminEmail, password);
    const search = path + "?q=" + encodeURIComponent(email);
    const readOnly = await request(search);
    assert.match(readOnly, /class="access-entry"[\s\S]*Last sign-in[\s\S]*Status/);
    assert.doesNotMatch(readOnly, /class="user-controls"|class="entry-menu"|<table>/);
    await request(path, body, 403);
    await asAdmin(["suspendUsers", "assignAdmins"]);
    const page = await request(search);
    assert.match(page, /class="entry-info admin-record"[\s\S]*class="entry-menu"[\s\S]*class="user-controls"/);
    assert.match(page, /value="suspend"/);
    assert.doesNotMatch(page, /value="delete"|Last sign-in/);
    await request(path, { ...body, action: "delete", reason: "Test account cleanup", confirmEmail: email }, 403);
    await request(path, { ...body, id: String(insertedId) }, 403);
    for (const role of ["systemadmin", "moderator"]) {
      await users.updateOne({ _id: account._id }, { $set: { role } });
      await request(path, body, 409);
    }
    await users.updateOne({ _id: account._id }, { $set: { role: "freelancer", resetHash: "test-link" } });
    await request(path, { ...body, reason: "" }, 400);
    await request(path, { ...body, reason: "Review completed" }, 400);
    await request(path, { ...body, csrf: "invalid" }, 403);
    await request(path, { ...body, currentPassword: "Wrong.123" }, 401);
    await request(path, body, 204);
    assert.equal((await users.findOne({ email })).resetHash, undefined);
    await request(path, body, 409);
    assert.match(await request(search), /value="reactivate"/);
    await request("/dashboard/access", { ...body, role: "moderator", email, action: "grant", reason: "Temporary coverage", until: "" }, 303);
    assert.equal((await users.findOne({ email })).role, "freelancer");
    const adminSession = { cookie, csrf };
    ({ cookie, csrf } = userSession);
    assert.equal(await request("/dashboard"), "/login");
    assert.match(await request("/login", { email, password }), /Invalid email or password/);
    ({ cookie, csrf } = adminSession);
    await request(path, { ...body, action: "reactivate", reason: "Review completed", version: "1" }, 204);
    cookie = csrf = "";
    await request("/login");
    await completeLogin(email, password);
    const restored = { cookie, csrf };
    ({ cookie, csrf } = adminSession);
    await asAdmin(["deleteUsers", "activity"]);
    assert.doesNotMatch(await request(search), /value="suspend"/);
    // Moderators who may delete accounts review users' own deletion requests, never ones staff raised.
    const removals = mongoose.connection.collection("removals");
    const own = await removals.insertOne({ account: String(account._id), requestedBy: String(account._id), version: 2, reason: "Voluntary account closure", at: new Date() });
    const raised = await removals.insertOne({ account: String(insertedId) + "0", requestedBy: String(insertedId), version: 0, reason: "Staff request", at: new Date() });
    try {
      const queue = await request(path);
      assert.match(queue, /Deletion requests \(1\)/);
      assert.match(queue, /action="\/dashboard\/users\/removals"/);
      assert.doesNotMatch(queue, /Staff request/);
      const decide = { id: String(own.insertedId), currentPassword: password };
      await request("/dashboard/users/removals", { id: String(raised.insertedId), decision: "reject", currentPassword: password }, 403);
      assert.equal(await request("/dashboard/users/removals", { ...decide, decision: "reject" }), "/dashboard/users#deletions");
      assert.equal(await removals.countDocuments({ _id: own.insertedId }), 0);
      assert.ok(await users.findOne({ email }));
    } finally {
      await removals.deleteMany({ _id: { $in: [own.insertedId, raised.insertedId] } });
    }
    const remove = { ...body, action: "delete", reason: "Test account cleanup", version: "2", confirmEmail: email };
    await request(path, { ...remove, confirmEmail: adminEmail }, 409);
    await request(path, { ...remove, version: "0" }, 409);
    await request(path, remove, 204);
    assert.equal(await users.findOne({ email }), null);
    const audit = await users.findOne({ _id: account._id });
    assert.equal(audit.passwordHash, undefined);
    assert.equal(audit.name, undefined);
    assert.deepEqual(audit.accessHistory.map(e => e.action), ["suspend", "reactivate", "delete"]);
    assert.match(await request("/dashboard/activity"), /Deleted Freelancer User/);
    ({ cookie, csrf } = restored);
    assert.equal(await request("/dashboard"), "/login");
    console.log("Account management tests passed");
  } finally {
    const ids = [account._id, insertedId];
    await mongoose.connection.collection("authevents").deleteMany({ account: { $in: ids } });
    await users.deleteMany({ _id: { $in: ids } });
    await mongoose.disconnect();
  }
}

async function testSessions(email, password) {
  const mongoose = require("mongoose");
  await mongoose.connect(process.env.TEST_URI || "mongodb://127.0.0.1:27017/auth_test");
  const users = mongoose.connection.collection("users");
  const sessions = mongoose.connection.collection("sessions");
  const account = await users.findOne({ email });
  const filter = { loginAccount: account._id };
  const open = async () => {
    const html = await request("/dashboard");
    assert.match(html, /data-idle="300000"/);
    return html.match(/data-page="([a-f0-9]{64})"/)[1];
  };
  try {
    const first = await open();
    if (process.argv.includes("--missed-close")) {
      // Browser returned to login without sending pagehide.
      await request("/login");
      await completeLogin(email, password, false, true);
      const history = await request("/dashboard/my-log?type=logout");
      assert.match(history, /Session replaced by a new sign-in in this browser/);
      assert.equal(history.match(/data-event="logout"/g).length, 1);
      assert.equal(await sessions.countDocuments(filter), 1);
      console.log("Missed close and session replacement passed");
      return;
    }
    const second = await open();
    const initial = await sessions.findOne(filter);
    assert.equal(initial.openPages.length, 2);
    assert.ok(initial.endAt - Date.now() > 290000 && initial.endAt - Date.now() <= 300000);
    await request("/session/activity", { page: first, csrf: "invalid" }, 403);
    await request("/session/status", { page: first }, 200);
    assert.equal(+(await sessions.findOne(filter)).endAt, +initial.endAt);
    await request("/session/close", { page: first }, 204);
    await request("/session/activity", { page: first }, 401);
    await request("/session/activity", { page: second }, 200);
    assert.deepEqual((await sessions.findOne(filter)).openPages, [second]);
    await request("/session/close", { page: second }, 204);
    const closing = await sessions.findOne(filter);
    assert.ok(closing.closing && closing.endAt - Date.now() <= 5000);
    const refreshed = await open();
    assert.ok(!(await sessions.findOne(filter)).closing);
    await request("/session/close", { page: refreshed }, 204);
    const logouts = () => mongoose.connection.collection("authevents").countDocuments({
      account: account._id, type: "logout", detail: "Last dashboard tab closed",
    });
    // No more browser requests after closing the last tab.
    await new Promise(resolve => setTimeout(resolve, 2500));
    assert.equal(await logouts(), 1);
    assert.equal(await request("/dashboard"), "/login");
    await request("/login");
    await completeLogin(email, password);
    const history = await request("/dashboard/my-log");
    assert.match(history, /Last dashboard tab closed/);
    await request("/session/close", { page: history.match(/data-page="([a-f0-9]{64})"/)[1] }, 204);
    await request("/login");
    await completeLogin(email, password, false, true);
    assert.equal(await logouts(), 2);
    await new Promise(resolve => setTimeout(resolve, 1800));
    assert.equal(await logouts(), 2);
    const page = await open();
    await sessions.updateOne(filter, { $set: { endAt: new Date(Date.now() - 1000) } });
    await request("/session/activity", { page }, 401);
    assert.equal(await request("/dashboard"), "/login");
    assert.ok(await mongoose.connection.collection("authevents").findOne({
      account: account._id, type: "logout", detail: /5 minutes of inactivity/,
    }));
    console.log("Idle, session cookie, refresh and last-tab tests passed");
  } finally {
    await sessions.deleteMany(filter);
    await mongoose.connection.collection("authevents").deleteMany({ account: account._id });
    await users.deleteOne({ _id: account._id });
    await mongoose.disconnect();
  }
}
