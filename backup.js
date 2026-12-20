const { randomBytes, scrypt, createCipheriv, createDecipheriv } = require("node:crypto");
const derive = require("node:util").promisify(scrypt);
const { BSON, MongoClient } = require("mongoose").mongo;
const names = ["users", "settings", "jobs", "authevents", "escrowfailures", "notices", "credentials", "removals"];
const header = Buffer.from("VGB1");

async function create(db, password) {
  const salt = randomBytes(16), iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", await derive(password, salt, 32), iv);
  const pieces = [header, salt, iv];
  let size = 0;
  for (const name of names) {
    const projection = name === "users" ? { resetHash: 0, resetExpires: 0 } : {};
    for await (const row of db.collection(name).find({}, { projection })) {
      const data = BSON.serialize({ name, row });
      size += data.length;
      if (size > 128 * 1024 * 1024) throw Error("Use a database snapshot for backups over 128 MB");
      pieces.push(cipher.update(data));
    }
  }
  return Buffer.concat([...pieces, cipher.final(), cipher.getAuthTag()]);
}

function decode(data, key) {
  if (!data.subarray(0, 4).equals(header)) throw Error("Invalid archive");
  const decipher = createDecipheriv("aes-256-gcm", key, data.subarray(20, 32));
  decipher.setAuthTag(data.subarray(-16));
  const plain = Buffer.concat([decipher.update(data.subarray(32, -16)), decipher.final()]);
  const rows = [];
  for (let i = 0; i < plain.length;) {
    const length = plain.readInt32LE(i);
    if (length < 5 || i + length > plain.length) throw Error("Invalid archive record");
    const item = BSON.deserialize(plain.subarray(i, i + length));
    if (!names.includes(item.name)) throw Error("Unexpected collection");
    rows.push(item);
    i += length;
  }
  return rows;
}

async function restore(data, password, db) {
  const rows = decode(data, await derive(password, data.subarray(4, 20), 32));
  if (await db.listCollections().hasNext()) throw Error("Restore requires an empty database");
  for (const { name, row } of rows) await db.collection(name).insertOne(row);
}
if (require.main === module) {
  const { RESTORE_URI, RESTORE_DATABASE, BACKUP_PASSPHRASE } = process.env;
  if (!RESTORE_URI || !RESTORE_DATABASE || !BACKUP_PASSPHRASE || !process.argv[2]) throw Error("See backup instructions in README.md");
  const client = new MongoClient(RESTORE_URI);
  restore(require("node:fs").readFileSync(process.argv[2]), BACKUP_PASSPHRASE, client.db(RESTORE_DATABASE))
    .then(() => console.log("Archive restored. Start the application to recreate indexes."))
    .catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => client.close());
}
module.exports = { create, restore };
