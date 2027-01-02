(() => {
  // ---------- Which wallet the pages talk to ----------
  // MetaMask (window.ethereum), or the email wallet (Privy, public/privy/wallet.js) when that's the
  // linked kind. body[data-wallet-kind] comes from the server: "email", "metamask" or "" (none linked).
  const emailKind = () => document.body.dataset.walletKind === "email";
  window.vgWallet = {
    email: emailKind,
    available: () => !!window.vgEmailWallet,
    name: () => emailKind() ? "your email wallet" : "MetaMask",
    // The EIP-1193 provider for the linked wallet. The email wallet opens its sign-in first if needed.
    async provider() {
      if (!emailKind()) return window.ethereum;
      if (!window.vgEmailWallet) throw Error("The email wallet didn't load. Reload the page and try again.");
      return window.vgEmailWallet.provider();
    },
  };

  // ---------- MetaMask wallet linking ----------
  // The server issues a one-time message; MetaMask signs it to prove the address belongs to this user.
  const hex = text => "0x" + Array.from(new TextEncoder().encode(text), b => b.toString(16).padStart(2, "0")).join("");
  // Progress bar in the Connect wallet form: 1 Choose, 2 Connect, 3 Sign, 4 Linked.
  const progress = (dialog, step) => {
    if (!dialog) return;
    dialog.dataset.step = step;
    for (const li of dialog.querySelectorAll("[data-progress]")) {
      const n = Number(li.dataset.progress);
      li.classList.toggle("is-done", n < step);
      li.classList.toggle("is-current", n === step);
    }
  };
  for (const button of document.querySelectorAll("[data-wallet]")) {
    const card = button.closest("[data-csrf]");
    const dialog = button.closest("[data-wallet-dialog]");
    // Buttons in the form report there; Disconnect on the card reports on the card.
    const status = (dialog || card).querySelector("[data-wallet-status]");
    // While the form is closed for Privy's windows (email wallet), messages show on the card instead.
    const cardStatus = card.querySelector(":scope > [data-wallet-status]");
    const say = text => {
      status.textContent = text;
      if (dialog && !dialog.open && cardStatus) cardStatus.textContent = text;
      if (/^Sign the message/.test(text)) progress(dialog, 3);
      else if (text === "Wallet linked.") progress(dialog, 4);
    };
    async function post(body) {
      const response = await fetch("/dashboard/wallet", { method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ csrf: card.dataset.csrf, ...body }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw Error(data.message || "Something went wrong. Reload the page and try again.");
      return data;
    }
    button.addEventListener("click", async () => {
      const buttons = card.querySelectorAll("[data-wallet]");
      for (const b of buttons) b.disabled = true;
      if (dialog) {
        progress(dialog, 2);
        for (const other of dialog.querySelectorAll(".vg-cw-choice")) other.classList.toggle("is-chosen", other === button);
      }
      try {
        if (button.dataset.wallet === "unlink") {
          await post({ action: "unlink" });
          location.reload();
          return;
        }
        if (button.dataset.wallet === "email") {
          // Email wallet: Privy's window asks for the code sent to the VeriGig email, then signs the link message.
          if (!window.vgEmailWallet) throw Error("The email wallet didn't load. Reload the page and try again.");
          // Privy draws its windows in the page; an open form can end up above them. Close the form while
          // Privy's sign-in and signing windows are open; it comes back if anything fails or is cancelled.
          if (dialog?.open) dialog.close();
          say("Sign in to your email wallet in the window that opens. Privy emails you a code.");
          const provider = await window.vgEmailWallet.provider();
          const [address] = await provider.request({ method: "eth_accounts" });
          if (!address) throw Error("The email wallet didn't return an address. Try again.");
          const { message } = await post({ action: "challenge", address });
          say("Sign the message in the email wallet window. It does not send a transaction or cost gas.");
          const signature = await provider.request({ method: "personal_sign", params: [hex(message), address] });
          await post({ action: "link", address, signature, kind: "email" });
          say("Wallet linked.");
          // A new email wallet holds no ETH: ask VeriGig's gas wallet for the first gas right away.
          // Best effort: if free gas is off or already used, the server says no and the checklist explains.
          say("Wallet linked. Sending free Sepolia ETH for gas…");
          await fetch("/dashboard/wallet/gas", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
              body: JSON.stringify({ csrf: card.dataset.csrf }) }).catch(() => {});
          location.reload();
          return;
        }
        const ethereum = window.ethereum;
        if (!ethereum?.request) {
          // Phone browsers have no MetaMask: reopen this page inside the MetaMask app's own browser.
          status.innerHTML = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
            ? 'Phone browsers can\'t reach MetaMask. <a data-metamask-app>Open this page in the MetaMask app</a> and sign in to VeriGig there.'
            : 'MetaMask was not found in this browser. <a href="https://metamask.io/download/" target="_blank" rel="noopener noreferrer">Install MetaMask ↗</a> and reload this page.';
          if (window.vgEmailWallet && card.querySelector('[data-wallet="email"]'))
            status.innerHTML = "No MetaMask here. Use <b>No MetaMask? Use your email</b> instead: no extension or app needed.";
          progress(dialog, 1);
          status.querySelector("[data-metamask-app]")?.setAttribute("href", "https://metamask.app.link/dapp/" + location.host + location.pathname + location.search);
          return;
        }
        say("Approve the connection in MetaMask…");
        // Asking for permissions again lets the user pick a different account when switching.
        if (card.querySelector('[data-wallet="unlink"]'))
          await ethereum.request({ method: "wallet_requestPermissions", params: [{ eth_accounts: {} }] });
        const [address] = await ethereum.request({ method: "eth_requestAccounts" });
        if (!address) throw Error("No account was selected in MetaMask.");
        const { message } = await post({ action: "challenge", address });
        say("Sign the message in MetaMask. It does not send a transaction or cost gas.");
        const signature = await ethereum.request({ method: "personal_sign", params: [hex(message), address] });
        await post({ action: "link", address, signature });
        say("Wallet linked.");
        location.reload();
      } catch (error) {
        say(error?.code === 4001 ? (button.dataset.wallet === "email" ? error.message || "You cancelled the request. Nothing was changed." : "You cancelled the request in MetaMask.")
          : error.message || "Could not link the wallet.");
        if (dialog && dialog.dataset.step !== "4") {
          progress(dialog, 1);
          if (!dialog.open) { dialog.showModal(); if (cardStatus) cardStatus.textContent = ""; }
        }
      } finally {
        for (const b of buttons) b.disabled = false;
      }
    });
  }

  // ---------- Connect wallet form: open, reset, and the MetaMask setup guide ----------
  for (const opener of document.querySelectorAll("[data-wallet-open]")) {
    const dialog = opener.closest("[data-csrf]")?.querySelector("[data-wallet-dialog]");
    if (!dialog) continue;
    opener.addEventListener("click", () => {
      if (dialog.open) dialog.close();
      progress(dialog, 1);
      for (const choice of dialog.querySelectorAll(".vg-cw-choice")) choice.classList.remove("is-chosen");
      dialog.querySelector("[data-wallet-status]").textContent = "";
      // Wide screens show the setup guide beside the choices; phones fold it below them.
      const guide = dialog.querySelector("[data-connect-guide]");
      if (guide) guide.open = matchMedia("(min-width: 760px)").matches;
      dialog.showModal();
      check(dialog);
    });
    // A click on the dimmed backdrop closes the form; the phone option opens its own QR popup instead.
    dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
    dialog.querySelector("[data-handoff-qr]")?.addEventListener("click", () => dialog.close());
    const guide = dialog.querySelector("[data-connect-guide]");
    guide?.addEventListener("toggle", () => guide.open && check(dialog));
    dialog.querySelector("[data-cs-network]")?.addEventListener("click", async event => {
      const button = event.currentTarget, wanted = dialog.dataset.chain, ethereum = window.ethereum;
      const status = dialog.querySelector("[data-wallet-status]");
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
      } finally { button.disabled = false; check(dialog); }
    });
    window.ethereum?.on?.("accountsChanged", () => dialog.open && check(dialog));
    window.ethereum?.on?.("chainChanged", () => dialog.open && check(dialog));
  }

  // Ticks the guide's steps: MetaMask found, unlocked, on the escrow network. The first open step is highlighted.
  async function check(dialog) {
    const ethereum = window.ethereum, wanted = dialog.dataset.chain;
    const found = !!ethereum?.request;
    let unlocked = false, onChain = !wanted;
    if (found) {
      try { unlocked = (await ethereum.request({ method: "eth_accounts" })).length > 0 || !!(await ethereum._metamask?.isUnlocked?.()); } catch {}
      try { onChain = !wanted || (await ethereum.request({ method: "eth_chainId" })).toLowerCase() === wanted.toLowerCase(); } catch {}
    }
    const mark = (key, done) => dialog.querySelector(`[data-step="${key}"]`)?.classList.toggle("is-done", done);
    mark("install", found); mark("account", unlocked); mark("network", found && onChain);
    const install = dialog.querySelector("[data-cs-install]");
    if (install) {
      install.hidden = found;
      if (!found && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
        install.textContent = "Open in the MetaMask app ↗";
        install.href = "https://metamask.app.link/dapp/" + location.host + location.pathname;
      }
    }
    const net = dialog.querySelector("[data-cs-network]");
    if (net) net.hidden = !found || onChain;
    const steps = [...dialog.querySelectorAll("[data-step]")];
    const next = steps.find(li => !li.classList.contains("is-done"));
    for (const li of steps) li.classList.toggle("is-current", li === next);
    const left = steps.filter(li => !li.classList.contains("is-done")).length;
    const count = dialog.querySelector("[data-cs-count]");
    if (count) count.textContent = left ? `· ${left} ${left === 1 ? "step" : "steps"} left` : "· done ✓";
  }

  // ---------- Wallet panel: Sepolia balances and recent transfers (wallet-activity.js) ----------
  // Built with textContent only: addresses and amounts come from the blockchain, not from VeriGig.
  for (const panel of document.querySelectorAll("[data-wallet-activity]")) {
    const el = (tag, text, className) => {
      const node = document.createElement(tag);
      if (text != null) node.textContent = text;
      if (className) node.className = className;
      return node;
    };
    const trim = value => {
      const [whole, part = ""] = String(value ?? "0").split(".");
      const digits = part.slice(0, 4).replace(/0+$/, "");
      return digits ? whole + "." + digits : whole;
    };
    const shortAddress = a => a ? a.slice(0, 6) + "…" + a.slice(-4) : "unknown";
    fetch("/dashboard/wallet/activity", { headers: { Accept: "application/json" } })
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        if (!data) return;            // not set up, or temporarily unavailable: keep the card as it was
        const balances = el("p");
        balances.append("Sepolia balance: ", el("b", trim(data.eth) + " ETH"));
        if (data.lowGas) balances.append(" ", el("span", "Low gas", "vg-pill gold"));
        if (data.token) balances.append(" · Test credits: ", el("b", trim(data.token.balance) + " " + data.token.symbol));
        panel.append(balances);
        if (data.lowGas) panel.append(el("p", data.drip?.amount || emailKind()
          ? "Escrow steps need a little Sepolia ETH for gas. Use Get free gas in the checklist above: VeriGig sends it to your wallet."
          : "Add Sepolia ETH from a faucet before escrow transactions: each one needs a little gas.", "vg-hint"));
        if (panel.hasAttribute("data-balances-only")) {
          panel.hidden = false;
          return;
        }
        if (data.transfers.length) {
          panel.append(el("p", "Recent activity", "vg-hint"));
          for (const t of data.transfers) {
            const row = el("div", null, "vg-line");
            const info = el("div");
            const amount = t.value == null ? t.asset : trim(t.value) + " " + t.asset;
            info.append(el("b", (t.direction === "in" ? "Received " : "Sent ") + amount));
            const when = t.at ? new Date(t.at).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", month: "short", day: "numeric", year: "numeric" }) : "";
            info.append(el("small", (t.direction === "in" ? " from " : " to ") + shortAddress(t.counterparty) + (when ? " · " + when : "")));
            const link = el("a", "View ↗");
            link.href = data.explorer + "/tx/" + encodeURIComponent(t.hash);
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            row.append(info, link);
            panel.append(row);
          }
        } else panel.append(el("p", "No Sepolia transfers for this wallet yet.", "vg-hint"));
        panel.hidden = false;
      })
      .catch(() => {});
  }

  // ---------- Preview before signing (escrow-preview.js) ----------
  // For the Sepolia escrow buttons: dry-run a transaction from the linked wallet before MetaMask
  // opens. Resolves to { ok, reason, gas, costEth }, or null if the preview is unavailable, in
  // which case the caller should let the user continue in MetaMask as usual.
  window.vgPreviewTransaction = async (csrf, tx) => {
    try {
      const response = await fetch("/dashboard/wallet/preview", { method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ csrf, to: tx.to, data: tx.data || "0x", value: tx.value || "0x0" }) });
      return response.ok ? await response.json() : null;
    } catch {
      return null;
    }
  };

  // ---------- Edit Freelancer Profile: photo and skill tags ----------
  const form = document.getElementById("freelancer-profile") || document.getElementById("client-profile");
  if (form) {
    const picker = form.querySelector('input[type="file"]');
    const frame = form.querySelector(".vg-photo-frame");
    const original = frame.innerHTML;
    const remove = form.querySelector('[data-photo="remove"]');
    const status = form.querySelector("[data-form-status]");
    form.querySelector('[data-photo="pick"]').onclick = () => picker.click();
    remove.onclick = () => {
      form.elements.photo.value = "";
      form.elements.removePhoto.value = "on";
      frame.innerHTML = `<span class="vg-avatar xl" aria-hidden="true">${frame.textContent.trim() || "?"}</span>`;
      remove.hidden = true;
      status.textContent = "Save your changes to remove the photo.";
    };
    picker.onchange = async () => {
      const file = picker.files[0];
      picker.value = "";
      if (!file) return;
      let image;
      try {
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) throw Error();
        image = await createImageBitmap(file);
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 320;
        const ctx = canvas.getContext("2d");
        const side = Math.min(image.width, image.height);
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, 320, 320);
        ctx.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 320, 320);
        const jpeg = canvas.toDataURL("image/jpeg", 0.85);
        if (jpeg.length > 150000) throw Error();
        form.elements.photo.value = jpeg;
        form.elements.removePhoto.value = "";
        frame.innerHTML = `<img class="vg-avatar xl" alt="" src="${jpeg}">`;
        remove.hidden = false;
        status.textContent = "Save your changes to use this photo.";
      } catch {
        frame.innerHTML = original;
        status.textContent = "Choose a readable JPG, PNG or WebP up to 5 MB.";
      } finally { image?.close(); }
    };

    // The client form has no skill tags: stand-in elements keep the code below inert.
    const box = form.querySelector("[data-tags]") || Object.assign(document.createElement("div"), { innerHTML: "<input>" });
    const store = form.elements.skills || {};
    const entry = box.querySelector("input");
    const tags = () => [...box.querySelectorAll("[data-tag]")].map(tag => tag.dataset.tag);
    const sync = () => { store.value = tags().join(", "); };
    function addTag(raw) {
      const value = raw.replace(/,/g, " ").trim().slice(0, 40);
      if (!value || tags().some(tag => tag.toLowerCase() === value.toLowerCase())) return;
      if (tags().length >= 15) { status.textContent = "You can add up to 15 skill tags."; return; }
      const tag = document.createElement("button");
      tag.type = "button";
      tag.className = "vg-tag";
      tag.dataset.tag = value;
      tag.setAttribute("aria-label", "Remove " + value);
      tag.textContent = value + " ×";
      entry.parentElement.before(tag);
      sync();
    }
    box.addEventListener("click", event => {
      const tag = event.target.closest("[data-tag]");
      if (!tag) return;
      if (window.vgMotion) window.vgMotion.remove(tag); else tag.remove();
      sync();
      entry.focus();
    });
    entry.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === ",") {
        event.preventDefault();
        addTag(entry.value);
        entry.value = "";
      } else if (event.key === "Backspace" && !entry.value) {
        box.querySelector("[data-tag]:last-of-type")?.remove();
        sync();
      }
    });
    form.addEventListener("submit", () => {
      if (entry.value.trim()) addTag(entry.value);
      sync();
    });
  }

  // ---------- On-theme confirmation for destructive buttons ----------
  const confirmBox = document.getElementById("vg-confirm");
  if (confirmBox) {
    let pending = null;
    for (const button of document.querySelectorAll("[data-confirm]")) {
      button.addEventListener("click", event => {
        if (pending === button) { pending = null; return; }
        event.preventDefault();
        confirmBox.querySelector("[data-confirm-text]").textContent = button.dataset.confirm;
        // Red for destructive actions (refund, withdraw, delete…); indigo for approvals and payments.
        const danger = button.matches(".danger, .danger-solid, .vg-ms-refund") || /delete|remove|withdraw|decline|reject|refund|disconnect|drop/i.test(button.textContent);
        confirmBox.classList.toggle("is-danger", danger);
        confirmBox.querySelector("[data-confirm-icon]").textContent = danger ? "!" : "✓";
        const ok = confirmBox.querySelector("[data-confirm-ok]");
        ok.textContent = button.textContent.replace(/\s+/g, " ").trim().replace(/^[✓↩]\s*/, "").slice(0, 40) || "Confirm";
        ok.className = danger ? "vg-btn danger-solid" : "vg-btn";
        confirmBox.showModal();
        confirmBox.querySelector("[data-confirm-ok]").onclick = () => {
          confirmBox.close();
          pending = button;
          button.click();
        };
      });
    }
    for (const close of confirmBox.querySelectorAll("[data-close]")) close.onclick = () => confirmBox.close();
    confirmBox.addEventListener("click", event => { if (event.target === confirmBox) confirmBox.close(); });
  }

  // Searching, filtering and paging replace only the list: the search box, chips and filters stay put,
  // and a slow answer shows skeleton cards in the list. Anything unexpected opens the page the usual way.
  function filterInPlace(filters) {
    const page = filters.closest(".vg-page"), path = new URL(filters.action).pathname;
    const status = document.createElement("span");
    status.className = "sk-say";
    status.setAttribute("role", "status");
    page.append(status);
    let request, shown = location.pathname + location.search;
    // Sets the controls to match an address: Reset, Back and Forward.
    const match = url => {
      for (const field of filters.elements) {
        if (field.type === "radio") field.checked = field.value === (url.searchParams.get(field.name) || "");
        else if (field.type === "checkbox") field.checked = url.searchParams.getAll(field.name).includes(field.value);
        else if (field.name) field.value = url.searchParams.get(field.name) || "";
      }
    };
    async function load(url, { push = true, top = false } = {}) {
      request?.abort();
      const mine = request = new AbortController(), finish = window.vgLoading?.start();
      const list = page.querySelector(".vg-feed");
      const settle = () => { const y = list.isConnected ? list : page.querySelector(".vg-feed"); if (top && y.getBoundingClientRect().top < 0) window.scrollTo(0, window.scrollY + y.getBoundingClientRect().top - 90); };
      list.setAttribute("aria-busy", "true");
      const wait = setTimeout(() => {
        if (!window.vgSkeleton || list.querySelector(".sk")) return;
        list.style.minHeight = list.offsetHeight + "px"; // Keeps the page from jumping while it waits.
        list.replaceChildren(window.vgSkeleton.cards(filters.id === "talent-filters" ? "talent" : "project"));
        settle();
      }, 180);
      try {
        // X-Partial: this copy isn't an open page, so the session doesn't wait for it to close.
        const response = await fetch(url, { headers: { "X-Partial": "1" }, signal: mine.signal });
        const next = response.ok && !response.redirected && new DOMParser().parseFromString(await response.text(), "text/html").querySelector(".vg-page");
        const fresh = next && next.querySelector(".vg-feed");
        if (mine !== request) return;
        if (!fresh) return location.assign(url);
        if (push && url.pathname + url.search !== shown) history.pushState(null, "", url);
        shown = url.pathname + url.search;
        page.firstElementChild.replaceWith(next.firstElementChild); // The heading holds the count.
        list.replaceWith(fresh);
        fresh.classList.add("is-new");
        fresh.dispatchEvent(new CustomEvent("vg:list", { bubbles: true }));
        settle();
        status.textContent = page.firstElementChild.querySelector(".vg-pill")?.textContent || "List updated";
      } catch (error) {
        if (error.name !== "AbortError") location.assign(url);
      } finally { clearTimeout(wait); finish?.(); }
    }
    filters.addEventListener("submit", event => {
      event.preventDefault();
      const url = new URL(path, location.href);
      for (const [name, value] of new FormData(filters)) if (value.trim()) url.searchParams.append(name, value.trim());
      load(url);
    });
    page.addEventListener("click", event => {
      const link = event.target.closest("a[href]");
      if (!link || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const url = new URL(link.href);
      if (url.origin !== location.origin || url.pathname !== path) return;
      event.preventDefault();
      match(url);
      load(url, { top: url.searchParams.has("page") });
    });
    window.addEventListener("popstate", () => {
      if (location.pathname !== path || location.pathname + location.search === shown) return;
      const url = new URL(location.href);
      match(url);
      load(url, { push: false });
    });
  }

  // ---------- Find Projects and Find Talent: apply chip and checkbox filters immediately ----------
  for (const id of ["board-filters", "talent-filters"]) {
    const filters = document.getElementById(id);
    if (!filters) continue;
    for (const input of document.querySelectorAll(`input[form="${id}"]`))
      input.addEventListener("change", () => filters.requestSubmit());
    document.querySelector("[data-filter-submit]")?.setAttribute("hidden", "");
    filterInPlace(filters);
  }
})();

