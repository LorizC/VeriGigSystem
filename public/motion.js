// Shared motion helpers (with motion.css). Nothing here is needed for a page to work: with reduced motion,
// or if this file doesn't load, everything simply changes at once.
(() => {
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ease = "cubic-bezier(.2,.8,.3,1)";

  // Takes an item out of a list: the page's own code sees it gone at once, while a copy fades and
  // the items after it slide into the gap.
  function remove(el) {
    if (!el) return;
    if (still() || !el.isConnected) return el.remove();
    const box = el.getBoundingClientRect();
    const others = [...el.parentElement.children].filter(other => other !== el).map(other => [other, other.getBoundingClientRect()]);
    const host = el.closest("dialog, .vg-home, main") || document.body;
    const ghost = el.cloneNode(true);
    el.remove();
    ghost.inert = true;
    ghost.setAttribute("aria-hidden", "true");
    for (const node of [ghost, ...ghost.querySelectorAll("[id],[name],dialog")]) {
      if (node.matches("dialog")) { node.remove(); continue; }
      node.removeAttribute("id"); node.removeAttribute("name");
      for (const name of Object.keys(node.dataset)) delete node.dataset[name];
    }
    const holder = document.createElement("div"); // Outside the form, so nothing in the copy is submitted.
    Object.assign(holder.style, { position: "fixed", zIndex: 5, left: box.left + "px", top: box.top + "px", width: box.width + "px", height: box.height + "px", pointerEvents: "none" });
    Object.assign(ghost.style, { width: "100%", height: "100%", margin: 0 });
    holder.append(ghost);
    host.append(holder);
    holder.animate([{ opacity: 1 }, { opacity: 0, scale: ".97" }], { duration: 160, easing: "ease-in", fill: "forwards" }).onfinish = () => holder.remove();
    for (const [other, was] of others) {
      const now = other.getBoundingClientRect(), x = was.left - now.left, y = was.top - now.top;
      if (now.width && (x || y)) other.animate([{ translate: `${x}px ${y}px` }, { translate: "0 0" }], { duration: 260, easing: ease });
    }
  }

  function shake(el) {
    const target = el?.closest("[data-shake]") || (el?.matches("[type=checkbox],[type=radio]") && el.closest("label")) || el;
    if (!target || still()) return;
    target.animate([0, -6, 5, -3, 2, 0].map(x => ({ translate: x + "px 0" })), { duration: 280, easing: "ease-out" });
  }
  window.vgMotion = { remove, shake };

  // A form the browser won't send: shake its first problem field. The browser focuses it.
  // Scripts also run these checks while someone types, so only an attempt to send counts.
  let tried = -1e4, shaken = false;
  const attempt = () => { tried = performance.now(); shaken = false; };
  document.addEventListener("click", event => { if (event.target.closest?.("button:not([type=button]):not([type=reset]), input[type=submit]")) attempt(); }, true);
  document.addEventListener("keydown", event => { if (event.key === "Enter" && event.target.matches?.("input")) attempt(); }, true);
  document.addEventListener("invalid", event => {
    if (shaken || performance.now() - tried > 400) return;
    shaken = true;
    shake(event.target);
  }, true);

  // Runs once the result popup that follows a saved form is out of the way.
  function afterPopup(run) {
    const flash = document.getElementById("flash");
    if (flash?.open) flash.addEventListener("close", () => setTimeout(run, 120), { once: true });
    else run();
  }

  // ---------- Gliding pill ----------
  // Staff tab bars made of links (Security and System logs, Settings, Performance, date ranges, escrow
  // filters) glide too: a click moves the pill to the chosen tab while its page loads.
  for (const tabs of document.querySelectorAll(".pref-tabs, .moderator-tabs, .vg-seg, .vg-proj-nav .vg-chips, .staff .period")) {
    const selected = () => tabs.querySelector("[aria-selected=true], [aria-current=page], [aria-current=true]");
    if (!selected()) continue;
    const first = selected(), mark = first.getAttribute("aria-current");
    if (mark && !tabs.matches(".vg-seg, .vg-proj-nav .vg-chips")) {
      tabs.addEventListener("click", event => {
        const link = event.target.closest("a[href]");
        if (!link || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const now = selected();
        if (link === now) return;
        now?.removeAttribute("aria-current");
        link.setAttribute("aria-current", mark);
      });
      // Back to this page from the browser's cache: show the tab it really is on.
      addEventListener("pageshow", event => {
        if (!event.persisted || selected() === first) return;
        selected()?.removeAttribute("aria-current");
        first.setAttribute("aria-current", mark);
      });
      // A long bar (System settings) scrolls sideways: keep the current tab in view.
      if (tabs.scrollWidth > tabs.clientWidth) tabs.scrollLeft = first.offsetLeft - (tabs.clientWidth - first.offsetWidth) / 2;
    }
    const pill = document.createElement("span");
    pill.className = "glide-pill";
    pill.setAttribute("aria-hidden", "true");
    let current = selected();
    const place = () => {
      const tab = selected();
      if (tab?.offsetWidth) Object.assign(pill.style, { width: tab.offsetWidth + "px", height: tab.offsetHeight + "px", translate: `${tab.offsetLeft}px ${tab.offsetTop}px` });
    };
    tabs.append(pill);
    tabs.classList.add("has-glide");
    new ResizeObserver(() => { tabs.classList.add("is-still"); place(); pill.offsetWidth; tabs.classList.remove("is-still"); }).observe(tabs);
    new MutationObserver(() => {
      const tab = selected();
      if (!tab || tab === current) return;
      const forward = current.compareDocumentPosition(tab) & Node.DOCUMENT_POSITION_FOLLOWING;
      current = tab;
      place();
      if (still()) return;
      pill.animate([{ scale: "1 1" }, { scale: "1.04 .84", offset: .3 }, { scale: ".99 1.04", offset: .65 }, { scale: "1 1" }], { duration: 380, easing: "ease-out" });
      document.getElementById(tab.getAttribute("aria-controls"))
        ?.animate([{ opacity: 0, translate: (forward ? 14 : -14) + "px" }, { opacity: 1, translate: "0" }], { duration: 280, easing: ease });
    }).observe(tabs, { subtree: true, attributeFilter: ["aria-selected", "aria-current"] });
  }

  // ---------- Escrow projects: all of them are in the page, so switching loads nothing ----------
  const projects = document.querySelector(".vg-proj-nav");
  if (projects) {
    const row = projects.querySelector(".vg-chips"), chips = [...row.querySelectorAll("a")];
    const [previous, next] = projects.querySelectorAll(":scope > a");
    const key = link => new URL(link.href).searchParams.get("project");
    const first = chips.find(chip => chip.hasAttribute("aria-current"));
    const choose = chip => {
      const at = chips.indexOf(chip);
      for (const part of document.querySelectorAll("[data-project]")) part.hidden = part.dataset.project !== key(chip);
      // The pill above glides, and slides the project in, when this mark moves.
      for (const other of chips) other === chip ? other.setAttribute("aria-current", "page") : other.removeAttribute("aria-current");
      for (const [arrow, target] of [[previous, chips[at - 1]], [next, chips[at + 1]]]) {
        if (target) { arrow.href = target.href; arrow.removeAttribute("aria-disabled"); }
        else { arrow.removeAttribute("href"); arrow.setAttribute("aria-disabled", "true"); }
      }
      projects.querySelector("small").textContent = `Project ${at + 1} of ${chips.length}`;
      row.scrollTo({ left: chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2, behavior: still() ? "auto" : "smooth" });
    };
    projects.addEventListener("click", event => {
      const link = event.target.closest("a[href]");
      if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const chip = chips.find(other => key(other) === key(link));
      if (chip.hasAttribute("aria-current")) return;
      history.pushState(null, "", chip.href);
      choose(chip);
      if (!link.href) chip.focus({ preventScroll: true }); // The arrow just reached the end.
    });
    window.addEventListener("popstate", () => {
      const wanted = new URLSearchParams(location.search).get("project");
      const chip = wanted ? chips.find(other => key(other) === wanted) : first;
      if (chip && !chip.hasAttribute("aria-current")) choose(chip);
    });
  }

  // ---------- 6/12-month switch: new figures without a new page, bars growing from their old height ----------
  for (const range of document.querySelectorAll(".vg-seg")) {
    const chart = document.querySelector(".vg-chart");
    if (!chart) continue;
    const key = link => new URL(link.href).searchParams.get("months") || "6";
    const shown = () => key(range.querySelector("[aria-current=page]"));
    const heights = () => new Map([...chart.querySelectorAll(".vg-bar")].map(bar => [bar.getAttribute("aria-label").split(":")[0], bar.querySelector("i").offsetHeight]));
    const mark = months => { for (const link of range.querySelectorAll("a")) key(link) === months ? link.setAttribute("aria-current", "page") : link.removeAttribute("aria-current"); };
    let request;
    async function load(link, push) {
      request?.abort();
      const mine = request = new AbortController(), finish = window.vgLoading?.start();
      mark(key(link));
      chart.setAttribute("aria-busy", "true");
      try {
        // X-Partial: this copy isn't an open page, so the session doesn't wait for it to close.
        const response = await fetch(link.href, { headers: { "X-Partial": "1" }, signal: mine.signal });
        const next = response.ok && !response.redirected && new DOMParser().parseFromString(await response.text(), "text/html").querySelector(".vg-chart");
        if (!next) return location.assign(link.href);
        if (mine !== request) return;
        const before = heights(), head = chart.firstElementChild, nextHead = next.firstElementChild;
        // The header can hold the switch itself, so only its texts change.
        for (const part of ["h2", "small", ".vg-pill"]) {
          const old = head.querySelector(part), fresh = nextHead.querySelector(part);
          if (old && fresh) old.replaceWith(fresh); else if (old) old.remove(); else if (fresh) head.append(fresh);
        }
        const open = chart.querySelector("details")?.open;
        while (head.nextSibling) head.nextSibling.remove();
        chart.append(...[...next.childNodes].slice([...next.childNodes].indexOf(nextHead) + 1));
        if (open && chart.querySelector("details")) chart.querySelector("details").open = true;
        const history = document.querySelector(".vg-history"), fresh = next.ownerDocument.querySelector(".vg-history");
        if (history && fresh) history.replaceWith(fresh);
        if (push) window.history.pushState(null, "", link.href);
        if (!still()) for (const bar of chart.querySelectorAll(".vg-bar")) {
          const fill = bar.querySelector("i"), from = before.get(bar.getAttribute("aria-label").split(":")[0]) || 0, to = fill.offsetHeight;
          if (from !== to) fill.animate([{ height: from + "px" }, { height: to + "px" }], { duration: 380, easing: ease });
        }
      } catch (error) {
        if (error.name !== "AbortError") location.assign(link.href);
      } finally {
        finish?.();
        if (mine === request) chart.removeAttribute("aria-busy");
      }
    }
    range.addEventListener("click", event => {
      const link = event.target.closest("a");
      if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (key(link) !== shown()) load(link, true);
    });
    window.addEventListener("popstate", () => {
      const months = new URLSearchParams(location.search).get("months") || "6";
      const link = [...range.querySelectorAll("a")].find(a => key(a) === months);
      if (link && months !== shown()) load(link, false);
    });
  }

  // ---------- Save / Saved on project cards ----------
  document.addEventListener("submit", async event => {
    const form = event.target, button = event.submitter;
    if (form.getAttribute("action") !== "/dashboard/gigs" || !button?.hasAttribute("aria-pressed") || form.dataset.plain) return;
    event.preventDefault();
    if (form.getAttribute("aria-busy")) return;
    form.setAttribute("aria-busy", "true");
    const saving = button.value === "save";
    try {
      const response = await fetch("/dashboard/gigs", { method: "POST", headers: { Accept: "application/json" }, body: new URLSearchParams(new FormData(form, button)) });
      if (!response.ok || response.redirected) throw Error("not saved");
      await response.json();
    } catch {
      // Send it the ordinary way, which shows whatever went wrong.
      form.dataset.plain = "1";
      return form.requestSubmit(button);
    } finally { form.removeAttribute("aria-busy"); }
    button.value = saving ? "remove" : "save";
    button.textContent = saving ? "Saved" : "Save";
    button.setAttribute("aria-pressed", String(saving));
    if (!still()) button.animate([{ scale: "1 1" }, { scale: "1.1 .86", offset: .35 }, { scale: ".97 1.05", offset: .7 }, { scale: "1 1" }], { duration: 220, easing: "ease-out" });
    // In "Saved projects only", a project that is no longer saved leaves the list.
    if (!saving && new URLSearchParams(location.search).get("saved") === "1") {
      const card = form.closest("article"), next = card.nextElementSibling || card.previousElementSibling;
      remove(card);
      next?.querySelector("button[aria-pressed]")?.focus();
    }
  });

  // ---------- Escrow milestones: play the steps reached since this browser last showed them ----------
  const trackers = [...document.querySelectorAll("[data-steps]")];
  if (trackers.length) {
    let seen = {};
    try { seen = JSON.parse(localStorage.getItem("vg-steps")) || {}; } catch { /* Start again. */ }
    for (const tracker of trackers) {
      const id = tracker.dataset.steps, stage = Number(tracker.dataset.stage), before = seen[id];
      delete seen[id];
      seen[id] = stage;
      if (before === undefined || before >= stage || still()) continue;
      tracker.classList.add("is-held");
      [...tracker.children].slice(before, stage).forEach((step, i) => { step.classList.add("is-new"); step.style.setProperty("--wait", i * 420 + "ms"); });
      afterPopup(() => new IntersectionObserver((entries, watcher) => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        watcher.disconnect();
        tracker.classList.remove("is-held");
      }, { threshold: .6 }).observe(tracker));
    }
    try { localStorage.setItem("vg-steps", JSON.stringify(Object.fromEntries(Object.entries(seen).slice(-200)))); } catch { /* Private mode. */ }
  }

  // ---------- Dashboard numbers count up, once per session ----------
  const metrics = /^\/dashboard\/?$/.test(location.pathname) ? [...document.querySelectorAll(".vg-metrics .vg-metric strong")] : [];
  let counted = true;
  try { counted = sessionStorage.getItem("vg-counted"); if (metrics.length) sessionStorage.setItem("vg-counted", "1"); } catch { /* Skip it. */ }
  if (metrics.length && !counted && !still()) afterPopup(() => {
    for (const node of metrics) {
      const text = node.textContent, found = /\d[\d,]*(\.\d+)?/.exec(text);
      const value = found ? Number(found[0].replaceAll(",", "")) : 0;
      if (!value) continue;
      const digits = found[1] ? found[1].length - 1 : 0, start = performance.now();
      const format = { minimumFractionDigits: digits, maximumFractionDigits: digits };
      (function tick(now) {
        const part = Math.min(1, Math.max(0, now - start) / 600);
        node.textContent = part === 1 ? text : text.replace(found[0], (value * (1 - (1 - part) ** 3)).toLocaleString("en-US", format));
        if (part < 1) requestAnimationFrame(tick);
      })(start);
    }
  });
})();
