// Test helpers: issue W3C Verifiable Credentials with a fresh did:key, in the two formats the
// moderator check verifies (VC-JWT and Data Integrity eddsa-jcs-2022). Used by test.js only.
const crypto = require("node:crypto");
const { jcs, base58, sha256 } = require("./credential-check");

function issuerKey(kind = "Ed25519") {
  if (kind === "P-256") {
    const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
    const point = publicKey.export({ format: "der", type: "spki" }).subarray(-65);
    const compressed = Buffer.concat([Buffer.from([point[64] & 1 ? 3 : 2]), point.subarray(1, 33)]);
    const id = "z" + base58(Buffer.concat([Buffer.from([0x80, 0x24]), compressed]));
    return { did: "did:key:" + id, kid: "did:key:" + id + "#" + id, privateKey, alg: "ES256" };
  }
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const raw = publicKey.export({ format: "der", type: "spki" }).subarray(-32);
  const id = "z" + base58(Buffer.concat([Buffer.from([0xed, 0x01]), raw]));
  return { did: "did:key:" + id, kid: "did:key:" + id + "#" + id, privateKey, alg: "EdDSA" };
}

function credential(issuer, { holder = "Juan Dela Cruz", title = "Bachelor of Science in Computer Science", issued = "2024-06-15T00:00:00Z", expires } = {}) {
  return {
    "@context": ["https://www.w3.org/ns/credentials/v2"],
    type: ["VerifiableCredential", "OpenBadgeCredential"],
    issuer: { id: issuer.did, name: "Example State University" },
    validFrom: issued,
    ...(expires && { validUntil: expires }),
    credentialSubject: { id: "did:example:holder", name: holder, achievement: { name: title, description: "Four-year degree program" } },
  };
}

const b64 = value => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");
function asJwt(vc, issuer) {
  const head = b64({ alg: issuer.alg, typ: "vc+jwt", kid: issuer.kid });
  const body = b64(vc);
  const sig = crypto.sign(issuer.alg === "ES256" ? "sha256" : null, Buffer.from(head + "." + body),
    issuer.alg === "ES256" ? { key: issuer.privateKey, dsaEncoding: "ieee-p1363" } : issuer.privateKey);
  return head + "." + body + "." + sig.toString("base64url");
}
function withProof(vc, issuer) {
  const options = { type: "DataIntegrityProof", cryptosuite: "eddsa-jcs-2022", created: "2024-06-15T00:00:00Z",
    verificationMethod: issuer.kid, proofPurpose: "assertionMethod" };
  const data = Buffer.concat([sha256(jcs({ ...options, "@context": vc["@context"] })), sha256(jcs(vc))]);
  return { ...vc, proof: { ...options, proofValue: "z" + base58(crypto.sign(null, data, issuer.privateKey)) } };
}

module.exports = { issuerKey, credential, asJwt, withProof };
