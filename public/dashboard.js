// ---------- Result popup: opens after a form post, closes after 10 seconds or on Continue ----------
(() => {
  const flash = document.getElementById("flash");
  if (flash) {
    const total = Number(flash.dataset.seconds) || 10;
    let left = total * 10, paused = false;
    flash.showModal();
    // Pause while the pointer or keyboard focus is on the popup so it can be read.
    // The backdrop belongs to the dialog too, so check the card's own box, not pointerenter.
    const inside = event => { const r = flash.getBoundingClientRect(); return event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom; };
    flash.addEventListener("pointermove", event => { paused = inside(event); });
    flash.addEventListener("pointerleave", () => { paused = false; });
    const timer = setInterval(() => {
      if (paused) return;
      left -= 1;
      const bar = flash.querySelector("[data-flash-bar]");
      if (bar) bar.style.transform = `scaleX(${Math.max(0, left / (total * 10))})`;
      if (left <= 0) flash.close();
    }, 100);
    flash.addEventListener("close", () => clearInterval(timer));
    flash.querySelector("[data-flash-close]").onclick = () => flash.close();
    flash.addEventListener("click", event => { if (event.target === flash) flash.close(); });
  }
  // Each dashboard form remembers its page, so a failed action can return there with the popup.
  document.addEventListener("submit", event => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || form.method.toLowerCase() !== "post" || form.elements.return) return;
    form.append(Object.assign(document.createElement("input"), { type: "hidden", name: "return", value: location.pathname + location.search }));
  }, true);
})();
const sidebar = document.querySelector("#sidebar");
for (const form of document.querySelectorAll(".rating-step form")) {
  form.addEventListener("submit", event => {
    const score = form.elements.rating.value;
    if (!window.confirm(`Submit ${score} out of 5? You cannot change this rating afterward.`)) event.preventDefault();
  });
}
const bookingDialog = document.getElementById("booking-request");
if (bookingDialog) {
  const form = bookingDialog.querySelector("form");
  const { mode, date, worker } = form.elements;
  const updateDate = () => {
    date.disabled = mode.value !== "scheduled";
    date.parentElement.hidden = date.disabled;
  };
  mode.addEventListener("change", updateDate);
  for (const button of document.querySelectorAll("[data-provider]")) {
    button.onclick = () => {
      if (worker.value !== button.dataset.provider) {
        form.reset();
        worker.value = button.dataset.provider;
        mode.value = new URLSearchParams(location.search).get("mode") === "scheduled" ? "scheduled" : "today";
      }
      bookingDialog.querySelector("#booking-person").textContent = button.closest("article").querySelector("h3").textContent;
      updateDate();
      bookingDialog.showModal();
      bookingDialog.scrollTop = 0;
    };
  }
  for (const button of bookingDialog.querySelectorAll("[data-dismiss]")) button.onclick = () => bookingDialog.close();
  // Opened from "Book with Escrow" on a skill offering.
  if (bookingDialog.dataset.prefill) {
    const offer = JSON.parse(bookingDialog.dataset.prefill);
    form.reset();
    worker.value = offer.worker;
    form.elements.offering.value = offer.offering;
    form.elements.title.value = offer.title;
    form.elements.budget.value = offer.budget;
    form.elements.budget.min = Math.max(Number(form.elements.budget.min) || 0, offer.budget);
    bookingDialog.querySelector("#booking-person").textContent = offer.name + " · Skill offering";
    updateDate();
    bookingDialog.showModal();
  }
}
// Edit and change-request popups on Bookings.
for (const button of document.querySelectorAll("[data-dialog]")) {
  const dialog = document.getElementById(button.dataset.dialog);
  if (!dialog) continue;
  // A button inside another popup (Open a dispute in Escrow history) swaps popups instead of stacking them.
  button.onclick = () => { const from = button.closest("dialog[open]"); if (from && from !== dialog) from.close(); dialog.showModal(); dialog.scrollTop = 0; };
  for (const close of dialog.querySelectorAll("[data-dismiss]")) close.onclick = () => dialog.close();
  dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
  const { mode, date } = dialog.querySelector("form")?.elements || {};
  if (mode && date) mode.addEventListener("change", () => { date.disabled = mode.value !== "scheduled"; date.parentElement.hidden = date.disabled; });
}
const publishWork = document.getElementById("publish-work");
if (publishWork) {
  document.getElementById("open-publish").onclick = () => publishWork.showModal();
  for (const button of publishWork.querySelectorAll("[data-dismiss]")) {
    button.onclick = () => publishWork.close();
  }
}
const menu = document.querySelector("#menu");
const mobile = matchMedia("(max-width: 760px)");
function toggleSidebar(open) {
  sidebar.hidden = !open;
  menu.setAttribute("aria-expanded", String(open));
  document.body.classList.toggle("drawer", mobile.matches && open);
  document.querySelector("#workspace").inert = mobile.matches && open;
  if (mobile.matches && open) sidebar.querySelector("nav a").focus();
}
if (!sidebar.hasAttribute("popover")) {
  toggleSidebar(!mobile.matches);
  mobile.onchange = () => toggleSidebar(!mobile.matches);
  menu.onclick = () => toggleSidebar(sidebar.hidden);
}
const home = document.querySelector("section.vg-home");
if (home) {
  const wirePopups = root => {
    for (const button of root.querySelectorAll("[data-open]"))
      // A button inside a popup that opens another (View → Apply Now) swaps them, so they don't stack.
      button.onclick = () => { const next = document.getElementById(button.dataset.open); button.closest("dialog")?.close(); next.showModal(); };
    for (const button of root.querySelectorAll("[data-close]"))
      button.onclick = () => button.closest("dialog").close();
  };
  wirePopups(home);
  // A filtered list arrived without a new page (freelancer.js).
  document.addEventListener("vg:list", event => wirePopups(event.target));
  // Feed toggle: the first tab is the default; a matching #hash shows the other.
  // Only panels marked data-feed-panel are hidden, so the freelancer's skills stay listed below.
  const feeds = [...home.querySelectorAll(".vg-tabs [data-feed]")].map(link => link.dataset.feed);
  // One pill glides between the tabs, which differ in width, so its place is measured.
  const tabs = home.querySelector(".vg-tabs"), pill = document.createElement("i");
  let shownFeed;
  function placePill() {
    const tab = tabs.querySelector("[aria-current=true]");
    if (!tab?.offsetWidth) return;
    Object.assign(pill.style, { width: tab.offsetWidth + "px", height: tab.offsetHeight + "px", translate: `${tab.offsetLeft}px ${tab.offsetTop}px` });
  }
  function showFeed() {
    const want = location.hash.slice(1);
    const current = feeds.includes(want) ? want : feeds[0];
    const moved = shownFeed && shownFeed !== current;
    // Set before the panels change, so the one being shown enters from the side the pill moved to.
    if (moved) home.dataset.feedFrom = feeds.indexOf(current) > feeds.indexOf(shownFeed) ? "right" : "left";
    shownFeed = current;
    for (const name of feeds) { const box = document.getElementById(name); if (box?.hasAttribute("data-feed-panel")) box.hidden = name !== current; }
    for (const link of home.querySelectorAll("[data-feed]"))
      link.setAttribute("aria-current", String(link.dataset.feed === current));
    for (const link of home.querySelectorAll("[data-feed-link]")) link.hidden = link.dataset.feedLink !== current;
    // Cards that belong to one tab only, such as the rating card.
    for (const card of home.querySelectorAll("[data-feed-only]")) card.hidden = card.dataset.feedOnly !== current;
    if (!moved) return;
    placePill();
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      pill.animate([{ scale: "1 1" }, { scale: "1.06 .8", offset: .3 }, { scale: ".98 1.05", offset: .65 }, { scale: "1 1" }], { duration: 380, easing: "ease-out" });
  }
  if (feeds.length > 1) {
    pill.className = "vg-tab-pill";
    pill.setAttribute("aria-hidden", "true");
    window.addEventListener("hashchange", showFeed);
    // Switch in place: following the anchor would scroll the page and carry the toggle out of view.
    tabs.addEventListener("click", event => {
      const link = event.target.closest("[data-feed]");
      if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (link.dataset.feed === shownFeed) return;
      history.pushState(null, "", link.hash);
      showFeed();
    });
    showFeed();
    tabs.append(pill);
    // Resizes and late fonts move the tabs: follow them at once, without the glide.
    new ResizeObserver(() => { tabs.classList.add("is-still"); placePill(); pill.offsetWidth; tabs.classList.remove("is-still"); }).observe(tabs);
  }
}
function closeDrawer() {
  toggleSidebar(false);
  menu.focus();
}
document.querySelector("#shade").onclick = closeDrawer;
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && !confirmation.open && document.body.classList.contains("drawer")) closeDrawer();
});
const deviceTheme = matchMedia("(prefers-color-scheme: dark)");
const themeOptions = document.querySelectorAll('input[name="dashboard-theme"]');
function applyTheme(theme) {
  document.body.classList.toggle("dark", theme === "dark" || (theme === "system" && deviceTheme.matches));
  for (const option of themeOptions) option.checked = option.value === theme;
}
function loadTheme() {
  const saved = localStorage.getItem("dashboard-theme");
  applyTheme(saved === "dark" || saved === "system" ? saved : "light");
}
loadTheme();
deviceTheme.addEventListener("change", loadTheme);
window.addEventListener("storage", event => {
  if (event.key === "dashboard-theme") loadTheme();
});
for (const option of themeOptions) option.addEventListener("change", () => {
  localStorage.setItem("dashboard-theme", option.value);
  applyTheme(option.value);
});
document.querySelector("#print-report")?.addEventListener("click", () => window.print());
function closeEntryMenu(menu) {
  menu.open = false;
  menu.querySelector("summary").focus({ preventScroll: true });
}

