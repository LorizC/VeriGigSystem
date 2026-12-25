// Assisted credential checks for moderators: IPFS content identifiers and W3C Verifiable
// Credentials. These checks help a reviewer; they never verify or reject a credential themselves.
//
// IPFS: the file's content identifiers (CIDs) are computed locally the way `ipfs add` builds them,
// so a reviewer can see whether an identical copy has been published on IPFS (for example by the
// issuing school) and whether another account uploaded the same file.
//
// W3C Verifiable Credentials: VC files (JSON with an embedded proof, or a VC-JWT) are parsed, the
// issuer's key is resolved from its DID (did:key locally, did:web over HTTPS), and the signature is
// checked. Supported proofs: VC-JWT (EdDSA, ES256) and Data Integrity eddsa-jcs-2022. Proofs that
// need RDF canonicalization (Ed25519Signature2020, eddsa-rdfc-2022, JsonWebSignature2020) are
// reported as not checked rather than guessed at.
const crypto = require("node:crypto");

// ---------- Encodings ----------
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function base58(bytes) {
  let n = BigInt("0x" + (Buffer.from(bytes).toString("hex") || "0")), out = "";
  while (n > 0n) { out = B58[Number(n % 58n)] + out; n /= 58n; }
  for (const b of bytes) { if (b) break; out = "1" + out; }
  return out;
}
function unbase58(text) {
  let n = 0n;
  for (const c of text) {
    const i = B58.indexOf(c);
    if (i < 0) throw Error("Invalid base58");
    n = n * 58n + BigInt(i);
  }
  let hex = n ? n.toString(16) : "";
  if (hex.length % 2) hex = "0" + hex;
  const zeros = text.match(/^1*/)[0].length;
  return Buffer.concat([Buffer.alloc(zeros), Buffer.from(hex, "hex")]);
}
function base32(bytes) {
  const alphabet = "abcdefghijklmnopqrstuvwxyz234567";
  let bits = 0, value = 0, out = "";
  for (const b of bytes) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += alphabet[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits) out += alphabet[(value << (5 - bits)) & 31];
  return out;
}
const b64url = text => Buffer.from(text.replace(/-/g, "+").replace(/_/g, "/"), "base64");
function varint(n) {
  const out = [];
  let v = BigInt(n);
  do { let byte = Number(v & 0x7fn); v >>= 7n; if (v) byte |= 0x80; out.push(byte); } while (v);
  return Buffer.from(out);
}
const sha256 = data => crypto.createHash("sha256").update(data).digest();

// ---------- IPFS CIDs ----------
// Protobuf fields used by dag-pb and UnixFS.
const field = (number, type, payload) => Buffer.concat([varint((number << 3) | type), payload]);
const bytesField = (number, data) => field(number, 2, Buffer.concat([varint(data.length), data]));
const intField = (number, value) => field(number, 0, varint(value));
const multihash = data => Buffer.concat([Buffer.from([0x12, 0x20]), sha256(data)]);
const CHUNK = 262144, MAX_LINKS = 174;

// UnixFS file node: Type=File(2), Data, filesize, blocksizes.
function unixfs({ data, filesize, blocksizes = [] }) {
  return Buffer.concat([intField(1, 2), data ? bytesField(2, data) : Buffer.alloc(0), intField(3, filesize),
    ...blocksizes.map(size => intField(4, size))]);
}
// dag-pb node: Links (field 2) are written before Data (field 1). go-ipfs writes empty link names.
function dagpb(links, data) {
  return Buffer.concat([...links.map(link => bytesField(2, Buffer.concat([bytesField(1, link.hash), bytesField(2, Buffer.alloc(0)),
    intField(3, link.tsize)]))), bytesField(1, data)]);
}

// The CIDs `ipfs add` gives this file with its defaults (CIDv0, dag-pb leaves) and with
// --cid-version=1 (raw leaves). Files of up to 174 chunks (about 45 MB) fit one balanced layer.
function cids(file) {
  const chunks = [];
  for (let i = 0; i < file.length || i === 0; i += CHUNK) chunks.push(file.subarray(i, i + CHUNK));
  const result = { chunks: chunks.length };
  if (chunks.length > MAX_LINKS) return result;
  const v1raw = data => Buffer.concat([Buffer.from([0x01, 0x55]), multihash(data)]);
  if (chunks.length === 1) {
    result.v0 = base58(multihash(dagpb([], unixfs({ data: file, filesize: file.length }))));
    result.v1 = "b" + base32(v1raw(file));
    return result;
  }
  const root = unixfs({ filesize: file.length, blocksizes: chunks.map(c => c.length) });
  const leaves = chunks.map(chunk => dagpb([], unixfs({ data: chunk, filesize: chunk.length })));
  result.v0 = base58(multihash(dagpb(leaves.map(leaf => ({ hash: multihash(leaf), tsize: leaf.length })), root)));
  const v1root = dagpb(chunks.map(chunk => ({ hash: v1raw(chunk), tsize: chunk.length })), root);
  result.v1 = "b" + base32(Buffer.concat([Buffer.from([0x01, 0x70]), multihash(v1root)]));
  return result;
}