// ---------- Required skills: searchable dropdown checklist ----------
// Enhances input[data-skill-options]: the text input becomes hidden and holds the comma list,
// so the form posts exactly what it did before.
(() => {
  let count = 0;
  for (const input of document.querySelectorAll("input[data-skill-options]")) {
    const options = JSON.parse(input.dataset.skillOptions);
    const free = input.hasAttribute("data-skill-free");
    const max = Number(input.maxLength) > 0 ? input.maxLength : 250;
    const id = "skill-picker-" + ++count;
    const key = s => s.trim().toLowerCase();
    const known = new Map(options.map(o => [key(o), o]));
    let chosen = input.value.split(",").map(s => s.trim()).filter(Boolean).map(s => known.get(key(s)) || s);
    chosen = [...new Map(chosen.map(s => [key(s), s])).values()];

    const box = document.createElement("div");
    box.className = "vg-skill-picker";
    box.innerHTML = `<button type="button" class="vg-skill-toggle" aria-expanded="false" aria-controls="${id}">
        <span class="vg-skill-chosen"></span><span class="vg-skill-count" hidden></span><span class="vg-skill-caret" aria-hidden="true"></span></button>
      <div class="vg-skill-panel" id="${id}" hidden>
        <div class="vg-skill-searchbox"><span aria-hidden="true">⌕</span>
          <input type="search" class="vg-skill-search" placeholder="Search or type a skill" aria-label="Search skills" autocomplete="off"></div>
        <p class="vg-skill-heading" data-skill-heading>All skills</p>
        <div class="vg-skill-list" role="group" aria-label="Skills"></div>
        <p class="vg-skill-note" aria-live="polite"></p>
        <div class="vg-skill-foot"><span class="vg-skill-total" data-skill-total></span>
          <span><button type="button" class="vg-link" data-skill-clear>Clear all</button><button type="button" class="vg-btn small" data-skill-done>Done</button></span></div>
      </div>`;
    input.type = "hidden";
    // The field's <label> would wrap the checklist's own labels: make it a plain wrapper named by its text.
    const field = input.closest("label");
    if (field) {
      const wrap = document.createElement("div");
      wrap.className = "vg-skill-field";
      const name = document.createElement("span");
      name.id = id + "-label";
      name.textContent = [...field.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join("").trim();
      // Keep a note beside the name (<small>) and a hint under the field (.vg-hint).
      const extras = [...field.children].filter(el => el !== input);
      for (const note of extras.filter(el => el.tagName === "SMALL")) name.append(" ", note);
      wrap.append(name, input);
      field.replaceWith(wrap);
      input.after(box);
      box.after(...extras.filter(el => el.tagName !== "SMALL"));
    } else input.after(box);
    const toggle = box.querySelector(".vg-skill-toggle"), panel = box.querySelector(".vg-skill-panel");
    const search = box.querySelector(".vg-skill-search"), listEl = box.querySelector(".vg-skill-list");
    const note = box.querySelector(".vg-skill-note"), label = box.querySelector(".vg-skill-chosen");
    const countEl = box.querySelector(".vg-skill-count"), totalEl = box.querySelector("[data-skill-total]"), heading = box.querySelector("[data-skill-heading]");
    const optional = input.hasAttribute("data-skill-optional");
    const placeholder = input.dataset.skillPlaceholder || "Select skills";
    if (field) toggle.setAttribute("aria-labelledby", id + "-label");

    let onChange = () => {};
    const sync = () => {
      onChange();
      input.value = chosen.join(", ");
      label.replaceChildren();
      countEl.hidden = !chosen.length;
      countEl.textContent = chosen.length;
      totalEl.textContent = chosen.length ? `${chosen.length} selected` : "None selected";
      if (!chosen.length) { label.textContent = placeholder; label.classList.add("empty"); }
      else {
        label.classList.remove("empty");
        for (const skill of chosen) {
          const chip = document.createElement("span");
          chip.className = "vg-skill-chip";
          chip.textContent = skill;
          const x = document.createElement("i");
          x.textContent = "×"; x.title = "Remove " + skill; x.dataset.remove = skill;
          chip.append(x); label.append(chip);
        }
      }
      input.setCustomValidity(chosen.length || optional ? "" : "Select at least one skill.");
    };
    const fits = skill => [...chosen, skill].join(", ").length <= max;
    const render = () => {
      const q = key(search.value);
      const pool = [...new Set([...chosen.filter(s => !known.has(key(s))), ...options])];
      const shown = pool.filter(o => !q || key(o).includes(q));
      // Matches that start with the search come first, then selected skills, then the rest.
      const rank = o => (q && key(o).startsWith(q) ? 0 : 2) + (chosen.some(s => key(s) === key(o)) ? 0 : 1);
      shown.sort((a, b) => rank(a) - rank(b));
      heading.textContent = q ? `${shown.length} ${shown.length === 1 ? "match" : "matches"}` : "All skills";
      listEl.replaceChildren();
      for (const option of shown.slice(0, 200)) {
        const row = document.createElement("button");
        row.type = "button";
        row.className = "vg-skill-option";
        row.dataset.value = option;
        const on = chosen.some(s => key(s) === key(option));
        row.setAttribute("aria-pressed", String(on));
        row.textContent = option;
        listEl.append(row);
      }
      if (free && q && !pool.some(o => key(o) === q)) {
        const add = document.createElement("button");
        add.type = "button"; add.className = "vg-skill-add"; add.dataset.add = search.value.trim();
        add.textContent = `+ Add “${search.value.trim()}”`;
        listEl.append(add);
      }
      if (!listEl.children.length) {
        const empty = document.createElement("p");
        empty.className = "vg-skill-empty"; empty.textContent = "No matching skills.";
        listEl.append(empty);
      }
    };
    const pick = (skill, on) => {
      note.textContent = "";
      if (on) {
        if (chosen.some(s => key(s) === key(skill))) return;
        if (!fits(skill)) { note.textContent = "That's the most skills a listing can hold. Remove one to add another."; render(); return; }
        chosen.push(skill);
      } else chosen = chosen.filter(s => key(s) !== key(skill));
      sync(); render();
    };
    const open = state => {
      panel.hidden = !state;
      toggle.setAttribute("aria-expanded", String(state));
      if (state) { render(); search.focus(); } else { search.value = ""; note.textContent = ""; }
    };

    toggle.addEventListener("click", event => {
      const remove = event.target.closest("[data-remove]");
      if (remove) return pick(remove.dataset.remove, false);
      open(panel.hidden);
    });
    listEl.addEventListener("click", event => {
      const add = event.target.closest("[data-add]");
      if (add) { pick(add.dataset.add.slice(0, 40), true); search.value = ""; render(); search.focus(); return; }
      const row = event.target.closest(".vg-skill-option");
      if (row) {
        event.preventDefault();
        const value = row.dataset.value;
        pick(value, !chosen.some(s => key(s) === key(value)));
        listEl.querySelector(`.vg-skill-option[data-value="${CSS.escape(value)}"]`)?.focus();
      }
    });
    search.addEventListener("input", render);
    search.addEventListener("keydown", event => {
      if (event.key === "Enter") {
        event.preventDefault();
        const first = listEl.querySelector('.vg-skill-option[aria-pressed="false"]');
        const add = listEl.querySelector("[data-add]");
        if (first && key(first.dataset.value).includes(key(search.value))) { pick(first.dataset.value, true); search.value = ""; render(); }
        else if (add) { pick(add.dataset.add.slice(0, 40), true); search.value = ""; render(); }
      }
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); open(false); toggle.focus(); }
    });
    box.querySelector("[data-skill-done]").addEventListener("click", () => { open(false); toggle.focus(); });
    box.querySelector("[data-skill-clear]").addEventListener("click", () => { chosen = []; sync(); render(); search.focus(); });
    // Rows are redrawn on each pick, so a click on a row that is gone still counts as inside.
    document.addEventListener("click", event => { if (!panel.hidden && event.target.isConnected && !box.contains(event.target)) open(false); });
    // A hidden input can't show the browser's "required" bubble, so check on submit.
    input.form?.addEventListener("submit", event => {
      if (chosen.length || optional) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      note.textContent = "Select at least one skill.";
      open(true);
    }, true);

    // TESTING ONLY, NOT FINAL: suggested skills from the experimental ML tagger
    // (/dashboard/skill-suggest). Nothing is added until the person clicks a suggestion.
    const form = input.form;
    const sources = form && input.hasAttribute("data-skill-suggest")
      ? [form.elements.title, form.elements.note, form.elements.description].filter(Boolean) : [];
    if (sources.length) {
      const tray = document.createElement("div");
      tray.className = "vg-skill-suggest";
      tray.hidden = true;
      tray.innerHTML = `<span class="vg-skill-suggest-label">AI Suggested Skills <small title="Experimental test model. Suggestions may be wrong.">Test · not final</small></span>
        <div class="vg-skill-suggest-list" aria-live="polite"></div>`;
      box.after(tray);
      const listBox = tray.querySelector(".vg-skill-suggest-list");
      let suggestions = [], timer, last = "", pending;
      // Which suggestions were shown and which were clicked, sent with the form so VeriGig can
      // measure how often AI suggestions are accepted (skill-learning.js). Nothing else is sent.
      const shown = new Set(), picked = new Set();
      form.addEventListener("submit", () => {
        for (const [name, values] of [["aiShown", shown], ["aiPicked", picked]]) {
          let field = form.querySelector(`input[type=hidden][name=${name}]`);
          if (!field) { field = Object.assign(document.createElement("input"), { type: "hidden", name }); form.append(field); }
          field.value = [...values].join(", ").slice(0, 600);
        }
      });
      const show = () => {
        const left = suggestions.filter(s => !chosen.some(c => key(c) === key(s)) && (free || known.has(key(s))));
        for (const s of left) shown.add(s);
        listBox.replaceChildren(...left.map(s => {
          const chip = document.createElement("button");
          chip.type = "button"; chip.className = "vg-skill-suggestion";
          chip.textContent = "+ " + s; chip.dataset.suggest = s;
          chip.title = "Add " + s;
          return chip;
        }));
        tray.hidden = !left.length;
      };
      onChange = () => queueMicrotask(show);
      const ask = async () => {
        const text = sources.map(el => el.value.trim()).filter(Boolean).join(". ");
        if (text === last) return;
        last = text;
        if (text.length < 15) { suggestions = []; return show(); }
        pending?.abort();
        pending = new AbortController();
        try {
          const response = await fetch("/dashboard/skill-suggest", { method: "POST", signal: pending.signal,
            body: new URLSearchParams({ csrf: form.elements.csrf.value, text: text.slice(0, 1200) }) });
          if (!response.ok) return;
          suggestions = (await response.json()).suggestions.map(s => known.get(key(s.skill)) || s.skill);
          show();
        } catch { /* Suggestions are optional: ignore network errors and aborted requests. */ }
      };
      for (const el of sources) el.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(ask, 600); });
      listBox.addEventListener("click", event => {
        const chip = event.target.closest("[data-suggest]");
        if (chip) { picked.add(chip.dataset.suggest); pick(chip.dataset.suggest, true); }
      });
      ask();
    }
    sync();
  }
})();

