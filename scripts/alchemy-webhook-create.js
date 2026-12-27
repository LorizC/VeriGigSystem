// Creates the Alchemy Custom (GraphQL) webhook that sends the escrow contract's Sepolia logs to
// VeriGig. Run once, after the contract is deployed and the site is reachable over HTTPS:
//   node scripts/alchemy-webhook-create.js https://your-site.vercel.app/webhooks/alchemy
// Needs in .env: ALCHEMY_NOTIFY_AUTH_TOKEN (dashboard → Webhooks → Auth token) and ESCROW_ADDRESS.
// Saves the new webhook's signing key to .env as ALCHEMY_WEBHOOK_SIGNING_KEY without printing it.
require("dotenv").config({ quiet: true });
const fs = require("node:fs");

const url = process.argv[2];
const token = process.env.ALCHEMY_NOTIFY_AUTH_TOKEN;
const escrow = process.env.ESCROW_ADDRESS;
if (!/^https:\/\/\S+\/webhooks\/alchemy$/.test(url || "")) {
  console.error("Pass the public webhook URL, ending in /webhooks/alchemy.");
  process.exit(1);
}
if (!token || !/^0x[0-9a-fA-F]{40}$/.test(escrow || "")) {
  console.error("Set ALCHEMY_NOTIFY_AUTH_TOKEN and ESCROW_ADDRESS in .env first.");
  process.exit(1);
}

const query = `{
  block {
    hash
    number
    timestamp
    logs(filter: { addresses: ["${escrow}"], topics: [] }) {
      data
      topics
      index
      account { address }
      transaction { hash status }
    }
  }
}`;

(async () => {
  const response = await fetch("https://dashboard.alchemy.com/api/create-webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Alchemy-Token": token },
    body: JSON.stringify({ network: "ETH_SEPOLIA", webhook_type: "GRAPHQL", webhook_url: url,
      name: "VeriGig escrow events", graphql_query: { query, skip_empty_messages: true } }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body?.data?.id) {
    console.error(`Alchemy refused the webhook (HTTP ${response.status}):`, JSON.stringify(body?.message || body).slice(0, 300));
    process.exit(1);
  }
  const key = body.data.signing_key;
  if (key) {
    const env = fs.existsSync(".env") ? fs.readFileSync(".env", "utf8") : "";
    const line = `ALCHEMY_WEBHOOK_SIGNING_KEY=${key}`;
    fs.writeFileSync(".env", /^ALCHEMY_WEBHOOK_SIGNING_KEY=.*$/m.test(env)
      ? env.replace(/^ALCHEMY_WEBHOOK_SIGNING_KEY=.*$/m, line) : env.replace(/\n?$/, "\n") + line + "\n");
  }
  console.log(`Webhook created: ${body.data.id}`);
  console.log(key ? "Signing key saved to .env as ALCHEMY_WEBHOOK_SIGNING_KEY. Add the same value to Vercel's environment variables."
    : "No signing key was returned: copy it from the dashboard into ALCHEMY_WEBHOOK_SIGNING_KEY.");
})().catch(error => {
  console.error("Request failed:", error.message);
  process.exit(1);
});