// Asks a public gateway for each CID and compares what comes back with the file, byte for byte.
// Only the CIDs are sent. Not finding a copy is normal: most documents are never put on IPFS.
async function ipfsLookup(gateway, ids, file) {
  const base = typeof gateway === "string" && /^https:\/\/[a-z0-9.-]+(:\d+)?\/?$/i.test(gateway.trim()) ? gateway.trim().replace(/\/$/, "") : "";
  if (!base) return { state: "off", note: "No IPFS gateway is set in System Settings." };
  const want = sha256(file).toString("hex");
  const tries = [ids.v0, ids.v1].filter(Boolean).map(async cid => {
    const url = `${base}/ipfs/${cid}`;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(12000), redirect: "follow" });
      if (!res.ok) return { cid, url, found: false, status: res.status };
      const body = Buffer.from(await res.arrayBuffer());
      return { cid, url, found: true, identical: sha256(body).toString("hex") === want };
    } catch (err) {
      return { cid, url, found: false, status: err.name === "TimeoutError" ? "timeout" : "error" };
    }
  });
  const results = await Promise.all(tries);
  const hit = results.find(r => r.found && r.identical);
  return hit ? { state: "found", url: hit.url, cid: hit.cid, results }
    : { state: "missing", results, note: "No published copy was found. That is normal for documents that were never put on IPFS." };
}

