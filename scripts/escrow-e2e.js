// End-to-end test of the on-chain escrow: the real VeriGig server, a local Hardhat chain, and wallets that
// sign exactly what MetaMask would (public/escrow-wallet.js's prepare → sign → confirm). It also checks
// the server's rejections (reused, foreign and wrong-wallet transactions) and the sync (escrow-sync.js)
// recording steps that were signed outside VeriGig. Prints gas and timings for the evaluation chapter.
//
//   1. cd chain && npx hardhat node                      (leave it running)
//   2. cd chain && npm run deploy:local                  (in a second terminal)
//   3. node scripts/escrow-e2e.js                        (from the project folder; local MongoDB running)
//
// Uses its own database (verigig_escrow_e2e) with fresh accounts each run. Nothing touches Sepolia.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const bcrypt = require("bcrypt");
const mongoose = require("mongoose");
const { JsonRpcProvider, HDNodeWallet, Contract, Interface, formatUnits } = require("ethers");

const ROOT = path.join(__dirname, "..");
const RPC = process.env.E2E_RPC || "http://127.0.0.1:8545";
const DB = "mongodb://127.0.0.1:27017/verigig_escrow_e2e";
const PORT = 3997, base = `http://127.0.0.1:${PORT}`;
const PASSWORD = "Abcd.123", CRON = randomUUID() + randomUUID();
const deployed = JSON.parse(fs.readFileSync(path.join(ROOT, "chain/ignition/deployments/chain-31337/deployed_addresses.json"), "utf8"));
const ESCROW = deployed["VeriGig#VeriGigEscrowV2"], TOKEN = deployed["VeriGig#TestCredit"];
const abi = require("../contracts/VeriGigEscrowV2.abi.json");

const provider = new JsonRpcProvider(RPC, 31337, { staticNetwork: true, cacheTimeout: -1 });   // no nonce caching: blocks mine instantly
const MNEMONIC = "test test test test test test test test test test test junk";   // Hardhat's public dev accounts
const account = i => HDNodeWallet.fromPhrase(MNEMONIC, undefined, `m/44'/60'/0'/0/${i}`).connect(provider);
const arbiterWallet = account(2), treasury = account(3).address, clientWallet = account(4), freelancerWallet = account(5);
const gasWallet = account(6);
const dryWallet = HDNodeWallet.createRandom().connect(provider);   // a brand-new wallet with no ETH, for the gas drip
const escrowAt = signer => new Contract(ESCROW, abi, signer);
const token = new Contract(TOKEN, ["function faucet()", "function balanceOf(address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)", "function allowance(address,address) view returns (uint256)"], provider);
const iface = new Interface(abi);
const vcrd = async address => Number(formatUnits(await token.balanceOf(address), 6));

let logs = "";
const server = spawn(process.execPath, ["server.js"], { cwd: ROOT, env: { ...process.env,
  SESSION_SECRET: randomUUID(), NODE_ENV: "development", PORT: String(PORT), BASE_URL: base, MAIL_MODE: "console", MONGODB_URI: DB,
  ESCROW_MODE: "testnet", RPC_URL: RPC, CHAIN_ID: "31337", ESCROW_ADDRESS: ESCROW, TOKEN_ADDRESS: TOKEN,
  ARBITER_KEY: arbiterWallet.privateKey, CRON_SECRET: CRON, START_BLOCK: "0", GAS_DRIP_KEY: gasWallet.privateKey, GAS_DRIP_AMOUNT: "0.01", GAS_DRIP_DAILY: "20", ALCHEMY_WEBHOOK_SIGNING_KEY: "" } });
server.stdout.on("data", chunk => (logs += chunk));
server.stderr.on("data", chunk => process.stderr.write(chunk));

