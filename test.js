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
async function request(path, data) {
  const r = await fetch(base + path, {
    redirect: "manual",
    headers: { cookie },
    ...(data
      ? { method: "POST", body: new URLSearchParams({ csrf, ...data }) }
      : {}),
  });
  cookie = r.headers.get("set-cookie")?.split(";")[0] ?? cookie;
  const body = await r.text();
  csrf = body.match(/name="csrf" value="(.*?)"/)?.[1] ?? csrf;
  assert.ok(r.status < 400, path + " " + body.slice(0, 120));
  return r.headers.get("location") || body;
}
async function completeLogin(email, password) {
  const before = logs.length;
  assert.equal(await request("/login", { email, password }), "/verify");
  assert.equal(await request("/dashboard"), "/login");
  assert.match(await request("/verify"), /Verify your login/);
  const code = logs.slice(before).match(/login code is (\d{6})/)[1];
  const digits = Object.fromEntries([...code].map((d, i) => ["digit" + i, d]));
  assert.equal(await request("/verify", digits), "/dashboard");
}
async function run() {
  for (let i = 0; i < 120 && !logs.includes("Server ready"); i++)
    await new Promise((resolve) => setTimeout(resolve, 250));
  assert.match(logs, /Server ready/);
  const email = randomUUID() + "@example.com",
    password = "Abcd!123";
  await request("/signup");
  assert.equal(
    await request("/signup", {
      firstName: "juan",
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
  assert.equal(await request("/verify", fields), "/login");
  assert.match(await request("/login"), /<dialog [^>]*class="success-toast".*class="dismiss-card">OK</);
  assert.doesNotMatch(await request("/login"), /success-toast/);
  // Run separately to stay within the shared ten-request IP limit.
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
  await completeLogin(email, password);
  const dashboard = await request("/dashboard");
  assert.match(dashboard, /Juan Dela Cruz/);
  assert.match(dashboard, /aria-controls="sidebar"/);
  assert.match(dashboard, /popovertarget="notifications"/);
  assert.match(dashboard, /popovertarget="settings"/);
  assert.match(dashboard, /action="\/logout"/);
  await request("/forgot-password", { email });
  const token = logs.match(/token=([a-f0-9]{64})/)[1];
  await request("/reset-password?token=" + token);
  assert.equal(
    await request("/reset-password", {
      token,
      password: "ñ".repeat(48) + "7@",
      confirm: "ñ".repeat(48) + "7@",
    }),
    "/login",
  );
  await request("/login");
  assert.match(await request("/login", { email, password }), /<dialog [^>]*class="error-toast"><span role="alert">Invalid email or password\./);
  await completeLogin(email, "ñ".repeat(48) + "7@");
  console.log("Authentication tests passed");
}
run().finally(() => server.kill());
