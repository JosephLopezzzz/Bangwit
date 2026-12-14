import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { readCheckpoint } from "./fixtures/research/read-checkpoint.mjs";
import scope from "../data/research/philippines/calabarzon-scope.json" with { type: "json" };
import registry from "../data/research/philippines/sources.json" with { type: "json" };
import refresh from "../data/research/philippines/registry-snapshot-refresh-20261215.json" with { type: "json" };
import report from "../data/research/philippines/calabarzon-coverage-gap-report-20261025.json" with { type: "json" };

test("current CALABARZON leads resolve to registered sources without public admission", () => {
  const ids = new Set(registry.sources.map((row) => row.id));
  assert.equal(ids.size, registry.sourceCount);
  assert.equal(ids.size, registry.sources.length);
  assert.equal(ids.size, refresh.inputs.currentSourceCount);
  assert.equal(scope.waterbodies.length, scope.counts.waterbodyResearchLeads);
  assert.equal(new Set(scope.waterbodies.map((row) => row.id)).size, scope.waterbodies.length);
  const byKind = Object.groupBy(scope.waterbodies, (row) => row.kind);
  assert.deepEqual(Object.fromEntries(Object.entries(byKind).map(([k, rows]) => [k, rows.length])), scope.counts.byKind);
  for (const row of scope.waterbodies) {
    assert.equal(row.publicAdmission, false, row.id);
    assert.ok(row.sourceRefs.length > 0, row.id);
    for (const item of [row, row.salinity, ...row.administrativeAssociations]) {
      for (const ref of item.sourceRefs ?? []) assert.ok(ids.has(ref), row.id + " / " + ref);
    }
  }
});

test("current registry and dependent reviews match the refresh receipts", async () => {
  const verify = async (path, expected) => {
    const bytes = await readFile(new URL("../" + path, import.meta.url));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), expected, path);
  };
  await verify("data/research/philippines/sources.json", refresh.inputs.currentRegistrySha256);
  for (const row of refresh.receipts) await verify(row.path, row.currentSha256);
});

test("the October gap report reconciles with its own scope and registry", async () => {
  const bytes = await readCheckpoint("gap", "calabarzon-scope.json");
  const sources = await readCheckpoint("gap", "sources.json");
  assert.equal(createHash("sha256").update(bytes).digest("hex"), report.inputHashes.scopeSha256);
  assert.equal(createHash("sha256").update(sources).digest("hex"), report.inputHashes.sourcesSha256);
  const { waterbodies } = JSON.parse(bytes);
  const refs = waterbodies.flatMap((row) => row.sourceRefs);
  const ids = new Set(JSON.parse(sources).sources.map((source) => source.id));
  assert.equal(waterbodies.length, report.coverageSummary.namedWaterbodyLeads);
  assert.equal(ids.size, report.coverageSummary.registeredSources);
  assert.equal(refs.length, report.coverageSummary.sourceAssignments);
  assert.equal(new Set(refs).size, report.coverageSummary.distinctSourceReferencesAssigned);
  for (const id of refs) assert.ok(ids.has(id), id);
});
