// Messages page: send without reloading, fetch new messages every few seconds,
// filter conversations and search members to start a new one.
(() => {
  const page = document.querySelector(".ib-page");
  if (!page) return;
  const time = value => {
    const d = new Date(value), today = new Date().toDateString() === d.toDateString();
    return today ? d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : d.toLocaleDateString([], { month: "short", day: "numeric" });
  };
  const bubble = message => {
    const box = document.createElement("div");
    box.className = "ib-msg" + (message.mine ? " mine" : "");
    if (message.id) box.dataset.id = message.id;
    const p = document.createElement("p"); p.textContent = message.text;
    const t = document.createElement("time"); t.textContent = time(message.at);
    box.append(p, t);
    return box;
  };

  // ---------- Conversation filter ----------
  const filter = page.querySelector(".ib-filter");
  if (filter) filter.oninput = () => {
    const q = filter.value.trim().toLowerCase();
    for (const row of page.querySelectorAll(".ib-row")) row.hidden = q && !row.dataset.name.includes(q);
  };

  // ---------- New message search ----------
  const find = document.querySelector(".ib-find"), results = document.querySelector(".ib-results");
  if (find) {
    let timer, last = "";
    const show = list => {
      results.replaceChildren();
      if (!list.length) {
        const p = document.createElement("p");
        p.textContent = find.value.trim().length < 2 ? "Type at least 2 characters." : "No members found. Some members only accept messages from people they have worked with.";
        results.append(p);
        return;
      }
      for (const person of list) {
        const a = document.createElement("a");
        a.className = "ib-person"; a.href = "/dashboard/inbox?with=" + person.id; a.setAttribute("role", "listitem");
        const av = document.createElement("span"); av.className = "ib-avatar"; av.setAttribute("aria-hidden", "true");
        av.textContent = person.name.replace(/^@/, "").split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase();
        if (person.photo) {
          const img = Object.assign(document.createElement("img"), { src: "/dashboard/inbox/photo/" + person.id, alt: "", loading: "lazy" });
          img.onerror = () => { img.remove(); av.classList.remove("has-photo"); };
          av.classList.add("has-photo"); av.append(img);
        }
        const text = document.createElement("span");
        const b = document.createElement("b"); b.textContent = person.name;
        const pill = document.createElement("span"); pill.className = "vg-pill " + (person.role === "client" ? "blue" : "violet");
        pill.textContent = person.role === "client" ? "Client" : "Freelancer";
        text.append(b, pill); a.append(av, text); results.append(a);
      }
    };
    find.oninput = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const q = find.value.trim();
        if (q === last) return;
        last = q;
        if (q.length < 2) return show([]);
        const response = await fetch("/dashboard/inbox/search?q=" + encodeURIComponent(q), { headers: { Accept: "application/json" } });
        if (response.ok && q === last) show(await response.json());
      }, 250);
    };
    const dialog = document.getElementById("ib-new");
    dialog?.addEventListener("close", () => { find.value = ""; last = ""; results.replaceChildren(); });
    for (const button of document.querySelectorAll('[data-open="ib-new"]'))
      button.addEventListener("click", () => setTimeout(() => find.focus(), 30));
  }

  // ---------- Open thread ----------
  const thread = page.querySelector(".ib-thread");
  if (!thread) return;
  const log = thread.querySelector(".ib-messages");
  const peer = thread.dataset.with;
  const scroll = () => { log.scrollTop = log.scrollHeight; };
  scroll();
  const lastId = () => [...log.querySelectorAll(".ib-msg[data-id]")].at(-1)?.dataset.id || "";
  const add = messages => {
    const start = log.querySelector(".ib-start");
    for (const message of messages) {
      if (log.querySelector(`[data-id="${message.id}"]`)) continue;
      start?.remove();
      log.append(bubble(message));
    }
    if (messages.length) scroll();
  };

  const form = thread.querySelector("[data-inbox-send]");
  if (form) {
    const text = form.querySelector("textarea"), send = form.querySelector("button");
    const grow = () => { text.style.height = "auto"; text.style.height = Math.min(text.scrollHeight, 140) + "px"; };
    text.addEventListener("input", grow);
    text.addEventListener("keydown", event => {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) { event.preventDefault(); form.requestSubmit(); }
    });
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const value = text.value.trim();
      if (!value || send.disabled) return;
      send.disabled = true;
      thread.querySelector(".ib-error")?.remove();
      const pending = bubble({ mine: true, text: value, at: new Date() });
      pending.classList.add("sending");
      log.querySelector(".ib-start")?.remove();
      log.append(pending); scroll();
      text.value = ""; grow();
      try {
        const body = new URLSearchParams(new FormData(form));
        body.set("text", value);
        const response = await fetch(form.action, { method: "POST", body, headers: { Accept: "application/json" } });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || "Your message wasn't sent. Try again.");
        pending.remove();
        add([data.message]);
        // The first message creates the conversation: reload once so the list and options show it.
        if (!page.querySelector(".ib-row.active")) location.reload();
      } catch (error) {
        pending.remove();
        text.value = value; grow();
        let note = form.previousElementSibling?.classList.contains("ib-error") ? form.previousElementSibling : null;
        if (!note) { note = document.createElement("p"); note.className = "ib-error"; note.setAttribute("role", "alert"); form.before(note); }
        note.textContent = error.message;
      } finally {
        send.disabled = false;
        text.focus();
      }
    });
  }

  // ---------- Fetch new messages ----------
  let busy = false;
  async function poll() {
    if (busy || document.hidden) return;
    busy = true;
    try {
      const response = await fetch(`/dashboard/inbox/poll?with=${peer}&after=${lastId()}`, { headers: { Accept: "application/json" } });
      if (response.status === 401 || response.redirected) return clearInterval(timer);
      if (!response.ok) return;
      const data = await response.json();
      add(data.messages);
      const link = document.querySelector(".vg-msg-link");
      const count = link?.querySelector(".vg-msg-count");
      if (link && !data.unread && count) count.remove();
    } catch {} finally { busy = false; }
  }
  const timer = setInterval(poll, 4000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) poll(); });
})();

// Profile photos in Messages: if one can't load, the initials underneath show instead.
for (const img of document.querySelectorAll(".ib-avatar.has-photo img")) {
  const fallback = () => { img.parentNode?.classList.remove("has-photo"); img.remove(); };
  if (img.complete && !img.naturalWidth) fallback(); else img.addEventListener("error", fallback);
}
