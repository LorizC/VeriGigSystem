(() => {
  const { page, idle } = document.currentScript.dataset;
  const idleMs = Number(idle);
  if (!page || !idleMs) return;
  const csrf = document.body.dataset.csrf || document.querySelector('form[action="/logout"] input[name="csrf"]').value;
  const body = new URLSearchParams({ page, csrf });
  let deadline = Date.now() + idleMs;
  let timer, trailing, lastSent = 0, leaving = false, checking = false;
  const hide = () => { document.documentElement.hidden = true; };

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(verify, Math.max(0, deadline - Date.now()));
  }

  async function contact(mode) {
    try {
      const response = await fetch("/session/" + mode, { method: "POST", body, cache: "no-store" });
      if (!response.ok || response.redirected) return 0;
      return (await response.json()).remaining;
    } catch {
      return null;
    }
  }

  function signOut() {
    if (leaving) return;
    leaving = true;
    hide();
    location.replace("/login");
  }

  // Another tab may still be active. A status check never extends the deadline.
  async function verify() {
    if (leaving || checking) return;
    checking = true;
    hide();
    const remaining = await contact("status");
    checking = false;
    if (leaving) return;
    if (!remaining) return signOut();
    deadline = Date.now() + remaining;
    document.documentElement.hidden = false;
    schedule();
  }

  async function report() {
    if (leaving || checking || Date.now() >= deadline) return;
    lastSent = Date.now();
    const remaining = await contact("activity");
    if (remaining === 0) signOut();
  }

  function activity(event) {
    if (!event.isTrusted || leaving || checking || document.hidden) return;
    const now = Date.now();
    if (now >= deadline) return verify();
    deadline = now + idleMs;
    schedule();
    clearTimeout(trailing);
    if (now - lastSent >= 15000) report();
    else trailing = setTimeout(report, 500);
  }

  for (const type of ["pointerdown", "pointermove", "keydown", "touchstart", "wheel", "input", "scroll"]) {
    document.addEventListener(type, activity, { capture: true, passive: true });
  }
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) verify();
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) location.reload();
  });
  window.addEventListener("pagehide", () => {
    if (leaving) return;
    leaving = true;
    clearTimeout(timer);
    clearTimeout(trailing);
    hide();
    if (!navigator.sendBeacon?.("/session/close", body)) {
      fetch("/session/close", { method: "POST", body, keepalive: true }).catch(() => {});
    }
  });
  schedule();
})();
