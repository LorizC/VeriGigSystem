(() => {
  const dialog = document.querySelector("#profile-dialog");
  const form = document.querySelector("#profile-editor");
  if (!form) return; // pages without the profile editor popup
  const picker = form.querySelector('input[type="file"]');
  const preview = form.querySelector("img");
  const previous = document.querySelector(".profile-portrait img")?.src;
  const status = form.querySelector('[role="status"]');
  const save = form.querySelector('button[type="submit"]');
  const remove = form.querySelector("#remove-photo");
  const choose = form.querySelector("#pick-photo");
  const { photo, removePhoto } = form.elements;
  let saving = false;

  function message(text, error = false) {
    status.textContent = text;
    status.classList.toggle("error", error);
  }

  // Reject a whole invalid paste or drop before the browser can truncate it.
  for (const [input, characters] of [
    [form.elements.contactPhone, /^[0-9]*$/],
  ]) {
    const hint = document.getElementById(input.getAttribute("aria-describedby"));
    const valid = value => characters.test(value) && value.length <= input.maxLength;
    let previous = input.value;
    let feedbackTimer;
    function checkInsertion(event, text) {
      if (!text) return;
      const length = input.value.length - (input.selectionEnd - input.selectionStart) + text.length;
      if (!characters.test(text) || length > input.maxLength) {
        event.preventDefault();
        hint.classList.add("error");
        clearTimeout(feedbackTimer);
        feedbackTimer = setTimeout(() => hint.classList.toggle("error", !input.validity.valid), 1600);
      }
    }
    input.addEventListener("beforeinput", event => {
      previous = input.value;
      if (!event.isComposing) checkInsertion(event, event.data);
    });
    input.addEventListener("paste", event => checkInsertion(event, event.clipboardData?.getData("text/plain")));
    input.addEventListener("drop", event => checkInsertion(event, event.dataTransfer?.getData("text/plain")));
    function validate(event) {
      if (event.isComposing) return;
      if (!valid(input.value) && valid(previous)) input.value = previous;
      previous = input.value;
      input.setCustomValidity("");
      hint.classList.toggle("error", !input.validity.valid);
    }
    input.addEventListener("input", validate);
    input.addEventListener("compositionend", validate);
    input.addEventListener("invalid", () => {
      input.setCustomValidity(hint.textContent);
      hint.classList.add("error");
    });
    form.addEventListener("reset", () => {
      clearTimeout(feedbackTimer);
      previous = input.defaultValue;
      input.setCustomValidity("");
      hint.classList.remove("error");
    });
  }

  function showPhoto(src) {
    if (src) preview.src = src;
    else preview.removeAttribute("src");
    preview.hidden = remove.hidden = !src;
  }

  const details = form.querySelector("#profile-details");
  const links = form.querySelector("#profile-links");
  // The popup is either "Edit profile" or "Edit social links", never both: the other part is
  // disabled, so it is neither shown, checked nor sent, and the links save on their own.
  const mode = form.querySelector("[data-profile-mode]");
  let showingLinks = false;
  function switchView(showLinks) {
    showLinks = showingLinks = !!links && showLinks;
    details.hidden = details.disabled = showLinks;
    if (links) links.hidden = links.disabled = !showLinks;
    if (mode) mode.value = showLinks ? "social" : "";
    form.querySelector("#profile-edit-title").textContent = showLinks ? "Edit social links" : "Edit profile";
    dialog.scrollTop = 0;
  }

  for (const button of document.querySelectorAll("[data-edit]")) {
    button.addEventListener("click", () => {
      form.reset();
      photo.value = removePhoto.value = "";
      message("");
      showPhoto(previous);
      const field = button.dataset.edit;
      switchView(form.elements[field]?.type === "url");
      dialog.showModal();
      if (field === "photo") {
        choose.focus();
        picker.click();
      } else form.elements[field].focus({ preventScroll: true });
      dialog.scrollTop = 0;
    });
  }
  dialog.addEventListener("cancel", event => {
    if (saving) event.preventDefault();
  });
  for (const button of form.querySelectorAll("[data-cancel]"))
    button.addEventListener("click", () => dialog.close());

  choose.addEventListener("click", () => picker.click());
  remove.addEventListener("click", () => {
    picker.value = photo.value = "";
    removePhoto.value = previous ? "on" : "";
    showPhoto(null);
    message(previous ? "Save changes to remove your photo." : "");
    choose.focus();
  });

  picker.addEventListener("change", async () => {
    const file = picker.files[0];
    if (!file) return;
    choose.disabled = save.disabled = remove.disabled = true;
    let image;
    try {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024)
        throw Error();
      image = await createImageBitmap(file);
      if (!dialog.open || picker.files[0] !== file) return;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 320;
      const ctx = canvas.getContext("2d");
      const side = Math.min(image.width, image.height);
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, 320, 320);
      ctx.drawImage(image, (image.width-side)/2, (image.height-side)/2, side, side, 0, 0, 320, 320);
      const jpeg = canvas.toDataURL("image/jpeg", 0.85);
      if (jpeg.length > 150000) throw Error();
      photo.value = jpeg;
      removePhoto.value = "";
      showPhoto(jpeg);
      message("Save changes to use this photo.");
    } catch {
      message("Choose a readable JPG, PNG or WebP up to 5 MB.", true);
    } finally {
      image?.close();
      picker.value = "";
      choose.disabled = save.disabled = remove.disabled = false;
    }
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (saving || save.disabled) return;
    const body = new URLSearchParams(new FormData(form));
    saving = true;
    for (const control of form.elements) control.disabled = true;
    save.textContent = "Saving…";
    try {
      const response = await fetch(form.action, { method: "POST", body, headers: { Accept: "application/json" } });
      if (response.status === 204 || response.redirected) {
        location.assign(response.redirected ? response.url : "/dashboard/account");
        return;
      }
      message(response.status === 422 ? (await response.json()).message : "Unable to save your profile. Refresh the page and try again.", true);
    } catch {
      message("Could not confirm the update. Check your connection and try again.", true);
    }
    saving = false;
    save.textContent = "Save changes";
    for (const control of form.elements) control.disabled = false;
    switchView(showingLinks);
    status.scrollIntoView({ block: "nearest" });
  });
})();