// ---------- Carousel: one card at a time, with arrows, a count and dots ----------
// The markup comes from carousel() in client-pages.js. The track scrolls sideways on its own,
// so swiping and the keyboard work too; the buttons only scroll it.
(() => {
  for (const root of document.querySelectorAll("[data-carousel]")) {
    const track = root.querySelector(".vg-carousel-track");
    const slides = [...track.children];
    if (slides.length < 2) continue;
    const nav = document.createElement("div");
    nav.className = "vg-carousel-nav";
    const item = root.dataset.item || "postings";
    nav.innerHTML = `<div class="vg-carousel-controls">
        <button type="button" class="vg-carousel-arrow" data-step="-1" aria-label="Previous ${item}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></button>
        <div class="vg-carousel-dots">${slides.map((_, i) => `<button type="button" data-go="${i}" aria-label="Show page ${i + 1} of ${item}"></button>`).join("")}</div>
        <button type="button" class="vg-carousel-arrow" data-step="1" aria-label="Next ${item}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
      </div>
      <span class="vg-carousel-count" aria-live="polite"></span>`;
    root.append(nav);
    const dots = [...nav.querySelectorAll("[data-go]")];
    const count = nav.querySelector(".vg-carousel-count");
    const [prev, next] = nav.querySelectorAll("[data-step]");
    let current = -1;
    const show = i => {
      if (i === current) return;
      current = i;
      dots.forEach((dot, n) => dot.setAttribute("aria-current", String(n === i)));
      count.textContent = `${i + 1} of ${slides.length}`;
      prev.disabled = i === 0;
      next.disabled = i === slides.length - 1;
      slides.forEach((slide, n) => slide.inert = n !== i);
      // data-fit: the track takes the height of the slide showing, not the tallest one.
      if (root.hasAttribute("data-fit")) track.style.height = slides[i].offsetHeight + "px";
    };
    const go = (i, smooth = true) => {
      i = Math.max(0, Math.min(slides.length - 1, i));
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      track.scrollTo({ left: slides[i].offsetLeft, behavior: smooth && !still ? "smooth" : "instant" });
      show(i);
    };
    nav.addEventListener("click", event => {
      const step = event.target.closest("[data-step]"), dot = event.target.closest("[data-go]");
      if (step) go(current + Number(step.dataset.step));
      if (dot) go(Number(dot.dataset.go));
    });
    track.addEventListener("keydown", event => {
      if (event.target !== track) return;
      if (event.key === "ArrowRight") { event.preventDefault(); go(current + 1); }
      if (event.key === "ArrowLeft") { event.preventDefault(); go(current - 1); }
    });
    // Swiping or scrolling the track moves the dots too.
    let timer;
    track.addEventListener("scroll", () => {
      clearTimeout(timer);
      timer = setTimeout(() => show(Math.round(track.scrollLeft / track.clientWidth)), 80);
    });
    go(Number(root.dataset.start) || 0, false);
  }
})();

