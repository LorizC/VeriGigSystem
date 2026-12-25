const picker = document.getElementById("logo-file");
const preview = document.getElementById("logo-preview");
const message = document.getElementById("logo-status");
const logoField = picker.form.elements.namedItem("logo");
const originalLogo = preview.src;

document.getElementById("logo-reset").addEventListener("click", () => {
  picker.value = "";
  picker.setCustomValidity("");
  logoField.value = "VeriGig";
  preview.src = "/assets/VeriGig.svg";
  message.textContent = "Save changes to restore the default logo.";
});

picker.addEventListener("change", async () => {
  const file = picker.files[0];
  picker.setCustomValidity("");
  logoField.value = "";
  preview.src = originalLogo;
  if (!file) {
    message.textContent = "Current logo unchanged.";
    return;
  }
  picker.setCustomValidity("Wait for the preview.");
  message.textContent = "Preparing preview…";
  try {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024)
      throw new Error();
    const image = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const scale = 128 / Math.max(image.width, image.height);
    const w = image.width * scale, h = image.height * scale;
    canvas.getContext("2d").drawImage(image, (128 - w) / 2, (128 - h) / 2, w, h);
    image.close();
    if (picker.files[0] !== file) return;
    logoField.value = canvas.toDataURL("image/png");
    preview.src = logoField.value;
    picker.setCustomValidity("");
    message.textContent = "Save changes to update the logo and favicon.";
  } catch {
    if (picker.files[0] !== file) return;
    message.textContent = "Choose a valid PNG, JPEG or WebP image up to 5 MB.";
    picker.setCustomValidity(message.textContent);
  }
});
