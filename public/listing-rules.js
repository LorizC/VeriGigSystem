// Rules for free-text listing descriptions: skill offering descriptions (My Skills) and job posting
// deliverables (Job Posting). One copy serves both sides: offerings.js and marketplace.js require it
// on the server, and the browser loads it from /assets to check the same rules while typing.
(function (root) {
  // Based on the password rule (public/forms.js): letters, digits and . ! @ ^ ~, plus spaces, line
  // breaks and the everyday , ' ’ & / for listings. Anything else (quotes, brackets, $, ;, backticks...)
  // is refused, which keeps listings plain text. Pages escape what is shown, so & and ' are safe.
  const blocked = /[^\p{L}\p{M}0-9\s.!@^~,'’&/]/gu;
  const allowedMessage = "Use only letters, numbers, spaces and the symbols . ! @ ^ ~ , ' & /";
  function descriptionProblem(value, { min = 10, max = 600 } = {}) {
    const v = String(value ?? "").trim();
    if (v.length < min) return `Write at least ${min} characters.`;
    if (v.length > max) return `Keep it to ${max} characters or fewer.`;
    if (v.match(blocked)) return allowedMessage;
    if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(v)) return "Remove email addresses. Messages go through VeriGig.";
    if (/https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|ph|me|co|dev|app|link|xyz)\b/i.test(v)) return "Remove links. Share work through profiles and credentials instead.";
    if (/(?:\d[\s().-]?){7,}/.test(v)) return "Remove phone numbers. Messages go through VeriGig.";
    if (/(.)\1{4,}/u.test(v)) return "Remove repeated characters like “!!!!!”.";
    const letters = v.replace(/[^\p{L}]/gu, "");
    if (letters.length >= 20 && letters.replace(/[^\p{Lu}]/gu, "").length / letters.length > 0.6) return "Write in normal sentence case, not all capitals.";
    return "";
  }
  // Titles (skill offering and job posting) follow the same character rule, with their own length.
  function titleProblem(value, { min = 5, max = 90 } = {}) {
    const v = String(value ?? "").trim();
    if (v.length < min) return `Write at least ${min} characters.`;
    if (v.length > max) return `Keep it to ${max} characters or fewer.`;
    if (v.match(blocked)) return allowedMessage;
    return "";
  }
  // A milestone's tasks (Job Posting): one per line, optional, up to 8, each 3-120 characters with
  // the same characters as titles, and no task listed twice.
  const taskLines = value => String(value ?? "").split(/\r?\n/).map(t => t.trim()).filter(Boolean);
  function tasksProblem(value, { max = 8 } = {}) {
    const tasks = taskLines(value);
    if (tasks.length > max) return `Keep it to ${max} tasks or fewer, one per line.`;
    const seen = new Set();
    for (const task of tasks) {
      const short = task.length > 30 ? task.slice(0, 30) + "…" : task;
      if (task.length < 3) return `Task “${short}” is too short: use at least 3 characters.`;
      if (task.length > 120) return `Task “${short}” is too long: keep each task to 120 characters.`;
      if (task.match(blocked)) return allowedMessage;
      if (/(.)\1{4,}/u.test(task)) return `Task “${short}”: remove repeated characters.`;
      const key = task.toLowerCase();
      if (seen.has(key)) return `Task “${short}” is listed twice.`;
      seen.add(key);
    }
    return "";
  }
  if (typeof module === "object" && module.exports) { module.exports = { descriptionProblem, titleProblem, tasksProblem, taskLines }; return; }
  root.listingRules = { descriptionProblem, titleProblem, tasksProblem };

  // Live check for each description field on the page: a counter, the first problem under the
  // field once it has been left, and a blocked submit that keeps what was typed.
  function attach(field, rules) {
    const form = field.form;
    field.removeAttribute("maxlength");
    // The counter sits inside the field's bottom-right corner; the error message stays under it.
    const wrap = document.createElement("span");
    wrap.className = "vg-field-wrap" + (field.tagName === "TEXTAREA" ? " is-area" : "");
    field.before(wrap);
    wrap.append(field);
    const count = document.createElement("span");
    count.className = "vg-count";
    count.setAttribute("aria-live", "polite");
    wrap.append(count);
    const meta = document.createElement("div");
    meta.className = "vg-field-meta";
    meta.innerHTML = '<span class="vg-field-error" role="alert" hidden></span>';
    wrap.after(meta);
    const error = meta.firstElementChild;
    error.id = (form.id || "form" + [...document.forms].indexOf(form)) + "-" + field.name + "-error";
    field.setAttribute("aria-describedby", error.id);
    let touched = !!field.value.trim();
    const tasks = rules.kind === "tasks";
    function check(show = touched) {
      const length = field.value.trim().length;
      // Tasks count lines, not characters: "2 / 8 tasks".
      const lines = tasks ? taskLines(field.value).length : 0;
      count.textContent = tasks ? `${lines} / ${rules.max} tasks` : `${length} / ${rules.max}`;
      count.classList.toggle("over", tasks ? lines > rules.max : length > rules.max || (show && length < rules.min));
      const message = tasks ? tasksProblem(field.value, rules) : field.hasAttribute("data-optional") && !length ? "" : (rules.kind === "title" ? titleProblem : descriptionProblem)(field.value, rules);
      field.setCustomValidity(message);
      const visible = show && message;
      error.textContent = visible ? message : "";
      error.hidden = !visible;
      field.toggleAttribute("aria-invalid", !!visible);
      return !message;
    }
    // Characters outside the rule can't be entered at all: typing one does nothing, and pasted or
    // dropped text arrives without them.
    function insert(text) {
      const start = field.selectionStart, end = field.selectionEnd;
      field.setRangeText(text, start, end, "end");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    }
    field.addEventListener("beforeinput", event => {
      if (event.isComposing || !event.data || !event.inputType.startsWith("insert")) return;
      const bad = event.data.match(blocked);
      if (!bad) return;
      event.preventDefault();
      const clean = event.data.replace(blocked, "");
      if (clean) insert(clean);
    });
    for (const type of ["paste", "drop"]) field.addEventListener(type, event => {
      const data = type === "paste" ? event.clipboardData : event.dataTransfer;
      const text = data?.getData("text/plain");
      const bad = text?.match(blocked);
      if (!bad) return;
      event.preventDefault();
      if (type === "drop") field.focus();
      insert(text.replace(blocked, ""));
    });
    // Anything that still gets in (autofill, IME composition) is stripped as it lands.
    field.addEventListener("input", event => {
      if (event.isComposing) return;
      const bad = field.value.match(blocked);
      if (bad) {
        const at = field.selectionStart - (field.value.slice(0, field.selectionStart).match(blocked) || []).length;
        field.value = field.value.replace(blocked, "");
        field.setSelectionRange(at, at);
          return;
      }
      check();
    });
    field.addEventListener("compositionend", () => field.dispatchEvent(new Event("input", { bubbles: true })));
    field.addEventListener("blur", () => { touched = true; check(); });
    form.addEventListener("submit", event => {
      touched = true;
      if (check(true)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      field.focus();
    }, true);
    form.addEventListener("invalid", event => { if (event.target === field) { touched = true; check(true); } }, true);
    check(touched);
  }
  const start = (root = document) => root.querySelectorAll("[data-listing-rules]").forEach(field => {
    if (field.closest(".vg-field-wrap") || field.closest("template")) return;
    const kind = field.dataset.listingRules;
    attach(field, { kind, min: Number(field.dataset.min) || 10, max: Number(field.dataset.max) || (kind === "tasks" ? 8 : 600) });
  });
  root.listingRules.start = start;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => start()); else start();
  // Forms in a list that was filtered without a new page (freelancer.js).
  document.addEventListener("vg:list", event => start(event.target));
})(typeof window === "object" ? window : globalThis);