// Escrow milestone rows on the Job Posting form (client-pages.js milestoneFields). Adds and removes
// rows, splits the budget evenly, shows the running total and blocks submitting a total that
// doesn't match the budget. The server checks the same rules.
(() => {
  const leave = el => window.vgMotion ? window.vgMotion.remove(el) : el?.remove();
  for (const box of document.querySelectorAll("[data-milestones]")) {
    const form = box.closest("form");
    const rows = box.querySelector("[data-ms-rows]"), template = box.querySelector("[data-ms-template]");
    const add = box.querySelector("[data-ms-add]"), split = box.querySelector("[data-ms-split]");
    const total = box.querySelector("[data-ms-total]"), error = box.querySelector("[data-ms-error]");
    const budgetInput = form.querySelector("input[name=budget]:not([type=hidden])");
    const max = Number(box.dataset.max), min = Number(box.dataset.min), symbol = box.dataset.symbol;
    if (!add) continue;
    const money = n => symbol + n.toLocaleString();
    const list = () => [...rows.querySelectorAll(".vg-ms-row")];
    const budget = () => Number(budgetInput?.value) || 0;
    // Amounts the client hasn't typed follow the budget when it changes.
    let autoSplit = !list().some(row => row.querySelector("[name=stepBudget]").value);
    const renumber = () => list().forEach((row, i) => {
      row.querySelector(".vg-ms-index").textContent = "M" + (i + 1);
      row.querySelector("[name=stepTitle]").setAttribute("aria-label", `Milestone ${i + 1} name`);
      row.querySelector("[name=stepBudget]").setAttribute("aria-label", `Milestone ${i + 1} amount`);
      row.querySelector("[name=stepTasks]")?.setAttribute("aria-label", `Milestone ${i + 1} tasks`);
      row.querySelector("[name=stepDue]")?.setAttribute("aria-label", `Milestone ${i + 1} deadline in days after hire`);
      row.querySelector("[data-ms-remove]")?.setAttribute("aria-label", `Remove milestone ${i + 1}`);
    });
    const spread = () => {
      const all = list(), b = budget();
      if (!all.length || !b) return;
      all.forEach((row, i) => row.querySelector("[name=stepBudget]").value = Math.floor(b / all.length) + (i < b % all.length ? 1 : 0));
    };
    const refresh = () => {
      const all = list();
      add.hidden = all.length >= max;
      split.hidden = all.length < 2;
      error.textContent = "";
      if (!all.length) { total.textContent = "One payment for the full budget"; total.className = "vg-ms-total"; return; }
      const sum = all.reduce((a, row) => a + (Number(row.querySelector("[name=stepBudget]").value) || 0), 0);
      const left = budget() - sum;
      total.textContent = !budget() ? `Total ${money(sum)}` : left === 0 ? `✓ ${money(sum)} matches the budget`
        : left > 0 ? `${money(sum)} of ${money(budget())} · ${money(left)} left to assign` : `${money(sum)} is ${money(-left)} over the budget`;
      total.className = "vg-ms-total " + (budget() && left === 0 ? "ok" : budget() ? "off" : "");
    };
    const addRow = () => {
      const row = template.content.firstElementChild.cloneNode(true);
      rows.append(row);
      window.listingRules?.start?.(row);
      renumber();
      if (autoSplit) spread();
    };
    add.addEventListener("click", () => {
      // A split needs at least two parts, so the first click adds two rows.
      if (!list().length) addRow();
      addRow();
      refresh();
      list().at(-1).querySelector("[name=stepTitle]").focus();
    });
    split.addEventListener("click", () => { autoSplit = true; spread(); refresh(); });
    rows.addEventListener("click", event => {
      if (!event.target.closest("[data-ms-remove]")) return;
      leave(event.target.closest(".vg-ms-row"));
      renumber();
      if (autoSplit) spread();
      refresh();
    });
    rows.addEventListener("input", event => {
      if (event.target.name === "stepBudget") autoSplit = false;
      refresh();
    });
    budgetInput?.addEventListener("input", () => { if (autoSplit) spread(); refresh(); });
    form.addEventListener("submit", event => {
      const all = list().filter(row => row.querySelector("[name=stepTitle]").value.trim() || row.querySelector("[name=stepBudget]").value);
      const problem = (() => {
        if (!all.length) return "";
        if (all.length === 1) return "Add a second milestone, or remove this one to pay in one go.";
        if (all.some(row => !row.querySelector("[name=stepTitle]").value.trim())) return "Give every milestone a name.";
        const amounts = all.map(row => Number(row.querySelector("[name=stepBudget]").value) || 0);
        if (amounts.some(a => a < min)) return `Each milestone must be at least ${money(min)}.`;
        if (amounts.reduce((a, b) => a + b, 0) !== budget()) return "Milestone amounts must add up to the budget.";
        return "";
      })();
      if (!problem) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      error.textContent = problem;
      box.scrollIntoView({ block: "center", behavior: "smooth" });
    });
    refresh();
  }
})();


