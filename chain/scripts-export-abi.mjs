// Copies the escrow ABI to ../contracts/ for the app server (escrow guide, Step 6). Run: npm run export-abi
import { readFileSync, writeFileSync } from "node:fs";
const artifact = JSON.parse(readFileSync("artifacts/contracts/VeriGigEscrowV2.sol/VeriGigEscrowV2.json", "utf8"));
writeFileSync("../contracts/VeriGigEscrowV2.abi.json", JSON.stringify(artifact.abi, null, 2) + "\n");
console.log(`Exported ${artifact.abi.length} ABI entries to contracts/VeriGigEscrowV2.abi.json`);
