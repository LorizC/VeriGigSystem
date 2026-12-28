// Preview before signing: a dry run of the transaction on Sepolia through Alchemy. It reports whether
// the contract would accept it (with the contract's own reason if not), the gas it needs, and whether
// the wallet holds enough Sepolia ETH to pay for it. Uses eth_estimateGas, which works on every
// Alchemy plan (alchemy_simulateAssetChanges returned errors for this key when tested).
const { AbiCoder, formatEther } = require("ethers");
const alchemy = require("./alchemy");

// The escrow's own RPC endpoint when one is set (chain-escrow.js uses the same), else Alchemy.
const send = (method, params) => alchemy.rpc(method, params, process.env.RPC_URL ? { url: process.env.RPC_URL } : {});

const ERROR_STRING = "0x08c379a0"; // Error(string), what require(cond, "reason") reverts with
const PANIC = "0x4e487b71";        // Panic(uint256), e.g. arithmetic overflow
const coder = AbiCoder.defaultAbiCoder();

function revertReason(data) {
  if (typeof data !== "string" || !/^0x[0-9a-fA-F]*$/.test(data)) return null;
  try {
    if (data.startsWith(ERROR_STRING)) return coder.decode(["string"], "0x" + data.slice(10))[0];
    if (data.startsWith(PANIC)) return "Contract error (panic code " + coder.decode(["uint256"], "0x" + data.slice(10))[0] + ")";
  } catch {}
  return null;
}

// tx: { from, to, data, value } with hex strings. Never throws for a rejected transaction: it
// returns { ok: false, reason }. Network or configuration failures still throw.
async function preview(tx) {
  const call = { from: tx.from, to: tx.to, data: tx.data || "0x", value: tx.value || "0x0" };
  if (process.env.RPC_URL) await require("./chain-escrow").ready();   // refuses a wrong-network RPC_URL
  const [balance, gasPrice] = await Promise.all([
    send("eth_getBalance", [call.from, "latest"]), send("eth_gasPrice", []),
  ]);
  let gas;
  try {
    gas = BigInt(await send("eth_estimateGas", [call]));
  } catch (error) {
    if (!(error instanceof alchemy.AlchemyError) || (error.code !== 3 && !/revert/i.test(error.message))) throw error;
    const reason = revertReason(error.data) || error.message.replace(/^execution reverted:?\s*/i, "");
    return { ok: false, reason: reason || "The contract would reject this transaction." };
  }
  // 20% headroom: gas prices move between the preview and the moment MetaMask sends.
  const cost = gas * BigInt(gasPrice) * 12n / 10n;
  const needed = cost + BigInt(call.value);
  if (BigInt(balance) < needed)
    return { ok: false, gas: gas.toString(), costEth: formatEther(cost),
      reason: `Not enough Sepolia ETH for gas: this needs about ${formatEther(needed)} ETH and the wallet holds ${formatEther(BigInt(balance))} ETH.` };
  return { ok: true, gas: gas.toString(), costEth: formatEther(cost), reason: null };
}

module.exports = { preview, revertReason };