// Booking card form: choosing an offering fills its deal (price, delivery, milestones), sets the
// minimum budget and suggests a title; "Schedule for later" shows the start date.
(() => {
  const setUp = root => { for (const dialog of root.querySelectorAll("[data-booking-card]")) {
    const form = dialog.querySelector("form");
    const pick = form.querySelector("[data-offering]"), budget = form.querySelector("[data-budget]");
    const mode = form.querySelector("[data-mode]");
    const price = dialog.querySelector("[data-deal-price]"), label = dialog.querySelector("[data-deal-label]");
    const delivery = dialog.querySelector("[data-deal-delivery]"), steps = dialog.querySelector("[data-deal-steps]");
    const brief = dialog.querySelector("[data-deal-brief]");
    const currency = dialog.dataset.currency === "PHP" ? "₱" : (dialog.dataset.currency || "") + " ";
    const date = form.querySelector("[data-date]");
    const money = value => new Intl.NumberFormat("en-PH", { maximumFractionDigits: 0 }).format(value);
    // A booking is one escrow payment: the whole budget, released when the client approves the work.
    function summary() {
      const option = pick.selectedOptions[0];
      const amount = Number(budget.value) || (option.value ? Number(option.dataset.min) : 0);
      label.textContent = option.value && !Number(budget.value) ? "Starting price" : "Your budget";
      price.textContent = amount ? currency + money(amount) : "Set below";
      delivery.textContent = option.dataset.delivery || "Agree by message";
      const item = document.createElement("li"), name = document.createElement("span"), value = document.createElement("b");
      name.textContent = "Full payment · released when you approve";
      value.textContent = amount ? currency + money(amount) : "—";
      item.append(name, value);
      steps.replaceChildren(item);
      brief.hidden = !option.dataset.description;
      brief.textContent = option.dataset.description || "";
    }
    function offering() {
      const option = pick.selectedOptions[0];
      budget.min = option.dataset.min;
      if (option.value && Number(budget.value) < Number(option.dataset.min)) budget.value = option.dataset.min;
      if (option.value && !form.elements.title.value.trim()) {
        form.elements.title.value = option.dataset.title.slice(0, 90);
        form.elements.title.dispatchEvent(new Event("input", { bubbles: true }));
      }
      summary();
    }
    budget.addEventListener("input", summary);
    function schedule() {
      const later = mode.value === "scheduled";
      date.hidden = !later;
      date.querySelector("input").disabled = !later;
    }
    pick.addEventListener("change", offering);
    mode.addEventListener("change", schedule);
    for (const button of document.querySelectorAll(`[data-open="${dialog.id}"]`))
      button.addEventListener("click", () => {
        pick.value = button.dataset.offeringPick || "";
        offering();
      });
    offering(); schedule();
    // Book with Escrow on the landing page opens this card with the offering and project details filled in.
    const params = new URLSearchParams(location.search);
    if (params.has("book") && !dialog.open) {
      if ([...pick.options].some(option => option.value === params.get("book"))) { pick.value = params.get("book"); offering(); }
      const details = (params.get("details") || "").replace(/[^\p{L}\p{M}0-9\s.!@^~,'’&/]/gu, "").slice(0, 1000);
      if (details) { form.elements.note.value = details; form.elements.note.dispatchEvent(new Event("input", { bubbles: true })); }
      params.delete("book"); params.delete("details");
      history.replaceState(null, "", location.pathname + (params.size ? "?" + params : "") + location.hash);
      dialog.showModal();
    }
  } };
  setUp(document);
  document.addEventListener("vg:list", event => setUp(event.target));
})();

// Escrow: "Need Help / Report Issue" jumps to the active milestone and opens its dispute form.
(() => {
  for (const link of document.querySelectorAll("[data-help]")) link.addEventListener("click", event => {
    const card = document.getElementById(link.dataset.help);
    if (!card) return;
    event.preventDefault();
    card.classList.add("is-help");
    setTimeout(() => card.classList.remove("is-help"), 1600);
    card.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
    card.querySelector("[data-dispute]")?.click();
  });
})();

// Skill offering details: a [data-offer-view] button opens its <template> in a popup card that rises in,
// and closes with ×, Close, Esc or a click outside. Book with Escrow inside it hands over to the page's
// own booking card with that offering chosen.
(() => {
  let dialog;
  const close = () => {
    if (!dialog?.open || dialog.classList.contains("is-closing")) return;
    dialog.classList.add("is-closing");
    setTimeout(() => { dialog.classList.remove("is-closing"); dialog.close(); dialog.replaceChildren(); }, 170);
  };
  document.addEventListener("click", event => {
    const open = event.target.closest?.("[data-offer-view]");
    if (!open) return;
    const template = document.getElementById(open.dataset.offerView);
    if (!template) return;
    event.preventDefault();
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.className = "vg-offer-dialog";
      document.body.append(dialog);
      dialog.addEventListener("click", e => {
        if (e.target === dialog || e.target.closest("[data-offer-close]")) return close();
        const book = e.target.closest("[data-offer-book]");
        if (!book) return;
        const trigger = document.querySelector(`[data-open="${book.dataset.offerBook}"][data-offering-pick="${book.dataset.offeringPick}"]`);
        dialog.classList.remove("is-closing"); dialog.close(); dialog.replaceChildren();
        trigger?.click();
      });
      dialog.addEventListener("cancel", e => { e.preventDefault(); close(); });
    }
    dialog.replaceChildren(template.content.cloneNode(true));
    dialog.setAttribute("aria-label", dialog.querySelector("h2")?.textContent || "Skill offering");
    dialog.showModal();
    dialog.querySelector("[data-offer-close]")?.focus();
  });
})();

// Long text. A label cut short with "…" shows its full text as a tooltip; a description stopped after a
// few lines gets a Show more / Show less link (only when something is actually hidden).
(() => {
  const clamped = ".vg-pitch, .vg-offer > div > p, .vg-proposal > p, .vg-ms-controls h3 + p, .vg-deal-brief, .vg-project .vg-brief, .vg-bio, .vg-public .vg-review p";
  function addMore(root = document) {
    for (const el of root.querySelectorAll(clamped)) {
      // Cards with a View popup (.is-short) show the full text there instead.
      if (el.dataset.more || el.matches(".is-short") || el.scrollHeight <= el.clientHeight + 2) continue;
      el.dataset.more = "1";
      const button = document.createElement("button");
      button.type = "button"; button.className = "vg-more"; button.textContent = "Show more";
      button.setAttribute("aria-expanded", "false");
      button.addEventListener("click", event => {
        event.preventDefault(); event.stopPropagation();
        const open = el.classList.toggle("is-expanded");
        button.textContent = open ? "Show less" : "Show more";
        button.setAttribute("aria-expanded", String(open));
      });
      el.after(button);
    }
  }
  addMore();
  // Cards inside popups only get their size once shown.
  const watchPopups = root => { for (const dialog of root.querySelectorAll("dialog")) new MutationObserver(() => dialog.open && addMore(dialog)).observe(dialog, { attributes: true, attributeFilter: ["open"] }); };
  watchPopups(document);
  document.addEventListener("vg:list", event => { addMore(event.target); watchPopups(event.target); });
  // So do Escrow projects.
  for (const project of document.querySelectorAll(".vg-escrow-project[hidden]")) new MutationObserver(() => project.hidden || addMore(project)).observe(project, { attributeFilter: ["hidden"] });
  document.addEventListener("mouseover", event => {
    const el = event.target instanceof Element ? event.target.closest("h1, h2, h3, b, strong, small, p, a, span, button") : null;
    if (!el || el.title || el.scrollWidth <= el.clientWidth + 1) return;
    const style = getComputedStyle(el);
    if (style.textOverflow === "ellipsis" || style.webkitLineClamp !== "none") el.title = el.textContent.trim().replace(/\s+/g, " ");
  });
})();


// ---------- My Profile: open a credential in a popup instead of a new tab ----------
// PDFs and Verifiable Credential text load in a frame, images as an image; built with attributes only.
(() => {
  const dialog = document.getElementById("vg-doc-viewer");
  if (!dialog) return;
  const body = dialog.querySelector("[data-doc-body]");
  const heading = dialog.querySelector("#vg-doc-viewer-title");
  document.addEventListener("click", event => {
    const button = event.target.closest?.("[data-doc-view]");
    if (!button) return;
    const url = button.dataset.docView;
    if (!/^\/dashboard\/documents\/[a-f0-9]{24}\?view=1$/.test(url)) return;
    heading.textContent = button.textContent.trim();
    const image = ["JPEG", "PNG"].includes(button.dataset.format);
    const view = document.createElement(image ? "img" : "iframe");
    if (image) view.alt = heading.textContent;
    else view.title = heading.textContent;
    view.src = button.dataset.format === "PDF" ? url + "#view=FitH" : url;
    body.replaceChildren(view);
    dialog.showModal();
  });
  dialog.querySelector("[data-doc-close]").addEventListener("click", () => dialog.close());
  // A click on the dimmed area outside the card closes it too.
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  });
  dialog.addEventListener("close", () => body.replaceChildren());
})();

