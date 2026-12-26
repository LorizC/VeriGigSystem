const brand = require("./auth-brand.json");
const icon = name => `<img alt="" src="/assets/${name}.svg">`;
const logo = `<a class="brand" href="/login"><i class="v-mark" aria-hidden="true">V</i>VeriGig</a>`;

function panel(variant) {
  const copy = brand[variant];
  const login = variant === "sign-in";
  return `<section class="pitch ${variant}">
    <span>${copy.badge}</span>
    <h2>${copy.title.join("<br>")}</h2>
    <p>${copy.description}</p>
    ${copy.features.map(([title, detail], index) => `<div>
      <i>${login ? icon(["spark", "escrow", "chart"][index]) : "0" + (index + 1)}</i>
      <strong>${title}</strong><small>${detail}</small></div>`).join("")}
    <footer>${icon("dot")} ${copy.footer}</footer>
  </section>`;
}

module.exports = function authLayout(title, body, message) {
  if (body.startsWith('<h1 id="heading">'))
    return `<div class="verification"><header>${logo}<b>Email verification</b></header>
      <main><i>${icon("email")}</i>${body}</main></div>`;
  const signup = title === "Sign Up";
  const login = title === "Login";
  const heading = login ? "Sign in to VeriGig" : signup ? "Create your VeriGig account" : title;
  return `<div class="auth">
    <header>${logo}<small>AI MATCHING + SECURED ESCROW</small></header>
    ${signup ? panel("freelancer") + panel("client") : panel("sign-in")}
    <div class="entry"><main><h1>${heading}</h1>
      ${login ? "<p>Access your skill offerings, AI matches, escrow contracts &amp; earnings.</p>" : ""}
      ${message ? `<p role="status">${message}</p>` : ""}${body}
    </main></div></div>`;
};
