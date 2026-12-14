import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild-wasm";
import taxa from "../src/data/field-guide-taxa.json" with { type: "json" };
import labels from "../src/data/field-guide-water-shapes.json" with { type: "json" };
import palico from "../src/data/palico-river-survey-evidence.json" with { type: "json" };

const bundle = await build({
  entryPoints: ["src/lib/fish-field-guide.ts"],
  platform: "node",
  format: "esm",
  bundle: true,
  write: false,
});
const { guideFish, findFish, taxonSource, recordDate } = await import(
  "data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].contents).toString("base64")
);

test("each reviewed taxon has one stable guide route and a source for its name", () => {
  assert.equal(guideFish.length, 51);
  assert.equal(new Set(guideFish.map((fish) => fish.id)).size, guideFish.length);
  assert.equal(Object.keys(taxa).length, guideFish.length);
  for (const fish of guideFish) {
    assert.equal(taxa[fish.name].id, fish.id);
    assert.ok(taxonSource(fish).url.endsWith(taxa[fish.name].authority.split(":")[1]));
    assert.ok(findFish(fish.name, null).includes(fish));
  }
  assert.deepEqual(
    findFish("Talakitok", "lakes")
      .map((fish) => fish.name)
      .sort(),
    ["Caranx ignobilis", "Caranx sexfasciatus"],
  );
  assert.equal(findFish("Pseudanthias tuka", "seas")[0].name, "Mirolabrichthys tuka");
});

test("location evidence stays within reviewed areas and unresolved records stay off the map", () => {
  const held = guideFish
    .filter((fish) => !fish.records.length)
    .map((fish) => fish.name)
    .sort();
  assert.deepEqual(held, [
    "Arius dispar",
    "Stiphodon atropurpureus",
    "Stiphodon palawanensis",
    "Stiphodon percnopterygionus",
    "Stiphodon pulchellus",
    "Stolephorus commersonnii",
    "Stolephorus indicus",
  ]);
  const mapped = guideFish.flatMap((fish) => fish.records);
  assert.equal(mapped.length, 49);
  for (const record of mapped) {
    assert.ok(record.place === "cavite-coast" || labels[record.place]);
    assert.match(record.url, /^https:\/\//);
    assert.ok(record.credit);
    if (record.place === "molawin") assert.equal(record.year, "");
    if (record.place === "laguna") assert.ok(record.correctionUrl);
    if (record.place === "sulu") assert.equal(record.region, null);
    if (record.place === "tayabas") assert.match(recordDate(record, "en"), /February 2017/);
  }
  assert.deepEqual(
    findFish("Hasa-hasa", "seas")[0]
      .records.map((row) => row.place)
      .sort(),
    ["manila", "sulu"],
  );
  assert.equal(mapped.filter((row) => row.place === "manila").length, 9);
});

test("Palico Table 1, printed page 584, retains each reviewed sampling column", () => {
  const sites = {
    "Ambassis interrupta": "001",
    "Anguilla marmorata": "101",
    "Channa striata": "111",
    "Clarias batrachus": "110",
    "Cyprinus carpio": "111",
    "Glossogobius aureus": "111",
    "Leiognathus equula": "001",
    "Oreochromis mossambicus": "001",
    "Oreochromis niloticus": "111",
    "Sarotherodon melanotheron": "111",
    "Scatophagus argus": "001",
    "Yarica hyalosoma": "001",
  };
  assert.equal(palico.records.length, Object.keys(sites).length);
  for (const row of palico.records) {
    assert.equal([1, 2, 3].map((i) => Number(row.sitePresence["site" + i])).join(""), sites[row.scientificName]);
    const fish = guideFish.find((f) => f.name === row.scientificName);
    const record = fish.records.find((record) => record.place === "palico");
    assert.equal(recordDate(record, "en"), "Published 2025");
    assert.equal(record.sites.length, sites[fish.name].split("1").length - 1);
  }
});
