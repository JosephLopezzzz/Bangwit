import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild-wasm";
import sharp from "sharp";
import taxa from "../src/data/field-guide-taxa.json" with { type: "json" };
import review from "../docs/species-media-review.json" with { type: "json" };

const bundle = await build({
  entryPoints: ["src/lib/species-images.ts"],
  platform: "node",
  format: "esm",
  bundle: true,
  write: false,
});
const { getGuideVisual, getSpeciesImageForTaxon } = await import(
  "data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].contents).toString("base64")
);

test("each field guide entry resolves a unique local image only for the correct name and key", async () => {
  const hashes = new Set();
  for (const [name, { id }] of Object.entries(taxa)) {
    const item = getGuideVisual(id, name);
    assert.equal(item?.taxonName, name);
    assert.equal(item.taxonKey, id);
    assert.equal(getGuideVisual(id, "Other species"), undefined);
    assert.equal(getGuideVisual("unknown", name), undefined);
    assert.ok(item.alt.trim());
    assert.match(item.src, /^\/assets\/species\/[\w-]+\.(jpg|png|webp)$/);
    const file = readFileSync("public" + item.src);
    const info = await sharp(file).metadata();
    assert.ok(info.width >= 240 && info.height > 0);
    const digest = createHash("sha256").update(file).digest("hex");
    assert.ok(!hashes.has(digest), name);
    hashes.add(digest);
    if (item.thumb) {
      const row = review.items[name.toLowerCase().replace(" ", "-")];
      assert.equal(row.key, id);
      assert.equal(row.kind, item.kind);
      assert.equal(row.assetSha256, digest);
      const thumb = readFileSync("public" + item.thumb);
      assert.equal(createHash("sha256").update(thumb).digest("hex"), row.thumbSha256);
      assert.ok((await sharp(thumb).metadata()).width <= 220);
    }
  }
  assert.equal(hashes.size, 51);
});

test("guide artwork can never serve as specimen evidence", () => {
  let count = 0;
  for (const [name, { id }] of Object.entries(taxa)) {
    const item = getGuideVisual(id, name);
    if (item.kind === "sketch") {
      count++;
      assert.equal(getSpeciesImageForTaxon(id, name), undefined);
      assert.match(item.url, /^https:\/\//);
      assert.ok(item.reference && item.thumb);
      continue;
    }
    assert.equal(getSpeciesImageForTaxon(id, name), item);
    assert.equal(item.rights.status, "cleared");
    assert.ok(item.rights.commercialUseAllowed && item.rights.adaptationsAllowed);
    assert.ok(item.rights.evidenceRef && item.media.sourceUrl && item.identification.sourceUrl);
    if (item.rights.label.includes("BY-SA")) assert.ok(item.rights.shareAlikeRequired);
  }
  assert.equal(count, 9);
});
