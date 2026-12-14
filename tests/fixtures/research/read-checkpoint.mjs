import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import checkpoints from "./checkpoints.json" with { type: "json" };

// Dated reports hash the exact input bytes, including their original line endings.
// Restore with git show <commit>:data/research/philippines/<file>, apply the
// manifest EOL, check SHA-256 and gzip -n. Tests need neither Git nor a network.
export async function readCheckpoint(name, file, encoding) {
  const { sha256 } = checkpoints[name].files[file];
  const bytes = gunzipSync(await readFile(new URL(`./${name}-${file}.gz`, import.meta.url)));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), sha256, file);
  return encoding ? bytes.toString(encoding) : bytes;
}
