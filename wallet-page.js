// The MetaMask Wallet page for clients (Funding Wallet) and freelancers (Payout Wallet):
// the linked address, live Sepolia balances (filled in by public/wallet-page.js), escrow totals
// and every escrow transaction recorded on the user's projects.
const privacy = require("./market-privacy");
const chain = require("./chain-escrow");
const alchemy = require("./alchemy");
const { short } = require("./wallet");

const zone = "Asia/Manila";
const pattern = /^0x[0-9a-fA-F]{40}$/;

// Turns each job's escrow history into money movements. Amounts are in hundredths of a credit.
// A deposit is the locked balance going up; a settlement is it going down, split into the part
// released to the freelancer and the part refunded to the client.
function movements(job) {
  const rows = [];
  let before = 0;
  for (const [index, entry] of (job.chain || []).entries()) {
    const locked = entry.locked || 0;
    const base = { job, entry, index, at: entry.at, hash: entry.hash, block: entry.block, address: entry.address,
      network: entry.network || job.network || "", fee: entry.feePaid || 0 };
    if (locked > before) rows.push({ ...base, kind: "deposit", amount: locked - before, redeploy: entry.action === "fund" && index > 1 && before === 0 && (job.chain[index - 1]?.refunded || 0) > 0 });
    if (locked < before) {
      if (entry.released > 0) rows.push({ ...base, kind: "release", amount: entry.released });
      if (entry.refunded > 0) rows.push({ ...base, kind: "refund", amount: entry.refunded });
    }
    before = locked;
  }
  return rows;
}

// limit: how many movements to keep (the page keeps 200, the dashboard card 5).
async function load(Job, user, limit = 200) {
  const client = user.role === "client";
  const side = client ? "owner" : "worker";
  const jobs = await Job.find({ [side]: user.id, "chain.0": { $exists: true } })
    .select("title parent owner worker currency chain network clientWallet workerWallet state")
    .sort({ updatedAt: -1, _id: -1 }).limit(400).lean();
  const rows = jobs.flatMap(movements).sort((a, b) => new Date(b.at) - new Date(a.at) || b.index - a.index);
  const sum = kind => rows.filter(row => row.kind === kind).reduce((total, row) => total + row.amount, 0);
  const locked = jobs.reduce((total, job) => total + (job.chain.at(-1)?.locked || 0), 0);
  const people = [...new Set(jobs.map(job => client ? job.worker : job.owner).filter(Boolean))];
  const names = await privacy.profiles(Job, user, people);
  const currency = jobs.find(job => job.currency)?.currency || "PHP";
  const onchainJobs = jobs.filter(job => job.network).length;
  return {
    client, currency, names, rows: rows.slice(0, limit), total: rows.length, onchainJobs,
    sums: { locked, deposited: sum("deposit"), released: sum("release"), refunded: sum("refund"),
      deposits: rows.filter(row => row.kind === "deposit").length, releases: rows.filter(row => row.kind === "release").length,
      refunds: rows.filter(row => row.kind === "refund").length,
      active: jobs.filter(job => (job.chain.at(-1)?.locked || 0) > 0).length },
  };
}