// ---------- Job posting tabs (Review Proposals, My Applications) ----------
// One card shows at a time. The address keeps #job-<id>, so reloading or a link returns to that tab.
(() => {
  for (const bar of document.querySelectorAll("[data-job-tabs]")) {
    const tabs = [...bar.querySelectorAll("[role=tab]")];
    const panels = tabs.map(tab => document.getElementById(tab.getAttribute("aria-controls")));
    const show = (index, focus = false, remember = true) => {
      tabs.forEach((tab, i) => {
        const on = i === index;
        tab.setAttribute("aria-selected", String(on));
        tab.tabIndex = on ? 0 : -1;
        if (panels[i]) { panels[i].hidden = !on; panels[i].classList.toggle("is-shown", on); }
      });
      tabs[index].scrollIntoView({ block: "nearest", inline: "nearest" });
      if (focus) tabs[index].focus();
      if (remember) history.replaceState(null, "", "#" + panels[index].id);
    };
    const fromHash = () => panels.findIndex(panel => panel && "#" + panel.id === location.hash);
    // Acting on a card (reject, offer, accept…) reloads the page: come back to the same tab.
    const key = "vg-job-tab:" + location.pathname;
    const stored = () => panels.findIndex(panel => panel && panel.id === sessionStorage.getItem(key));
    for (const panel of panels) panel?.addEventListener("submit", () => sessionStorage.setItem(key, panel.id), true);
    const start = fromHash() >= 0 ? fromHash() : stored();
    sessionStorage.removeItem(key);
    show(Math.max(0, start), false, start >= 0);
    tabs.forEach((tab, i) => tab.addEventListener("click", () => show(i)));
    bar.addEventListener("keydown", event => {
      const current = tabs.indexOf(document.activeElement);
      if (current < 0) return;
      const next = { ArrowRight: current + 1, ArrowLeft: current - 1, ArrowDown: current + 1, ArrowUp: current - 1, Home: 0, End: tabs.length - 1 }[event.key];
      if (next == null) return;
      event.preventDefault();
      show((next + tabs.length) % tabs.length, true);
    });
    addEventListener("hashchange", () => { const i = fromHash(); if (i >= 0) show(i, false, false); });
  }
})();

