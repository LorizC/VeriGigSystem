// File picker for proposal and booking card forms (attachments.js renders the markup). Each chosen
// file uploads straight away; the form then sends only the returned ids as hidden `files` inputs.
// While uploading, the "Add files" button itself becomes the progress bar: it fills as the bytes go up,
// shimmers while the server checks the file, flashes "✓ Attached", then turns back into "Add files".
(() => {
  const setUp = root => { for (const box of root.querySelectorAll("[data-attach]")) {
    const form = box.closest("form");
    const input = box.querySelector("input[type=file]");
    const drop = box.querySelector(".vg-attach-drop");
    const title = drop.querySelector("b"), idle = title.textContent;
    const cancel = box.querySelector(".vg-attach-cancel");
    const badge = drop.querySelector(".vg-attach-percent");
    // The shown percent eases toward the real one, so a quick upload still counts visibly up to 100%.
    let shown = 0, target = 0, frame = 0, landed = null;
    const paint = () => {
      badge.textContent = Math.round(shown) + "%";
      drop.style.setProperty("--p", shown + "%");
      drop.setAttribute("aria-valuenow", String(Math.round(shown)));
    };
    function step() {
      const gap = target - shown;
      shown = gap <= 0.4 ? target : shown + Math.max(0.6, Math.min(gap * 0.12, 2.5));
      paint();
      if (shown < target) frame = requestAnimationFrame(step);
      else { frame = 0; if (target === 100 && landed) { const go = landed; landed = null; go(); } }
    }
    const aim = (value, then) => {
      target = Math.max(target, value);
      if (then) landed = then;
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) { shown = target; paint(); if (landed && target === 100) { const go = landed; landed = null; go(); } return; }
      if (!frame) frame = requestAnimationFrame(step);
    };
    const list = box.querySelector(".vg-attach-list");
    // Files kept from before (rendered by the server) can be removed like new ones.
    for (const button of list.querySelectorAll("li > button")) button.onclick = () => button.closest("li").remove();
    const status = box.querySelector(".vg-attach-status");
    const max = Number(box.dataset.max) || 3, mb = Number(box.dataset.mb) || 5;
    const uploads = new Set();
    let settle;
    const say = text => { status.textContent = text; };
    const read = file => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });

    // Redraw the button from every upload in flight (several files share one bar).
    function draw() {
      const busy = uploads.size > 0;
      form.querySelectorAll("button:not([type=button])").forEach(b => b.disabled = busy);
      input.disabled = busy;
      cancel.hidden = !busy;
      if (!busy) return;
      clearTimeout(settle);
      if (!drop.classList.contains("is-busy")) { shown = target = 0; landed = null; paint(); }
      drop.classList.remove("is-done");
      drop.classList.add("is-busy");
      drop.setAttribute("role", "progressbar");
      drop.setAttribute("aria-valuemin", "0"); drop.setAttribute("aria-valuemax", "100");
      const all = [...uploads];
      const total = all.reduce((sum, u) => sum + u.total, 0) || 1;
      const sent = all.reduce((sum, u) => sum + u.loaded, 0);
      const percent = Math.min(99, Math.round(sent / total * 100));
      const checking = all.every(u => u.checking);
      drop.classList.toggle("is-checking", checking);
      aim(checking ? 99 : percent);
      const what = all.length > 1 ? all.length + " files" : all[0].name;
      title.textContent = checking ? "Checking " + what + "…" : "Uploading " + what;
      drop.setAttribute("aria-busy", "true");
    }
    function finish(ok) {
      const reset = () => {
        drop.classList.remove("is-busy", "is-checking", "is-done");
        drop.removeAttribute("role"); drop.removeAttribute("aria-valuenow");
        cancelAnimationFrame(frame); frame = 0; shown = target = 0; landed = null;
        drop.style.setProperty("--p", "0%"); badge.textContent = ""; title.textContent = idle;
      };
      drop.removeAttribute("aria-busy");
      if (!ok) { clearTimeout(settle); return reset(); }
      // Count the rest of the way to 100%, then show "✓ Attached" before going back to "Add files".
      aim(100, () => {
        drop.classList.remove("is-busy", "is-checking");
        drop.classList.add("is-done");
        title.textContent = "✓ Attached";
        settle = setTimeout(reset, 1400);
      });
    }

    function attached(data) {
      const item = document.createElement("li");
      item.innerHTML = '<span class="vg-attach-type"></span><span class="vg-attach-name"></span><small></small><button type="button" aria-label="Remove file">×</button><input type="hidden" name="files">';
      item.querySelector(".vg-attach-type").textContent = data.format;
      item.querySelector(".vg-attach-name").textContent = data.name;
      item.querySelector("small").textContent = data.label;
      item.querySelector("input").value = data.id;
      item.querySelector("button").onclick = () => { item.remove(); say(""); };
      list.append(item);
    }

    async function upload(file) {
      if (list.children.length + uploads.size >= max) return say(`You can attach up to ${max} files.`);
      if (file.size > mb * 1048576) return say(`“${file.name}” is larger than ${mb} MB.`);
      say("");
      const request = new XMLHttpRequest();
      const job = { name: file.name, loaded: 0, total: file.size * 1.34 + 200, checking: false, request };
      uploads.add(job); draw();
      try {
        const body = JSON.stringify({ csrf: form.elements.csrf.value, name: file.name, file: await read(file) });
        if (!uploads.has(job)) return;
        const data = await new Promise((resolve, reject) => {
          request.open("POST", "/dashboard/attachments");
          request.setRequestHeader("Content-Type", "application/json");
          request.setRequestHeader("Accept", "application/json");
          request.upload.onprogress = event => { if (event.lengthComputable) { job.loaded = event.loaded; job.total = event.total; draw(); } };
          request.upload.onload = () => { job.loaded = job.total; job.checking = true; draw(); };
          request.onload = () => {
            let json = {};
            try { json = JSON.parse(request.responseText); } catch {}
            request.status >= 200 && request.status < 300 ? resolve(json) : reject(new Error(json.message || "That file couldn't be attached."));
          };
          request.onerror = () => reject(new Error("That file couldn't be attached. Check your connection and try again."));
          request.onabort = () => reject(null);
          request.send(body);
        });
        attached(data);
        uploads.delete(job);
        uploads.size ? draw() : (draw(), finish(true));
      } catch (error) {
        uploads.delete(job);
        if (error) say(error.message || "That file couldn't be attached. Check your connection and try again.");
        uploads.size ? draw() : (draw(), finish(false));
      }
    }
    cancel.addEventListener("click", () => { for (const job of [...uploads]) { uploads.delete(job); job.request.abort(); } draw(); finish(false); });
    input.addEventListener("change", () => { for (const file of input.files) upload(file); input.value = ""; });
    form.addEventListener("reset", () => { list.replaceChildren(); say(""); });
  } };
  setUp(document);
  // Forms in a list that was filtered without a new page (freelancer.js).
  document.addEventListener("vg:list", event => setUp(event.target));
})();