for (const trigger of document.querySelectorAll(".view-permissions")) {
  const dialog = document.getElementById(trigger.getAttribute("aria-controls"));
  trigger.onclick = () => dialog.showModal();
  dialog.querySelector("button").onclick = () => dialog.close();
}

for (const menu of document.querySelectorAll(".entry-menu")) {
  menu.addEventListener("keydown", event => {
    if (event.key === "Escape") closeEntryMenu(menu);
  });
  const editor = menu.closest(".access-entry").querySelector(".permission-editor");
  if (!editor) continue;
  const form = editor.querySelector("form");
  menu.querySelector(".open-edit").onclick = () => {
    closeEntryMenu(menu);
    form.reset();
    syncGroups(form);
    form.elements.until.setCustomValidity("");
    editor.showModal();
    editor.scrollTop = 0;
  };
  menu.querySelector('[value="revoke"]').onclick = () => closeEntryMenu(menu);
  editor.querySelector(".cancel-edit").onclick = () => editor.close();
}

for (const event of ["click", "focusin"]) {
  document.addEventListener(event, e => {
    const menu = document.querySelector(".entry-menu[open]");
    if (menu && !menu.contains(e.target)) menu.open = false;
  });
}

const notificationBell = document.querySelector('button[popovertarget="notifications"]');
async function markNotificationsSeen() {
  const id = notificationBell?.dataset.unread;
  if (!id) return;
  const csrf = document.querySelector('form[action="/logout"] input[name="csrf"]').value;
  try {
    const response = await fetch("/dashboard/notifications/seen", {
      method: "POST", body: new URLSearchParams({ id, csrf }), keepalive: true,
    });
    if (response.status === 204 && notificationBell.dataset.unread === id) {
      delete notificationBell.dataset.unread;
      notificationBell.setAttribute("aria-label", "Notifications");
    }
  } catch {
    // Keep the indicator and retry when the bell opens again.
  }
}
document.querySelector("#notifications")?.addEventListener("toggle", event => {
  if (event.newState === "open") markNotificationsSeen();
});
if (document.querySelector(".notice-inbox")) markNotificationsSeen();

