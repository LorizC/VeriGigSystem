// Skeleton screens. Two moments need one:
// 1. A React page is starting: <script src="/assets/loading.js" data-boot="auth|onboarding|landing"> as the
//    first thing in <body> covers the page until the app has drawn.
// 2. A link or search was used and the server takes a moment: the next page's outline replaces this one.
(() => {
  const bone = (width, height = 12, radius) =>
    `<i style="width:${typeof width === "number" ? width + "px" : width};height:${height}px${radius ? `;border-radius:${radius}px` : ""}"></i>`;
  const row = (...parts) => `<div class="sk-row">${parts.join("")}</div>`;
  const ends = (...parts) => `<div class="sk-row end">${parts.join("")}</div>`;
  const stack = (...parts) => `<div class="sk-stack">${parts.join("")}</div>`;
  const card = (...parts) => `<div class="sk-card">${parts.join("")}</div>`;
  const times = (count, part) => Array(count).fill(part).join("");
  const person = row(bone(38, 38, 38), stack(bone("55%"), bone("35%", 9)));
  const heading = ends(stack(bone(230, 26), bone("min(420px,80%)")), bone(120, 38, 20));
  const field = stack(bone(90, 10), bone("100%", 40, 12));
  const item = card(ends(bone("45%", 16), bone(80, 22, 20)), bone("90%"), bone("65%"), row(bone(70, 22, 20), bone(90, 22, 20)));
  const top = `<div class="sk-row end sk-top">${row(bone(32, 32, 9), bone(80, 16))}${bone(150, 34, 20)}</div>`;

  // Inside the dashboard: only the content area changes.
  const inner = {
    home: heading + `<div class="sk-metrics">${times(4, card(bone("60%", 10), bone("45%", 24), bone("75%", 18, 20)))}</div>` +
      `<div class="sk-columns">${stack(bone(280, 40, 13), times(3, item))}${stack(bone(140, 16), card(bone(110, 20, 20), bone("70%", 16), bone("90%"), bone("100%", 38, 12)), card(bone("60%", 16), bone("90%"), bone(140, 38, 12)))}</div>`,
    list: heading + card(bone("100%", 40, 12)) + stack(times(4, item)),
    chat: `<div class="sk-columns chat">${card(times(6, person))}${card(person, bone("55%", 44, 14), `<div class="sk-row" style="justify-content:end">${bone("45%", 44, 14)}</div>`, bone("65%", 60, 14), bone("100%", 44, 12))}</div>`,
    form: card(row(bone(72, 72, 72), stack(bone(200, 20), bone(140)))) + `<div class="sk-columns">${card(times(4, field), bone(130, 40, 20))}${card(bone("60%", 16), times(3, bone("90%")))}</div>`,
  };
  // The whole window: signing in, onboarding steps and the public site.
  const outer = {
    auth: `<div class="sk-auth"><aside>${row(bone(40, 40, 12), stack(bone(90, 18), bone(150, 8)))}${stack(bone(170, 20, 20), bone("75%", 38), bone("60%", 38), bone("90%"), bone("80%"), times(3, person))}${bone(230)}</aside>
      <div class="sk-middle">${card(bone("70%", 26), bone("90%"), bone("100%", 40, 20), field, field, field, bone("100%", 46, 23))}</div></div>`,
    onboarding: top + `<div class="sk-middle">${card(bone(120, 22, 20), bone("75%", 26), bone("95%"), bone("60%"), bone("100%", 90, 16), field, bone("100%", 46, 12))}</div>`,
    landing: top + `<div class="sk-landing">${bone(260, 34, 20)}${bone("min(520px,90%)", 48, 12)}${bone("min(430px,75%)", 48, 12)}${bone("min(620px,95%)")}${bone("min(680px,100%)", 54, 27)}</div><div class="sk-tiles">${times(3, item)}</div>`,
    dashboard: top + `<div class="sk-main" style="padding:29px max(5.55vw,(100vw - 1180px)/2)">${inner.home}</div>`,
  };

  function build(kind, html) {
    const box = document.createElement("div");
    box.className = "sk " + kind;
    box.innerHTML = `<span class="sk-say" role="status">Loading…</span>${html}`;
    return box;
  }

  const boot = document.currentScript?.dataset.boot;
  if (outer[boot]) {
    const cover = build("sk-cover", outer[boot]);
    document.body.prepend(cover);
    // The app is a module, so it has run (or failed, leaving the plain form) by DOMContentLoaded.
    document.addEventListener("DOMContentLoaded", () => requestAnimationFrame(() => setTimeout(() => {
      cover.classList.add("sk-done");
      setTimeout(() => cover.remove(), 200);
    })));
  }

  // Only pages: files, exports and anything unknown stay out, since those leave this page in place.
  function layoutFor(path) {
    if (path === "/" || path === "/skills") return "landing";
    if (["/login", "/signup", "/forgot-password"].includes(path)) return "auth";
    if (["/verify", "/credentials"].includes(path)) return "onboarding";
    const section = /^\/dashboard(?:\/([\w-]+))?\/?$/.exec(path);
    if (!section) return "";
    if (!section[1] || section[1] === "overview") return "home";
    if (["inbox", "messages"].includes(section[1])) return "chat";
    if (["account", "edit-profile", "member", "staff-profile", "preview", "preferences"].includes(section[1])) return "form";
    return "list";
  }

  let timer, giveUp, restore;
  function clear() {
    clearTimeout(timer);
    clearTimeout(giveUp);
    restore?.();
    restore = null;
  }
  function show(layout) {
    const main = document.querySelector("#workspace > main");
    const inside = main && inner[layout];
    const box = inside ? build("sk-main", inside) : build("sk-cover", outer[inner[layout] ? "dashboard" : layout]);
    for (const open of document.querySelectorAll("[popover]:popover-open")) open.hidePopover();
    const scroll = window.scrollY;
    if (inside) {
      const { padding, maxWidth, margin } = getComputedStyle(main);
      Object.assign(box.style, { padding, maxWidth, margin: maxWidth === "none" ? margin : "auto" });
      main.classList.add("sk-away");
      main.after(box);
      window.scrollTo(0, 0);
    } else document.body.append(box);
    restore = () => {
      box.remove();
      if (inside) { main.classList.remove("sk-away"); window.scrollTo(0, scroll); }
    };
    // The request failed quietly or was stopped: give the page back.
    giveUp = setTimeout(clear, 20000);
  }
  function leave(address) {
    const url = new URL(address, location.href);
    if (url.origin !== location.origin) return;
    if (url.hash && url.pathname + url.search === location.pathname + location.search) return;
    const layout = layoutFor(url.pathname);
    if (!layout) return;
    clear();
    // Quick answers never flash a skeleton.
    timer = setTimeout(show, 180, layout);
  }

  // On window, after the page's own handlers have had the chance to cancel.
  window.addEventListener("click", event => {
    const link = event.target.closest?.("a[href]");
    if (!link || event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
    leave(link.href);
  });
  window.addEventListener("submit", event => {
    const form = event.target;
    if (event.defaultPrevented || (form.getAttribute("method") || "get").toLowerCase() !== "get" || form.getAttribute("target")) return;
    const url = new URL(form.getAttribute("action") || location.pathname, location.href);
    url.hash = "";
    leave(url.href);
  });
  window.addEventListener("keydown", event => { if (event.key === "Escape") clear(); });
  window.addEventListener("pageshow", event => { if (event.persisted) clear(); });
})();
