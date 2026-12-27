// Phone sign-in links (server side: phone-handoff.js, /auth/handoff in server.js).
//  - On a phone, every "Open in MetaMask app" link gets a one-time code, so the MetaMask app's
//    browser opens VeriGig already signed in instead of asking for the password again.
//  - On a computer, "Continue on your phone" shows the same link as a QR code to scan.
// Built with textContent and attributes only.
(() => {
  const csrf = () => document.querySelector("[data-csrf]")?.dataset.csrf || document.querySelector('input[name="csrf"]')?.value;
  const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  async function newLink() {
    const response = await fetch("/dashboard/wallet/handoff", { method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ csrf: csrf(), next: location.pathname + location.search }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Error(data.message || "Couldn't make a sign-in link. Reload the page and try again.");
    return data;
  }

  // Phone: swap the plain deep link for one that carries a sign-in code. On failure the plain link
  // still works; the user just signs in again inside the app.
  document.addEventListener("click", async event => {
    const link = event.target.closest?.('a[href^="https://metamask.app.link/dapp/"]');
    if (!link || !csrf() || link.dataset.handoffBusy) return;
    event.preventDefault();
    link.dataset.handoffBusy = "1";
    try {
      location.href = (await newLink()).deepLink;
    } catch {
      location.href = link.href;
    } finally {
      delete link.dataset.handoffBusy;
    }
  }, true);

  // Computer: QR code popup with a countdown and a "New code" button.
  let dialog, timer;
  function build() {
    dialog = document.createElement("dialog");
    dialog.className = "vg-handoff";
    dialog.setAttribute("aria-label", "Continue on your phone");
    const el = (tag, text, attrs = {}) => {
      const node = document.createElement(tag);
      if (text) node.textContent = text;
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
      return node;
    };
    dialog.append(
      el("h2", "Continue on your phone"),
      el("p", "Scan this code with your phone's camera. It opens VeriGig in the MetaMask app, already signed in to this account."),
      el("img", "", { alt: "QR code for a one-time VeriGig sign-in link", width: "220", height: "220", "data-qr": "" }),
      el("p", "", { class: "vg-hint", role: "status", "data-handoff-status": "" }),
      el("p", "No MetaMask app yet? Install it from your phone's app store first, then scan again.", { class: "vg-hint" }),
      el("p", "Only scan it on your own phone: anyone who scans it can sign in as you until it expires.", { class: "vg-hint" }));
    const row = el("div", "", { class: "vg-rowline" });
    const again = el("button", "New code", { type: "button", class: "vg-btn light" });
    const close = el("button", "Close", { type: "button", class: "vg-btn" });
    again.addEventListener("click", show);
    close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => clearInterval(timer));
    row.append(again, close);
    dialog.append(row);
    document.body.append(dialog);
  }

  async function show() {
    if (!dialog) build();
    const img = dialog.querySelector("[data-qr]");
    const say = text => { dialog.querySelector("[data-handoff-status]").textContent = text; };
    clearInterval(timer);
    img.hidden = true;
    say("Making a one-time link…");
    if (!dialog.open) dialog.showModal();
    try {
      const data = await newLink();
      img.src = data.qr;
      img.hidden = false;
      const local = data.local ? " This server's address is local (" + new URL(data.url).host + "), so a phone can't open it: use the public VeriGig site for this." : "";
      const ends = Date.now() + data.expiresIn * 1000;
      const tick = () => {
        const left = Math.max(0, Math.round((ends - Date.now()) / 1000));
        if (!left) {
          clearInterval(timer);
          img.hidden = true;
          say("This code expired. Choose New code to make another." + local);
          return;
        }
        say(`Works once, for ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} more.` + local);
      };
      tick();
      timer = setInterval(tick, 1000);
    } catch (error) {
      say(error.message);
    }
  }

  for (const button of document.querySelectorAll("[data-handoff-qr]")) {
    if (mobile) continue;
    button.hidden = false;
    button.addEventListener("click", show);
  }
})();