// Attached files open in a popup card instead of a new tab: the file itself (PDF or image) beside its
// details, with Close (×, Esc or a click outside). Links keep their href, so they still work without this.
(() => {
  let dialog;
  function build() {
    dialog = document.createElement("dialog");
    dialog.className = "vg-file-dialog";
    dialog.setAttribute("aria-labelledby", "vg-file-title");
    dialog.innerHTML = `<div class="vg-file-card">
      <div class="vg-file-head"><span class="vg-file-format"></span><div><h2 id="vg-file-title"></h2><small></small></div>
        <button type="button" class="vg-file-x" aria-label="Close">×</button></div>
      <div class="vg-file-body"><div class="vg-file-preview"></div>
        <dl class="vg-file-info"></dl></div>
      <div class="vg-file-foot"><button type="button" class="vg-btn light" data-close>Close</button></div></div>`;
    document.body.append(dialog);
    const close = () => {
      if (!dialog.open || dialog.classList.contains("is-closing")) return;
      dialog.classList.add("is-closing");
      setTimeout(() => { dialog.classList.remove("is-closing"); dialog.close(); dialog.querySelector(".vg-file-preview").replaceChildren(); }, 160);
    };
    dialog.querySelector(".vg-file-x").onclick = close;
    dialog.querySelector("[data-close]").onclick = close;
    dialog.addEventListener("click", event => { if (event.target === dialog) close(); });
    dialog.addEventListener("cancel", event => { event.preventDefault(); close(); });
  }
  document.addEventListener("click", event => {
    const link = event.target.closest?.("a[data-file-view]");
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    if (!dialog) build();
    const { name = "", format = "", size = "", from = "", about = "", kind = "", skills = "" } = link.dataset;
    const credential = kind === "credential";
    dialog.querySelector(".vg-file-format").textContent = format;
    dialog.querySelector("h2").textContent = name;
    dialog.querySelector(".vg-file-head small").textContent = [format, size].filter(Boolean).join(" · ");
    const info = dialog.querySelector(".vg-file-info");
    info.replaceChildren();
    const type = format === "PDF" ? "PDF document" : format === "VC" ? "Verifiable Credential" : format ? format + " image" : "";
    for (const [term, value] of credential
      ? [["Credential", name], ["Type", type], ["Status", "✓ Verified by a VeriGig moderator"], ["Freelancer", from], ["Linked to", about]]
      : [["File name", name], ["Type", type], ["Size", size], ["Sent by", from], ["Project", about]]) {
      if (!value) continue;
      const dt = document.createElement("dt"), dd = document.createElement("dd");
      dt.textContent = term; dd.textContent = value;
      info.append(dt, dd);
    }
    // A verified credential's saved skills (the ones that count toward AI Match), as tags.
    const tags = credential ? skills.split("|").filter(Boolean) : [];
    if (tags.length) {
      const dt = document.createElement("dt"), dd = document.createElement("dd");
      dt.textContent = "Skills it shows";
      dd.className = "vg-file-skills";
      for (const skill of tags) { const tag = document.createElement("span"); tag.textContent = skill; dd.append(tag); }
      info.append(dt, dd);
    }
    const preview = dialog.querySelector(".vg-file-preview");
    const url = link.getAttribute("href");
    let media;
    if (format === "PDF" || format === "VC") {
      media = document.createElement("iframe");
      media.title = name; media.src = url + (format === "PDF" ? "#toolbar=0&navpanes=0" : "");
    } else {
      media = document.createElement("img");
      media.alt = name; media.src = url;
      media.onerror = () => { preview.textContent = "This file couldn't be shown."; };
    }
    preview.replaceChildren(media);
    dialog.showModal();
    dialog.querySelector(".vg-file-x").focus();
  });
})();
