const sidebar = document.querySelector("#sidebar");
const menu = document.querySelector("#menu");
const mobile = matchMedia("(max-width: 760px)");
function toggleSidebar(open) {
  sidebar.hidden = !open;
  menu.setAttribute("aria-expanded", String(open));
  document.body.classList.toggle("drawer", mobile.matches && open);
  document.querySelector("#workspace").inert = mobile.matches && open;
  if (mobile.matches && open) sidebar.querySelector("button").focus();
}
toggleSidebar(!mobile.matches);
mobile.onchange = () => toggleSidebar(!mobile.matches);
menu.onclick = () => toggleSidebar(sidebar.hidden);
function closeDrawer() {
  toggleSidebar(false);
  menu.focus();
}
document.querySelector("#shade").onclick = closeDrawer;
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && document.body.classList.contains("drawer")) closeDrawer();
});
const links = document.querySelectorAll("[data-page]");
function showPage(page) {
  const home = page === "Dashboard";
  document.querySelector("h1").textContent = page;
  document.querySelector("#home").hidden = !home;
  document.querySelector("#placeholder").hidden = home;
  document.querySelector("#placeholder h2").textContent = page;
  links.forEach(link => {
    if (link.closest("nav") && link.dataset.page === page) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}
links.forEach(link => link.onclick = () => {
  showPage(link.dataset.page);
  if (mobile.matches) closeDrawer();
});
showPage("Dashboard");
const dark = document.querySelector("#dark");
dark.checked = localStorage.getItem("dashboard-theme") === "dark";
document.body.classList.toggle("dark", dark.checked);
dark.onchange = () => {
  document.body.classList.toggle("dark", dark.checked);
  localStorage.setItem("dashboard-theme", dark.checked ? "dark" : "light");
};