// ---------- Live updates: new notifications and unread messages arrive without a reload ----------
(() => {
  const popup = document.getElementById("notifications");
  if (!notificationBell || !popup) return;
  let known = popup.querySelector("[data-notice]")?.dataset.notice || "";
  let busy = false, failures = 0;
  const badge = (link, count) => {
    if (!link) return;
    let dot = link.querySelector(".vg-msg-count");
    if (!count) { dot?.remove(); return; }
    if (!dot) link.append(dot = Object.assign(document.createElement("span"), { className: "vg-msg-count" }));
    dot.setAttribute("aria-hidden", "true");
    dot.textContent = count > 9 ? "9+" : String(count);
  };
  const label = (link, name, count) => link?.setAttribute("aria-label", name + (count ? `, ${count} unread` : ""));
  const region = Object.assign(document.createElement("div"), { className: "vg-toasts" });
  region.setAttribute("role", "status");
  region.setAttribute("aria-live", "polite");
  document.body.append(region);
  const toast = item => {
    const card = document.createElement(item.href ? "a" : "div");
    card.className = "vg-toast";
    if (item.href) card.href = item.href;
    const text = document.createElement("span");
    text.className = "vg-toast-text";
    const title = Object.assign(document.createElement("strong"), { textContent: item.title });
    const body = Object.assign(document.createElement("small"), { textContent: item.message });
    text.append(title, body);
    const close = Object.assign(document.createElement("button"), { type: "button", className: "vg-toast-close", textContent: "×" });
    close.setAttribute("aria-label", "Dismiss");
    close.onclick = event => { event.preventDefault(); event.stopPropagation(); card.remove(); };
    const glyph = Object.assign(document.createElement("span"), { className: "vg-toast-icon" });
    const svg = notificationBell.querySelector("svg")?.cloneNode(true);
    if (svg) glyph.append(svg);
    glyph.setAttribute("aria-hidden", "true");
    card.append(glyph, text, close);
    region.append(card);
    while (region.children.length > 3) region.firstElementChild.remove();
    setTimeout(() => { card.classList.add("is-leaving"); setTimeout(() => card.remove(), 300); }, 7000);
  };
  async function check() {
    if (busy || document.hidden) return;
    busy = true;
    try {
      const response = await fetch("/dashboard/notifications/poll", { headers: { Accept: "application/json" }, cache: "no-store" });
      if (!response.ok || !(response.headers.get("content-type") || "").includes("json")) { failures++; return; }
      failures = 0;
      const data = await response.json();
      if (data.latest !== known) {
        const preview = popup.querySelector(".notice-preview");
        if (preview) preview.innerHTML = data.html;
        const head = popup.querySelector(".notice-head");
        let pill = head?.querySelector(".notice-count");
        if (data.count && head) {
          if (!pill) head.append(pill = Object.assign(document.createElement("span"), { className: "notice-count" }));
          pill.textContent = data.count + " new";
        } else pill?.remove();
        if (data.newest && data.newest.id === data.latest) toast(data.newest);
        known = data.latest;
      }
      if (data.unread) {
        notificationBell.dataset.unread = data.unread;
        notificationBell.setAttribute("aria-label", "Notifications, unread updates");
        if (popup.matches(":popover-open")) markNotificationsSeen();
      } else if (notificationBell.dataset.unread) {
        delete notificationBell.dataset.unread;
        notificationBell.setAttribute("aria-label", "Notifications");
      }
      const inbox = document.querySelector('a.vg-msg-link[href="/dashboard/inbox"]');
      badge(inbox, data.messages); label(inbox, "Messages", data.messages);
      const staff = document.querySelector('a.vg-msg-link[href="/dashboard/messages"]');
      badge(staff, data.chat); label(staff, "Staff messages", data.chat);
    } catch {
      failures++;
    } finally {
      busy = false;
    }
  }
  // Every 10 seconds while the tab is visible; straight away when it comes back into view.
  // After repeated failures (signed out, offline) it slows down instead of hammering the server.
  let wait = 0;
  setInterval(() => { if (wait-- > 0) return; wait = Math.min(failures, 6); check(); }, 10000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
})();

const recipients = [...document.querySelectorAll('.audience-options input')];
function validateRecipients() {
  recipients[0].setCustomValidity(recipients.some(box => box.checked) ? "" : "Choose at least one audience.");
}
if (recipients.length) {
  validateRecipients();
  for (const box of recipients) box.addEventListener("change", () => {
    if (box.checked) {
      for (const other of recipients) {
        if (other !== box && (box.value === "all" || other.value === "all")) other.checked = false;
      }
    }
    validateRecipients();
  });
}

const moderatorTabs = [...document.querySelectorAll('.moderator-tabs [role="tab"]')];
const staffPath = document.querySelector(".staff-path");
function updateStaffPath(tab) {
  if (!staffPath || !tab) return;
  const page = staffPath.children[2];
  if (!page) return;
  const label = tab.textContent.trim();
  staffPath.querySelector(".staff-path-tab")?.remove();
  if (label.toLowerCase() === page.textContent.toLowerCase()) {
    page.setAttribute("aria-current", "page");
    return;
  }
  page.removeAttribute("aria-current");
  const item = document.createElement("span");
  item.className = "staff-path-tab";
  item.setAttribute("aria-current", "page");
  item.textContent = label;
  staffPath.append(item);
}
updateStaffPath(document.querySelector('main :is(.config-tabs,.log-categories) [aria-current="page"]'));
function showModeratorCategory(key) {
  const current = moderatorTabs.find(tab => tab.dataset.category === key) || moderatorTabs[0];
  updateStaffPath(current);
  for (const tab of moderatorTabs) {
    const active = tab === current;
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
    document.getElementById(tab.getAttribute("aria-controls")).hidden = !active;
  }
}
for (const [index, tab] of moderatorTabs.entries()) {
  tab.addEventListener("click", () => {
    const key = tab.dataset.category;
    showModeratorCategory(key);
    if (location.hash !== "#" + key) {
      const url = new URL(location.href);
      url.hash = key;
      history.pushState(null, "", url);
    }
  });
  tab.addEventListener("keydown", event => {
    const count = moderatorTabs.length;
    const next = { ArrowLeft: (index + count - 1) % count, ArrowRight: (index + 1) % count, Home: 0, End: count - 1 };
    if (!Object.hasOwn(next, event.key)) return;
    event.preventDefault();
    const target = moderatorTabs[next[event.key]];
    target.focus();
    target.click();
  });
}

function openAdminEntry() {
  if (moderatorTabs.length) showModeratorCategory(location.hash.slice(1) || moderatorTabs[0].parentElement.dataset.initial);
  const entry = document.querySelector(".access-entry:target");
  if (entry) {
    entry.scrollIntoView({ block: "center" });
    entry.querySelector(".open-edit")?.click();
  }
}
window.addEventListener("hashchange", openAdminEntry);
openAdminEntry();

function syncGroups(form) {
  const available = form.querySelectorAll('.permission-groups input[name="permissions"]');
  const countText = [...available].filter(box => box.checked).length + " of " + available.length + " permissions";
  for (const counter of form.querySelectorAll("[data-access-count]")) counter.textContent = countText;
  for (const group of form.querySelectorAll(".permission-group")) {
    const boxes = group.querySelectorAll('input[name="permissions"]');
    const count = [...boxes].filter(box => box.checked).length;
    group.querySelector(".group-count").textContent = count + " / " + boxes.length;
    const toggle = group.querySelector(".group-toggle");
    if (toggle) {
      toggle.checked = count === boxes.length;
      toggle.indeterminate = count > 0 && count < boxes.length;
    }
    group.querySelector(".category-description").textContent = [...boxes].map(box =>
      toggle.indeterminate ? (box.checked ? "✓ " : "○ ") + box.dataset.label : box.dataset.label
    ).join(" · ");
  }
}

for (const form of document.querySelectorAll("form.grant")) {
  if (!form.querySelector(".permission-group")) continue;
  const preset = form.querySelector(".preset");
  const boxes = [...form.querySelectorAll('.permission-groups input[name="permissions"]')];
  const picker = form.querySelector(".category-picker");
  if (picker) {
    let previous;
    form.querySelector(".open-categories").onclick = () => {
      previous = { checked: boxes.map(box => box.checked), preset: preset.value };
      picker.showModal();
      picker.querySelector(".permission-groups").scrollTop = 0;
    };
    function cancelSelection() {
      boxes.forEach((box, index) => { box.checked = previous.checked[index]; });
      preset.value = previous.preset;
      syncGroups(form);
    }
    picker.addEventListener("cancel", cancelSelection);
    for (const button of picker.querySelectorAll("[data-cancel-categories]")) {
      button.onclick = () => {
        cancelSelection();
        picker.close();
      };
    }
    picker.querySelector("[data-apply-categories]").onclick = () => picker.close();
  }
  for (const button of form.querySelectorAll("[data-permissions]")) {
    button.addEventListener("click", () => {
      for (const box of boxes) box.checked = button.dataset.permissions === "all";
      if (preset) preset.value = "";
      syncGroups(form);
    });
  }
  if (preset) preset.onchange = () => {
    if (!preset.value) return;
    const keys = preset.value.split(",");
    for (const box of boxes) box.checked = keys.includes(box.value);
    syncGroups(form);
  };
  form.addEventListener("change", event => {
    const input = event.target;
    if (input.classList.contains("group-toggle")) {
      const group = input.closest(".permission-group");
      for (const box of group.querySelectorAll('input[name="permissions"]')) box.checked = input.checked;
    } else if (input.name !== "permissions") return;
    if (preset) preset.value = "";
    syncGroups(form);
  });
  syncGroups(form);
}

const confirmation = document.querySelector("#confirm-action");
const accept = document.querySelector("#accept-action");
const cancel = document.querySelector("#cancel-action");
const featureList = document.querySelector("#confirm-features");
const confirmForm = document.querySelector("#confirmation-form");
const reason = confirmForm.elements.reason;
const actionReasons = JSON.parse(reason.dataset.options);
const deleteEmail = confirmForm.elements.confirmEmail;
deleteEmail.addEventListener("input", () => deleteEmail.setCustomValidity(""));
const passwordLabel = document.querySelector("#confirm-password");
const password = confirmForm.elements.currentPassword;
const confirmError = document.querySelector("#confirm-error");
let pendingAction = null;
let approvedForm = null;

for (const form of document.querySelectorAll('form[action="/logout"], form[action="/dashboard/access"], form.user-controls')) {
  form.addEventListener("submit", event => {
    if (approvedForm === form) return;
    event.preventDefault();
    if (confirmation.open) return;
    if (form.classList.contains("user-controls")) closeEntryMenu(form.closest(".entry-menu"));
    const action = form.getAttribute("action") === "/logout" ? "logout" : event.submitter?.value;
    const email = form.elements.namedItem("email")?.value.trim() || form.dataset.account;
    const until = form.elements.namedItem("until");
    if (until && action !== "revoke") {
      until.setCustomValidity("");
      if (until.value && new Date(until.value + "+08:00") <= new Date()) {
        until.setCustomValidity("Choose a future date and time in Manila.");
        until.oninput = () => until.setCustomValidity("");
        until.reportValidity();
        return;
      }
    }
    const choices = {
      suspend: ["Suspend account?", "Sign " + email + " out and block access until reactivation?", "Suspend account"],
      reactivate: ["Reactivate account?", "Allow " + email + " to sign in again?", "Reactivate account"],
      delete: ["Delete account?", "Permanently remove the profile and credentials for " + email + "? This cannot be undone. Audit logs will remain.", "Delete account"],
      logout: ["Log out?", "You will need to sign in again to continue.", "Log out"],
      grant: ["Grant Moderator access?", "Promote " + email + " to Moderator with the permissions below?", "Grant access"],
      update: ["Save permissions?", "Replace the permissions for " + email + " with the list below?", "Save permissions"],
      revoke: ["Remove Moderator access?", "Return " + email + " to their original role and remove all Moderator permissions?", "Remove access"],
    };
    const [title, message, button] = choices[action];
    confirmation.querySelector("h2").textContent = title;
    confirmation.querySelector("p").textContent = message;
    accept.textContent = button;
    accept.classList.toggle("danger", ["logout", "revoke", "suspend", "delete"].includes(action));
    featureList.replaceChildren();
    featureList.hidden = !["grant", "update", "revoke"].includes(action);
    if (!featureList.hidden) {
      const boxes = [...form.querySelectorAll('input[name="permissions"]')];
      const labels = list => list.map(input => input.dataset.label).join(", ") || "None";
      const lines = [];
      if (action !== "grant") lines.push("Before: " + labels(boxes.filter(box => box.defaultChecked)));
      if (action !== "revoke") {
        lines.push("Enabled: " + labels(boxes.filter(box => box.checked)));
        lines.push(until.value ? "Ends: " + until.value.replace("T", " ") + " (Manila)" : Number(until.dataset.days) ? until.dataset.days + " days of access" : "Permanent access");
      }
      for (const text of lines) {
        const item = document.createElement("li");
        item.textContent = text;
        featureList.append(item);
      }
    }
    password.value = "";
    deleteEmail.value = "";
    deleteEmail.setCustomValidity("");
    deleteEmail.disabled = deleteEmail.closest("label").hidden = action !== "delete";
    reason.options.length = 1;
    for (const label of actionReasons[action] || []) reason.add(new Option(label, label));
    reason.selectedIndex = 0;
    reason.disabled = reason.closest("label").hidden = action === "logout";
    password.disabled = passwordLabel.hidden = action === "logout";
    confirmError.textContent = "";
    pendingAction = { form, submitter: event.submitter, action };
    confirmation.showModal();
    (action === "delete" ? deleteEmail : password.disabled ? cancel : reason).focus();
  });
}
cancel.onclick = () => confirmation.close();
confirmation.addEventListener("cancel", event => {
  if (accept.disabled) event.preventDefault();
});
confirmation.addEventListener("close", () => {
  if (confirmation.open) return;
  pendingAction = null;
  password.value = "";
  reason.value = "";
  deleteEmail.value = "";
  deleteEmail.disabled = password.disabled = reason.disabled = true;
  confirmError.textContent = "";
});
confirmForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (!pendingAction || !confirmation.open || accept.disabled) return;
  const { form, submitter, action } = pendingAction;
  if (action === "logout") {
    confirmation.close();
    approvedForm = form;
    try {
      form.requestSubmit(submitter || undefined);
    } finally {
      approvedForm = null;
    }
    return;
  }

  const body = new URLSearchParams(new FormData(form, submitter));
  if (action === "delete") {
    if (deleteEmail.value.trim().toLowerCase() !== form.dataset.account.toLowerCase()) {
      deleteEmail.setCustomValidity("The email must match the selected account.");
      deleteEmail.reportValidity();
      return;
    }
    body.set("confirmEmail", deleteEmail.value);
  }
  body.set("currentPassword", password.value);
  body.set("reason", reason.value.trim());
  password.value = "";
  confirmError.textContent = "";
  deleteEmail.disabled = reason.disabled = password.disabled = cancel.disabled = accept.disabled = true;
  accept.setAttribute("aria-busy", "true");
  try {
    const response = await fetch(form.getAttribute("action"), {
      method: "POST", body, headers: { Accept: "application/json" },
    });
    if (response.status === 204 || response.redirected) {
      if (form.classList.contains("user-controls")) location.reload();
      else location.assign("/dashboard/access" + location.search);
      return;
    }
    confirmError.textContent = response.status === 422 && action === "delete"
      ? "Settle active escrow before deleting this account."
      : response.status === 409
      ? "The account changed or is no longer available. Refresh the page."
      : response.status === 400
      ? "Check the reason and access deadline before confirming."
      : response.status === 401
      ? "Incorrect password. Enter your own current password."
      : response.status === 429
        ? "Too many attempts. Try again in 15 minutes."
        : "Unable to confirm access. Reload the page and try again.";
  } catch {
    confirmError.textContent = "Could not verify the result. Reload to check access before trying again.";
  }
  deleteEmail.disabled = action !== "delete";
  reason.disabled = password.disabled = cancel.disabled = accept.disabled = false;
  accept.removeAttribute("aria-busy");
  password.focus();
});