// ---------- JSON canonicalization (RFC 8785) ----------
function jcs(value) {
  if (value === null || typeof value !== "object") {
    if (typeof value === "number" && !Number.isFinite(value)) throw Error("Invalid number");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return "[" + value.map(jcs).join(",") + "]";
  const keys = Object.keys(value).filter(key => value[key] !== undefined).sort((a, b) => {
    // Sort by UTF-16 code units, which is what JavaScript string comparison does.
    return a < b ? -1 : a > b ? 1 : 0;
  });
  return "{" + keys.map(key => JSON.stringify(key) + ":" + jcs(value[key])).join(",") + "}";
}

// ---------- DIDs and keys ----------
const SPKI = {
  ed25519: Buffer.from("302a300506032b6570032100", "hex"),
  p256: Buffer.from("3039301306072a8648ce3d020106082a8648ce3d030107032200", "hex"),
};
// A multibase base58btc multikey (z...) to a Node public key: Ed25519 (0xed01) or P-256 (0x1200).
function multikey(text) {
  if (typeof text !== "string" || !text.startsWith("z")) throw Error("Unsupported key encoding");
  const raw = unbase58(text.slice(1));
  if (raw[0] === 0xed && raw[1] === 0x01 && raw.length === 34)
    return { key: crypto.createPublicKey({ key: Buffer.concat([SPKI.ed25519, raw.subarray(2)]), format: "der", type: "spki" }), kind: "Ed25519" };
  if (raw[0] === 0x80 && raw[1] === 0x24 && raw.length === 35)
    return { key: crypto.createPublicKey({ key: Buffer.concat([SPKI.p256, raw.subarray(2)]), format: "der", type: "spki" }), kind: "P-256" };
  throw Error("Unsupported key type");
}
async function resolveKey(reference, issuer) {
  const ref = typeof reference === "string" && reference ? reference : typeof issuer === "string" ? issuer : "";
  const did = ref.split("#")[0];
  if (did.startsWith("did:key:")) return { ...multikey(did.slice(8)), did, method: "did:key" };
  if (did.startsWith("did:web:")) {
    const parts = did.slice(8).split(":").map(decodeURIComponent);
    if (!/^[a-z0-9.-]+(%3A\d+)?$/i.test(did.slice(8).split(":")[0])) throw Error("Invalid did:web");
    const url = "https://" + parts[0] + (parts.length > 1 ? "/" + parts.slice(1).join("/") : "/.well-known") + "/did.json";
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw Error("Issuer DID document not found");
    const docu = await res.json();
    const methods = docu.verificationMethod || [];
    const fragment = ref.includes("#") ? "#" + ref.split("#")[1] : "";
    const vm = methods.find(m => m.id === ref || (fragment && m.id === fragment) || (fragment && m.id === did + fragment)) || (!fragment && methods[0]);
    if (!vm) throw Error("Issuer key not listed in its DID document");
    if (vm.publicKeyJwk) return { key: crypto.createPublicKey({ key: vm.publicKeyJwk, format: "jwk" }), kind: vm.publicKeyJwk.crv, did, method: "did:web", url };
    if (vm.publicKeyMultibase) return { ...multikey(vm.publicKeyMultibase), did, method: "did:web", url };
    throw Error("Unsupported key format in the issuer's DID document");
  }
  throw Error(did ? `Issuer DID method ${did.split(":").slice(0, 2).join(":")} is not supported` : "No issuer key reference");
}

// ---------- Verifiable Credentials ----------
const text = value => typeof value === "string" ? value : value && typeof value === "object" ? value.name || value.id || "" : "";
const asList = value => value == null ? [] : Array.isArray(value) ? value : [value];
function describe(vc) {
  const subject = asList(vc.credentialSubject)[0] || {};
  const achievement = subject.achievement || subject.hasCredential || subject.degree || {};
  const name = subject.name || [subject.givenName, subject.familyName].filter(Boolean).join(" ") || text(subject.identifier) || "";
  return {
    holder: typeof name === "string" ? name : "",
    subjectId: typeof subject.id === "string" ? subject.id : "",
    title: text(achievement) || text(vc.name) || asList(vc.type).filter(t => t !== "VerifiableCredential").join(", "),
    description: text(achievement.description) || text(vc.description) || "",
    issuer: text(vc.issuer),
    issuerId: typeof vc.issuer === "string" ? vc.issuer : vc.issuer?.id || "",
    issued: vc.validFrom || vc.issuanceDate || "",
    expires: vc.validUntil || vc.expirationDate || "",
    types: asList(vc.type),
    status: vc.credentialStatus ? asList(vc.credentialStatus).map(s => s.type).join(", ") : "",
  };
}
function structure(vc) {
  const checks = [];
  const contexts = asList(vc["@context"]);
  const add = (ok, label, detail = "") => checks.push({ ok, label, detail });
  add(contexts[0] === "https://www.w3.org/2018/credentials/v1" || contexts[0] === "https://www.w3.org/ns/credentials/v2",
    "W3C credentials context", contexts[0] ? String(contexts[0]) : "Missing @context");
  add(asList(vc.type).includes("VerifiableCredential"), "Type includes VerifiableCredential");
  add(!!(typeof vc.issuer === "string" ? vc.issuer : vc.issuer?.id), "Issuer is identified");
  add(!!asList(vc.credentialSubject).length, "Has a credential subject");
  const issued = Date.parse(vc.validFrom || vc.issuanceDate || "");
  add(!Number.isNaN(issued) && issued <= Date.now() + 300000, "Issue date is valid and not in the future", vc.validFrom || vc.issuanceDate || "Missing");
  const expiry = vc.validUntil || vc.expirationDate;
  if (expiry) add(Date.parse(expiry) > Date.now(), "Not expired", expiry);
  return checks;
}

// Data Integrity proof with the eddsa-jcs-2022 cryptosuite.
function verifyJcs(vc, proof, key) {
  const { proofValue, ...options } = proof;
  if (typeof proofValue !== "string" || !proofValue.startsWith("z")) throw Error("Missing proofValue");
  const { proof: _ignored, ...unsecured } = vc;
  const config = vc["@context"] ? { ...options, "@context": vc["@context"] } : options;
  const data = Buffer.concat([sha256(jcs(config)), sha256(jcs(unsecured))]);
  return crypto.verify(null, data, key, unbase58(proofValue.slice(1)));
}

async function analyzeVc(raw) {
  const result = { kind: "vc", checks: [] };
  const add = (ok, label, detail = "") => result.checks.push({ ok, label, detail });
  const source = raw.toString("utf8").trim();
  let vc, signature;
  try {
    if (/^eyJ[\w-]*\.[\w-]+\.[\w-]+$/.test(source)) {
      // VC-JWT: the VC sits in the payload (VC 1.1 "vc" claim, or the payload itself in VC 2.0).
      const [h, p, s] = source.split(".");
      const header = JSON.parse(b64url(h).toString("utf8"));
      const payload = JSON.parse(b64url(p).toString("utf8"));
      vc = payload.vc ? { ...payload.vc, issuer: payload.vc.issuer || payload.iss,
        issuanceDate: payload.vc.issuanceDate || (payload.nbf ? new Date(payload.nbf * 1000).toISOString() : undefined),
        expirationDate: payload.vc.expirationDate || (payload.exp ? new Date(payload.exp * 1000).toISOString() : undefined) } : payload;
      result.format = "VC-JWT";
      signature = async () => {
        if (!["EdDSA", "ES256"].includes(header.alg)) throw Error(`Signature algorithm ${header.alg} is not supported`);
        const issuer = typeof vc.issuer === "string" ? vc.issuer : vc.issuer?.id;
        const resolved = await resolveKey(header.kid, issuer);
        if (resolved.did !== issuer) throw Error("The signing key does not belong to the issuer");
        const ok = crypto.verify(header.alg === "ES256" ? "sha256" : null, Buffer.from(h + "." + p),
          header.alg === "ES256" ? { key: resolved.key, dsaEncoding: "ieee-p1363" } : resolved.key, b64url(s));
        return { ok, resolved, proof: header.alg };
      };
    } else {
      vc = JSON.parse(source);
      result.format = "JSON";
      signature = async () => {
        const proof = asList(vc.proof)[0];
        if (!proof) throw Error("The credential has no proof, so it isn't signed");
        const suite = proof.cryptosuite ? `${proof.type} (${proof.cryptosuite})` : proof.type;
        if (!(proof.type === "DataIntegrityProof" && proof.cryptosuite === "eddsa-jcs-2022"))
          return { unsupported: true, proof: suite };
        const issuer = typeof vc.issuer === "string" ? vc.issuer : vc.issuer?.id;
        const resolved = await resolveKey(proof.verificationMethod, issuer);
        if (resolved.did !== issuer) throw Error("The signing key does not belong to the issuer");
        return { ok: verifyJcs(vc, proof, resolved.key), resolved, proof: suite };
      };
    }
  } catch {
    return { kind: "vc", format: "Unreadable", checks: [{ ok: false, label: "File is a readable Verifiable Credential", detail: "Not valid JSON or VC-JWT" }], verdict: "invalid" };
  }
  if (!vc || typeof vc !== "object") return { kind: "vc", format: result.format, checks: [{ ok: false, label: "File is a readable Verifiable Credential" }], verdict: "invalid" };
  result.fields = describe(vc);
  result.checks.push(...structure(vc));
  try {
    const sig = await signature();
    result.proof = sig.proof;
    if (sig.unsupported) {
      add(null, "Signature", `${sig.proof} needs RDF canonicalization, which this check doesn't support. Verify it with the issuer's own verifier.`);
    } else {
      result.issuerKey = { did: sig.resolved.did, method: sig.resolved.method, kind: sig.resolved.kind, url: sig.resolved.url || "" };
      add(true, "Issuer key resolved", `${sig.resolved.method} · ${sig.resolved.kind}`);
      add(sig.ok, "Signature matches the issuer’s key", sig.proof);
    }
  } catch (err) {
    add(false, "Signature", err.message);
  }
  if (result.fields.status) add(null, "Revocation status", `${result.fields.status} is listed but not checked here. Confirm with the issuer.`);
  const failed = result.checks.some(c => c.ok === false);
  const signed = result.checks.some(c => c.label === "Signature matches the issuer’s key" && c.ok);
  result.verdict = failed ? "invalid" : signed ? "valid" : "unverified";
  return result;
}

// ---------- PDF metadata ----------
// The Info dictionary is self-reported and easy to edit, so it is shown as a hint only.
function pdfInfo(file) {
  const textPart = file.subarray(Math.max(0, file.length - 65536)).toString("latin1") + file.subarray(0, 65536).toString("latin1");
  const read = key => {
    const m = textPart.match(new RegExp("/" + key + "\\s*(\\((?:\\\\.|[^\\\\)])*\\)|<[0-9A-Fa-f\\s]*>)"));
    if (!m) return "";
    let value = m[1];
    if (value.startsWith("<")) {
      const bytes = Buffer.from(value.slice(1, -1).replace(/\s/g, ""), "hex");
      value = bytes[0] === 0xfe && bytes[1] === 0xff ? bytes.subarray(2).swap16().toString("utf16le") : bytes.toString("latin1");
    } else {
      value = value.slice(1, -1).replace(/\\([nrtbf()\\])/g, (_, c) => ({ n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" })[c] || c);
      if (value.startsWith("\xfe\xff")) value = Buffer.from(value.slice(2), "latin1").swap16().toString("utf16le");
    }
    return value.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 200);
  };
  const date = value => {
    const m = /^D:(\d{4})(\d{2})?(\d{2})?/.exec(value);
    return m ? [m[1], m[2] || "01", m[3] || "01"].join("-") : "";
  };
  const info = { title: read("Title"), author: read("Author"), subject: read("Subject"), creator: read("Creator"),
    producer: read("Producer"), created: date(read("CreationDate")), modified: date(read("ModDate")) };
  return Object.values(info).some(Boolean) ? info : null;
}

// Loose comparison of a VC holder name with the account name: every account name word appears.
function nameMatch(holder, account) {
  const words = value => String(value || "").toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}\s]/gu, "").split(/\s+/).filter(Boolean);
  const have = new Set(words(holder));
  const need = words(account);
  return !need.length || !have.size ? null : need.every(word => have.has(word));
}

module.exports = { cids, ipfsLookup, analyzeVc, pdfInfo, nameMatch, jcs, base58, unbase58, sha256 };
