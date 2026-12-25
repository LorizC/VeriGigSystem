// Live checks for the profile forms (freelancer and client Edit Profile pages, and the staff profile
// editor). The rules and messages match the server's (server.js /dashboard/profile, input-rules.js,
// social-links.js, freelancer-pages.js nameFields/profileFields), so a form that passes here saves.
(() => {
  const forms = ["freelancer-profile", "client-profile", "profile-editor"].map(id => document.getElementById(id)).filter(Boolean);
  if (!forms.length) return;
  const name = /^\p{L}[\p{L}\p{M}]*(?:[ ’'-]\p{L}[\p{L}\p{M}]*)*$/u;
  const networks = {
    facebook: ["Facebook", "facebook.com/yourname"], instagram: ["Instagram", "instagram.com/yourname"],
    linkedin: ["LinkedIn", "linkedin.com/in/yourname"], github: ["GitHub", "github.com/yourname"],
    tiktok: ["TikTok", "tiktok.com/@yourname"], x: ["X (Twitter)", "x.com/yourname"],
  };
  function socialOk(key, value) {
    if (!/^https:\/\//i.test(value) || /[\s\\]/.test(value) || value.length > 500) return false;
    let url;
    try { url = new URL(value); } catch { return false; }
    if (url.username || url.password || url.port) return false;
    let host = url.hostname.replace(/^www\./, "");
    if (key === "facebook" && host === "m.facebook.com") host = "facebook.com";
    if (key === "x" && host === "twitter.com") host = "x.com";
    if (host !== networks[key][1].split("/")[0]) return false;
    if (key === "facebook" && url.pathname === "/profile.php") return /^\d{1,25}$/.test(url.searchParams.get("id") || "");
    const path = url.pathname.replace(/\/$/, "");
    const pattern = key === "linkedin" ? /^\/(in|company)\/[\w-]+$/ : key === "tiktok" ? /^\/@[\w.-]+$/ : /^\/[\w.-]+$/;
    return pattern.test(path) && !/\.php$/i.test(path);
  }
  // Each rule returns an error message, or "" when the value is fine.
  const rules = {
    firstName: v => !v ? "Enter your first name." : v.length < 2 || v.length > 50 || !name.test(v) ? "Use 2–50 letters. Spaces, hyphens and apostrophes are fine." : "",
    lastName: v => !v ? "Enter your last name." : v.length < 2 || v.length > 50 || !name.test(v) ? "Use 2–50 letters. Spaces, hyphens and apostrophes are fine." : "",
    username: v => v && !/^[A-Za-z0-9]{3,30}$/.test(v) ? "Use 3–30 letters or digits, with no spaces or symbols." : "",
    contactPhone: v => v && !/^[0-9]{11}$/.test(v) ? "Enter exactly 11 digits, like 09123456789." : "",
    city: v => v.length > 80 ? "Keep the city or municipality to 80 characters." : /[<>]/.test(v) ? "Remove the < and > characters." : "",
    headline: v => v.length > 80 ? "Keep your headline to 80 characters." : "",
    bio: v => v.length > 500 ? "Keep your bio to 500 characters." : "",
    rate: (v, input) => v && (!/^[1-9]\d{0,8}$/.test(v) || (input.dataset.max && +v > +input.dataset.max))
      ? `Enter a whole number${input.dataset.max ? " up to " + Number(input.dataset.max).toLocaleString("en-PH") : ""}, or leave it blank.` : "",
  };
  for (const key of Object.keys(networks))
    rules[key] = v => v && !socialOk(key, v) ? `Use a ${networks[key][0]} profile link like https://${networks[key][1]}.` : "";

  for (const form of forms) {
    const fields = [...form.elements].filter(input => Object.hasOwn(rules, input.name) && input.type !== "hidden");
    const touched = new Set();
    function errorFor(input) {
      let node = input.closest("label, div")?.querySelector(`.vg-field-error[data-for="${input.name}"]`);
      if (!node) {
        node = document.createElement("span");
        node.className = "vg-field-error";
        node.dataset.for = input.name;
        node.id = form.id + "-" + input.name + "-error";
        node.setAttribute("role", "alert");
        (input.closest(".vg-affix") || input).after(node);
      }
      return node;
    }
    // A field that already has its own hint line (the staff/client editor dialog)
    // shows the message there instead of in a second line under it.
    function ownHint(input) {
      const hint = (input.getAttribute("aria-describedby") || "").split(" ")
        .map(id => document.getElementById(id)).find(el => el?.classList.contains("profile-hint"));
      if (hint && hint.dataset.text === undefined) hint.dataset.text = hint.textContent;
      return hint;
    }
    function check(input) {
      const value = input.value.trim();
      const message = rules[input.name](value, input);
      const hint = ownHint(input);
      if (hint) {
        hint.textContent = message || hint.dataset.text;
        hint.classList.toggle("error", !!message);
        input.setCustomValidity(message);
        input.toggleAttribute("aria-invalid", !!message);
        return !message;
      }
      const node = errorFor(input);
      node.textContent = message;
      node.hidden = !message;
      input.setCustomValidity(message);
      input.toggleAttribute("aria-invalid", !!message);
      if (message) input.setAttribute("aria-describedby", [node.id, ...(input.getAttribute("aria-describedby") || "").split(" ").filter(id => id && id !== node.id)].join(" "));
      return !message;
    }
    form.addEventListener("reset", () => {
      touched.clear();
      for (const input of fields) {
        input.setCustomValidity("");
        input.removeAttribute("aria-invalid");
        const hint = ownHint(input);
        if (hint) { hint.textContent = hint.dataset.text; hint.classList.remove("error"); }
        const node = input.closest("label, div")?.querySelector(`.vg-field-error[data-for="${input.name}"]`);
        if (node) node.hidden = true;
      }
    });
    for (const input of fields) {
      // A phone number keeps only its digits as it is typed or pasted.
      if (input.name === "contactPhone") input.addEventListener("input", () => {
        const digits = input.value.replace(/\D/g, "").slice(0, 11);
        if (digits !== input.value) input.value = digits;
      });
      input.addEventListener("blur", () => {
        if (input.name === "firstName" || input.name === "lastName" || input.name === "city") input.value = input.value.trim().replace(/\s+/g, " ");
        touched.add(input); check(input);
      });
      input.addEventListener("input", () => { if (touched.has(input)) check(input); });
    }
    // Runs before the forms' own submit handlers, so nothing is sent while a field is wrong.
    form.addEventListener("submit", event => {
      const bad = fields.filter(input => !input.closest("[hidden]") && !check(input));
      fields.forEach(input => touched.add(input));
      if (!bad.length) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      bad[0].focus();
      const status = form.querySelector("[data-form-status], [role=status]");
      if (status) { status.textContent = bad.length === 1 ? "Fix the highlighted field to save." : `Fix the ${bad.length} highlighted fields to save.`; status.classList.add("error"); }
    }, true);
  }
})();