// Profile lists (skill offerings, a client's open projects), a few per page: Previous / Next switch pages without reloading, so the
// offering popups keep working. Without this script every offering shows.
(() => {
  const setUp = (root = document) => { for (const card of root.querySelectorAll("[data-pager]")) {
    if (card.dataset.paged) continue;
    card.dataset.paged = "1";
    const size = Number(card.dataset.pager) || 2;
    const items = [...card.querySelectorAll(":scope > .vg-offer, :scope > .vg-project, :scope > .vg-offer-mini, :scope > .vg-offering")];
    const pages = Math.ceil(items.length / size);
    const label = card.querySelector("[data-page-label]"), prev = card.querySelector("[data-page-prev]"), next = card.querySelector("[data-page-next]");
    let page = 0;
    const show = (to, scroll) => {
      page = Math.max(0, Math.min(pages - 1, to));
      items.forEach((item, i) => {
        const on = Math.floor(i / size) === page;
        item.hidden = !on;
        if (on && scroll) { item.classList.remove("is-paging"); void item.offsetWidth; item.classList.add("is-paging"); }
      });
      if (label) label.textContent = `Page ${page + 1} of ${pages}`;
      if (prev) prev.disabled = page === 0;
      if (next) next.disabled = page === pages - 1;
      if (scroll && card.getBoundingClientRect().top < 70) card.scrollIntoView({ block: "start", behavior: "smooth" });
    };
    prev?.addEventListener("click", () => show(page - 1, true));
    next?.addEventListener("click", () => show(page + 1, true));
    // Editing an offering (My Skills ?edit=id): open on the page that lists it.
    const editing = new URLSearchParams(location.search).get("edit");
    const at = editing && /^[a-f0-9]{24}$/.test(editing) ? items.findIndex(item => item.querySelector(`a[href*="edit=${editing}"]`)) : -1;
    show(at > 0 ? Math.floor(at / size) : 0);
  } };
  setUp();
  // Lists filtered without a new page (Find Talent, Find Client Projects).
  document.addEventListener("vg:list", event => setUp(event.target));
})();

