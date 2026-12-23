(() => {
  const root = document.getElementById("staff-chat");
  const get = selector => root.querySelector(selector);
  const full = root.classList.contains("chat-page");
  const profile = get(".chat-profile"), maximize = get(".chat-max");
  const profileURL = peer => "/dashboard/staff-profile?peer=" + peer.id;
  let initialPeer = root.dataset.peerId;
  const launch = get(".chat-launch"), panel = get("#chat-window"), back = get(".chat-back");
  const contacts = get(".chat-contacts"), history = get(".chat-history"), log = get(".chat-log");
  const older = get(".chat-older"), title = get("h2"), status = get(".chat-status");
  const form = get("form"), input = get("textarea"), send = get("form button");
  const csrf = document.querySelector('form[action="/logout"] input[name="csrf"]').value;
  const drafts = new Map();
  const photos = new Map();
  let nextPhotoRefresh = 0;
  // Transfer only the active draft on a same-tab maximize, scoped to this account.
  const draftKey = "verigig.chat." + root.dataset.staffId;
  try {
    const saved = sessionStorage.getItem(draftKey);
    sessionStorage.removeItem(draftKey);
    if (full && saved) {
      const draft = JSON.parse(saved);
      if (draft.peer === root.dataset.peerId && typeof draft.text === "string")
        drafts.set(draft.peer, draft.text.slice(0, 1000));
    }
  } catch { /* Storage may be disabled. Navigation still works. */ }
  let current, generation = 0, busy = false, timer;
  maximize.addEventListener("click", event => {
    if (!current || !input.value || busy || event.ctrlKey || event.metaKey || event.shiftKey) return;
    try {
      sessionStorage.setItem(draftKey, JSON.stringify({ peer: current.id, text: input.value }));
    } catch { /* Keep the link usable in private browsing. */ }
  });

  function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }
  function avatar(peer) {
    const fallback = element("b", peer.name.trim().split(/\s+/).slice(0, 2)
      .map(part => part.charAt(0)).join("").toUpperCase());
    fallback.className = "chat-avatar";
    fallback.setAttribute("aria-hidden", "true");
    const src = photos.get(peer.id);
    if (!src?.startsWith("data:image/jpeg;base64,")) return fallback;
    const image = new Image();
    image.className = "chat-avatar";
    image.alt = "";
    image.onerror = () => image.replaceWith(fallback);
    image.src = src;
    return image;
  }
  function setTitle(peer) {
    get(".chat-top .chat-avatar")?.remove();
    if (peer) title.before(avatar(peer));
    title.textContent = peer ? peer.name : "Staff messages";
  }
  async function request(path, fields) {
    const response = await fetch("/dashboard/chat/" + path, fields ? {
      method: "POST", body: new URLSearchParams({ csrf, ...fields }),
    } : {});
    if (response.redirected || !response.ok) {
      const error = new Error("Chat unavailable");
      error.denied = response.redirected || [401, 403].includes(response.status);
      throw error;
    }
    if (!fields) return response.json();
  }
  function badge(unread) {
    launch.classList.toggle("unread", unread);
    launch.setAttribute("aria-label", unread ? "Staff messages, unread messages" : "Staff messages");
  }
  function show(peer) {
    if (current) drafts.set(current.id, input.value);
    generation++;
    current = peer;
    back.hidden = history.hidden = form.hidden = !peer;
    contacts.hidden = !full && Boolean(peer);
    root.classList.toggle("in-thread", Boolean(peer));
    profile.hidden = !peer;
    if (peer) profile.href = profileURL(peer);
    maximize.href = "/dashboard/messages" + (peer ? "?peer=" + peer.id : "");
    if (full) {
      window.history.replaceState(null, "", maximize.href);
      for (const button of contacts.querySelectorAll("button")) {
        button.classList.toggle("selected", button.dataset.peer === peer?.id);
      }
    }
    input.value = peer ? drafts.get(peer.id) || "" : "";
    setTitle(peer);
    if (!full) contacts.replaceChildren();
    log.replaceChildren();
    older.hidden = true;
    status.textContent = "";
    if (!panel.hidden) {
      if (peer) input.focus({ preventScroll: true });
      else if (!full) get(".chat-close").focus();
    }
    poll();
  }
  function close() {
    if (full) {
      if (current) show(null);
      return;
    }
    panel.hidden = true;
    launch.setAttribute("aria-expanded", "false");
    show(null);
    launch.focus();
  }
  launch.onclick = () => {
    if (!panel.hidden) return close();
    panel.hidden = false;
    nextPhotoRefresh = 0;
    launch.setAttribute("aria-expanded", "true");
    show(null);
  };
  back.onclick = () => show(null);
  get(".chat-close").onclick = close;
  root.addEventListener("keydown", event => { if (event.key === "Escape") close(); });

  function renderContacts(peers) {
    const focused = contacts.contains(document.activeElement) ? document.activeElement : null;
    const previous = focused?.dataset.peer || focused?.getAttribute("href");
    contacts.replaceChildren();
    let group;
    if (!peers.length) contacts.append(element("p", "No active contacts available."));
    for (const peer of peers) {
      if (group !== peer.role) {
        group = peer.role;
        contacts.append(element("h3", group === "systemadmin" ? "System Admin" : "Moderators"));
      }
      const button = element("button", "");
      button.dataset.peer = peer.id;
      const label = peer.name + (peer.username ? " · @" + peer.username : "");
      button.append(avatar(peer), element("span", label));
      button.classList.toggle("unread", peer.unread);
      button.setAttribute("aria-label", label + (peer.unread ? ", unread messages" : ""));
      button.onclick = () => show(peer);
      button.classList.toggle("selected", peer.id === current?.id);
      const row = element("div", "");
      row.className = "chat-contact";
      const link = element("a", "Profile");
      link.setAttribute("aria-label", "View profile of " + label);
      link.href = profileURL(peer);
      row.append(button, link);
      contacts.append(row);
      if (peer.id === previous) button.focus({ preventScroll: true });
      if (profileURL(peer) === previous) link.focus({ preventScroll: true });
    }
  }
  function bubble(message) {
    const node = element("article", message.text);
    node.dataset.id = message.id;
    node.classList.toggle("mine", message.mine);
    const time = element("time", new Date(message.at).toLocaleString([], {
      month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
    }));
    time.dateTime = message.at;
    node.append(time);
    return node;
  }
  async function refresh(previous = false) {
    const version = generation;
    const peer = current;
    try {
      if (!peer || full) {
        const loadPhotos = !panel.hidden && Date.now() >= nextPhotoRefresh;
        const peers = await request(loadPhotos ? "contacts?photos=1" : "contacts");
        if (generation !== version) return;
        if (loadPhotos) {
          photos.clear();
          for (const p of peers) photos.set(p.id, p.profilePhoto);
          nextPhotoRefresh = Date.now() + 60000;
          if (peer) setTitle(peer);
        }
        if (!panel.hidden && peers.some(p => !photos.has(p.id))) nextPhotoRefresh = 0;
        badge(peers.some(p => p.unread));
        if (!panel.hidden) renderContacts(peers);
        if (initialPeer) {
          const match = peers.find(p => p.id === initialPeer);
          initialPeer = null;
          if (match) return show(match);
        }
      }
      if (peer) {
        const path = "thread/" + peer.id;
        const first = log.querySelector("article");
        const data = await request(path + (previous && first ? "?before=" + first.dataset.id : ""));
        if (generation !== version) return;
        const height = history.scrollHeight;
        const nearBottom = height - history.scrollTop - history.clientHeight < 60;
        const fresh = data.messages.filter(m => !log.querySelector('[data-id="' + m.id + '"]'));
        if (!first || previous) older.hidden = !data.older;
        if (!first) log.replaceChildren();
        if (!first && !fresh.length) log.append(element("p", "No messages yet. Start the conversation below."));
        if (previous) {
          const top = history.scrollTop;
          log.prepend(...fresh.map(bubble));
          history.scrollTop = top + history.scrollHeight - height;
        } else {
          log.append(...fresh.map(bubble));
          if (!first || nearBottom || fresh.at(-1)?.mine) history.scrollTop = history.scrollHeight;
          if (data.messages.some(m => m.unread) && !document.hidden && (!first || nearBottom)) {
            await request(path + "/seen", { id: data.messages.at(-1).id });
            const peers = await request("contacts");
            if (generation === version) {
              badge(peers.some(p => p.unread));
              if (full) renderContacts(peers);
            }
          }
        }
      }
      if (generation === version && !busy) status.textContent = "";
    } catch (error) {
      if (generation !== version) return;
      if (error.denied) {
        log.replaceChildren();
        if (!peer) contacts.replaceChildren();
        form.hidden = older.hidden = true;
      }
      status.textContent = error.denied ? "Chat access changed. Reload the page." : "Unable to load messages. Retrying…";
    }
  }
  older.onclick = async () => {
    older.disabled = true;
    await refresh(true);
    older.disabled = false;
  };
  input.onkeydown = event => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  };
  form.onsubmit = async event => {
    event.preventDefault();
    if (busy || !current || !input.value.trim()) return;
    const peer = current, text = input.value;
    busy = send.disabled = true;
    try {
      await request("thread/" + peer.id, { text });
      drafts.delete(peer.id);
      if (current?.id === peer.id) {
        if (input.value === text) input.value = "";
        input.focus();
        await refresh();
      }
    } catch {
      if (current?.id === peer.id) status.textContent = "Message not sent. Please try again.";
    } finally {
      busy = send.disabled = false;
    }
  };
  async function poll() {
    clearTimeout(timer);
    const version = generation;
    if (!document.hidden) await refresh();
    if (version === generation) timer = setTimeout(poll, panel.hidden ? 20000 : 5000);
  }
  poll();
})();
