// Moderator credential Result card (credentials.js reviewPanel). Opens a popup with the card from
// /dashboard/documents/:id/result (file, decision buttons), then loads the assisted checks from
// /dashboard/documents/:id/check beside the file. Everything inside a credential
// file comes from the person who uploaded it, so it is only ever inserted as text, never as HTML.
(() => {
  const dialog = document.getElementById("credential-result");
  if (!dialog) return;
  const card = dialog.querySelector("[data-card-body]");
  let body = null;
  const el = (tag, attrs = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (key === "class") node.className = value;
      else if (key === "text") node.textContent = value;
      else node.setAttribute(key, value);
    }
    for (const child of children.flat()) if (child != null && child !== false) node.append(child);
    return node;
  };
  const day = value => {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(+date) ? date.toLocaleDateString(undefined, { dateStyle: "long" }) : value || "";
  };
  const size = n => n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(2) + " MB";
  const row = (label, value, extra) => value ? el("div", { class: "cr-row" }, el("dt", { text: label }), el("dd", {}, el("span", { text: value }), extra || null)) : null;
  const badge = (tone, text) => el("span", { class: "cr-badge " + tone, text });
  const mark = ok => ok === true ? badge("ok", "✓") : ok === false ? badge("bad", "✗") : badge("warn", "–");

  function verdict(data) {
    const vc = data.vc;
    if (!vc) return el("div", { class: "cr-verdict neutral" }, el("strong", { text: `${data.format} document` }),
      el("span", { text: "No embedded verifiable credential. Compare the document with the issuer’s records." }));
    const failed = vc.checks.find(c => c.ok === false);
    if (vc.verdict === "valid") return el("div", { class: "cr-verdict ok" }, el("strong", { text: "✓ Signature verified" }),
      el("span", { text: `Signed by ${vc.fields?.issuer || "the issuer"} with the key published in its DID${data.nameMatch === false ? ". The holder name differs from the account name." : "."}` }));
    if (vc.verdict === "invalid") return el("div", { class: "cr-verdict bad" }, el("strong", { text: "✗ Verification failed" }),
      el("span", { text: failed ? `${failed.label}${failed.detail ? ": " + failed.detail : ""}` : "A check failed." }));
    return el("div", { class: "cr-verdict warn" }, el("strong", { text: "Signature not checked" }),
      el("span", { text: "The credential reads correctly, but its signature type can't be checked here." }));
  }

  function comparison(data) {
    const rows = data.compare || [];
    if (!rows.length) return null;
    const state = ok => ok === true ? badge("ok", "✓ Match") : ok === "partial" ? badge("warn", "Partial") : ok === false ? badge("bad", "✗ Differs") : null;
    return el("section", {}, el("h3", { text: "Submitter vs file" }),
      el("div", { class: "cr-compare" }, rows.map(r => el("div", { class: "cr-compare-row" },
        el("div", { class: "cr-compare-label" }, el("b", { text: r.label }), r.source ? el("small", { text: r.source }) : null),
        el("div", { class: "cr-compare-file" }, el("small", { text: "In the file" }), el("span", { text: r.file })),
        r.submitted ? el("div", { class: "cr-compare-sub" }, el("small", { text: "Submitted" }), el("span", { text: r.submitted })) : el("div", { class: "cr-compare-sub" }),
        el("div", { class: "cr-compare-state" }, state(r.ok))))));
  }

  function information(data) {
    const rows = data.info || [];
    const t = data.fileData;
    const box = el("section", {}, el("h3", { text: "Information from the file" }));
    const scan = data.scan;
    const hint = data.format === "VC" ? "Read from the credential's data."
      : scan?.error ? "The text reader couldn't run on this file. Read the details from the file on the left."
      : scan && !scan.read ? "No text could be read from this file. Read the details from the file on the left."
      : scan ? `Read from the picture with OCR (${scan.confidence}% confidence). Check each detail against the file.`
      : t ? "" : "This file has no readable text. Read the details from the file on the left.";
    if (hint) box.append(el("p", { class: "cr-hint" + (scan?.read ? " is-ocr" : ""), text: hint }));
    if (rows.length) box.append(el("dl", { class: "cr-list" }, rows.map(r => el("div", { class: "cr-row" },
      el("dt", {}, el("span", { text: r.label }), r.source ? el("small", { class: "cr-source-tag", text: r.source }) : null),
      el("dd", {}, el("span", { text: r.value }))))));
    return box;
  }

  // Skills the certificate shows: named in its text, or suggested by the trained skill tagger.
  function skillList(data) {
    const list = data.skills || [];
    if (data.format === "VC" && !list.length) return null;
    if (!list.length) return el("section", {}, el("h3", { text: "Skills found" }),
      el("p", { class: "cr-hint", text: data.fileData ? "No known skills are named in the file, and the AI skill model wasn't confident enough to suggest any." : "No text could be read, so no skills were found." }));
    return el("section", {}, el("h3", { text: "Skills found" }),
      el("ul", { class: "cr-skills" }, list.map(s => el("li", { class: s.source === "AI suggested" ? "is-ai" : "", title: s.source === "AI suggested" ? `AI suggested · ${Math.round(s.score * 100)}% likely` : "Named in the file" },
        el("span", { text: s.skill }), s.source === "AI suggested" ? el("small", { text: "AI" }) : null))),
      el("p", { class: "cr-hint", text: "Named in the file, or AI-suggested from its wording (marked AI). Use them to check the credential fits the skills the freelancer offers." }));
  }

  function duplicate(data) {
    return data.duplicates ? el("div", { class: "cr-verdict warn" }, el("strong", { text: "Same file uploaded by another account" }),
      el("span", { text: `This exact file was also submitted by ${data.duplicates} other ${data.duplicates === 1 ? "account" : "accounts"}. Check who it really belongs to.` })) : null;
  }

  function details(data) {
    const sections = [];
    if (data.vc) sections.push(el("section", {}, el("h3", { text: "Checks" }),
      el("ul", { class: "cr-checks" }, data.vc.checks.map(c => el("li", {}, mark(c.ok), el("div", {}, el("b", { text: c.label }), c.detail ? el("small", { text: c.detail }) : null))))));
    return sections;
  }

  async function load(id) {
    const target = body, ticket = opened;
    const show = (...nodes) => { if (ticket === opened && target.isConnected) target.replaceChildren(...nodes); };
    show(el("p", { text: "Scanning the file…" }));
    try {
      const res = await fetch(`/dashboard/documents/${encodeURIComponent(id)}/check`, { headers: { Accept: "application/json" } });
      if (!res.ok) throw Error(res.status === 403 ? "You don't have access to this credential." : "The checks couldn't run. Try again.");
      const data = await res.json();
      show(...[verdict(data), duplicate(data), comparison(data), information(data), skillList(data), ...details(data)].filter(Boolean));
    } catch (err) {
      show(el("p", { class: "cr-error", text: err.message || "The checks couldn't run. Try again." }));
    }
  }

  // Shapes from loading.css, in the outline of the result card.
  function skeleton() {
    const box = el("div", { class: "sk sk-stack cr-skeleton" });
    box.append(el("span", { class: "sk-say", role: "status", text: "Loading…" }));
    for (const [width, height] of [["45%", 22], ["70%", 12], ["100%", 90], ["90%", 12], ["80%", 12], ["60%", 12]]) {
      const bone = document.createElement("i");
      Object.assign(bone.style, { width, height: height + "px" });
      box.append(bone);
    }
    return box;
  }

  let opened = 0;
  async function open(id) {
    const ticket = ++opened;
    card.replaceChildren(skeleton());
    dialog.showModal();
    try {
      const res = await fetch(`/dashboard/documents/${encodeURIComponent(id)}/result?from=${encodeURIComponent(dialog.dataset.from || "cases")}`);
      if (!res.ok) throw Error(res.status === 404 ? "This credential was removed." : res.status === 403 ? "You don't have access to this credential." : "The credential couldn't be loaded. Try again.");
      const html = await res.text();
      if (ticket !== opened) return;
      card.innerHTML = html; // Rendered and escaped by the server.
      body = card.querySelector("[data-result-body]");
      load(id);
    } catch (err) {
      card.replaceChildren(el("p", { class: "cr-error", text: err.message }));
    }
  }

  document.addEventListener("click", event => {
    const button = event.target.closest("[data-credential-result]");
    if (button) open(button.dataset.credentialResult);
    else if (event.target.closest("#credential-result [data-close]") || event.target === dialog) dialog.close();
  });
  dialog.addEventListener("close", () => { opened++; card.replaceChildren(); });
})();
