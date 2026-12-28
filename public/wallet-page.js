(() => {
  // MetaMask Wallet page (wallet-page.js): count-up totals, copy address, transaction filters,
  // and live Sepolia balances and transfers that replace the skeletons once they load.
  // Live data comes from the blockchain, so it is only ever written with textContent.
  const page = document.querySelector("[data-wallet-page]");
  if (!page) return;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- Count-up totals ----------
  const format = (value, currency) => {
    try { return Number(value).toLocaleString("en-PH", { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 0 }); }
    catch { return String(Math.round(value)); }
  };
  for (const node of page.querySelectorAll("[data-count]")) {
    const target = Number(node.dataset.count) || 0;
    if (still || target <= 0) continue;
    const currency = node.dataset.currency || "PHP";
    const start = performance.now() + 120;
    const length = 900;
    node.textContent = format(0, currency);
    const step = now => {
      const t = Math.min(Math.max((now - start) / length, 0), 1);
      node.textContent = format(target * (1 - Math.pow(1 - t, 3)), currency);
      if (t < 1) requestAnimationFrame(step);
      else node.textContent = format(target, currency);
    };
    requestAnimationFrame(step);
  }

  // ---------- Copy address ----------
  const toast = page.querySelector("[data-wp-toast]");
  let timer;
  const say = text => {
    toast.textContent = text;
    toast.classList.add("is-on");
    clearTimeout(timer);
    timer = setTimeout(() => toast.classList.remove("is-on"), 2200);
  };
  for (const button of page.querySelectorAll("button[data-copy]")) {
    button.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(button.dataset.copy);
        button.textContent = "Copied ✓";
        button.classList.add("is-done");
        say("Wallet address copied");
        setTimeout(() => { button.textContent = "Copy"; button.classList.remove("is-done"); }, 1600);
      } catch { say("Couldn't copy. Select the address and copy it instead."); }
    });
  }

  // ---------- Transaction filters, search and pages ----------
  const list = page.querySelector("[data-tx-list]");
  if (list) {
    const size = 5;
    const items = [...list.querySelectorAll(".vg-tx-item")];
    const none = list.querySelector("[data-tx-none]");
    const pager = list.querySelector("[data-tx-pager]");
    const numbers = list.querySelector("[data-tx-pages]");
    const range = list.querySelector("[data-tx-range]");
    const search = list.querySelector("[data-tx-search]");
    let kind = "all", current = 1, first = true;
    // Page numbers with gaps: 1 … 4 5 6 … 12
    const pagesAround = (n, total) => {
      const keep = new Set([1, total, n - 1, n, n + 1].filter(p => p >= 1 && p <= total));
      const out = [];
      [...keep].sort((a, b) => a - b).forEach((p, i, all) => { if (i && p - all[i - 1] > 1) out.push("…"); out.push(p); });
      return out;
    };
    const apply = (scroll = false) => {
      const q = (search?.value || "").trim().toLowerCase();
      const matches = items.filter(item => (kind === "all" || item.dataset.kind === kind) && (!q || item.dataset.search.includes(q)));
      const total = Math.max(1, Math.ceil(matches.length / size));
      current = Math.min(Math.max(current, 1), total);
      const from = (current - 1) * size;
      const shown = new Set(matches.slice(from, from + size));
      let n = 0;
      for (const item of items) {
        const visible = shown.has(item);
        item.hidden = !visible;
        if (visible) {
          item.querySelector("details[open]")?.removeAttribute("open");
          if (!still && !first) { item.classList.remove("is-in"); void item.offsetWidth; item.style.setProperty("--d", n * 35 + "ms"); item.classList.add("is-in"); }
          n++;
        }
      }
      first = false;
      if (none) none.hidden = matches.length > 0;
      if (pager) {
        pager.hidden = matches.length <= size;
        pager.querySelector('[data-tx-page="prev"]').disabled = current === 1;
        pager.querySelector('[data-tx-page="next"]').disabled = current === total;
        numbers.replaceChildren(...pagesAround(current, total).map(p => {
          if (p === "…") { const gap = document.createElement("span"); gap.textContent = "…"; gap.className = "vg-tx-gap"; return gap; }
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = p;
          button.className = "vg-tx-num";
          button.dataset.txPage = p;
          button.setAttribute("aria-label", "Page " + p);
          if (p === current) button.setAttribute("aria-current", "page");
          return button;
        }));
      }
      if (range) {
        range.hidden = matches.length <= size;
        range.textContent = matches.length ? `Showing ${from + 1}–${Math.min(from + size, matches.length)} of ${matches.length} transactions` : "";
      }
      if (scroll) list.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
    };
    for (const chip of list.querySelectorAll("[data-tx-filter]")) {
      chip.addEventListener("click", () => {
        kind = chip.dataset.txFilter;
        current = 1;
        for (const other of list.querySelectorAll("[data-tx-filter]")) other.setAttribute("aria-pressed", String(other === chip));
        apply();
      });
    }
    search?.addEventListener("input", () => { current = 1; apply(); });
    pager?.addEventListener("click", event => {
      const button = event.target.closest("[data-tx-page]");
      if (!button || button.disabled) return;
      const to = button.dataset.txPage;
      current = to === "prev" ? current - 1 : to === "next" ? current + 1 : Number(to);
      apply(true);
    });
    apply();
  }

  // ---------- Connect your wallet: step-by-step (shown until a wallet is linked) ----------
  const guide = page.querySelector("[data-connect-steps]");
  if (guide) {
    const ethereum = window.ethereum;
    const wanted = guide.dataset.chain;
    const steps = [...guide.querySelectorAll("[data-step]")];
    const mark = (key, done) => guide.querySelector(`[data-step="${key}"]`)?.classList.toggle("is-done", done);
    async function check() {
      const found = !!ethereum?.request;
      let unlocked = false, onChain = !wanted;
      if (found) {
        // eth_accounts only lists accounts already connected to this site; MetaMask's own check covers the rest.
        try { unlocked = (await ethereum.request({ method: "eth_accounts" })).length > 0 || !!(await ethereum._metamask?.isUnlocked?.()); } catch {}
        try { onChain = !wanted || (await ethereum.request({ method: "eth_chainId" })).toLowerCase() === wanted.toLowerCase(); } catch {}
      }
      mark("install", found);
      mark("account", unlocked);
      mark("network", found && onChain);
      const install = guide.querySelector("[data-cs-install]");
      if (install && found) install.hidden = true;
      if (install && !found && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
        install.textContent = "Open in the MetaMask app ↗";
        install.href = "https://metamask.app.link/dapp/" + location.host + location.pathname;
      }
      const net = guide.querySelector("[data-cs-network]");
      if (net) net.hidden = !found || onChain;
      // The first unfinished step is highlighted as the one to do now.
      const next = steps.find(li => !li.classList.contains("is-done"));
      for (const li of steps) li.classList.toggle("is-current", li === next);
      const left = steps.filter(li => !li.classList.contains("is-done")).length;
      const count = guide.querySelector("[data-cs-count]");
      if (count) count.textContent = left === 1 ? "1 step left" : left + " steps left";
    }
    guide.querySelector("[data-cs-network]")?.addEventListener("click", async event => {
      const button = event.currentTarget;
      const status = guide.querySelector("[data-wallet-status]");
      button.disabled = true;
      try {
        try { await ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: wanted }] }); }
        catch (error) {
          if (error?.code !== 4902 || wanted !== "0xaa36a7") throw error;
          await ethereum.request({ method: "wallet_addEthereumChain", params: [{ chainId: wanted, chainName: "Sepolia",
            nativeCurrency: { name: "Sepolia ETH", symbol: "ETH", decimals: 18 },
            rpcUrls: ["https://ethereum-sepolia-rpc.publicnode.com"], blockExplorerUrls: ["https://sepolia.etherscan.io"] }] });
        }
        status.textContent = "MetaMask is on Sepolia.";
      } catch (error) {
        status.textContent = error?.code === 4001 ? "You cancelled the network switch in MetaMask." : "Couldn't switch networks. Open MetaMask and choose Sepolia under networks.";
      } finally { button.disabled = false; check(); }
    });
    // While connecting, the Connect and Sign steps light up in turn, following the status text.
    const status = guide.querySelector("[data-wallet-status]");
    new MutationObserver(() => {
      const text = status.textContent;
      const recount = () => {
        const left = steps.filter(li => !li.classList.contains("is-done")).length;
        const count = guide.querySelector("[data-cs-count]");
        if (count) count.textContent = left ? (left === 1 ? "1 step left" : left + " steps left") : "Done ✓";
      };
      if (/Sign the message/.test(text)) { mark("connect", true); for (const li of steps) li.classList.toggle("is-current", li.dataset.step === "sign"); recount(); }
      else if (/Wallet linked/.test(text)) { mark("connect", true); mark("sign", true); recount(); }
      else if (text && !/Approve the connection/.test(text)) { mark("connect", false); mark("sign", false); check(); }
    }).observe(status, { childList: true, characterData: true, subtree: true });
    ethereum?.on?.("accountsChanged", check);
    ethereum?.on?.("chainChanged", check);
    check();
  }

  // ---------- Live Sepolia balances and transfers ----------
  const hero = page.querySelector("[data-live]");
  const feed = page.querySelector("[data-live-transfers]");
  if (!hero && !feed) return;
  const el = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const trim = value => {
    const [whole, part = ""] = String(value ?? "0").split(".");
    const digits = part.slice(0, 4).replace(/0+$/, "");
    return Number(whole).toLocaleString("en-PH") + (digits ? "." + digits : "");
  };
  const shortAddress = a => a ? a.slice(0, 6) + "…" + a.slice(-4) : "unknown";
  const fill = (node, text) => {
    if (!node) return;
    node.textContent = text;
    node.classList.add("vg-wp-pop");
  };
  const failed = message => {
    fill(hero?.querySelector("[data-live-eth]"), "—");
    fill(hero?.querySelector("[data-live-token]"), "—");
    const box = feed?.querySelector("[data-live-list]");
    if (box) box.replaceChildren(el("p", message, "vg-empty"));
  };
  fetch("/dashboard/wallet/activity?limit=20", { headers: { Accept: "application/json" } })
    .then(async response => {
      const data = await response.json().catch(() => null);
      if (!response.ok || !data) throw Error(data?.message || "Couldn't load live wallet data right now.");
      return data;
    })
    .then(data => {
      fill(hero?.querySelector("[data-live-eth]"), trim(data.eth) + " ETH");
      fill(hero?.querySelector("[data-live-token]"), data.token ? trim(data.token.balance) + " " + data.token.symbol : "—");
      const warn = hero?.querySelector("[data-live-warn]");
      if (warn && data.lowGas) warn.hidden = false;
      const box = feed?.querySelector("[data-live-list]");
      if (!box) return;
      if (!data.transfers?.length) return box.replaceChildren(el("p", "No Sepolia transfers for this wallet yet.", "vg-empty"));
      const rows = data.transfers.map((t, i) => {
        const row = el("a", null, "vg-live-row");
        row.href = data.explorer + "/tx/" + encodeURIComponent(t.hash);
        row.target = "_blank";
        row.rel = "noopener noreferrer";
        row.style.setProperty("--d", i * 45 + "ms");
        const icon = el("span", t.direction === "in" ? "↓" : "↑", "vg-tx-icon");
        icon.dataset.dir = t.direction === "in" ? "in" : "out";
        const info = el("span", null, "vg-tx-main");
        info.append(el("b", (t.direction === "in" ? "Received " : "Sent ") + t.asset));
        const when = t.at ? new Date(t.at).toLocaleString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "";
        info.append(el("small", (t.direction === "in" ? "From " : "To ") + shortAddress(t.counterparty) + (when ? " · " + when : "")));
        const amount = el("strong", (t.direction === "in" ? "+" : "−") + (t.value == null ? "" : trim(t.value) + " ") + t.asset);
        amount.dataset.dir = t.direction === "in" ? "in" : "out";
        row.append(icon, info, amount, el("span", "↗", "vg-tx-chevron"));
        return row;
      });
      box.replaceChildren(...rows);
    })
    .catch(error => failed(error.message || "Couldn't load live wallet data right now."));
})();
