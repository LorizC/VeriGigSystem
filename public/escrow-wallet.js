// Sepolia escrow in the browser (server side: chain-escrow.js, escrow.js, drop.js).
// Forms of jobs marked with [data-chain-job] go through MetaMask instead of a plain post:
//   1. prepare: the same form is posted with prepare=1; the server runs its usual checks and answers
//      with the transaction to sign (or, if no transaction is needed, finishes and redirects);
//   2. MetaMask switches to Sepolia, the transaction is dry-run (escrow-preview.js), then signed and mined;
//   3. confirm: the form is posted again with tx=<hash>; the server verifies it on-chain and saves it.
// ethers (public/ethers.umd.min.js, ~0.5 MB) loads only when a wallet step actually starts.
(() => {
  const ACTIONS = new Set(["create", "fund", "deliver", "revise", "accept", "dispute", "withdrawDispute",
    "claimAfterReview", "refundByFreelancer", "requestDrop", "agreeDrop", "cancelDrop"]);
  const NAMES = { 11155111: "Sepolia", 31337: "your local test chain" };
  const short = a => a ? a.slice(0, 6) + "…" + a.slice(-4) : "";
  // The linked wallet: MetaMask, or the email wallet (Privy) when body[data-wallet-kind="email"] (public/freelancer.js).
  const email = () => !!window.vgWallet?.email();
  const W = () => email() ? "your Privy email wallet" : "MetaMask";
  const mismatch = (current, expected, what) => email()
    ? `Your email wallet is ${short(current)}, but ${what} ${short(expected)}. Sign out of the email wallet and sign in with your VeriGig email, or link this wallet again.`
    : `MetaMask is on ${short(current)}, but ${what} ${short(expected)}. Switch accounts in MetaMask, then try again.`;
  const chainJobs = () => new Set([...document.querySelectorAll("[data-chain-job]")].map(e => e.dataset.chainJob));

  let library;
  const loadEthers = () => library ||= new Promise((resolve, reject) => {
    if (window.ethers) return resolve(window.ethers);
    const script = document.createElement("script");
    script.src = "/assets/ethers.umd.min.js";
    script.onload = () => window.ethers ? resolve(window.ethers) : reject(Error("The wallet library didn't start. Reload the page."));
    script.onerror = () => { library = null; reject(Error("Couldn't load the wallet library. Check your connection and reload the page.")); };
    document.head.append(script);
  });

  // A small progress popup: each step says what MetaMask is about to ask for.
  let box;
  function status(text, { error = false, link = null } = {}) {
    if (!box) {
      box = document.createElement("dialog");
      // Not a modal: a modal <dialog> sits in the browser's top layer, above Privy's and MetaMask's own
      // windows. This card is centered with an ordinary z-index, so their confirm windows open over it.
      box.className = "vg-modal vg-card-form vg-chain-box";
      box.setAttribute("aria-live", "polite");
      box.innerHTML = '<div class="vg-form-head"><div><small>Sepolia escrow</small><h2 data-chain-title></h2></div></div>' +
        '<p data-chain-text></p><p data-chain-link></p><div class="vg-form-actions"><button type="button" class="vg-btn" data-chain-close hidden>Close</button></div>';
      box.insertAdjacentHTML("beforeend", '<span class="vg-popup-bar" aria-hidden="true"><i data-chain-bar></i></span>');
      box.querySelector("[data-chain-close]").onclick = () => box.close();
      box.addEventListener("pointermove", event => {
        const r = box.getBoundingClientRect();
        if (event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom) box.dataset.paused = "1";
        else delete box.dataset.paused;
      });
      box.addEventListener("pointerleave", () => { delete box.dataset.paused; });
      box.addEventListener("close", () => clearInterval(box.timer));
      box.addEventListener("cancel", event => { if (box.dataset.busy) event.preventDefault(); });
      document.body.append(box);
    }
    box.querySelector("[data-chain-title]").textContent = error ? "That didn't go through" : email() ? "Working with your Privy email wallet" : "Working with MetaMask";
    box.querySelector("[data-chain-text]").textContent = text;
    const slot = box.querySelector("[data-chain-link]");
    slot.replaceChildren();
    if (link) {
      const { href, text = "View the transaction on Etherscan ↗" } = typeof link === "string" ? { href: link } : link;
      slot.append(Object.assign(document.createElement("a"), { href, textContent: text, ...(href.startsWith("https://metamask.app.link/") ? {} : { target: "_blank", rel: "noopener noreferrer" }) }));
    }
    box.querySelector("[data-chain-close]").hidden = false;
    box.querySelector("[data-chain-close]").textContent = error ? "Close" : "Hide";
    if (error) delete box.dataset.busy; else box.dataset.busy = "1";
    box.classList.toggle("is-error", error);
    if (!box.open) box.show();
    // Closes by itself after 5 seconds (paused while the pointer is on it), so it never covers the
    // wallet's own confirm window for long. Each new step restarts the countdown.
    clearInterval(box.timer);
    const bar = box.querySelector("[data-chain-bar]");
    let left = 50;
    bar.style.transform = "scaleX(1)";
    box.timer = setInterval(() => {
      if (box.dataset.paused) return;
      left -= 1;
      bar.style.transform = `scaleX(${Math.max(0, left / 50)})`;
      if (left <= 0) box.close();
    }, 100);
  }

  // 7.3e-9 reads badly: show tiny amounts as "less than 0.000001 Sepolia ETH (free test ETH)".
  function gasText(eth) {
    const value = Number(eth);
    if (!(value > 0)) return "free";
    if (value < 0.000001) return "less than 0.000001 Sepolia ETH";
    return `about ${value.toLocaleString(undefined, { maximumSignificantDigits: 2, maximumFractionDigits: 8 })} Sepolia ETH`;
  }

  function explain(error) {
    if (error?.code === 4001 || error?.code === "ACTION_REJECTED" || error?.info?.error?.code === 4001) return `You cancelled the request in ${W()}. Nothing was changed.`;
    if (email() && /reject|denied|cancel/i.test(error?.message || "")) return "You cancelled the request in your email wallet. Nothing was changed.";
    if (error?.code === -32002) return "MetaMask already has a request waiting. Open MetaMask to finish or cancel it, then try again.";
    return error?.reason || error?.shortMessage || error?.message || "Something went wrong. Refresh the page and try again.";
  }

  async function useChain(chainId) {
    if (email()) {
      // Privy switches the email wallet to Sepolia itself (wallet-kit/src/main.jsx).
      const ethers = await loadEthers();
      return { ethers, signer: await new ethers.BrowserProvider(await window.vgWallet.provider()).getSigner() };
    }
    const ethereum = window.ethereum;
    if (!ethereum?.request) throw Error("MetaMask wasn't found in this browser. Install MetaMask, then reload the page.");
    const hex = "0x" + Number(chainId).toString(16);
    try {
      await ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
    } catch (error) {
      // Sepolia missing from MetaMask: add it, then MetaMask switches to it.
      if (error?.code !== 4902 || Number(chainId) !== 11155111) throw error;
      await ethereum.request({ method: "wallet_addEthereumChain", params: [{ chainId: hex, chainName: "Sepolia",
        nativeCurrency: { name: "Sepolia ETH", symbol: "ETH", decimals: 18 },
        rpcUrls: ["https://ethereum-sepolia-rpc.publicnode.com"], blockExplorerUrls: ["https://sepolia.etherscan.io"] }] });
    }
    await ethereum.request({ method: "eth_requestAccounts" });
    const ethers = await loadEthers();
    return { ethers, signer: await new ethers.BrowserProvider(ethereum).getSigner() };
  }

  async function run(form, data) {
    const buttons = form.querySelectorAll("button");
    for (const b of buttons) b.disabled = true;
    let hash = null;
    const explorer = chainId => Number(chainId) === 11155111 && hash ? "https://sepolia.etherscan.io/tx/" + hash : null;
    let prep = null;
    try {
      status("Checking this step…");
      const first = new URLSearchParams(data);
      first.set("prepare", "1");
      const response = await fetch("/dashboard/jobs", { method: "POST", body: first, headers: { Accept: "application/json" } });
      if (!response.ok) throw Error((await response.text()).trim() || "This step isn't available right now. Refresh the page.");
      // No transaction needed (e.g. a drop with nothing locked): the server already finished the step.
      if (!(response.headers.get("content-type") || "").includes("application/json")) return location.assign(response.url);
      prep = await response.json();
      status(email() ? "Opening your email wallet…" : `Switching MetaMask to ${NAMES[prep.chainId] || "the escrow network"}…`);
      const { ethers, signer } = await useChain(prep.chainId);
      if (signer.address.toLowerCase() !== prep.wallet.toLowerCase())
        throw Error(mismatch(signer.address, prep.wallet, "this project's escrow uses your wallet"));
      if (prep.fn === "fund") {
        const token = new ethers.Contract(prep.token, ["function allowance(address,address) view returns (uint256)",
          "function approve(address,uint256) returns (bool)", "function balanceOf(address) view returns (uint256)"], signer);
        if (await token.balanceOf(prep.wallet) < BigInt(prep.amount))
          throw Error("Your wallet doesn't hold enough vCRD test credits for this deposit. Use Get test credits on your wallet card, then try again.");
        if (await token.allowance(prep.wallet, prep.escrow) < BigInt(prep.amount)) {
          status(`Step 1 of 2: allow the escrow contract to take this milestone's credits. Confirm in ${W()}.`);
          await (await token.approve(prep.escrow, prep.amount)).wait();
        }
      }
      const call = { to: prep.escrow, data: new ethers.Interface(prep.abi).encodeFunctionData(prep.fn, prep.args) };
      status("Checking the transaction on " + (NAMES[prep.chainId] || "the network") + "…");
      const check = await window.vgPreviewTransaction?.(data.get("csrf"), call);
      if (check && !check.ok) throw Error(check.reason || "The escrow contract would reject this transaction.");
      status((prep.fn === "fund" ? "Step 2 of 2: deposit the credits. " : "") + `Confirm the transaction in ${W()}.` +
        (check?.costEth ? ` Estimated gas: ${gasText(check.costEth)}.` : ""));
      const sentAt = Date.now();
      const tx = await signer.sendTransaction(call);
      hash = tx.hash;
      status("Waiting for the network to confirm the transaction. On Sepolia this usually takes 10 to 30 seconds.", { link: explorer(prep.chainId) });
      const receipt = await tx.wait();
      if (receipt?.status !== 1) throw Error("The transaction failed on-chain. Nothing was saved.");
      status("Saving to VeriGig…", { link: explorer(prep.chainId) });
      const second = new URLSearchParams(data);
      second.set("tx", tx.hash);
      second.set("sentAt", String(sentAt));
      const saved = await fetch("/dashboard/jobs", { method: "POST", body: second });
      if (!saved.ok) throw Error(((await saved.text()).trim() || "VeriGig couldn't save this step.") +
        " Your transaction is on the blockchain, and VeriGig's sync will record it shortly.");
      location.assign(saved.url);
    } catch (error) {
      // No wallet in a phone browser: offer to reopen this page inside the MetaMask app.
      const reopen = !window.ethereum && !email() && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
        ? { href: "https://metamask.app.link/dapp/" + location.host + location.pathname + location.search, text: "Open in MetaMask app" } : null;
      status(explain(error), { error: true, link: reopen || explorer(prep?.chainId) });
      for (const b of buttons) b.disabled = false;
    }
  }

  document.addEventListener("submit", event => {
    const form = event.target;
    if (event.defaultPrevented || !(form instanceof HTMLFormElement) || form.getAttribute("action") !== "/dashboard/jobs") return;
    const data = new FormData(form, event.submitter);
    if (!ACTIONS.has(data.get("action")) || !chainJobs().has(data.get("job"))) return;
    event.preventDefault();
    form.closest("dialog")?.close();
    if (!box?.dataset.busy) run(form, data);
  });

  // ---------- Wallet setup checklist (wallet card, [data-wallet-setup]) ----------
  // Each step says what's missing and offers the one button that fixes it. Built with textContent only.
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  // Opens this same page inside the MetaMask app's browser, where MetaMask works as on desktop.
  const inMetaMaskApp = () => "https://metamask.app.link/dapp/" + location.host + location.pathname + location.search;
  const FAUCET = "https://cloud.google.com/application/web3/faucet/ethereum/sepolia";
  const etherscan = (chainId, hash) => Number(chainId) === 11155111 && hash ? "https://sepolia.etherscan.io/tx/" + hash : null;

  // Test credits: TestCredit.faucet() mints 10,000 vCRD to the caller while it holds under 1,000.
  async function testCredits(panel) {
    let hash = null;
    try {
      status(email() ? "Opening your email wallet…" : "Switching MetaMask to Sepolia…");
      const { ethers, signer } = await useChain(panel.dataset.chainId);
      if (signer.address.toLowerCase() !== panel.dataset.linked.toLowerCase())
        throw Error(mismatch(signer.address, panel.dataset.linked, "your linked wallet is"));
      const token = new ethers.Contract(panel.dataset.token, ["function faucet()", "function balanceOf(address) view returns (uint256)"], signer);
      if (await token.balanceOf(signer.address) >= 1000n * 10n ** 6n)
        throw Error("You already hold at least 1,000 vCRD. The faucet tops up wallets that are running low.");
      status(`Confirm in ${W()} to receive 10,000 vCRD test credits. They have no cash value.`);
      const tx = await token.faucet();
      hash = tx.hash;
      status("Waiting for the network to confirm…", { link: etherscan(panel.dataset.chainId, hash) });
      await tx.wait();
      location.reload();
    } catch (error) {
      status(explain(error), { error: true, link: etherscan(panel.dataset.chainId, hash) });
    }
  }

  // Free gas from VeriGig's gas wallet (gas-drip.js): sent by the server, so MetaMask isn't involved.
  async function freeGas(panel) {
    status("Asking VeriGig to send Sepolia ETH to your wallet…");
    try {
      const response = await fetch("/dashboard/wallet/gas", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ csrf: panel.closest("[data-csrf]").dataset.csrf }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw Error(data.message || "Couldn't send gas right now. Try again in a minute.");
      status(`Sent ${data.amount} Sepolia ETH. It usually arrives within 30 seconds; this page refreshes then.`);
      setTimeout(() => location.reload(), 30000);
    } catch (error) {
      status(explain(error), { error: true });
    }
  }

  async function steps(panel) {
    const ethereum = email() ? null : window.ethereum;
    const linked = panel.dataset.linked;
    const wanted = "0x" + Number(panel.dataset.chainId).toString(16);
    const name = NAMES[panel.dataset.chainId] || "the escrow network";
    const list = [];
    if (email()) {
      // Email wallet: no extension, network or account steps. Privy keeps it on Sepolia.
      const wallet = window.vgEmailWallet;
      const loaded = wallet && await Promise.race([wallet.ready.then(() => true), new Promise(r => setTimeout(r, 15000, false))]);
      if (!loaded) list.push({ label: "Email wallet didn't load", detail: "Reload the page. If it keeps failing, check your connection or your browser's privacy blockers." });
      else {
        const { signedIn, address } = wallet.status();
        list.push(!signedIn || !address
          ? { label: "Sign in to your email wallet", detail: "Privy emails a code to your VeriGig email. Needed once per browser.", action: { text: "Sign in", run: () => wallet.connect() } }
          : address.toLowerCase() === (linked || "").toLowerCase() ? { label: "Email wallet signed in: " + short(address), done: true }
          : { label: "A different email wallet is signed in", detail: mismatch(address, linked, "your linked wallet is"), action: { text: "Sign out", run: () => wallet.logout() } });
      }
    } else if (!ethereum?.request) {
      list.push(mobile && !window.vgEmailWallet
        ? { label: "Open VeriGig in the MetaMask app", detail: "Phone browsers can't reach MetaMask. Open this page in the MetaMask app's own browser and sign in to VeriGig there.", link: { href: inMetaMaskApp(), text: "Open in MetaMask app" } }
        : linked
          // Linked earlier (another browser, profile or phone), but this browser has no MetaMask turned on here.
          ? { label: "MetaMask isn't available in this browser", detail: "Open VeriGig in the browser where MetaMask is installed, or turn the extension on for this site and reload.", link: { href: "https://metamask.io/download/", text: "Install MetaMask ↗", external: true } }
          : window.vgEmailWallet ? { label: "Choose a wallet", detail: "No MetaMask in this browser. Use No MetaMask? Use your email below: no extension or app needed. Or install MetaMask and reload.", link: { href: "https://metamask.io/download/", text: "Install MetaMask ↗", external: true } }
          : { label: "Install MetaMask", detail: "Add the MetaMask extension to this browser, create an account, then reload this page.", link: { href: "https://metamask.io/download/", text: "Install MetaMask ↗", external: true } });
    } else list.push({ label: "MetaMask is installed", done: true });
    list.push(linked ? { label: "Wallet linked: " + short(linked), done: true }
      : { label: "Link your wallet", detail: "Use Connect wallet below and sign the message. It costs nothing." });
    if (ethereum?.request) {
      const chainId = await ethereum.request({ method: "eth_chainId" }).catch(() => null);
      list.push(String(chainId).toLowerCase() === wanted ? { label: `MetaMask is on ${name}`, done: true }
        : { label: `Switch MetaMask to ${name}`, detail: "Escrow steps are signed on the test network, never with real ETH.",
            action: { text: `Switch to ${name}`, run: async () => { await useChain(panel.dataset.chainId); } } });
      if (linked) {
        const [current] = await ethereum.request({ method: "eth_accounts" }).catch(() => []);
        list.push(!current ? { label: "Let VeriGig see your MetaMask account", action: { text: "Connect", run: () => ethereum.request({ method: "eth_requestAccounts" }) } }
          : current.toLowerCase() === linked.toLowerCase() ? { label: "MetaMask is on your linked account", done: true }
          : { label: "Switch to your linked account", detail: `MetaMask is on ${short(current)}, but VeriGig expects ${short(linked)}. Pick that account in MetaMask.` });
      }
    }
    if (!linked) return list;
    const activity = await fetch("/dashboard/wallet/activity", { headers: { Accept: "application/json" } })
      .then(r => r.ok ? r.json() : null).catch(() => null);
    if (!activity) return [...list, { label: "Balances", detail: "Couldn't read your Sepolia balances right now. Refresh to try again." }];
    const eth = Number(activity.eth);
    list.push(!activity.lowGas ? { label: `Gas ready: ${eth.toFixed(4)} Sepolia ETH`, done: true }
      : activity.drip?.amount ? { label: "Get Sepolia ETH for gas", detail: `Each escrow step costs a little Sepolia ETH. One click and VeriGig sends ${activity.drip.amount} Sepolia ETH to your wallet, enough for many steps.`,
          action: { text: "Get free gas", run: () => freeGas(panel), keep: true } }
      // Email wallets never get sent to an outside faucet: VeriGig refills them (gas-drip.js).
      : email() ? { label: "Low on Sepolia ETH for gas", detail: activity.drip?.wait
          ? `You've had today's free gas. More is available after ${new Date(activity.drip.wait).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}.`
          : "You've used this account's free gas refills. Ask a VeriGig admin for more Sepolia ETH." }
      : { label: "Get Sepolia ETH for gas", detail: `You have ${eth.toFixed(4)} Sepolia ETH; each escrow step costs a little. Get more free from a faucet.`,
          link: { href: FAUCET, text: "Open a Sepolia faucet ↗", external: true } });
    if (panel.dataset.role === "client" && panel.dataset.token && activity.token) {
      const balance = Number(activity.token.balance);
      list.push(balance >= 1000 ? { label: `Test credits ready: ${balance.toLocaleString()} ${activity.token.symbol}`, done: true }
        : { label: "Get test credits for deposits", detail: "10,000 free vCRD to fund milestones. They have no cash value.",
            action: { text: "Get test credits", run: () => testCredits(panel), keep: true } });
    }
    return list;
  }

  // Compact: finished steps collapse into one line of ticks; the next step shows its explanation and
  // button; later steps show only their name (and button), so the card stays short.
  async function showSetup(panel) {
    const list = await steps(panel);
    const done = list.filter(step => step.done), todo = list.filter(step => !step.done);
    const ol = panel.querySelector("[data-setup-steps]");
    ol.replaceChildren(...todo.map((step, index) => {
      const li = document.createElement("li");
      li.className = index === 0 ? "is-todo is-next" : "is-todo";
      const mark = document.createElement("i");
      mark.textContent = String(done.length + index + 1);
      mark.setAttribute("aria-hidden", "true");
      const body = document.createElement("div");
      body.append(Object.assign(document.createElement("b"), { textContent: step.label }));
      if (step.detail && index === 0) body.append(Object.assign(document.createElement("small"), { textContent: step.detail }));
      if (step.link) body.append(Object.assign(document.createElement("a"), { className: "vg-btn small light", href: step.link.href,
        textContent: step.link.text, ...(step.link.external && { target: "_blank", rel: "noopener noreferrer" }) }));
      if (step.action) {
        const button = Object.assign(document.createElement("button"), { type: "button", className: index === 0 ? "vg-btn small" : "vg-btn small light", textContent: step.action.text });
        button.addEventListener("click", async () => {
          button.disabled = true;
          try {
            await step.action.run();
            if (!step.action.keep) await showSetup(panel);
          } catch (error) {
            status(explain(error), { error: true });
          } finally { button.disabled = false; }
        });
        body.append(button);
      }
      li.append(mark, body);
      return li;
    }));
    let ticks = panel.querySelector("[data-setup-done]");
    if (!ticks) {
      ticks = Object.assign(document.createElement("p"), { className: "vg-setup-done" });
      ticks.dataset.setupDone = "";
      ol.before(ticks);
    }
    ticks.replaceChildren(...done.map(step => Object.assign(document.createElement("span"), { textContent: "✓ " + step.label })));
    ticks.hidden = !done.length;
    const heading = panel.querySelector("h3");
    heading.textContent = todo.length ? `Ready for escrow · ${done.length} of ${list.length} done` : "Ready for escrow ✓";
    panel.style.setProperty("--done", list.length ? done.length / list.length : 1);
    panel.classList.toggle("is-ready", !todo.length);
    panel.hidden = false;
  }

  for (const panel of document.querySelectorAll("[data-wallet-setup]")) {
    let watching = false;
    const watch = () => {
      if (watching || !window.ethereum?.on) return;
      watching = true;
      window.ethereum.on("chainChanged", () => showSetup(panel));
      window.ethereum.on("accountsChanged", () => showSetup(panel));
    };
    showSetup(panel);
    watch();
    window.addEventListener("vg-email-wallet", () => { if (email() || !panel.dataset.linked) showSetup(panel); });
    // MetaMask can inject after this script runs; it then fires "ethereum#initialized". Check again then,
    // and once more shortly after, so the list doesn't keep saying MetaMask is missing.
    if (!window.ethereum) {
      const again = () => { if (window.ethereum && !watching) { watch(); showSetup(panel); } };
      window.addEventListener("ethereum#initialized", again, { once: true });
      setTimeout(again, 3000);
    }
  }
})();
