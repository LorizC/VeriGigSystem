// VeriGig email wallet: a Privy embedded wallet for users without MetaMask.
// The pages are server-rendered, so this mounts a tiny React root with no visible UI of its own
// (Privy draws its sign-in and confirmation windows) and exposes window.vgEmailWallet:
//   ready            Promise, resolves once Privy has loaded
//   status()         { signedIn, email, address }
//   connect()        signs in with the VeriGig email if needed; resolves to the wallet address
//   provider()       connect(), switch to Sepolia, then the wallet's EIP-1193 provider
//   logout()
// A "vg-email-wallet" event fires on window whenever the status changes.
import { createRoot } from "react-dom/client";
import { useEffect } from "react";
import { PrivyProvider, usePrivy, useLogin, useWallets } from "@privy-io/react-auth";
import { sepolia } from "viem/chains";

const meta = document.querySelector('meta[name="vg-privy"]');
const appId = meta?.content || "";
const expected = (meta?.dataset.email || "").trim().toLowerCase();

let live = null;              // latest values from the React tree
let markReady;
const ready = new Promise(resolve => { markReady = resolve; });
const waiters = new Set();    // connect() calls waiting for sign-in and the wallet

function snapshot() {
  return { signedIn: !!live?.authenticated, email: live?.email || "", address: live?.wallet?.address || "" };
}

function settle() {
  for (const waiter of [...waiters]) {
    if (live?.authenticated && live.wallet) { waiters.delete(waiter); waiter.resolve(live.wallet); }
  }
}

function fail(error) {
  for (const waiter of [...waiters]) { waiters.delete(waiter); waiter.reject(error); }
}

function Bridge() {
  const { ready: privyReady, authenticated, user, logout } = usePrivy();
  const { wallets, ready: walletsReady } = useWallets();
  const { login } = useLogin({
    onError: error => fail(Object.assign(Error(error === "exited_auth_flow" || String(error).includes("exited")
      ? "You closed the email sign-in. Nothing was changed." : "Email sign-in didn't finish. Try again."), { code: 4001 })),
  });
  const wallet = wallets.find(w => w.walletClientType === "privy") || null;
  const email = (user?.email?.address || "").toLowerCase();
  live = { authenticated, email, wallet, login, logout };
  const ok = privyReady && walletsReady;
  useEffect(() => {
    if (!ok) return;
    markReady();
    settle();
    window.dispatchEvent(new CustomEvent("vg-email-wallet", { detail: snapshot() }));
  }, [ok, authenticated, email, wallet?.address]);
  return null;
}

async function connect() {
  await ready;
  // Another VeriGig account signed in to the email wallet on this browser before: start over.
  if (live.authenticated && expected && live.email && live.email !== expected) await live.logout();
  const found = new Promise((resolve, reject) => {
    const waiter = { resolve, reject };
    waiters.add(waiter);
    setTimeout(() => { if (waiters.delete(waiter)) reject(Error("The email wallet took too long to open. Reload the page and try again.")); }, 10 * 60000);
  });
  if (!live.authenticated) live.login({ loginMethods: ["email"], ...(expected && { prefill: { type: "email", value: expected } }) });
  else settle();
  const wallet = await found;
  if (expected && live.email && live.email !== expected) {
    await live.logout();
    throw Error(`Sign in to the email wallet with your VeriGig email (${expected}).`);
  }
  return wallet;
}

async function provider() {
  const wallet = await connect();
  await wallet.switchChain(sepolia.id);
  return wallet.getEthereumProvider();
}

if (appId) {
  window.vgEmailWallet = {
    ready,
    status: snapshot,
    connect: async () => (await connect()).address,
    provider,
    logout: async () => { await ready; if (live.authenticated) await live.logout(); },
  };
  const root = document.createElement("div");
  root.id = "vg-privy-root";
  document.body.append(root);
  createRoot(root).render(
    <PrivyProvider appId={appId} config={{
      loginMethods: ["email"],
      defaultChain: sepolia,
      supportedChains: [sepolia],
      embeddedWallets: { ethereum: { createOnLogin: "users-without-wallets" }, showWalletUIs: true },
      appearance: { theme: "light", accentColor: "#2563eb", landingHeader: "VeriGig email wallet",
        loginMessage: "Secured by Privy. Use your VeriGig email; your wallet is created the first time." },
    }}>
      <Bridge />
    </PrivyProvider>);
}