// View more: a list that starts with a few items and shows the next few on each click, until all
// are listed, then Show less folds it back (a freelancer's offerings on Find Talent).
(() => {
  const setUp = (root = document) => { for (const list of root.querySelectorAll("[data-more-list]")) {
    if (list.dataset.moreReady) continue;
    list.dataset.moreReady = "1";
    const first = Number(list.dataset.moreList) || 2;               // shown at the start
    const step = Number(list.dataset.moreStep) || first;            // added by each View more
    const items = [...list.querySelectorAll(":scope > .vg-offer-mini, :scope > .vg-offer, :scope > .vg-project")];
    const button = list.querySelector("[data-more-button]");
    let shown = first;
    const render = reveal => {
      items.forEach((item, i) => {
        const on = i < shown, was = !item.hidden;
        item.hidden = !on;
        if (on && !was && reveal) { item.classList.remove("is-paging"); void item.offsetWidth; item.classList.add("is-paging"); }
      });
      if (!button) return;
      const left = items.length - shown;
      button.textContent = left > 0 ? `View more (${left})` : "Show less";
      button.setAttribute("aria-expanded", String(left <= 0));
    };
    button?.addEventListener("click", () => {
      if (shown >= items.length) { shown = first; render(false); list.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
      else { shown = Math.min(items.length, shown + step); render(true); }
    });
    render(false);
  } };
  setUp();
  document.addEventListener("vg:list", event => setUp(event.target));
})();