// Apply the server-rendered field rules to the proposed edit, including replacements.
for (const input of document.querySelectorAll('input[name="q"], input[name="currentPassword"]')) {
  const allowed = new RegExp(input.pattern, "u");
  function accepts(text) {
    const next = input.value.slice(0, input.selectionStart) + text +
      input.value.slice(input.selectionEnd);
    return next.length <= input.maxLength && allowed.test(next);
  }
  input.addEventListener("beforeinput", event => {
    if (event.data && !event.isComposing && !accepts(event.data)) event.preventDefault();
  });
  for (const type of ["paste", "drop"]) {
    input.addEventListener(type, event => {
      const text = (event.clipboardData || event.dataTransfer)?.getData("text/plain");
      if (text && !accepts(text)) event.preventDefault();
    });
  }
  // Some keyboards and autofill changes cannot be cancelled before insertion.
  function validateEdit() {
    if (!allowed.test(input.value)) input.value = "";
  }
  input.addEventListener("input", event => {
    if (!event.isComposing) validateEdit();
  });
  input.addEventListener("compositionend", validateEdit);
}
const upload = document.getElementById("credential-upload");
upload?.addEventListener("submit", async event => {
  event.preventDefault();
  const data = new FormData(upload);
  const file = data.get("file");
  const status = upload.querySelector('[role="status"]');
  const format = { "application/pdf": "PDF", "image/png": "PNG", "image/jpeg": "JPEG" }[file.type];
  if (!format || file.size > Number(upload.dataset.limit) * 1048576) {
    status.textContent = "Check the selected file type and size.";
    return;
  }
  upload.querySelector("button").disabled = true;
  upload.querySelector("button").setAttribute("aria-busy", "true");
  try {
    const encoded = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    const response = await fetch(upload.action, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...Object.fromEntries(data), format, file: encoded }) });
    if (response.status === 201) location.reload();
    else if (response.headers.get("content-type")?.includes("application/json")) status.textContent = (await response.json()).message;
    else if (response.redirected || [401, 403].includes(response.status)) status.textContent = "Your session changed or expired. Reload this page and sign in again.";
    else if (response.status === 413) status.textContent = `Choose a file no larger than ${upload.dataset.limit} MB.`;
    else if (response.status === 429) status.textContent = "Too many uploads. Wait a minute before retrying.";
    else status.textContent = response.status === 409 ? "Remove an older credential first." : "The server could not save the document. Please try again.";
  } catch {
    status.textContent = "Unable to upload this file.";
  } finally {
    upload.querySelector("button").disabled = false;
    upload.querySelector("button").removeAttribute("aria-busy");
  }
});