function render(ctx) {
  const { user, csrf, esc, extra } = ctx;
  const fp = require("./freelancer-pages");
  const { pill, intro } = fp.helpers;
  const { credits, walletCard } = fp;
  const data = extra.wallet;
  const { client, currency, sums, rows, names } = data;
  const address = user.wallet?.address;
  const onchain = chain.enabled();
  const explorer = chain.CHAIN_ID === 11155111 ? "https://sepolia.etherscan.io" : "";
  const addressUrl = value => explorer && pattern.test(value || "") ? `${explorer}/address/${value}` : "";
  const when = value => value ? new Date(value).toLocaleString("en-PH", { timeZone: zone, month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "";
  const day = value => value ? new Date(value).toLocaleDateString("en-PH", { timeZone: zone, dateStyle: "medium" }) : "";
  const title = client ? "MetaMask Funding Wallet" : "MetaMask Payout Wallet";
  const pesos = value => Math.round((value || 0) / 100);
  const counter = (value, label, detail, tone, i) => `<div class="vg-card vg-metric vg-wp-rise" style="--i:${i}">
    ${label}<strong data-count="${pesos(value)}" data-currency="${esc(currency)}">${credits(value, currency)}</strong>${pill(detail, tone)}</div>`;
  const other = row => {
    const id = client ? row.job.worker : row.job.owner;
    return names.get(id)?.name || (client ? "Freelancer" : "Client");
  };
  // How each movement reads from this user's side, with the direction its amount is shown in.
  const views = client
    ? { deposit: ["Deposit locked in escrow", "out", "↑"], release: ["Released to freelancer", "neutral", "→"], refund: ["Refunded to you", "in", "↓"] }
    : { deposit: ["Locked in escrow for you", "neutral", "🔒"], release: ["Payout released to you", "in", "↓"], refund: ["Refunded to the client", "neutral", "↺"] };
  const sign = { in: "+", out: "−", neutral: "" };
  const kindName = { deposit: "Deposits", release: client ? "Releases" : "Payouts", refund: "Refunds" };
  const tx = (row, i) => {
    const [label, direction, glyph] = views[row.kind];
    const live = row.network === "sepolia" && /^0x[0-9a-fA-F]{64}$/.test(row.hash || "");
    const link = live ? chain.explorerTx(row.hash) : "";
    const contract = addressUrl(row.address);
    const party = other(row);
    const fromWallet = client ? row.job.clientWallet : row.job.workerWallet;
    const search = [label, row.job.title, party, row.hash].join(" ").toLowerCase();
    return `<li class="vg-tx-item" data-kind="${row.kind}" data-search="${esc(search)}" ${i >= 5 ? "data-later hidden" : ""}>
      <details class="vg-tx">
        <summary>
          <span class="vg-tx-icon" data-dir="${direction}" aria-hidden="true">${glyph}</span>
          <span class="vg-tx-main"><b>${esc(label)}${row.redeploy ? " · re-locked" : ""}</b>
            <small title="${esc(row.job.title)}">${esc(row.job.title)}</small>
            <small>${esc(party)} · ${when(row.at)}</small></span>
          <span class="vg-tx-side"><strong data-dir="${direction}">${sign[direction]}${credits(row.amount, row.job.currency || currency)}</strong>
            ${pill(live ? "Sepolia" : "Test chain", live ? "blue" : "")}</span>
          <span class="vg-tx-chevron" aria-hidden="true">›</span>
        </summary>
        <dl class="vg-tx-details">
          <div><dt>Status</dt><dd>✓ Confirmed${row.block != null ? " in block " + Number(row.block).toLocaleString("en-PH") : ""}</dd></div>
          <div><dt>Transaction</dt><dd><code>${esc(row.hash || "—")}</code></dd></div>
          <div><dt>Escrow contract</dt><dd>${row.address ? contract ? `<a href="${contract}" target="_blank" rel="noopener noreferrer"><code>${esc(short(row.address))}</code> ↗</a>` : `<code>${esc(short(row.address))}</code>` : "—"}</dd></div>
          ${fromWallet ? `<div><dt>${client ? "Your wallet" : "Your payout wallet"}</dt><dd><code title="${esc(fromWallet)}">${esc(short(fromWallet))}</code></dd></div>` : ""}
          <div><dt>${client ? "Freelancer" : "Client"}</dt><dd>${esc(party)}</dd></div>
          ${row.fee ? `<div><dt>Platform fee</dt><dd>${credits(row.fee, row.job.currency || currency)}</dd></div>` : ""}
          <div><dt>Network</dt><dd>${live ? "Ethereum Sepolia test network" : "VeriGig test chain (simulated)"}</dd></div>
        </dl>
        <div class="vg-tx-links">
          <a class="vg-btn light small" href="/dashboard/${["Completed", "Resolved", "Dropped", "Refunded"].includes(row.job.state) ? client ? "postings" : "projects" : "contracts"}">Open project</a>
          ${link ? `<a class="vg-btn small" href="${esc(link)}" target="_blank" rel="noopener noreferrer">View on Etherscan ↗</a>` : ""}
        </div>
      </details>
    </li>`;
  };
  const chips = ["all", "deposit", "release", "refund"].map(kind => {
    const count = kind === "all" ? rows.length : rows.filter(row => row.kind === kind).length;
    return `<button type="button" class="vg-chip" data-tx-filter="${kind}" aria-pressed="${kind === "all"}">${kind === "all" ? "All" : kindName[kind]} <span>${count}</span></button>`;
  }).join("");
  const history = `<article class="vg-card vg-wp-history vg-wp-rise" style="--i:5" data-tx-list>
    <div class="vg-rowline vg-between"><div><h2>Escrow transaction history</h2>
      <p class="vg-hint">Every deposit, release and refund on your ${client ? "projects" : "work"}${data.total > rows.length ? `, newest ${rows.length} of ${data.total}` : ""}. Select one for its details.</p></div></div>
    ${rows.length ? `<div class="vg-wp-tools">
      <div class="vg-chips" role="group" aria-label="Filter transactions">${chips}</div>
      <label class="vg-wp-search"><span class="sr-only">Search transactions</span>
        <input type="search" placeholder="Search project, name or hash" data-tx-search maxlength="80" autocomplete="off"></label>
    </div>
    <ol class="vg-tx-list" aria-live="polite">${rows.map(tx).join("")}</ol>
    <p class="vg-empty vg-tx-none" data-tx-none hidden>No transactions match this filter.</p>
    ${rows.length > 5 ? `<nav class="vg-tx-pager" aria-label="Transaction pages" data-tx-pager>
      <button type="button" class="vg-btn light small" data-tx-page="prev" aria-label="Previous page">‹ Previous</button>
      <span class="vg-tx-pages" data-tx-pages></span>
      <button type="button" class="vg-btn light small" data-tx-page="next" aria-label="Next page">Next ›</button>
    </nav>
    <p class="vg-hint vg-tx-range" data-tx-range></p>` : ""}` :
      `<div class="vg-empty-card"><span aria-hidden="true">🧾</span><b>No escrow transactions yet</b>
        <p>${client ? "When you fund a milestone, the deposit and every later release or refund appear here." : "When a client funds a milestone for you, the deposit and your payouts appear here."}</p>
        <a class="vg-btn" href="${client ? "/dashboard/talent" : "/dashboard/board"}">${client ? "Find Verified Talent" : "Find Projects"}</a></div>`}
  </article>`;
  const skeleton = n => Array.from({ length: n }, () => '<div class="vg-skel-row"><i class="vg-skel vg-skel-dot"></i><span><i class="vg-skel"></i><i class="vg-skel short"></i></span><i class="vg-skel amount"></i></div>').join("");
  const liveReady = address && alchemy.configured();
  const live = address ? `<article class="vg-card vg-wp-live vg-wp-rise" style="--i:6" ${liveReady ? "data-live-transfers" : ""}>
    <div class="vg-rowline vg-between"><div><h2>On-chain wallet activity</h2>
      <p class="vg-hint">Recent Sepolia ETH and test-credit transfers to and from this address, read from the blockchain.</p></div>
      ${addressUrl(address) ? `<a class="vg-link" href="${addressUrl(address)}" target="_blank" rel="noopener noreferrer">All on Etherscan ↗</a>` : ""}</div>
    <div data-live-list>${liveReady ? skeleton(4) : '<p class="vg-empty">Live blockchain data isn\'t set up on this server.</p>'}</div>
  </article>` : "";
  // Connect / Switch / Disconnect here reuse the wallet-linking script in public/freelancer.js ([data-wallet] inside [data-csrf]).
  const connect = `<div class="vg-wp-connect">
      <button type="button" class="vg-wp-cta${address ? " light" : ""}" data-wallet="connect">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 8V5H5a2 2 0 0 0 0 4h16v12H5a2 2 0 0 1-2-2V7 M21 13h-6v4h6"/></svg>${address ? "Switch wallet" : "Connect MetaMask"}</button>
      ${address ? '<button type="button" class="vg-wp-cta ghost" data-wallet="unlink">Disconnect</button>' : ""}
    </div>
    <p class="vg-wp-wstatus" role="status" data-wallet-status></p>`;
  const hero = `<article class="vg-card vg-wp-hero vg-wp-rise" style="--i:0" data-csrf="${csrf}" ${liveReady ? "data-live" : ""}>
    <div class="vg-wp-hero-top">
      <span class="vg-wp-fox" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20 8V5H5a2 2 0 0 0 0 4h16v12H5a2 2 0 0 1-2-2V7 M21 13h-6v4h6"/></svg></span>
      <div><small>${client ? "Funding wallet" : "Payout wallet"} · ${onchain ? "Ethereum Sepolia" : "Simulated escrow"}</small>
        <b>${address ? "MetaMask connected" : "No wallet linked"}</b></div>
      ${address ? '<span class="vg-wp-status"><i></i>Connected</span>' : '<span class="vg-wp-status off"><i></i>Not linked</span>'}
    </div>
    ${address ? `<div class="vg-wp-address">
        <code title="${esc(address)}">${esc(address)}</code>
        <button type="button" class="vg-wp-copy" data-copy="${esc(address)}" aria-label="Copy wallet address">Copy</button>
        ${addressUrl(address) ? `<a class="vg-wp-copy" href="${addressUrl(address)}" target="_blank" rel="noopener noreferrer">Etherscan ↗</a>` : ""}
      </div>
      <p class="vg-wp-linked">Linked ${day(user.wallet.linkedAt) || "earlier"} · ${esc(short(address))}</p>` :
      `<p class="vg-wp-linked">${client ? "Link MetaMask to fund milestones" : "Link MetaMask to receive payouts"}${onchain ? " on the Sepolia escrow" : " recorded against your address"}. Connecting only signs a message: it never sends a transaction or costs gas.</p>`}
    ${connect}
    <div class="vg-wp-balances">
      <div><small>Sepolia ETH (gas)</small><b data-live-eth>${liveReady ? '<i class="vg-skel"></i>' : "—"}</b></div>
      <div><small>Test credits</small><b data-live-token>${liveReady ? '<i class="vg-skel"></i>' : "—"}</b></div>
      <div><small>Locked in escrow</small><b>${credits(sums.locked, currency)}</b></div>
    </div>
    <p class="vg-wp-warn" data-live-warn hidden>Your Sepolia ETH is low. Each escrow step needs a little gas: add some from the setup checklist or a Sepolia faucet.</p>
  </article>`;
  const metrics = client ? [
    counter(sums.locked, "In escrow now", `${sums.active} active ${sums.active === 1 ? "milestone" : "milestones"}`, "mint", 1),
    counter(sums.deposited, "Total deposited", `${sums.deposits} ${sums.deposits === 1 ? "deposit" : "deposits"}`, "blue", 2),
    counter(sums.released, "Released to freelancers", `${sums.releases} ${sums.releases === 1 ? "release" : "releases"}`, "violet", 3),
    counter(sums.refunded, "Refunded to you", `${sums.refunds} ${sums.refunds === 1 ? "refund" : "refunds"}`, "gold", 4),
  ] : [
    counter(sums.locked, "Locked for you", `${sums.active} active ${sums.active === 1 ? "milestone" : "milestones"}`, "mint", 1),
    counter(sums.released, "Total paid out", `${sums.releases} ${sums.releases === 1 ? "payout" : "payouts"}`, "violet", 2),
    counter(sums.deposited, "Deposited for your work", `${sums.deposits} ${sums.deposits === 1 ? "deposit" : "deposits"}`, "blue", 3),
    counter(sums.refunded, "Refunded to clients", `${sums.refunds} ${sums.refunds === 1 ? "refund" : "refunds"}`, "gold", 4),
  ];
  // Not linked yet: a numbered how-to. public/wallet-page.js ticks steps off as MetaMask is found,
  // unlocked and on the right network; the last step's button links the wallet (public/freelancer.js).
  const step = (key, title, text, action = "") => `<li data-step="${key}"><span class="vg-cs-mark" aria-hidden="true"></span>
      <div><b>${title}</b><p>${text}</p>${action}</div></li>`;
  const connectSteps = `<article class="vg-card vg-connect-steps" data-csrf="${csrf}" data-connect-steps data-chain="${onchain ? "0x" + chain.CHAIN_ID.toString(16) : ""}">
    <div class="vg-rowline vg-between"><h2>Connect your wallet</h2><span class="vg-pill gold" data-cs-count>${onchain ? 5 : 4} steps</span></div>
    <p class="vg-hint">${client ? "Link MetaMask once so your escrow deposits can come from it." : "Link MetaMask once so clients' escrow payouts can be sent to it."} It takes about two minutes.</p>
    <ol class="vg-cs-list">
      ${step("install", "Install MetaMask", "Add the MetaMask extension to Chrome, Edge, Firefox or Brave. On a phone, use the MetaMask app and open VeriGig in its built-in browser.",
        '<a class="vg-btn light small" data-cs-install href="https://metamask.io/download/" target="_blank" rel="noopener noreferrer">Get MetaMask ↗</a>')}
      ${step("account", "Create or unlock your account", "Open MetaMask, create a wallet (or import yours) and unlock it with your password. Write your Secret Recovery Phrase down offline: never share it, not even with VeriGig.")}
      ${onchain ? step("network", "Switch to the Sepolia test network", "VeriGig's escrow runs on Sepolia, a free Ethereum test network. Test ETH and credits have no cash value.",
        '<button type="button" class="vg-btn light small" data-cs-network>Switch to Sepolia</button>') : ""}
      ${step("connect", "Connect MetaMask to VeriGig", "Press the button and choose the account to use. MetaMask asks you to approve the connection.",
        '<div class="vg-cs-actions"><button type="button" class="vg-btn small" data-wallet="connect">Connect MetaMask</button><button type="button" class="vg-btn light small vg-wallet-phone" data-handoff-qr hidden><span aria-hidden="true">📱</span> Continue on your phone</button></div>')}
      ${step("sign", "Sign the link message", "MetaMask shows a message naming your VeriGig account. Signing it proves the wallet is yours. It never sends a transaction or costs gas.")}
    </ol>
    <p class="vg-hint vg-cs-status" role="status" data-wallet-status></p>
    ${onchain ? `<p class="vg-hint vg-cs-after">${client ? "After linking, the checklist here helps you get free Sepolia ETH for gas and test credits to fund milestones." : "After linking, the checklist here helps you get a little free Sepolia ETH for gas."}</p>` : ""}
  </article>`;
  const contract = pattern.test(process.env.ESCROW_ADDRESS || "") ? process.env.ESCROW_ADDRESS : "";
  const token = pattern.test(process.env.TOKEN_ADDRESS || "") ? process.env.TOKEN_ADDRESS : "";
  const network = `<article class="vg-card vg-wp-rise" style="--i:8"><h2>Network &amp; contracts</h2>
    <dl class="vg-wp-facts">
      <div><dt>Network</dt><dd>${onchain ? `Ethereum Sepolia (chain ${chain.CHAIN_ID})` : "VeriGig test chain (simulated)"}</dd></div>
      ${onchain && contract ? `<div><dt>Escrow contract</dt><dd>${addressUrl(contract) ? `<a href="${addressUrl(contract)}" target="_blank" rel="noopener noreferrer"><code>${short(contract)}</code> ↗</a>` : `<code>${short(contract)}</code>`}</dd></div>` : ""}
      ${onchain && token ? `<div><dt>Test credit token</dt><dd>${addressUrl(token) ? `<a href="${addressUrl(token)}" target="_blank" rel="noopener noreferrer"><code>${short(token)}</code> ↗</a>` : `<code>${short(token)}</code>`}</dd></div>` : ""}
      <div><dt>Projects on Sepolia</dt><dd>${data.onchainJobs}</dd></div>
      <div><dt>Cash value</dt><dd>None: test credits only</dd></div>
    </dl></article>`;
  const steps = client
    ? ["Link MetaMask and switch it to Sepolia.", "Hire a freelancer: each milestone gets its own escrow deal.", "Fund a milestone: your test credits lock in the escrow contract.", "Approve the work: the contract releases the credits to the freelancer."]
    : ["Link MetaMask so clients can see your payout address.", "A client hires you and funds a milestone in escrow.", "Submit your deliverable and request the payout.", "When the client approves, the contract releases the credits to this wallet."];
  const how = `<article class="vg-card vg-wp-rise" style="--i:9"><h2>How this wallet is used</h2>
    <ol class="vg-steps-list">${steps.map(step => `<li>${step}</li>`).join("")}</ol></article>`;
  const safety = `<article class="vg-card vg-wp-safety vg-wp-rise" style="--i:10"><h2>Stay safe</h2>
    <ul><li>VeriGig never asks for your secret recovery phrase or private key.</li>
      <li>Linking only signs a message. It never sends a transaction or costs gas.</li>
      <li>Check the amount and the escrow contract in MetaMask before you confirm a step.</li></ul></article>`;
  return `<section class="vg-home vg-page vg-walletpage" data-wallet-page>
    ${intro(title, client ? "The MetaMask wallet your escrow deposits come from, its live balances, and every deposit, release and refund on your projects."
      : "The MetaMask wallet your escrow payouts go to, its live balances, and every deposit and payout on your work.",
      pill(onchain ? "Sepolia test network" : "Simulated escrow · Test credits", "mint"))}
    <div class="vg-columns">
      <div class="vg-wp-main">
        ${hero}
        <div class="vg-metrics">${metrics.join("")}</div>
        ${history}
        ${live}
      </div>
      <div class="vg-side">
        <div class="vg-wp-rise" style="--i:7">${address ? walletCard(user, csrf, esc, { title: "Manage wallet", client, activity: false, link: false }) : connectSteps}</div>
        ${network}${how}${safety}
      </div>
    </div>
    <p class="vg-wp-toast" role="status" data-wp-toast></p>
  </section>
  <script defer src="/assets/wallet-page.js"></script>`;
}

// Dashboard card: the five latest escrow transactions, linking to the Wallet page.
// tab: the dashboard tab it belongs to, so it hides with the rating card on the other tab.
function recent(ctx, data, tab = "") {
  if (!data) return "";
  const { esc } = ctx;
  const { credits } = require("./freelancer-pages");
  const client = data.client;
  const views = client
    ? { deposit: ["Deposit locked in escrow", "out", "↑"], release: ["Released to freelancer", "neutral", "→"], refund: ["Refunded to you", "in", "↓"] }
    : { deposit: ["Locked in escrow for you", "neutral", "🔒"], release: ["Payout released to you", "in", "↓"], refund: ["Refunded to the client", "neutral", "↺"] };
  const sign = { in: "+", out: "−", neutral: "" };
  const when = value => value ? new Date(value).toLocaleDateString("en-PH", { timeZone: zone, month: "short", day: "numeric", year: "numeric" }) : "";
  const rows = data.rows.slice(0, 5).map(row => {
    const [label, direction, glyph] = views[row.kind];
    const party = data.names.get(client ? row.job.worker : row.job.owner)?.name || (client ? "Freelancer" : "Client");
    return `<a class="vg-recent-tx" href="/dashboard/wallet">
      <span class="vg-tx-icon" data-dir="${direction}" aria-hidden="true">${glyph}</span>
      <span class="vg-tx-main"><b>${esc(label)}</b><small title="${esc(row.job.title)}">${esc(row.job.title)}</small><small>${esc(party)} · ${when(row.at)}</small></span>
      <strong data-dir="${direction}">${sign[direction]}${credits(row.amount, row.job.currency || data.currency)}</strong></a>`;
  }).join("");
  return `<article class="vg-card vg-recent-card"${tab ? ` data-feed-only="${tab}"` : ""}><div class="vg-rowline vg-between"><h2>Recent transactions</h2>
      <a class="vg-link" href="/dashboard/wallet">View all →</a></div>
    ${rows ? `<div class="vg-recent-list">${rows}</div>` : `<p class="vg-empty">No escrow transactions yet. ${client ? "Deposits, releases and refunds appear here once you fund a milestone." : "Deposits and payouts appear here once a client funds a milestone for you."}</p>`}
  </article>`;
}

module.exports = { load, render, movements, recent };
