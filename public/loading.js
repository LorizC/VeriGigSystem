// Skeleton screens. Two moments need one:
// 1. A React page is starting: <script src="/assets/loading.js" data-boot="auth|onboarding|landing"> as the
//    first thing in <body> covers the page until the app has drawn.
// 2. A link or search was used and the server takes a moment: the next page's outline replaces this one.
// The outline is the page's own shape from the last time this tab showed it (positions and sizes only, never
// text). A page not seen yet gets the drawn layout below for its kind.
(() => {
  // ---------- Parts ----------
  const size = value => typeof value === "number" ? value + "px" : value;
  const bone = (width, height = 12, radius) =>
    `<i style="width:${size(width)};height:${height}px${radius ? `;border-radius:${radius}px` : ""}"></i>`;
  const box = name => (...parts) => `<div class="${name}">${parts.join("")}</div>`;
  const row = box("sk-row"), ends = box("sk-row end"), stack = box("sk-stack"), card = box("sk-card"), dark = box("sk-card dark-card");
  const tile = box("sk-tile"), split = box("sk-columns"), rail = box("sk-columns rail"), halves = box("sk-columns halves"), narrow = box("sk-narrow");
  const fold = box("sk-row end sk-fold"); // side by side, stacked on phones
  const times = (count, part) => Array(count).fill(part).join("");
  const grid = (count, part) => `<div class="sk-metrics" style="--n:${count}">${times(count, part)}</div>`;
  const pill = width => bone(width, 22, 20), button = width => bone(width, 34, 12);

  const person = row(bone(38, 38, 38), stack(bone(130), bone(90, 9)));
  const title = bone(170, 24);
  const heading = action => box("sk-row end sk-fold")(stack(bone(230, 26), bone("min(420px,80%)", 11)), action ? button(110) : "");
  const metric = card(bone("60%", 10), bone("45%", 24), pill("70%"));
  const search = `<div class="sk-card slim sk-search">${ends(bone("45%", 12), button(80))}</div>`;
  const chips = count => box("sk-row sk-chips")(times(count, bone(96, 28, 20)));
  const tabs = (width = 270) => bone(width, 42, 13).replace("<i", width < 270 ? "<i" : '<i class="sk-tabs"');
  const line = tile(ends(stack(bone("45%"), bone("65%", 9)), bone(70, 14)));
  const project = card(ends(stack(bone("40%", 15), bone("55%", 9)), pill(90)), bone("70%", 11), ends(row(pill(50), pill(60)), row(bone(110, 13), button(80))));
  const talent = card(fold(person, row(pill(100), pill(70))), bone("50%", 11), bone("25%", 11), row(pill(50), pill(60)), stack(line, line), ends(bone(90, 14), row(button(90), button(60))));
  const field = stack(bone(90, 10), bone("100%", 38, 10));
  const pair = `<div class="sk-pair">${field}${field}</div>`;
  const lines = (count, name = "50%") => card(bone(name, 15), times(count, line));
  const note = card(ends(bone("50%", 15), pill(70)), bone("95%", 10), bone("80%", 10), bone("90%", 10), button(130));
  const slab = dark(pill(120), bone("55%", 16), bone("75%", 10), bone("100%", 34, 10), bone("100%", 34, 10));
  const chart = card(ends(bone("45%", 15), pill(130)), `<div class="sk-bars">${[35, 60, 25, 80, 50, 95].map(h => `<i style="height:${h}%"></i>`).join("")}</div>`, bone(90, 10));
  const hero = card(box("sk-row end sk-fold")(box("sk-row sk-fold")(bone(78, 78, 78), stack(bone(200, 20), bone(150, 10))), row(button(130), button(90))));
  const form = card(bone(150, 16), field, pair, pair, stack(bone(90, 10), bone("100%", 90, 10)), button("100%"));
  const conversation = `<div class="sk-card sk-chat">${stack(ends(bone(90, 18), button(50)), times(5, person))}<div class="sk-stack">${person}${bone("50%", 44, 14)}
    <div class="sk-row right">${bone("40%", 44, 14)}</div>${bone("58%", 60, 14)}</div></div>`;
  const filters = card(ends(bone(60, 15), bone(40, 10)), times(3, stack(bone("60%", 11), times(3, row(bone(16, 16, 5), bone("60%", 10))))), button("100%"));

  // ---------- Dashboard pages: only the content area changes ----------
  const profile = hero + split(stack(lines(1), lines(2), lines(2)), stack(lines(3), card(bone("60%", 15), bone("90%", 10), bone("70%", 10)), card(times(3, bone("60%", 13)))));
  const shared = hero + split(stack(lines(2), card(bone("50%", 15), pill(110)), lines(2)), stack(slab, card(bone("60%", 15), bone("70%", 10))));
  const settings = narrow(bone("100%", 56, 15), card(box("sk-row end sk-fold sk-wide")(person, button(110))), card(bone("30%", 16), bone("85%", 10), bone("60%", 10)), card(bone("30%", 16), bone("60%", 10), `<div class="sk-metrics sk-themes" style="--n:3">${times(3, bone("100%", 150, 12))}</div>`));
  const listed = heading(true) + search + chips(5) + stack(times(4, project));
  const publish = heading() + split(form, stack(bone(190, 16), times(2, card(ends(pill(100), bone(110, 12)), bone("60%", 14), bone("80%", 10), row(button(70), button(90), button(60)))), slab));
  const home = (count, item) => heading(true) + grid(count, metric) + split(stack(fold(tabs(), pill(150)), times(3, item)), stack(bone(140, 16), slab, note));
  const money = main => heading(true) + grid(4, metric) + split(main, stack(lines(2), lines(1))) + lines(2);
  const escrow = heading() + grid(3, metric) + split(stack(chips(3), dark(box("sk-row end sk-fold")(stack(bone("40%", 16), bone("65%", 10)), stack(bone("100%", 15), bone("80%", 10)))),
    card(ends(bone("35%", 16), pill(120)), row(times(3, stack(`<i class="mid" style="width:22px;height:22px;border-radius:50%"></i>`, `<i class="mid" style="width:60px;height:10px"></i>`))), bone("70%", 11), bone("100%", 70, 12), row(button(130)))), stack(note, lines(2)));
  const workspace = {
    board: heading() + search + chips(7) + rail(filters, stack(times(4, project))),
    talent: heading() + search + chips(7) + rail(filters, stack(times(3, talent))),
    applications: heading(true) + stack(times(3, project)),
    applicants: heading() + stack(times(2, card(ends(stack(bone("30%", 15), bone("45%", 9)), pill(80)), `<div class="sk-tile line">${stack(fold(person, row(pill(100), pill(70))), bone("100%", 28, 10), `<div class="sk-row right">${button(90)}${button(80)}${button(60)}</div>`)}</div>`))),
    projects: listed, postings: listed, skills: publish, "job-posting": publish, contracts: escrow,
    earnings: money(stack(chart, lines(2))), spending: money(chart),
    bookings: heading() + grid(3, metric) + split(stack(card(box("sk-row end sk-fold")(stack(bone(90, 15), bone(220, 10)), row(button(34), button(80), button(34))), `<div class="sk-metrics week" style="--n:7">${times(7, bone("100%", 130, 10))}</div>`, bone("70%", 10)),
      card(row(pill(50), pill(80), pill(80)), row(bone("40%", 34, 10), button(70)))), stack(card(bone("50%", 15), bone("70%", 10)), card(bone("60%", 15), times(4, bone("90%", 10))), card(bone("60%", 15), bone("90%", 10), button("100%")))),
    inbox: conversation, account: profile, member: shared, preview: `<div class="sk-ribbon">${fold(row(pill(90), bone(280, 11)), button(120))}</div>` + shared,
    "edit-profile": heading(true) + split(card(row(bone(80, 80, 80), stack(bone(100, 14), row(button(130), button(70)), bone(220, 9))), times(4, pair), stack(bone(90, 10), bone("100%", 80, 10)), row(pill(60), pill(70), pill(110))), stack(card(pill(110), bone("60%", 15), bone("90%", 10), button("100%")), note)),
    preferences: title + settings,
    credentials: title + card(bone("40%", 16), bone("65%", 10), `<div class="sk-columns halves">${card(bone("60%", 14), field, bone("100%", 70, 12), button("100%"))}${dark(bone("55%", 14), times(3, stack(bone("40%", 11), bone("80%", 10))))}</div>`, bone(130, 14), bone("30%", 12)),
    notifications: title + narrow(card(bone(150, 16), times(4, line))),
  };
  const staffHeading = stack(bone(230, 9), bone(210, 26), bone("min(420px,80%)", 11));
  const account = tile(`<div class="sk-row end sk-fold">${stack(bone("70%"), bone("90%", 9), bone("50%", 9))}${times(4, stack(bone("60%", 9), bone("75%", 10)))}${button(80)}</div>`);
  const people = staffHeading + tabs(330) + card(bone(140, 16), bone(210, 10), fold(bone("50%", 38, 10), row(button(90), button(90), button(80))), times(4, account));
  const logs = staffHeading + tabs(400) + card(bone(130, 16), bone("45%", 10), `<div class="sk-row sk-fold">${times(4, field)}${button(100)}</div>`, times(4, line));
  const review = staffHeading + tabs(270) + card(bone(240, 16), bone("50%", 10), times(3, tile(fold(stack(bone("40%"), bone("30%", 9), bone("55%", 9)), box("sk-row sk-chips")(pill(60), button(130), button(60), button(60))))));
  const reports = staffHeading + bone("50%", 10) + tabs(170) + stack(times(2, card(ends(bone("35%", 15), pill(80)), bone("60%", 10), bone("50%", 10))));
  const figure = card(ends(stack(bone("55%", 10), bone("35%", 24)), bone(32, 32, 10)));
  const staff = {
    accounts: people, users: people, access: people, "auth-logs": logs, "system-logs": logs, alerts: logs, activity: logs,
    "my-log": staffHeading + card(bone(130, 16), bone("45%", 10), `<div class="sk-row sk-fold">${times(4, field)}${button(100)}</div>`, times(4, line)),
    queue: review, "credential-review": review, verification: review, guidance: review,
    cases: staffHeading + tabs(270) + split(card(bone("45%", 15), times(2, line)), lines(2)),
    disputes: reports, "project-reports": reports,
    escrow: staffHeading + ends(bone("50%", 10), button(150)) + grid(4, figure) + card(bone(200, 12)) + tabs(330) + stack(times(3, card(ends(bone("30%", 15), pill(80)), bone("60%", 10), bone("50%", 10), bone("25%", 11)))),
    matches: staffHeading + ends(bone(330, 24), button(150)) + grid(3, figure) + card(bone("30%", 15), bone("60%", 10), bone("20%", 10)),
    settings: staffHeading + `<div class="sk-row wrap">${times(10, bone(105, 28, 20))}</div>` + `<div class="sk-columns form">${card(bone("50%", 15), field, button("100%"))}${card(bone("45%", 15), bone("100%", 76, 12), times(4, field))}</div>`,
    announcements: staffHeading + `<div class="sk-columns form flip">${card(bone("40%", 15), bone("90%", 10), row(times(3, bone("30%", 36, 10))), stack(bone(70, 10), bone("100%", 110, 10)), button(140))}${card(bone("40%", 15), bone("60%", 10))}</div>`,
    messages: staffHeading + conversation, account: staffHeading + profile, "staff-profile": staffHeading + profile,
    preferences: staffHeading + settings, notifications: staffHeading + narrow(card(bone(150, 16), times(4, line))),
  };
  const total = card(ends(stack(bone("55%", 10), bone("35%", 24)), bone(32, 32, 10)), pill(110));
  const staffHome = admin => fold(staffHeading, button(140)) + fold(tabs(270), row(button(100), button(100), button(90))) + (admin ? grid(6, total).replace("--n:6", "--n:3").replace("sk-metrics", "sk-metrics two") : grid(4, figure) + grid(4, figure)) +
    split(admin ? card(bone("30%", 16), bone("70%", 10), grid(4, bone("100%", 70, 12))) : chart, stack(slab, lines(1)));

  function inner(section) {
    const { classList } = document.body, known = pages => Object.hasOwn(pages, section) && pages[section];
    if (classList.contains("staff")) return section ? known(staff) || logs : staffHome(!!document.querySelector('.vg-top a[href="/dashboard/access"]'));
    const client = classList.contains("client-shell");
    if (client && section === "account") return heading() + hero + split(stack(lines(3), lines(3)), stack(slab, note));
    return section ? known(workspace) || heading() + stack(times(3, project)) : home(client ? 3 : 4, client ? talent : project);
  }

  // ---------- The whole window: signing in, onboarding steps and the public site ----------
  const top = `<div class="sk-row end sk-top">${row(bone(32, 32, 9), bone(80, 16))}${row(times(4, bone(70, 12)))}${bone(150, 34, 20)}</div>`;
  const padded = html => `<div class="sk-main sk-padded">${html}</div>`;
  const signing = (...parts) => `<div class="sk-auth"><aside>${row(bone(40, 40, 12), stack(bone(90, 18), bone(150, 8)))}${stack(bone(170, 20, 20), bone("75%", 38), bone("60%", 38), bone("90%"), bone("80%"), times(3, person))}${bone(230)}</aside>
    <div class="sk-middle">${card(bone("70%", 26), bone("90%"), ...parts)}</div></div>`;
  const send = bone("100%", 46, 23), google = bone("100%", 40, 20), foot = `<div class="sk-row mid">${bone(190, 11)}</div>`;
  function outer(path, hash) {
    if (path.startsWith("/dashboard")) return top + padded(inner(""));
    if (path === "/credentials") return top + padded(stack(pill(230), bone("min(420px,80%)", 28), bone("min(560px,95%)", 11)) + split(stack(card(bone("45%", 17), bone("80%", 10), bone("100%", 110, 16), button("100%")), card(ends(bone("40%", 17), bone(80, 10)), times(2, line))), dark(pill(150), bone("60%", 18), bone("95%", 10), times(3, bone("100%", 56, 12)))));
    if (path === "/verify") return top + `<div class="sk-middle">${card(bone(48, 48, 14), bone("75%", 26), bone("95%"), row(times(6, bone("13%", 52, 12))), bone("100%", 46, 12), foot)}</div>`;
    if (path === "/forgot-password" || hash === "#forgot-password") return signing(field, send, foot);
    if ((path === "/signup" && hash !== "#sign-in") || /^#(client-)?sign-up$/.test(hash)) return signing(google, pair, field, field, field, bone("75%", 12), send, google, foot);
    if (path === "/login" || path === "/signup") return signing(field, field, bone(130, 12), send, google, foot);
    if (path === "/skills" || hash.startsWith("#/skills")) return top + `<div class="sk-browse">${bone("100%", 200, 24)}${chips(6)}<div class="sk-tiles">${times(6, card(person, bone("80%", 16), bone("40%", 10), bone("100%", 10), bone("75%", 10), bone("100%", 42, 22)))}</div></div>`;
    return top + `<div class="sk-landing">${bone(260, 34, 20)}${bone("min(520px,90%)", 48, 12)}${bone("min(430px,75%)", 48, 12)}${bone("min(620px,95%)")}${bone("min(680px,100%)", 54, 27)}${row(times(4, bone(110, 34, 20)))}</div>
      <div class="sk-browse">${bone("min(520px,90%)", 36, 10)}${bone("min(420px,80%)", 36, 10)}</div>`;
  }

  // ---------- Remembered outlines ----------
  const place = (path, hash = "") => {
    const { classList } = document.body, role = classList.contains("staff") ? "s" : classList.contains("client-shell") ? "c" : classList.contains("freelancer") ? "f" : "";
    return "vg-outline:" + (path.startsWith("/dashboard") ? role : "") + (classList.contains("dark") ? "d" : "") + path.replace(/\/$/, "") + (path.startsWith("/dashboard") ? "" : hash.split("?")[0]);
  };
  // Every visible card, control and line of text near the top of the page, as [kind, x, y, width, height, radius].
  // Kinds: c card, t tinted card, d dark card, b shape, n shape on a dark card.
  function outline(root) {
    const base = root.getBoundingClientRect(), limit = innerHeight * 1.25, darkTheme = document.body.classList.contains("dark"), found = [];
    const add = (kind, r, radius) => {
      const x = r.left - base.left, y = r.top - base.top;
      if (r.width < 3 || r.height < 3 || y > limit || r.right <= base.left || r.left >= base.right) return;
      found.push([kind, ...[x, y, r.width, r.height, Math.min(parseFloat(radius) || 0, 99)].map(Math.round)]);
    };
    (function walk(el, onDark) {
      if (found.length >= 260 || el.inert || el.matches("dialog, [popover], .sk, .sk-say, script, style, template, .glide-pill, .vg-tab-pill") || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return;
      const style = getComputedStyle(el), r = el.getBoundingClientRect();
      if (style.position === "fixed" || (r.width && r.width <= 1) || r.top - base.top > limit) return;
      const [red, green, blue, alpha = 1] = (style.backgroundColor.match(/[\d.]+/g) || [0, 0, 0, 0]).map(Number);
      const filled = alpha > .05 || style.backgroundImage !== "none", edged = parseFloat(style.borderTopWidth) > 0 && parseFloat(style.borderLeftWidth) > 0;
      const shape = el.matches("input, select, textarea, button, img, svg, canvas") ||
        ((filled || edged) && r.height <= 48 && !el.querySelector("div, p, h2, input, select, button, a, small, i"));
      if (shape) return add(onDark ? "n" : "b", r, style.borderTopLeftRadius);
      if (el !== root && (filled || edged) && r.width > 40 && r.height > 24) {
        const light = (red * .3 + green * .59 + blue * .11) / 255;
        const deep = filled && alpha > .5 && light < .3 && !darkTheme;
        add(deep ? "d" : darkTheme || !filled || light > .985 ? "c" : "t", r, style.borderTopLeftRadius);
        onDark = deep || (onDark && !(filled && light > .6));
      }
      for (const node of el.childNodes) {
        if (node.nodeType === 1) walk(node, onDark);
        else if (node.nodeType === 3 && node.data.trim()) {
          const range = document.createRange();
          range.selectNodeContents(node);
          for (const text of range.getClientRects()) {
            const height = text.height * .58;
            add(onDark ? "n" : "b", { left: text.left, right: text.right, top: text.top + (text.height - height) / 2, width: text.width, height }, 6);
          }
        }
      }
    })(root, false);
    return { width: innerWidth, height: Math.round(Math.min(base.height, limit)), found };
  }
  const contentRoot = () => document.querySelector("#workspace > main") || document.getElementById("root");
  function remember() {
    const root = contentRoot();
    if (!root || document.querySelector(".sk-main, .sk-cover") || document.hidden || document.documentElement.hidden) return;
    try { sessionStorage.setItem(place(location.pathname, location.hash), JSON.stringify(outline(root))); } catch { /* No storage: the drawn layouts are used. */ }
  }
  function remembered(path, hash) {
    try {
      const saved = JSON.parse(sessionStorage.getItem(place(path, hash)));
      // Another window size lays the page out differently.
      if (!saved?.found.length || Math.abs(saved.width - innerWidth) > 16) return "";
      return `<div class="sk-exact" style="height:${saved.height}px">${saved.found.map(([kind, x, y, width, height, radius]) =>
        `<${"bn".includes(kind) ? "i" : "div"} class="k-${kind}" style="left:${x}px;top:${y}px;width:${width}px;height:${height}px;border-radius:${radius}px"></${"bn".includes(kind) ? "i" : "div"}>`).join("")}</div>`;
    } catch { return ""; }
  }

  function build(kind, html) {
    const element = document.createElement("div");
    element.className = "sk " + kind;
    element.innerHTML = `<span class="sk-say" role="status">Loading…</span>${html}`;
    return element;
  }

  // Cards for a list that is being filtered in place (freelancer.js).
  window.vgSkeleton = { cards: kind => build("sk-list", times(3, kind === "talent" ? talent : project)) };

  if (document.currentScript?.dataset.boot) {
    const path = { onboarding: location.pathname === "/credentials" ? "/credentials" : "/verify" }[document.currentScript.dataset.boot] || location.pathname;
    const cover = build("sk-cover", remembered(path, location.hash) || outer(path, location.hash));
    document.body.prepend(cover);
    // The app is a module, so it has run (or failed, leaving the plain form) by DOMContentLoaded.
    document.addEventListener("DOMContentLoaded", () => requestAnimationFrame(() => setTimeout(() => {
      cover.classList.add("sk-done");
      setTimeout(() => cover.remove(), 200);
    })));
  }

  // Once a page has settled. React pages can also change without loading, by their #address.
  let settle;
  const later = () => { clearTimeout(settle); settle = setTimeout(remember, 700); };
  window.addEventListener("load", later);
  if (!document.querySelector("#workspace")) window.addEventListener("hashchange", later);

  // ---------- Answering a click at once ----------
  // A thin bar along the top edge creeps forward while something is on its way. start() returns the
  // function that finishes it, for scripts that fetch without leaving the page.
  let bar, waiting = 0;
  function start() {
    let over = false;
    waiting++;
    if (!bar) {
      bar = document.createElement("div");
      bar.className = "sk-progress";
      bar.setAttribute("aria-hidden", "true");
      document.body.append(bar);
    }
    return () => {
      if (over) return;
      over = true;
      if (--waiting) return;
      const old = bar;
      bar = null;
      old.classList.add("is-done");
      setTimeout(() => old.remove(), 350);
    };
  }
  window.vgLoading = { start };

  // A form on its way to the server: its button shows a spinner and it can't be sent twice.
  const sent = new Map();
  function release() {
    for (const free of sent.values()) free();
    sent.clear();
  }
  function sending(form, button) {
    const finish = start(), waitingFor = document.createElement("span");
    waitingFor.className = "sk-say";
    waitingFor.setAttribute("role", "status");
    form.append(waitingFor);
    waitingFor.textContent = "Sending…";
    button?.setAttribute("aria-busy", "true");
    const late = setTimeout(() => { sent.delete(form); free(); }, 20000);
    const free = () => { clearTimeout(late); finish(); waitingFor.remove(); button?.removeAttribute("aria-busy"); };
    sent.set(form, free);
  }

  // ---------- Logging out ----------
  // The page fades behind a short goodbye until the login page opens. It holds for a moment even when the
  // server answers at once, so it reads as an animation and not a flash.
  let stay;
  function goodbye(form) {
    if (stay) return;
    clear();
    for (const open of document.querySelectorAll("[popover]:popover-open")) open.hidePopover();
    const cover = document.createElement("div");
    cover.className = "sk-bye";
    cover.tabIndex = -1;
    cover.innerHTML = '<span class="sk-bye-mark" aria-hidden="true"><b>V</b></span><p role="status"></p>';
    document.body.append(cover);
    document.documentElement.classList.add("is-logging-out");
    cover.querySelector("p").textContent = "Logging you out…";
    cover.focus({ preventScroll: true });
    // form.submit() sends it without another submit event.
    const send = setTimeout(() => form.submit(), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 650);
    // No answer: give the page back so it can be tried again.
    const late = setTimeout(() => stay?.(), 20000);
    stay = () => {
      stay = null;
      clearTimeout(send);
      clearTimeout(late);
      cover.remove();
      document.documentElement.classList.remove("is-logging-out");
    };
  }

  // ---------- Following links ----------
  // Only pages: files, exports and anything unknown stay out, since those leave this page in place.
  const isPage = path => ["/", "/skills", "/login", "/signup", "/forgot-password", "/verify", "/credentials"].includes(path) || /^\/dashboard(?:\/[\w-]+)?\/?$/.test(path);

  let timer, giveUp, restore, arrived;
  function clear() {
    arrived?.();
    arrived = null;
    document.querySelector("#workspace > main")?.classList.remove("sk-leaving");
    clearTimeout(timer);
    clearTimeout(giveUp);
    restore?.();
    restore = null;
  }
  function show(url) {
    const main = document.querySelector("#workspace > main"), inside = main && url.pathname.startsWith("/dashboard");
    const exact = remembered(url.pathname, url.hash), section = (url.pathname.split("/")[2] || "").replace(/^overview$/, "");
    const element = build(inside ? "sk-main" : "sk-cover", exact || (inside ? inner(section) : outer(url.pathname, url.hash)));
    for (const open of document.querySelectorAll("[popover]:popover-open")) open.hidePopover();
    const scroll = window.scrollY;
    if (inside) {
      const { padding, maxWidth, margin } = getComputedStyle(main);
      Object.assign(element.style, { padding: exact ? 0 : padding, maxWidth, margin: maxWidth === "none" ? margin : "auto" });
      main.classList.add("sk-away");
      main.after(element);
      window.scrollTo(0, 0);
    } else document.body.append(element);
    restore = () => {
      element.remove();
      if (inside) { main.classList.remove("sk-away"); window.scrollTo(0, scroll); }
    };
  }
  function leave(address) {
    const url = new URL(address, location.href);
    if (url.origin !== location.origin || !isPage(url.pathname)) return;
    if (url.hash && url.pathname + url.search === location.pathname + location.search) return;
    clear();
    arrived = start();
    // The request failed quietly or was stopped: give the page back.
    giveUp = setTimeout(clear, 20000);
    document.querySelector("#workspace > main")?.classList.add("sk-leaving");
    // Quick answers never flash a skeleton.
    timer = setTimeout(show, 180, url);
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
    if (event.defaultPrevented || form.getAttribute("target")) return;
    const method = (event.submitter?.getAttribute("formmethod") || form.getAttribute("method") || "get").toLowerCase();
    if (method === "post") {
      if (form.getAttribute("action") === "/logout") {
        event.preventDefault();
        return goodbye(form);
      }
      if (sent.has(form)) return event.preventDefault();
      // The backup is a download, which leaves this page as it is.
      if (!form.getAttribute("action")?.endsWith("/backup")) sending(form, event.submitter || form.querySelector("button:not([type=button]):not([type=reset])"));
      return;
    }
    if (method !== "get") return;
    const url = new URL(form.getAttribute("action") || location.pathname, location.href);
    url.hash = "";
    leave(url.href);
  });
  window.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    // Stopping halfway would leave a page whose session may already be over.
    if (stay) return event.preventDefault();
    clear();
    if (!document.querySelector("dialog[open]")) release();
  });
  window.addEventListener("pageshow", event => { if (event.persisted) { clear(); release(); stay?.(); } });
})();
