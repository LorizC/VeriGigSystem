const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { authLimit } = require("./auth-limit");

test("independent steps block for ten minutes from submission five", async t => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const app = express();
  const config = { ...require("./system-settings").defaults };
  app.use((req, res, next) => { req.config = config; next(); });
  for (const path of ["/login", "/verify"]) {
    app.post(path, authLimit(), (req, res) => res.sendStatus(204));
  }
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await require("node:events").once(server, "listening");
  const post = path => fetch("http://127.0.0.1:" + server.address().port + path, { method: "POST" });
  for (let i = 0; i < 4; i++) assert.equal((await post("/login")).status, 204);
  now += 540000;
  assert.equal((await post("/login")).status, 204);
  const blocked = await post("/login");
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get("retry-after"), "600");
  assert.equal((await post("/verify")).status, 204);
  now += 599000;
  assert.equal((await post("/login")).status, 429);
  now += 1000;
  assert.equal((await post("/login")).status, 204);
  config.loginAttempts = 2;
  config.lockMinutes = 3;
  assert.equal((await post("/login")).status, 204);
  assert.equal((await post("/login")).status, 204);
  const custom = await post("/login");
  assert.equal(custom.status, 429);
  assert.equal(custom.headers.get("retry-after"), "180");
});
