// First Alchemy call: ETH balance of vitalik.eth on Ethereum mainnet.
// Run from the repo root: node scripts/alchemy-balance.js
require("dotenv").config({ quiet: true });
const { formatEther } = require("ethers");

const key = process.env.ALCHEMY_API_KEY;
if (!key) {
  console.error("ALCHEMY_API_KEY is missing from .env");
  process.exit(1);
}

const address = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045"; // vitalik.eth

async function main() {
  const response = await fetch(`https://eth-mainnet.g.alchemy.com/v2/${key}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getBalance", params: [address, "latest"] }),
  });
  const text = await response.text();
  if (!response.ok) throw Error(`HTTP ${response.status}: ${text.slice(0, 300)}`);
  const body = JSON.parse(text);
  // Alchemy returns JSON-RPC errors inside a 200 response.
  if (body.error) throw Error(`JSON-RPC error ${body.error.code}: ${body.error.message}`);
  console.log(`Address: ${address} (vitalik.eth)`);
  console.log(`Raw result (wei, hex): ${body.result}`);
  console.log(`Balance: ${formatEther(BigInt(body.result))} ETH`);
}

// Never print the key: strip it from any error text before showing it.
main().catch(error => {
  console.error("Request failed:", String(error.message || error).split(key).join("<key>"));
  process.exit(1);
});
