// Off-chain file storage for credential uploads (Chapter 1: "large document files and certificate
// uploads are stored through secure off-chain web storage, while their references are maintained in
// the platform database"). The file bytes live in a MongoDB GridFS bucket, split into 255 KB chunks
// and kept apart from the credential records, so a record holds only a reference (fileId), the
// file's size and its SHA-256 fingerprint. Nothing about credentials is written to the blockchain.
//
// The bucket is never served directly: every read goes through the access checks in credentials.js.
// Records saved before this change still carry the file inline (`file`); read() falls back to it and
// migrate() moves those into the bucket.
const mongoose = require("mongoose");

const BUCKET = "credentialFiles";
let bucket;
const files = () => bucket ||= new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: BUCKET });
const asBuffer = value => value ? Buffer.from(value.buffer || value) : Buffer.alloc(0);

// Store a file and return its id. metadata ties it back to its owner and credential for audits.
function put(buffer, { owner, format, sha256 } = {}) {
  return new Promise((resolve, reject) => {
    const upload = files().openUploadStream("credential", { metadata: { owner, format, sha256 } });
    upload.once("error", reject).once("finish", () => resolve(upload.id));
    upload.end(buffer);
  });
}

async function get(id) {
  const chunks = [];
  for await (const chunk of files().openDownloadStream(new mongoose.Types.ObjectId(String(id)))) chunks.push(chunk);
  return Buffer.concat(chunks);
}

// Deleting a file that's already gone isn't an error: removal is best effort and can be retried.
async function remove(...ids) {
  for (const id of ids.flat().filter(Boolean)) {
    try { await files().delete(new mongoose.Types.ObjectId(String(id))); }
    catch (err) { if (!/FileNotFound|not found/i.test(err.message)) throw err; }
  }
}

// The bytes behind a credential record: from the bucket, or inline for records not yet migrated.
async function read(doc) {
  if (doc?.fileId) {
    try { return await get(doc.fileId); }
    catch (err) { if (/FileNotFound|not found/i.test(err.message)) return Buffer.alloc(0); throw err; }
  }
  return asBuffer(doc?.file);
}

// Move inline files of older records into the bucket, a batch at a time. Each record is switched
// over only if it still holds the same inline file; otherwise the copy is removed again.
async function migrate(Credential, limit = 25) {
  const legacy = await Credential.find({ file: { $exists: true }, fileId: { $exists: false } })
    .select("+file owner format sha256").limit(limit).lean();
  let moved = 0;
  for (const doc of legacy) {
    const buffer = asBuffer(doc.file);
    if (!buffer.length) { await Credential.updateOne({ _id: doc._id, fileId: { $exists: false } }, { $unset: { file: 1 } }); continue; }
    const sha256 = doc.sha256 || require("./credential-check").sha256(buffer).toString("hex");
    const fileId = await put(buffer, { owner: doc.owner, format: doc.format, sha256 });
    const result = await Credential.updateOne({ _id: doc._id, fileId: { $exists: false } },
      { $set: { fileId, size: buffer.length, sha256 }, $unset: { file: 1 } });
    if (result.modifiedCount) moved++; else await remove(fileId);
  }
  return moved;
}

module.exports = { BUCKET, put, get, read, remove, migrate };
