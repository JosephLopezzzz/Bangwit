import recheck from "./fixtures/research/gbif-20261215.json" with { type: "json" };
import { readRdf, auditOriginal } from "./fixtures/research/gbif.mjs";
import { readCheckpoint } from "./fixtures/research/read-checkpoint.mjs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const base = new URL("../data/research/philippines/", import.meta.url);
const [review, rdfBytes, registry, report, scope, sourceBytes, scopeBytes] = await Promise.all([
  readFile(new URL("calabarzon-tayabas-gbif-specimen-review-20261026.json", base), "utf8").then(JSON.parse),
  readRdf(),
  readCheckpoint("gap", "sources.json", "utf8").then(JSON.parse),
  readFile(new URL("calabarzon-coverage-gap-report-20261025.json", base), "utf8").then(JSON.parse),
  readCheckpoint("gap", "calabarzon-scope.json", "utf8").then(JSON.parse),
  readCheckpoint("gap", "sources.json"),
  readCheckpoint("gap", "calabarzon-scope.json"),
]);

const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");

test("Tayabas-only Naturalis specimen remains held without waterbody or species assertion", () => {
  const occurrence = recheck.occurrence.excerpt;
  const verbatim = recheck.verbatim.excerpt;
  const dataset = recheck.dataset.excerpt;
  const occurrenceId = "2432779620";

  assert.equal(review.candidate.gbifId, occurrenceId);
  assert.equal(review.discoveryQuery.returnedRecords, 1);
  const query = recheck.query.excerpt;
  assert.equal(query.count, 1);
  assert.deepEqual(query.results.map((row) => row.gbifID), [occurrenceId]);
  assert.equal(review.dataset.gbifDatasetUrl, "https://www.gbif.org/dataset/" + dataset.key);
  assert.equal(hash(rdfBytes), review.receipts.naturalisRecord.sha256);
  assert.equal(occurrence.gbifID, occurrenceId);
  assert.equal(occurrence.scientificName, review.candidate.scientificName);
  assert.equal(occurrence.locality, "Tayabas");
  assert.equal(occurrence.decimalLatitude, undefined);
  assert.equal(occurrence.decimalLongitude, undefined);
  assert.equal(occurrence.waterBody, undefined);
  assert.equal(occurrence.eventDate, undefined);
  assert.equal(verbatim["http://rs.tdwg.org/dwc/terms/locality"], "Tayabas");
  assert.equal(verbatim["http://rs.tdwg.org/dwc/terms/country"], "Phillipines");
  assert.equal(verbatim["http://rs.tdwg.org/dwc/terms/eventDate"], undefined);
  assert.equal(verbatim["http://rs.tdwg.org/dwc/terms/decimalLatitude"], undefined);
  assert.equal(dataset.key, review.dataset.key);
  assert.match(dataset.license, /publicdomain\/zero/);
  assert.match(rdfBytes.toString("utf8"), /ZMA\.PISC\.135570/);
  assert.deepEqual(occurrence.issues, review.qualityIssues);

  assert.equal(review.decision.status, "held-unassigned-locality-only");
  assert.equal(review.decision.waterbodyAssignment, false);
  assert.equal(review.decision.speciesAssertionsAdmitted, 0);
  assert.equal(review.decision.publicProjection, false);
  assert.equal(review.decision.currentPresenceInferred, false);
  assert.equal(review.decision.coordinatesPublished, false);
  const tayabasWaterbodies = scope.waterbodies.filter((waterbody) => /tayabas/i.test(`${waterbody.id} ${waterbody.name}`));
  assert.ok(tayabasWaterbodies.length > 0);
  assert.ok(tayabasWaterbodies.every((waterbody) => !waterbody.sourceRefs.includes("gbif-occurrence-downloads")));
  assert.ok(tayabasWaterbodies.every((waterbody) => !waterbody.sourceRefs.includes(occurrenceId)));
});

test("GBIF source context matches the unchanged incomplete CALABARZON checkpoint", () => {
  const gbif = registry.sources.find((source) => source.id === review.sourceRegistryId);
  assert.ok(gbif);
  assert.ok(gbif.access.reviewFiles.includes("calabarzon-tayabas-gbif-specimen-review-20261026.json"));
  assert.ok(gbif.access.additionalRawPaths.includes("raw/calabarzon-tayabas-gbif-specimen-20261026/"));
  assert.equal(registry.sourceCount, registry.sources.length);
  assert.equal(report.inputHashes.sourcesSha256, hash(sourceBytes));
  assert.equal(report.coverageSummary.registeredSources, registry.sourceCount);
  assert.equal(report.coverageSummary.admittedPublicRecords, 0);
  assert.equal(report.coverageSummary.publicAdmission, false);
  assert.equal(report.coverageSummary.regionalBaselineComplete, false);
  assert.equal(report.inputHashes.scopeSha256, hash(scopeBytes));
});

test("October Tayabas archive receipts remain pinned independently of the December recheck", async (t) => {
  assert.equal(review.discoveryQuery.sha256, "fd6f0a5ff11d5dab79eb07ad79505eeb80a389f47dbb88a0251c298fcc0f0aca");
  assert.deepEqual(review.receipts, {
    occurrence: { path: "raw/calabarzon-tayabas-gbif-specimen-20261026/occurrence.json", bytes: 4765, sha256: "65c11f94a82f7b9118a64f3f54764fb7fc1f68e594538f4d977100eeb6ee9fcf" },
    verbatim: { path: "raw/calabarzon-tayabas-gbif-specimen-20261026/verbatim.json", bytes: 1960, sha256: "c390756c9290fb1d3d43f3158b4f1f565a53efebc6d89221c0fd06a8159c24e1" },
    dataset: { path: "raw/calabarzon-tayabas-gbif-specimen-20261026/dataset.json", bytes: 7046, sha256: "d5f09c59f2c4bb858aa89790a9cf007ddf33b7074d77616606c6f5bfdcb92d3b" },
    naturalisRecord: { path: "raw/calabarzon-tayabas-gbif-specimen-20261026/specimen-rdf.xml", bytes: 410, sha256: "34c79b3cdae6d72e2939294cb571b55b98f8b8fab31618b8b8d47f1eb96dbd1c" },
  });
  const receipts = [...Object.values(review.receipts), { ...review.discoveryQuery, path: review.discoveryQuery.rawPath }];
  const verified = await Promise.all(receipts.map((r) => auditOriginal(r.path, r)));
  t.diagnostic('Original Tayabas cache files verified: ' + verified.filter(Boolean).length + '/5');
});