// One browser session per user: its own cookie and CSRF token.
function session() {
  const s = { cookie: "", csrf: "" };
  s.request = async (url, data, { expected, json = false, headers = {} } = {}) => {
    const r = await fetch(base + url, { redirect: "manual", headers: { cookie: s.cookie, ...(json && { Accept: "application/json" }), ...headers },
      ...(data && { method: "POST", body: new URLSearchParams({ csrf: s.csrf, ...data }) }) });
    s.cookie = r.headers.get("set-cookie")?.split(";")[0] ?? s.cookie;
    const type = r.headers.get("content-type") || "";
    const body = type.includes("json") ? await r.json() : await r.text();
    if (typeof body === "string") s.csrf = body.match(/data-csrf="(.*?)"/)?.[1] ?? body.match(/name="csrf" value="(.*?)"/)?.[1] ?? s.csrf;
    if (expected) assert.equal(r.status, expected, `${url} ${data?.action || ""}: ${typeof body === "string" ? body.slice(0, 160) : JSON.stringify(body)}`);
    else assert.ok(r.status < 400, `${url} ${data?.action || ""} → ${r.status}: ${typeof body === "string" ? body.slice(0, 160) : JSON.stringify(body)}`);
    return { status: r.status, body, location: r.headers.get("location") };
  };
  return s;
}
async function login(email) {
  const s = session();
  await s.request("/login");
  const before = logs.length;
  assert.equal((await s.request("/login", { email, password: PASSWORD })).location, "/verify");
  await s.request("/verify");
  const code = logs.slice(before).match(/login code is (\d{6})/)[1];
  assert.equal((await s.request("/verify", Object.fromEntries([...code].map((d, i) => ["digit" + i, d])))).location, "/dashboard");
  await s.request("/dashboard");
  return s;
}

const gas = [], times = [];
let Jobs;
const job = id => Jobs.findOne({ _id: new mongoose.Types.ObjectId(id) });
const block = async id => String((await job(id)).chain?.length || 0);

// What the browser script does for one step: prepare, (approve), preview, sign, wait, confirm.
async function step(who, wallet, form, { confirm = true } = {}) {
  const full = { ...form, block: await block(form.job) };
  const prep = await who.request("/dashboard/jobs", { ...full, prepare: "1" }, { json: true, expected: 200 });
  const p = prep.body;
  assert.equal(p.wallet, wallet.address, "prepare names the saved wallet");
  if (p.fn === "fund" && await token.allowance(wallet.address, ESCROW) < BigInt(p.amount)) {
    const approval = await (await token.connect(wallet).approve(ESCROW, p.amount)).wait();
    gas.push(["approve (token)", approval.gasUsed]);
  }
  const data = iface.encodeFunctionData(p.fn, p.args);
  const check = await who.request("/dashboard/wallet/preview", { to: ESCROW, data }, { json: true });
  assert.equal(check.body.ok, true, "preview: " + check.body.reason);
  const sentAt = Date.now();
  const receipt = await (await wallet.sendTransaction({ to: ESCROW, data })).wait();
  gas.push([form.action, receipt.gasUsed]);
  if (!confirm) return receipt.hash;
  await who.request("/dashboard/jobs", { ...full, tx: receipt.hash, sentAt: String(sentAt) }, { expected: 303 });
  times.push([form.action, Date.now() - sentAt]);
  return receipt.hash;
}
const sync = async who => (await who.request("/internal/escrow-sync", null, { json: true, headers: { authorization: "Bearer " + CRON } })).body;

