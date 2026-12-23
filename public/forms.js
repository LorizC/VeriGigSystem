// Reject the entire edit so a pasted password is never silently rewritten.
for (const input of document.querySelectorAll('input[type="password"]')) {
  const blocked = /[^\p{L}0-9!@^~.]/u;
  let previous = "";
  input.addEventListener("beforeinput", (event) => {
    if (event.data && blocked.test(event.data)) event.preventDefault();
  });
  for (const type of ["paste", "drop"]) {
    input.addEventListener(type, (event) => {
      const text = (event.clipboardData || event.dataTransfer)?.getData(
        "text/plain",
      );
      if (text && blocked.test(text)) event.preventDefault();
    });
  }
  input.addEventListener("input", () => {
    if (blocked.test(input.value)) input.value = previous;
    else previous = input.value;
  });
}

const dialog = document.querySelector("dialog");
if (dialog) dialog.showModal();
const picker = document.getElementById("account-picker");
if (picker) {
  const role = picker.querySelector("input[name=role]");
  const choices = [...picker.querySelectorAll(".account-choice")];
  role.disabled = false;
  function selectRole(value) {
    role.value = value;
    document.body.dataset.role = value;
    for (const button of choices)
      button.setAttribute("aria-pressed", String(button.value === value));
    document.querySelector("h1").textContent = value === "client"
      ? "Create your Client account" : "Create your VeriGig account";
  }
  for (const button of choices)
    button.addEventListener("click", () => selectRole(button.value));
  selectRole(role.value || choices[0].value);
}
for (const field of document.querySelectorAll("input")) {
  const invalid = {
    firstName: /[^\p{L}\p{M} ’'-]/gu,
    lastName: /[^\p{L}\p{M} ’'-]/gu,
    email: /[^a-zA-Z0-9@._+%-]/g,
  }[field.name];
  if (invalid)
    field.addEventListener("input", () => {
      let clean = field.value.replace(invalid, "");
      if (field.name !== "email")
        clean = clean.replace(/^./u, (letter) => letter.toUpperCase());
      if (clean !== field.value) field.value = clean;
    });
}
const boxes = [...document.querySelectorAll(".digits input")];
boxes.forEach((box, i) => {
  box.onfocus = () => box.select();
  box.oninput = () => {
    box.value = box.value.replace(/\D/g, "");
    if (box.value) boxes[i + 1]?.focus();
  };
  box.onkeydown = (e) => {
    if (e.key === "Backspace" && !box.value) boxes[i - 1]?.focus();
  };
  box.onpaste = (e) => {
    e.preventDefault();
    const digits = e.clipboardData.getData("text").trim();
    if (/^\d{6}$/.test(digits)) {
      boxes.forEach((b, j) => (b.value = digits[j]));
      boxes[5].focus();
    }
  };
});

// Keep each visibility control outside its input's label.
for (const input of document.querySelectorAll('input[type="password"]')) {
  const label = input.closest("label");
  const wrapper = document.createElement("div");
  wrapper.className = "password-field";
  label.replaceWith(wrapper);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "eye";
  button.innerHTML =
    '<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/><path class="slash" d="M3 3L21 21"/></svg>';
  wrapper.append(label, button);
  function update() {
    const visible = input.type === "text";
    const name =
      input.name === "confirm" ? "password confirmation" : "password";
    button.title = (visible ? "Hide " : "Show ") + name;
    button.setAttribute("aria-label", button.title);
    button.classList.toggle("revealed", visible);
  }
  button.addEventListener("click", () => {
    input.type = input.type === "password" ? "text" : "password";
    update();
  });
  update();
}

function warningFor(input) {
  const value = input.value;
  if (!value) return "";
  switch (input.name) {
    case "firstName":
    case "lastName":
      return value.length >= 2 &&
        value.length <= 50 &&
        /^\p{L}[\p{L}\p{M}]*(?:[ ’'-]\p{L}[\p{L}\p{M}]*)*$/u.test(value)
        ? ""
        : "Use 2–50 characters. Put spaces, hyphens or apostrophes between letters.";
    case "email":
      return value.length <= 254 &&
        /^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(
          value,
        ) &&
        !input.validity.typeMismatch
        ? ""
        : "Enter a valid email such as you@example.com.";
    case "confirm":
      return value === input.form.elements.password.value
        ? ""
        : "Passwords must match.";
    case "password":
      if (
        input.autocomplete === "new-password" &&
        (value.length < input.minLength || !/^[\p{L}0-9!@^~.]{8,50}$/u.test(value) ||
          !/\p{L}/u.test(value) ||
          !/[0-9]/.test(value) ||
          !/[!@^~.]/.test(value))
      )
        return "Use " + Math.max(8, input.minLength) + "–50 characters with a letter, a number and at least one symbol from . ! @ ^ ~.";
  }
  return "";
}

for (const form of document.forms) {
  if (["/login", "/signup", "/forgot-password"].includes(form.getAttribute("action"))) {
    const submit = form.querySelector("button:not([type]), button[type=submit]");
    form.addEventListener("submit", event => {
      if (submit.disabled) return event.preventDefault();
      submit.disabled = true;
    });
    window.addEventListener("pageshow", () => { submit.disabled = false; });
  }
  const checks = [];
  for (const input of form.querySelectorAll("label input")) {
    if (input.type === "radio" || input.autocomplete === "current-password") continue;
    const label = input.closest("label");
    let wrapper = label.closest(".password-field");
    if (!wrapper) {
      wrapper = document.createElement("div");
      label.replaceWith(wrapper);
      wrapper.append(label);
    }
    wrapper.classList.add("checked-field");
    const icon = document.createElement("button");
    icon.type = "button";
    icon.className = "warning";
    icon.addEventListener("click", () => icon.focus());
    icon.innerHTML =
      '<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24"><path fill="currentColor" d="M12 2L23 22H1Z"/><path stroke="white" stroke-width="2" stroke-linecap="round" d="M12 9v5m0 3v.2"/></svg>';
    const tip = document.createElement("span");
    tip.id = input.name + "-error";
    tip.className = "warning-tip";
    tip.role = "tooltip";
    wrapper.append(icon, tip);
    checks.push(() => {
      const message = warningFor(input);
      input.setCustomValidity(message);
      icon.hidden = !message;
      icon.setAttribute("aria-label", message);
      tip.textContent = message;
      input.setAttribute("aria-invalid", String(Boolean(message)));
      if (message) input.setAttribute("aria-describedby", tip.id);
      else input.removeAttribute("aria-describedby");
    });
  }
  const refresh = () => checks.forEach((check) => check());
  form.addEventListener("input", refresh);
  form.addEventListener("change", refresh);
  window.addEventListener("pageshow", refresh);
  refresh();
}

const toast = document.querySelector(".success-toast, .error-toast");
if (toast) {
  const button = toast.querySelector(".dismiss-card");
  const unlockAt = Date.now() + 3000;
  function updateCountdown() {
    const seconds = Math.max(0, Math.ceil((unlockAt - Date.now()) / 1000));
    button.disabled = seconds > 0;
    button.textContent = seconds ? `Continue (${seconds}s)` : "Continue";
    if (!seconds) clearInterval(timer);
  }
  const timer = setInterval(updateCountdown, 250);
  updateCountdown();
  toast.addEventListener("cancel", event => { if (button.disabled) event.preventDefault(); });
  button.addEventListener("click", () => toast.close());
  toast.addEventListener("close", () => {
    clearInterval(timer);
    toast.remove();
    document.querySelector("form input:not([type=hidden],[type=radio])")?.focus();
  });
}
