// File picker for proposal and booking card forms (attachments.js renders the markup). Each chosen
// file uploads straight away; the form then sends only the returned ids as hidden `files` inputs.
(() => {
  for (const box of document.querySelectorAll("[data-attach]")) {
    const form = box.closest("form");
    const input = box.querySelector("input[type=file]");
    const list = box.querySelector(".vg-attach-list");
    const status = box.querySelector(".vg-attach-status");
    const max = Number(box.dataset.max) || 3, mb = Number(box.dataset.mb) || 5;
    let pending = 0;
    const count = () => list.children.length;
    const busy = () => form.querySelectorAll("button:not([type=button])").forEach(b => b.disabled = pending > 0);
    const say = text => { status.textContent = text; };
    const read = file => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    async function upload(file) {
      if (count() + pending >= max) return say(`You can attach up to ${max} files.`);
      if (file.size > mb * 1048576) return say(`“${file.name}” is larger than ${mb} MB.`);
      pending++; busy(); say(`Uploading ${file.name}…`);
      try {
        const response = await fetch("/dashboard/attachments", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ csrf: form.elements.csrf.value, name: file.name, file: await read(file) }) });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) return say(data.message || "That file couldn't be attached.");
        const item = document.createElement("li");
        item.innerHTML = '<span class="vg-attach-type"></span><span class="vg-attach-name"></span><small></small><button type="button" aria-label="Remove file">×</button><input type="hidden" name="files">';
        item.querySelector(".vg-attach-type").textContent = data.format;
        item.querySelector(".vg-attach-name").textContent = data.name;
        item.querySelector("small").textContent = data.label;
        item.querySelector("input").value = data.id;
        item.querySelector("button").onclick = () => { item.remove(); say(""); };
        list.append(item);
        say("");
      } catch { say("That file couldn't be attached. Check your connection and try again."); }
      finally { pending--; busy(); }
    }
    input.addEventListener("change", () => { for (const file of input.files) upload(file); input.value = ""; });
    form.addEventListener("reset", () => { list.replaceChildren(); say(""); });
  }
})();
