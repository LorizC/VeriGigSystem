(() => {
  // ---------- MetaMask wallet linking ----------
  // The server issues a one-time message; MetaMask signs it to prove the address belongs to this user.
  const hex = text => "0x" + Array.from(new TextEncoder().encode(text), b => b.toString(16).padStart(2, "0")).join("");
  for (const button of document.querySelectorAll("[data-wallet]")) {
    const card = button.closest("[data-csrf]");
    const status = card.querySelector("[data-wallet-status]");
    const say = text => { status.textContent = text; };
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
      try {
        if (button.dataset.wallet === "unlink") {
          await post({ action: "unlink" });
          location.reload();
          return;
        }
        const ethereum = window.ethereum;
        if (!ethereum?.request) {
          status.innerHTML = 'MetaMask was not found in this browser. <a href="https://metamask.io/download/" target="_blank" rel="noopener noreferrer">Install MetaMask ↗</a> and reload this page.';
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
        say(error?.code === 4001 ? "You cancelled the request in MetaMask." : error.message || "Could not link the wallet.");
      } finally {
        for (const b of buttons) b.disabled = false;
      }
    });
  }

  // ---------- Edit Freelancer Profile: photo and skill tags ----------
  const form = document.getElementById("freelancer-profile");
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

    const box = form.querySelector("[data-tags]");
    const store = form.elements.skills;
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
      tag.remove();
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
        confirmBox.showModal();
        confirmBox.querySelector("[data-confirm-ok]").onclick = () => {
          confirmBox.close();
          pending = button;
          button.click();
        };
      });
    }
    confirmBox.querySelector("[data-close]").onclick = () => confirmBox.close();
  }

  // ---------- Find Projects: apply chip and checkbox filters immediately ----------
  const filters = document.getElementById("board-filters");
  if (filters) {
    for (const input of document.querySelectorAll('input[form="board-filters"]'))
      input.addEventListener("change", () => filters.requestSubmit());
    document.querySelector("[data-filter-submit]")?.setAttribute("hidden", "");
  }
})();
