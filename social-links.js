const networks = {
  facebook: { label: "Facebook", example: "facebook.com/yourname" },
  instagram: { label: "Instagram", example: "instagram.com/yourname" },
  linkedin: { label: "LinkedIn", example: "linkedin.com/in/yourname" },
  github: { label: "GitHub", example: "github.com/yourname" },
  tiktok: { label: "TikTok", example: "tiktok.com/@yourname" },
  x: { label: "X (Twitter)", example: "x.com/yourname" },
};

// Keep only the profile address. Do not pass along tracking or redirect parameters.
function profileUrl(key, raw) {
  if (typeof raw !== "string" || raw.length > 500) return "";
  const value = raw.trim();
  if (!/^https:\/\//i.test(value) || /[\s\\]/.test(value)) return "";
  let url;
  try { url = new URL(value); } catch { return ""; }
  if (url.username || url.password || url.port) return "";
  const domain = networks[key].example.split("/")[0];
  let host = url.hostname.replace(/^www\./, "");
  if (key === "facebook" && host === "m.facebook.com") host = "facebook.com";
  if (key === "x" && host === "twitter.com") host = "x.com";
  if (host !== domain) return "";
  if (key === "facebook" && url.pathname === "/profile.php") {
    const id = url.searchParams.get("id");
    return /^\d{1,25}$/.test(id) ? "https://facebook.com/profile.php?id=" + id : "";
  }
  const path = url.pathname.replace(/\/$/, "");
  const pattern = key === "linkedin" ? /^\/(in|company)\/[\w-]+$/ :
    key === "tiktok" ? /^\/@[\w.-]+$/ : /^\/[\w.-]+$/;
  if (!pattern.test(path) || /\.php$/i.test(path)) return "";
  return "https://" + domain + path;
}

module.exports = { networks, profileUrl };
