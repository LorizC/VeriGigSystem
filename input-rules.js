// Shared by MongoDB request validation and the HTML pattern attributes.
const emailPattern = /^[a-zA-Z0-9_+%\-]+(?:\.[a-zA-Z0-9_+%\-]+)*@[a-zA-Z0-9\-]+(?:\.[a-zA-Z0-9\-]+)*\.[a-zA-Z]{2,}$/u;
const workspacePattern = /^(?!.*--)(?=.*[\p{L}\p{N}])[\p{L}\p{M}\p{N} ._&\-\u2019']+$/u;
const passwordCharacters = /^[\p{L}0-9!@^~.]*$/u;
const usernamePattern = /^[A-Za-z0-9]{3,30}$/u;
const phonePattern = /^[0-9]{11}$/u;
const searchPattern = /^(?!.*--)(?!.*(?:^|[^\p{L}\p{M}])['\u2019])(?!.*['\u2019][^\p{L}])[\p{L}\p{M}\p{N} @._+%\-\u2019']*$/u;

function profileCity(value) {
  if (typeof value !== "string" || value.length > 80 || /[\x00-\x1f<>]/.test(value)) return null;
  return value.normalize("NFC").trim().replace(/\s+/g, " ");
}

module.exports = { emailPattern, workspacePattern, searchPattern, passwordCharacters, usernamePattern, phonePattern, profileCity };
