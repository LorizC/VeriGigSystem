const { OAuth2Client } = require("google-auth-library");
const client = new OAuth2Client();
const clientId = process.env.GOOGLE_CLIENT_ID?.trim();

async function identity(credential, nonce) {
  if (!clientId || !nonce || typeof credential !== "string" || !credential) return null;
  const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
  const p = ticket.getPayload();
  if (!p || p.nonce !== nonce || p.email_verified !== true ||
      typeof p.sub !== "string" || !p.sub || p.sub.length > 255 ||
      typeof p.email !== "string") return null;
  const email = p.email.trim().toLowerCase();
  const clean = value => typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  const firstName = clean(p.given_name).slice(0, 50);
  const lastName = clean(p.family_name).slice(0, 50);
  const name = (clean(p.name) || [firstName, lastName].join(" ").trim()).slice(0, 101);
  return { googleId: p.sub, email, firstName, lastName, name,
    hosted: email.endsWith("@gmail.com") || !!p.hd };
}

module.exports = { clientId, identity };
