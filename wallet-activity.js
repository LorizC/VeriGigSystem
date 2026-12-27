// Wallet panel: a linked wallet's Sepolia ETH (for gas), test-credit balance and recent transfers,
// read through Alchemy. Results are cached briefly so page loads don't spend compute units each time.
const { formatEther, formatUnits } = require("ethers");
const alchemy = require("./alchemy");

const TTL = 30000;
const LOW_GAS = 5n * 10n ** 15n; // 0.005 ETH: below this, warn before escrow transactions
const cache = new Map();
let tokenInfo = null;

// Alchemy leaves `value` null when it can't scale the amount; fall back to the raw hex amount.
function amount(t, decimals) {
  if (t.value != null) return String(t.value);
  try { return formatUnits(BigInt(t.rawContract?.value || "0x0"), decimals); } catch { return null; }
}

// Newest first, without duplicates. Only ETH and the escrow's own token are kept, which also drops
// the unsolicited spam tokens many addresses receive. Each row says which way the transfer went.
function mergeTransfers(address, incoming, outgoing, { token = null, limit = 5 } = {}) {
  const me = address.toLowerCase();
  const seen = new Set();
  return [...incoming, ...outgoing]
    .filter(t => t?.hash && !seen.has(t.uniqueId || t.hash) && seen.add(t.uniqueId || t.hash))
    .filter(t => t.category === "external" ||
      (token && t.category === "erc20" && String(t.rawContract?.address).toLowerCase() === token.address.toLowerCase()))
    .sort((a, b) => parseInt(b.blockNum, 16) - parseInt(a.blockNum, 16))
    .slice(0, limit)
    .map(t => {
      const received = String(t.to).toLowerCase() === me;
      const eth = t.category === "external";
      return { hash: t.hash, direction: received ? "in" : "out", counterparty: received ? t.from : t.to,
        asset: eth ? "ETH" : token.symbol, value: amount(t, eth ? 18 : token.decimals), at: t.metadata?.blockTimestamp || null };
    });
}

async function token() {
  const address = process.env.TOKEN_ADDRESS;
  if (!address) return null;
  if (tokenInfo?.address !== address) {
    const meta = await alchemy.rpc("alchemy_getTokenMetadata", [address]);
    tokenInfo = { address, symbol: meta?.symbol || "tokens", decimals: Number(meta?.decimals ?? 18) };
  }
  return tokenInfo;
}

// limit: transfers to return (the wallet card shows 5, the Wallet page up to 20). The cache keeps 20.
async function load(address, limit = 5) {
  const pick = value => ({ ...value, transfers: value.transfers.slice(0, Math.min(Math.max(limit, 1), 20)) });
  const hit = cache.get(address);
  if (hit && Date.now() - hit.at < TTL) return pick(hit.value);
  const info = await token();
  // Ask for 20 so that, after spam tokens are filtered out, five real rows usually remain.
  const transfers = side => alchemy.rpc("alchemy_getAssetTransfers", [{ fromBlock: "0x0", toBlock: "latest", [side]: address,
    category: info ? ["external", "erc20"] : ["external"], withMetadata: true, excludeZeroValue: true, maxCount: "0x14", order: "desc" }]);
  const [wei, incoming, outgoing, balances] = await Promise.all([
    alchemy.rpc("eth_getBalance", [address, "latest"]), transfers("toAddress"), transfers("fromAddress"),
    info ? alchemy.rpc("alchemy_getTokenBalances", [address, [info.address]]) : null,
  ]);
  const raw = balances?.tokenBalances?.[0]?.tokenBalance;
  const value = {
    network: alchemy.NETWORK, explorer: alchemy.explorer, address,
    eth: formatEther(BigInt(wei)), lowGas: BigInt(wei) < LOW_GAS,
    token: info ? { symbol: info.symbol, balance: formatUnits(BigInt(raw || "0x0"), info.decimals) } : null,
    transfers: mergeTransfers(address, incoming?.transfers || [], outgoing?.transfers || [], { token: info, limit: 20 }),
  };
  cache.set(address, { at: Date.now(), value });
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return pick(value);
}

// Drop a wallet's cached panel, e.g. after VeriGig sent it gas, so the next load shows the change.
const forget = address => { for (const key of cache.keys()) if (key.toLowerCase() === String(address).toLowerCase()) cache.delete(key); };

module.exports = { load, forget, mergeTransfers, LOW_GAS };
