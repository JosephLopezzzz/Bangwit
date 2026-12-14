import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import responses from "./gbif-20261215.json" with { type: "json" };

const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

// A new response can corroborate fields but cannot replace a dated receipt.
export async function readRdf() {
  const bytes = gunzipSync(await readFile(new URL("gbif-rdf.gz", import.meta.url)));
  assert.equal(bytes.length, responses.rdf.bytes);
  assert.equal(digest(bytes), responses.rdf.sha256);
  return bytes;
}

// The October cache is gitignored. Audit every original available locally.
// Set BANGWIT_REQUIRE_RAW=1 for the full offline archive audit.
export async function auditOriginal(path, receipt) {
  const file = new URL("../../../data/research/philippines/" + path, import.meta.url);
  let bytes;
  try {
    bytes = await readFile(file);
  } catch (error) {
    if (error.code !== "ENOENT" || process.env.BANGWIT_REQUIRE_RAW === "1") throw error;
    return false;
  }
  if (receipt.bytes !== undefined) assert.equal(bytes.length, receipt.bytes, path);
  assert.equal(digest(bytes), receipt.sha256, path);
  return true;
}
