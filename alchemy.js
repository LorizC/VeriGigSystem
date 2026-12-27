// Alchemy JSON-RPC client for the Sepolia escrow features (wallet panel, transaction preview).
// The API key stays on the server and is scrubbed from every error message.
const NETWORK = process.env.ALCHEMY_NETWORK || "eth-sepolia";
const EXPLORERS = { "eth-sepolia": "https://sepolia.etherscan.io", "eth-mainnet": "https://etherscan.io" };

class AlchemyError extends Error {}
const configured = () => Boolean(process.env.ALCHEMY_API_KEY);
const scrub = text => {
  let out = String(text);
  for (const secret of [process.env.RPC_URL, process.env.ALCHEMY_API_KEY]) if (secret) out = out.split(secret).join("<key>");
  return out;
};
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// One JSON-RPC call. Retries rate limits (HTTP 429) with backoff and jitter; JSON-RPC errors,
// which Alchemy returns inside HTTP 200 responses, throw an AlchemyError carrying code and data.
// `url` sends standard eth_* calls to another endpoint instead (e.g. RPC_URL for a local test chain).
async function rpc(method, params, { retries = 2, timeout = 10000, url = null } = {}) {
  if (!url && !configured()) throw new AlchemyError("Alchemy is not configured");
  for (let attempt = 0; ; attempt++) {
    let response;
    try {
      response = await fetch(url || `https://${NETWORK}.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(timeout),
      });
    } catch (error) {
      throw new AlchemyError("Alchemy request failed: " + scrub(error.message));
    }
    if (response.status === 429 && attempt < retries) {
      await wait(300 * 2 ** attempt + Math.random() * 300);
      continue;
    }
    const body = await response.json().catch(() => null);
    if (body?.error) {
      const error = new AlchemyError(scrub(body.error.message || "JSON-RPC error"));
      error.code = body.error.code;
      error.data = body.error.data;
      throw error;
    }
    if (!response.ok || !body) throw new AlchemyError(`Alchemy HTTP ${response.status}`);
    return body.result;
  }
}

module.exports = { rpc, configured, AlchemyError, NETWORK, explorer: EXPLORERS[NETWORK] || EXPLORERS["eth-sepolia"] };