async function run() {
  for (let i = 0; i < 160 && !logs.includes("Server ready"); i++) await new Promise(r => setTimeout(r, 250));
  assert.match(logs, /Server ready/, "server started");
  assert.equal(Number(await escrowAt(provider).feePercent()), 10);
  await mongoose.connect(DB);
  const db = mongoose.connection.db;
  Jobs = db.collection("jobs");
  const users = db.collection("users");
  // A fresh Hardhat chain reuses the same contract addresses: forget the sync position of an earlier run.
  await db.collection("escrowsyncs").deleteMany({});
  // Wallets are unique per account: free the test wallets from an earlier run's accounts.
  await users.deleteMany({ walletKey: { $in: [clientWallet.address.toLowerCase(), freelancerWallet.address.toLowerCase()] } });
  const passwordHash = await bcrypt.hash(PASSWORD, 12);
  const person = async (role, name, extra = {}) => {
    const email = randomUUID() + "@example.com";
    const { insertedId } = await users.insertOne({ email, name, role, sessionVersion: 0, emailVerified: true, passwordHash, permissions: [], ...extra });
    return { email, id: String(insertedId) };
  };
  const linked = address => ({ wallet: { address, linkedAt: new Date() }, walletKey: address.toLowerCase() });
  const clientUser = await person("client", "Test Client", linked(clientWallet.address));
  const freelancerUser = await person("freelancer", "Test Freelancer", linked(freelancerWallet.address));
  const unlinked = await person("freelancer", "No Wallet");
  const modUser = await person("moderator", "Test Moderator", { permissions: ["disputes", "evidence", "resolutions", "authorizeEscrow"] });
  const client = await login(clientUser.email), freelancer = await login(freelancerUser.email), moderator = await login(modUser.email);

  // A run needs 6,500 vCRD up front. The faucet only tops up wallets under 1,000, so on a reused chain
  // move the leftovers to a spare account first, then mint a fresh 10,000.
  const held = await token.balanceOf(clientWallet.address);
  if (held < 6500n * 10n ** 6n) {
    if (held >= 1000n * 10n ** 6n) await (await new Contract(TOKEN, ["function transfer(address,uint256) returns (bool)"], clientWallet).transfer(account(9).address, held)).wait();
    await (await token.connect(clientWallet).faucet()).wait();
  }
  const posting = async (title, budget, applicant = freelancerUser.id) => String((await Jobs.insertOne({ owner: clientUser.id, title, skills: "CSS",
    budget, brief: title, currency: "PHP", state: "Open", milestones: [], createdAt: new Date(), updatedAt: new Date(),
    applications: [{ applicant, pitch: "I can do this well", bid: budget, timeline: "5–7 Days" }] })).insertedId);
  const hire = async (id, worker = freelancerUser.id) => client.request("/dashboard/jobs", { action: "select", job: id, worker }, { expected: 303 });
  const results = [];
  const ok = name => { results.push(name); console.log("  ✓ " + name); };

  // Hiring needs both wallets, and saves them on the job.
  const noWallet = await posting("E2E no wallet", 1000, unlinked.id);
  const refused = await client.request("/dashboard/jobs", { action: "select", job: noWallet, worker: unlinked.id }, { expected: 409 });
  assert.match(refused.body, /freelancer must link a MetaMask wallet/);
  ok("Hiring is refused when the freelancer has no wallet");

  // A: create → fund → submit → revision → submit → approve. 90% to the freelancer, 10% to the treasury.
  const a = await posting("E2E approval path", 3000);
  await hire(a);
  let saved = await job(a);
  assert.deepEqual([saved.state, saved.network, saved.clientWallet, saved.workerWallet], ["Awaiting deposit", "localhost", clientWallet.address, freelancerWallet.address]);
  const [freelancerBefore, treasuryBefore] = [await vcrd(freelancerWallet.address), await vcrd(treasury)];
  await step(client, clientWallet, { action: "create", job: a });
  assert.equal((await job(a)).state, "Awaiting deposit");
  assert.ok((await job(a)).dealId);
  ok("Created: the contract records the deal; VeriGig saves its dealId");
  await step(client, clientWallet, { action: "fund", job: a });
  assert.equal((await job(a)).state, "In progress");
  assert.equal(await vcrd(ESCROW) >= 3000, true);
  ok("Funded: 3,000 vCRD locked in the escrow contract");
  const deliver = { action: "deliver", form: "submission", note: "Wireframes for all three pages are ready to review", link: "https://preview.example.com/site", confirm: "on" };
  const firstDelivery = await step(freelancer, freelancerWallet, { ...deliver, job: a });
  saved = await job(a);
  assert.equal(saved.state, "Submitted");
  const contractDue = Number((await escrowAt(provider).deals(saved.dealId)).reviewDue) * 1000;
  assert.equal(new Date(saved.reviewDue).getTime(), contractDue, "review deadline comes from the contract");
  ok("Work Submitted: review deadline copied from the contract");
  await step(client, clientWallet, { action: "revise", job: a, note: "Please add the contact form to the home page" });
  assert.equal((await job(a)).state, "Revision requested");
  await step(freelancer, freelancerWallet, { ...deliver, job: a, note: "Contact form added to the home page as requested" });
  await step(client, clientWallet, { action: "accept", job: a });
  saved = await job(a);
  assert.equal(saved.state, "Completed");
  assert.deepEqual([saved.chain.at(-1).released, saved.chain.at(-1).feePaid, saved.chain.at(-1).locked], [270000, 30000, 0]);
  assert.equal(await vcrd(freelancerWallet.address) - freelancerBefore, 2700);
  assert.equal(await vcrd(treasury) - treasuryBefore, 300);
  ok("Released: freelancer +2,700 vCRD, treasury +300 vCRD (10% fee)");
  assert.deepEqual(saved.chain.map(r => r.action), ["create", "fund", "deliver", "revise", "deliver", "accept"]);

  // B: rejections, then a dispute opened outside VeriGig (recorded by the sync) and refunded by a moderator.
  const b = await posting("E2E dispute and refund", 2000);
  await hire(b);
  const createB = await step(client, clientWallet, { action: "create", job: b });
  const fundB = { action: "fund", job: b, block: await block(b) };
  let r = await client.request("/dashboard/jobs", { ...fundB, tx: createB }, { expected: 409 });
  assert.match(r.body, /already used/);
  ok("Rejected: a transaction hash reused for a second step");
  await step(client, clientWallet, { action: "fund", job: b });
  r = await freelancer.request("/dashboard/jobs", { ...deliver, job: b, block: await block(b), tx: firstDelivery }, { expected: 409 });
  ok("Rejected: another project's transaction (" + r.body.split(".")[0] + ")");
  const outside = await (await escrowAt(freelancerWallet).dispute((await job(b)).dealId)).wait();
  gas.push(["dispute", outside.gasUsed]);
  r = await client.request("/dashboard/jobs", { action: "dispute", job: b, block: await block(b), note: "Posting the freelancer's dispute as mine", tx: outside.hash }, { expected: 409 });
  assert.match(r.body, /different wallet/);
  ok("Rejected: a transaction signed by the other party's wallet");
  const unauthorized = await client.request("/internal/escrow-sync", null, { expected: 401, headers: { authorization: "Bearer wrong" } });
  assert.equal(unauthorized.status, 401);
  let summary = await sync(client);
  saved = await job(b);
  assert.deepEqual([saved.state, saved.dispute?.openedBy, saved.chain.at(-1).synced], ["Disputed", "freelancer", true], JSON.stringify(summary));
  ok(`Sync recorded the dispute opened directly on-chain (${summary.applied} applied)`);
  const clientBefore = await vcrd(clientWallet.address);
  const version = async () => String((await job(b)).dispute.version);
  await moderator.request("/dashboard/jobs", { action: "recommend", job: b, block: await block(b), version: await version(), percent: "0", note: "The agreed scope was not delivered" }, { expected: 303 });
  const started = Date.now();
  await moderator.request("/dashboard/jobs", { action: "resolve", job: b, block: await block(b), version: await version(), percent: "0" }, { expected: 303 });
  times.push(["resolve (arbiter)", Date.now() - started]);
  saved = await job(b);
  assert.deepEqual([saved.state, saved.chain.at(-1).refunded, saved.chain.at(-1).role], ["Resolved", 200000, "moderator"]);
  assert.equal(Number((await escrowAt(provider).deals(saved.dealId)).stage), 5);
  assert.equal(await vcrd(clientWallet.address) - clientBefore, 2000);
  ok("Refunded by administrative review: the arbiter key signed, client +2,000 vCRD");

  // C: steps signed outside VeriGig after creation (no confirm requests at all): the sync catches up.
  const c = await posting("E2E sync repair", 1500);
  await hire(c);
  await step(client, clientWallet, { action: "create", job: c });
  const dealC = (await job(c)).dealId;
  await (await token.connect(clientWallet).approve(ESCROW, 1500n * 10n ** 6n)).wait();
  await step(client, clientWallet, { action: "fund", job: c }, { confirm: false });
  await (await escrowAt(freelancerWallet).refundByFreelancer(dealC)).wait();
  assert.equal((await job(c)).state, "Awaiting deposit");
  summary = await sync(client);
  saved = await job(c);
  assert.deepEqual([saved.state, saved.chain.map(e => e.action), saved.chain.slice(1).every(e => e.synced)], ["Refunded", ["create", "fund", "refundByFreelancer"], true]);
  ok("Sync recorded a deposit and a freelancer refund that were never confirmed in VeriGig");
  summary = await sync(client);
  assert.equal(summary.applied, 0);
  ok("Running the sync again changes nothing");

  // Hiring and booking buttons say which wallet is missing instead of failing after the click.
  const waiting = await posting("E2E waiting for wallet", 1000, unlinked.id);
  assert.match((await client.request("/dashboard/applicants")).body, /Waiting for [^<]* to link MetaMask/);
  assert.doesNotMatch((await client.request("/dashboard/applicants")).body, new RegExp(`value="select">\\s*<input type="hidden" name="job" value="${waiting}"`), "no Hire form for a freelancer without a wallet");
  const ready = await posting("E2E ready to hire", 1000);
  assert.match((await client.request("/dashboard/applicants")).body, new RegExp(`value="select">\\s*<input type="hidden" name="job" value="${ready}"`), "Hire form shown when both wallets are linked");
  const noWalletClient = await person("client", "Client Without Wallet");
  const starts = new Date(Date.now() + 3 * 86400000);
  const booking = { brief: "Refresh the landing page copy", budget: 1000, currency: "PHP", bookingType: "scheduled", starts, files: [], skills: "Direct booking", state: "Requested", invited: freelancerUser.id };
  await Jobs.insertMany([{ ...booking, title: "E2E booking blocked " + waiting, owner: noWalletClient.id }, { ...booking, title: "E2E booking ready " + waiting, owner: clientUser.id }]);
  const bookingsPage = (await freelancer.request("/dashboard/bookings")).body;
  assert.match(bookingsPage, /Waiting for the client to link MetaMask/);
  assert.match(bookingsPage, /value="acceptBooking"/);
  ok("Hire and Accept booking buttons wait for missing wallets");

  // Gas drip: once, to a linked wallet that is running low.
  const dryUser = await person("freelancer", "Dry Wallet", linked(dryWallet.address));
  const dry = await login(dryUser.email);
  const sent = await dry.request("/dashboard/wallet/gas", {}, { json: true, expected: 200 });
  await provider.waitForTransaction(sent.body.hash);
  assert.equal(formatUnits(await provider.getBalance(dryWallet.address), 18), "0.01");
  const again = await dry.request("/dashboard/wallet/gas", {}, { json: true, expected: 409 });
  assert.match(again.body.message, /already|enough/);
  const rich = await client.request("/dashboard/wallet/gas", {}, { json: true, expected: 409 });
  assert.match(rich.body.message, /already has enough/);
  ok("Gas drip: 0.01 ETH sent once to a dry wallet; refused the second time and for funded wallets");

  // Phone sign-in link (phone-handoff.js): QR and deep link, confirm page, one use, latest code only.
  const handoffLink = async next => {
    const made = await client.request("/dashboard/wallet/handoff", { next }, { json: true, expected: 200 });
    assert.match(made.body.deepLink, /^https:\/\/metamask\.app\.link\/dapp\/127\.0\.0\.1:\d+\/auth\/handoff\?code=[\w-]{43}$/);
    assert.match(made.body.qr, /^data:image\/svg\+xml;base64,/);
    assert.equal(made.body.local, true);
    return "/auth/handoff?code=" + made.body.deepLink.split("code=")[1];
  };
  const phone = session();
  const first = await handoffLink("/dashboard/wallet");
  const confirmPage = (await phone.request(first)).body;
  assert.match(confirmPage, /Continue on this phone/);
  assert.match(confirmPage, /Test Client/);
  assert.match((await phone.request(first)).body, /Continue on this phone/, "viewing the page doesn't use the code up");
  const code = first.split("code=")[1];
  assert.equal((await phone.request("/auth/handoff", { code })).location, "/dashboard/wallet");
  assert.match((await phone.request("/dashboard/wallet", undefined, { expected: 200 })).body, /data-csrf=/);
  assert.match((await session().request(first)).body, /expired or was already used/, "a used code is refused");
  const older = await handoffLink("/dashboard/wallet");
  const newer = await handoffLink("https://evil.example/");
  assert.match((await session().request(older)).body, /expired or was already used/, "a new code cancels the last");
  const other = session();
  await other.request(newer);
  assert.equal((await other.request("/auth/handoff", { code: newer.split("code=")[1] })).location, "/dashboard/account",
    "a non-VeriGig return address falls back to the account page");
  assert.match((await session().request("/auth/handoff?code=" + "x".repeat(43))).body, /expired or was already used/);
  ok("Phone sign-in link: QR and deep link, confirm page, single use, latest code only, safe return path");

  // Pages show the on-chain wiring.
  const page = (await client.request("/dashboard/contracts")).body;
  assert.match(page, /escrow-wallet\.js/);
  const accountPage = (await client.request("/dashboard/account")).body;
  assert.match(accountPage, /data-wallet-setup[^>]*data-token="0x[0-9a-fA-F]{40}"[^>]*data-role="client"/);
  ok("Pages load the MetaMask script and the wallet setup checklist"); 

  console.log(`\n${results.length} checks passed.\n\nGas used (local chain):`);
  const byAction = new Map();
  for (const [name, used] of gas) byAction.set(name, [...(byAction.get(name) || []), Number(used)]);
  for (const [name, list] of byAction) console.log(`  ${name.padEnd(18)} ${Math.min(...list).toLocaleString()}${list.length > 1 && Math.max(...list) !== Math.min(...list) ? "–" + Math.max(...list).toLocaleString() : ""}`);
  console.log("\nSign-to-saved time (local chain mines instantly; Sepolia adds ~12 s per block):");
  for (const [name, ms] of times) console.log(`  ${name.padEnd(18)} ${ms} ms`);
}

run().then(async () => { server.kill(); await mongoose.disconnect(); process.exit(0); }, async error => {
  console.error("\nE2E FAILED:", error.message);
  console.error(logs.split("\n").filter(l => !/login code/.test(l)).slice(-15).join("\n"));
  server.kill(); await mongoose.disconnect().catch(() => {}); process.exit(1);
});
