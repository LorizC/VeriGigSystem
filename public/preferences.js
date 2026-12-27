// Preserve in-progress edits when navigating between sections or using Back.
const preferenceTabs = [...document.querySelectorAll(".pref-tabs [role=tab]")];
function activeCategory() {
  const hash = location.hash.slice(1);
  if (hash.startsWith("privacy-")) return "privacy";
  if (hash === "security") return "password";
  if (hash === "bookings") return "location";
  return hash;
}
function openCategory() {
  const category = activeCategory();
  const current = preferenceTabs.find(tab => tab.dataset.category === category) || preferenceTabs[0];
  for (const tab of preferenceTabs) {
    const selected = tab === current;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    document.getElementById(tab.getAttribute("aria-controls")).hidden = !selected;
  }
}
function selectCategory(tab) {
  if (tab.dataset.category !== activeCategory()) history.pushState(null, "", "#" + tab.dataset.category);
  openCategory();
  tab.focus({ preventScroll: true });
}
for (const [index, tab] of preferenceTabs.entries()) {
  tab.addEventListener("click", () => selectCategory(tab));
  tab.addEventListener("keydown", event => {
    const end = preferenceTabs.length - 1;
    const next = { ArrowRight: index === end ? 0 : index + 1, ArrowLeft: index ? index - 1 : end, Home: 0, End: end };
    if (!Object.hasOwn(next, event.key)) return;
    event.preventDefault();
    selectCategory(preferenceTabs[next[event.key]]);
  });
}
window.addEventListener("hashchange", openCategory);
window.addEventListener("popstate", openCategory);
openCategory();

const passwordForm = document.querySelector('.pref-form form[action="/dashboard/password"]');
const newPassword = passwordForm.elements.password;
const repeatPassword = passwordForm.elements.confirm;
passwordForm.addEventListener("input", () => {
  repeatPassword.setCustomValidity(repeatPassword.value && repeatPassword.value !== newPassword.value
    ? "The new passwords do not match." : "");
});

for (const selector of document.querySelectorAll('.privacy-settings select[name="audience"]')) {
  const form = selector.form;
  const result = form.querySelector(".privacy-actions span");
  const save = form.querySelector("button");
  const update = () => {
    form.querySelector(".privacy-explanation").textContent = selector.selectedOptions[0].dataset.help;
    for (const group of form.querySelectorAll("fieldset")) group.hidden = selector.value === "private";
  };
  selector.addEventListener("change", update);
  form.addEventListener("change", () => { result.textContent = "Unsaved changes"; });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (save.disabled) return;
    const body = new URLSearchParams(new FormData(form));
    for (const control of form.elements) control.disabled = true;
    save.setAttribute("aria-busy", "true");
    result.textContent = "Saving…";
    try {
      const response = await fetch(form.action, { method: "POST", body, headers: { Accept: "application/json" } });
      if (response.redirected) return location.assign(response.url);
      result.textContent = response.status === 204 ? "Saved" : "Could not save. Refresh and try again.";
    } catch {
      result.textContent = "Could not confirm the change. Check your connection.";
    } finally {
      save.removeAttribute("aria-busy");
      for (const control of form.elements) control.disabled = false;
    }
  });
  update();
}
