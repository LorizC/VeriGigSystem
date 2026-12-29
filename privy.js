// Email wallets through Privy (wallet-kit/, built into public/privy/): an embedded wallet for users
// without MetaMask. On only when PRIVY_APP_ID is set. The wallet is an ordinary Ethereum account
// held by the user through Privy, so linking, escrow checks and the gas drip treat it like MetaMask.
const appId = () => /^[A-Za-z0-9_-]{8,64}$/.test(process.env.PRIVY_APP_ID || "") ? process.env.PRIVY_APP_ID : "";

// Origins Privy's sign-in and wallet windows need (Privy's CSP guide, docs.privy.io, read 2026-12-29).
const origins = {
  scriptSrc: ["https://challenges.cloudflare.com"],
  frameSrc: ["https://auth.privy.io", "https://verify.walletconnect.com", "https://verify.walletconnect.org", "https://challenges.cloudflare.com"],
  childSrc: ["https://auth.privy.io", "https://verify.walletconnect.com", "https://verify.walletconnect.org"],
  connectSrc: ["https://auth.privy.io", "wss://relay.walletconnect.com", "wss://relay.walletconnect.org", "wss://www.walletlink.org",
    "https://*.rpc.privy.systems", "https://explorer-api.walletconnect.com"],
  imgSrc: ["data:", "blob:"],
};

// Adds Privy's origins to a Helmet directives object (each list keeps 'self' first).
function csp(directives = {}) {
  if (!appId()) return directives;
  const out = { ...directives };
  for (const [name, list] of Object.entries(origins)) out[name] = [...new Set([...(directives[name] || ["'self'"]), ...list])];
  return out;
}

// The <head> tags for a workspace page: the app ID and the signed-in user's email, so Privy's
// sign-in window opens with it filled in, plus the bundle itself.
function head(user, esc) {
  if (!appId() || !["client", "freelancer"].includes(user?.role)) return "";
  return `<meta name="vg-privy" content="${esc(appId())}" data-email="${esc(user.email || "")}"><script type="module" src="/assets/privy/wallet.js"></script>`;
}

module.exports = { appId, enabled: () => !!appId(), csp, head };
