import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../");
const datasetId = "d6af0fac-8a21-4d77-8872-f10d471fc0cf";
const datasetSourceId = "obis-cas-ichthyology-historical";
const accessSourceId = "obis-occurrence-access";
const inputPath = path.join(root, "data/research/philippines/raw/national/obis-cas-calabarzon-boundary-review-queue-v1.jsonl");
const sourceRegistryPath = path.join(root, "data/research/philippines/sources.json");
const boundaryReviewPath = path.join(root, "data/research/philippines/national/reviews/obis-cas-ich-calabarzon-geoboundaries-20261107.json");
const date = new Date().toISOString().slice(0, 10);
const compactDate = date.replaceAll("-", "");
const outputPath = path.join(root, `data/research/philippines/national/reviews/obis-cas-ich-calabarzon-boundary-api-refresh-${compactDate}.json`);
const cacheDirectory = path.join(root, `data/research/philippines/raw/national/obis-cas-calabarzon-boundary-api-refresh-${compactDate}`);
const occurrenceEndpoint = "https://api.obis.org/v3/occurrence";
const datasetEndpoint = `https://api.obis.org/v3/dataset/${datasetId}`;
const batchSize = 25;
const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const hash = (value) => createHash("sha256").update(value).digest("hex");
const isPresent = (value) => value !== null && value !== undefined && String(value).trim() !== "";

async function writeAtomically(filePath, bytes) {
  await mkdir(path.dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.tmp`;
  await writeFile(temporaryPath, bytes);
  await rename(temporaryPath, filePath);
}

async function requestJson(url) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await fetch(url, {
      headers: { accept: "application/json", "user-agent": "Bangwit-research-source-review/0.1" },
      signal: AbortSignal.timeout(30000),
    });
    if (response.ok) {
      const text = await response.text();
      return { status: response.status, text, body: JSON.parse(text) };
    }
    const retryable = response.status === 429 || response.status >= 500;
    if (!retryable || attempt === 4) {
      throw new Error(`OBIS request failed with HTTP ${response.status}`);
    }
    const retryAfter = Number(response.headers.get("retry-after"));
    await delay(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1000 * (attempt + 1));
  }
  throw new Error("OBIS request retries exhausted");
}

async function loadBatch(filePath, requestHash, occurrenceIds) {
  try {
    const cached = JSON.parse(await readFile(filePath, "utf8"));
    if (cached.requestHash === requestHash
      && JSON.stringify(cached.requestOccurrenceIds) === JSON.stringify(occurrenceIds)
      && Array.isArray(cached.results)) return cached;
  } catch {
    // A missing or stale private cache is refreshed from the read-only API.
  }
  return null;
}

function comparable(value) {
  if (!isPresent(value)) return null;
  if (typeof value === "number") return value;
  return String(value).trim().normalize("NFKC");
}

function valuesMatch(left, right, field) {
  if (!isPresent(left) && !isPresent(right)) return true;
  if (!isPresent(left) || !isPresent(right)) return false;
  const a = comparable(left);
  const b = comparable(right);
  if (["aphiaID", "decimalLatitude", "decimalLongitude", "coordinateUncertaintyInMeters"].includes(field)) {
    const numberA = Number(a);
    const numberB = Number(b);
    return Number.isFinite(numberA) && Number.isFinite(numberB) && Math.abs(numberA - numberB) <= 1e-9;
  }
  return a === b;
}

function countBy(rows, select) {
  const counts = {};
  for (const row of rows) {
    const value = select(row);
    const label = isPresent(value) ? String(value) : "(missing)";
    counts[label] = (counts[label] || 0) + 1;
  }
  return Object.fromEntries(Object.entries(counts).sort(([left], [right]) => left.localeCompare(right)));
}

async function main() {
  const [queueText, registryText, boundaryText] = await Promise.all([
    readFile(inputPath, "utf8"),
    readFile(sourceRegistryPath, "utf8"),
    readFile(boundaryReviewPath, "utf8"),
  ]);
  inputBytes = Buffer.from(queueText);
  sourceBytes = Buffer.from(registryText);
  boundaryBytes = Buffer.from(boundaryText);
  const rows = queueText.trimEnd().split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
  const registry = JSON.parse(registryText);
  const sourceIds = new Set(registry.sources.map((source) => source.id));
  if (rows.length !== 72) throw new Error(`Expected the pinned 72-record review queue; found ${rows.length}`);
  if (!sourceIds.has(datasetSourceId) || !sourceIds.has(accessSourceId)) throw new Error("Required OBIS source IDs are missing from the registry");
  if (JSON.parse(boundaryText).results?.insideDifferentProvinceRows !== rows.length) {
    throw new Error("The local review queue no longer matches the pinned 72-record boundary screen");
  }

  await mkdir(cacheDirectory, { recursive: true });
  const recordsById = new Map();
  const batchReceipts = [];
  for (let offset = 0; offset < rows.length; offset += batchSize) {
    const chunk = rows.slice(offset, offset + batchSize);
    const occurrenceIds = chunk.map((row) => row.occurrenceID);
    const requestHash = hash(JSON.stringify({ datasetId, occurrenceIds }));
    const batchNumber = Math.floor(offset / batchSize) + 1;
    const cachePath = path.join(cacheDirectory, `batch-${String(batchNumber).padStart(3, "0")}.json`);
    let cached = await loadBatch(cachePath, requestHash, occurrenceIds);
    const cacheHit = Boolean(cached);
    if (!cached) {
      const url = new URL(occurrenceEndpoint);
      url.searchParams.set("datasetid", datasetId);
      url.searchParams.set("size", String(chunk.length));
      for (const occurrenceId of occurrenceIds) url.searchParams.append("occurrenceid", occurrenceId);
      const response = await requestJson(url);
      if (!Array.isArray(response.body.results)) throw new Error(`OBIS returned no results array for batch ${batchNumber}`);
      cached = {
        schemaVersion: 1,
        requestHash,
        requestOccurrenceIds: occurrenceIds,
        retrievedAtUtc: new Date().toISOString(),
        httpStatus: response.status,
        total: response.body.total,
        responseSha256: hash(response.text),
        results: response.body.results,
      };
      await writeAtomically(cachePath, `${JSON.stringify(cached, null, 2)}\n`);
      await delay(300);
    }
    for (const record of cached.results) {
      if (!record?.occurrenceID || recordsById.has(record.occurrenceID)) {
        throw new Error(`OBIS returned a duplicate or unidentified row in batch ${batchNumber}`);
      }
      recordsById.set(record.occurrenceID, record);
    }
    batchReceipts.push({
      batch: batchNumber,
      requestedCount: occurrenceIds.length,
      returnedCount: cached.results.length,
      apiTotal: cached.total,
      retrievedAtUtc: cached.retrievedAtUtc,
      responseSha256: cached.responseSha256,
      cacheHit,
    });
  }

  const datasetCachePath = path.join(cacheDirectory, "dataset-metadata.json");
  let datasetMetadata;
  try {
    const cached = JSON.parse(await readFile(datasetCachePath, "utf8"));
    if (cached.datasetId === datasetId && cached.result) datasetMetadata = cached;
  } catch {
    // Fetch dataset metadata if no usable private snapshot exists.
  }
  if (!datasetMetadata) {
    const response = await requestJson(datasetEndpoint);
    const item = response.body.results?.find((result) => result.id === datasetId);
    if (!item) throw new Error("OBIS dataset metadata did not return the expected dataset ID");
    datasetMetadata = {
      datasetId,
      retrievedAtUtc: new Date().toISOString(),
      httpStatus: response.status,
      responseSha256: hash(response.text),
      result: item,
    };
    await writeAtomically(datasetCachePath, `${JSON.stringify(datasetMetadata, null, 2)}\n`);
  }

  const fields = [
    "scientificName", "originalScientificName", "aphiaID", "taxonRank", "stateProvince",
    "locality", "higherGeography", "eventDate", "basisOfRecord", "decimalLatitude",
    "decimalLongitude", "coordinateUncertaintyInMeters",
  ];
  const perField = Object.fromEntries(fields.map((field) => [field, { compared: 0, exactMatch: 0, changed: 0 }]));
  let exactOccurrenceIdMatches = 0;
  let missingFromCurrentObis = 0;
  for (const row of rows) {
    const record = recordsById.get(row.occurrenceID);
    if (!record) {
      missingFromCurrentObis += 1;
      continue;
    }
    exactOccurrenceIdMatches += 1;
    for (const field of fields) {
      perField[field].compared += 1;
      if (valuesMatch(record[field], row[field], field)) perField[field].exactMatch += 1;
      else perField[field].changed += 1;
    }
  }
  const changedFieldCount = Object.values(perField).reduce((sum, field) => sum + field.changed, 0);
  const mismatchedReturnedRows = [...recordsById.keys()].filter((id) => !rows.some((row) => row.occurrenceID === id)).length;
  const incomplete = missingFromCurrentObis > 0 || mismatchedReturnedRows > 0 || exactOccurrenceIdMatches !== rows.length;
  const queueCounts = {
    records: rows.length,
    basisOfRecord: countBy(rows, (row) => row.basisOfRecord),
    reportedProvince: countBy(rows, (row) => row.stateProvince),
    coarsePolygonMatch: countBy(rows, (row) => row.pointInsideAdministrativeUnitNames.join("; ")),
    coordinateUncertaintyCanReachReportedProvinceBoundary: rows.filter((row) => row.uncertaintyRadiusCanReachReportedProvinceBoundary).length,
    uncertaintyCannotReachBoundary: rows.filter((row) => !row.uncertaintyRadiusCanReachReportedProvinceBoundary).length,
    rowsWithEventDate: rows.filter((row) => isPresent(row.eventDate)).length,
    distinctSourceLocalityStrings: new Set(rows.map((row) => row.locality)).size,
    distinctHigherGeographyStrings: new Set(rows.map((row) => row.higherGeography)).size,
    distinctTaxonNames: new Set(rows.map((row) => row.scientificName)).size,
    speciesRankRows: rows.filter((row) => row.taxonRank === "species").length,
    missingTaxonRankRows: rows.filter((row) => !isPresent(row.taxonRank)).length,
  };
  const inputPaths = [
    "data/research/philippines/raw/national/obis-cas-calabarzon-boundary-review-queue-v1.jsonl",
    "data/research/philippines/sources.json",
    "data/research/philippines/national/reviews/obis-cas-ich-calabarzon-geoboundaries-20261107.json",
  ];
  const review = {
    schemaVersion: 1,
    reviewId: `obis-cas-ich-calabarzon-boundary-api-refresh-${compactDate}`,
    reviewedOn: date,
    phaseId: "L1",
    regionId: "0400000000",
    regionName: "Region IV-A (CALABARZON)",
    status: incomplete
      ? "api-refresh-incomplete;all-candidates-held;research-only"
      : changedFieldCount > 0
        ? "api-refresh-complete;field-drift-requires-review;all-candidates-held;research-only"
        : "api-refresh-complete;cached-fields-match-current-obis;original-locality-conflicts-unresolved;research-only",
    question: "Do the 72 CALABARZON preserved-specimen boundary-flag rows still match their current OBIS indexed record fields?",
    sourceIds: [accessSourceId, datasetSourceId],
    source: {
      datasetId,
      datasetPage: `https://obis.org/dataset/${datasetId}`,
      occurrenceEndpoint,
      datasetMetadataEndpoint: datasetEndpoint,
      retrieval: "Read-only OBIS API query restricted to exact occurrenceIDs from the local 72-row queue and this dataset.",
      datasetMetadataRecordMatched: true,
      datasetMetadataResponseSha256: datasetMetadata.responseSha256,
    },
    method: {
      query: "GET /v3/occurrence filtered by the CAS dataset ID and repeated exact occurrenceID values; requests are batched in groups of 25.",
      comparison: "Compare the local snapshot with the current OBIS response for the 12 listed fields after exact identifier matching. Numeric fields allow a maximum absolute difference of 1e-9.",
      comparedFields: fields,
      script: "scripts/species/national/refresh-calabarzon-boundary-flag-records.mjs",
      rawResponseHandling: "Full responses are cached only under the Git-ignored research raw directory; tracked report contains aggregate results and hashes only.",
    },
    inputs: inputPaths.map((relativePath) => {
      const absolutePath = path.join(root, relativePath);
      return { path: relativePath, sha256: hash(requireInputBytes(relativePath, absolutePath)) };
    }),
    acquisition: {
      retrievedAtUtc: batchReceipts[0]?.retrievedAtUtc || datasetMetadata.retrievedAtUtc,
      requestedRecords: rows.length,
      returnedRecords: recordsById.size,
      exactOccurrenceIdMatches,
      missingFromCurrentObis,
      unexpectedReturnedRecords: mismatchedReturnedRows,
      matchedFieldCount: Object.values(perField).reduce((sum, field) => sum + field.exactMatch, 0),
      changedFieldCount,
      fieldsComparedPerMatchedRecord: fields.length,
      fieldAgreement: perField,
      batches: batchReceipts.map(({ batch, requestedCount, returnedCount, apiTotal, responseSha256, cacheHit }) => ({ batch, requestedCount, returnedCount, apiTotal, responseSha256, cacheHit })),
      privateRawCache: {
        path: path.relative(root, cacheDirectory).replaceAll("\\", "/"),
        gitIgnored: true,
        containsOccurrenceIdentifiersAndSourceRecordFields: true,
        includedInPublicOutput: false,
      },
    },
    localQueueProfile: queueCounts,
    interpretation: incomplete || changedFieldCount > 0
      ? [
        "Current OBIS indexed values are incomplete or differ from the locally screened snapshot; all affected rows remain held for record-level review.",
        "An OBIS refresh validates only the current indexed metadata, not the original CAS specimen label, source locality, waterbody identity, or correctness of the coordinates.",
        "The point-in-polygon result uses a simplified 2020 provincial geometry and remains a coarse conflict flag, not a locality reassignment.",
      ]
      : [
        "All 72 identifiers resolve in the current OBIS dataset and the 12 compared occurrence fields match the local screen exactly.",
        "This confirms that the local conflict flags are reproducible against the current OBIS index; it does not verify the specimen's original label, source locality, waterbody identity, or coordinate correctness.",
        "The point-in-polygon result uses a simplified 2020 provincial geometry and remains a coarse conflict flag, not a locality reassignment.",
      ],
    decision: {
      rowsAdmitted: 0,
      speciesAssertionsAdded: 0,
      occurrenceRowsAdded: 0,
      localityAssignmentsChanged: 0,
      geometryAdded: false,
      publicProjectionChanged: false,
      publicationApproval: false,
      rationale: "The refresh is a reproducibility check only. The CAS source-level locality and the location of the original preserved specimens remain unverified for all 72 flags.",
    },
    privacy: {
      occurrenceIdentifiersIncluded: false,
      exactLocalityStringsIncluded: false,
      exactCoordinatesIncluded: false,
      catalogNumbersIncluded: false,
      collectorAndDeterminerFieldsIncluded: false,
      privateCacheIncludedInGit: false,
    },
    limitations: [
      "OBIS is an aggregator; a match to its current indexed record is not an independent validation by the California Academy of Sciences collection catalog.",
      "The source dataset and its record-specific reuse terms were not re-reviewed for publication; no record is admitted or redistributed by this report.",
      "The 2020 simplified administrative polygons are unsuitable for legal, municipal-water, or survey-grade locality assignment.",
      "Locality and waterbody meaning still require direct CAS catalog/source-record review; the 72 records remain in the ignored local queue.",
    ],
    nextActions: [
      "Cross-check the 72 exact records against the originating CAS collection catalog/archive, preserving record-level details only in ignored local research storage.",
      "Prioritize the two uncertainty circles that can reach a reported provincial boundary; the other 70 require source-georeference or label evidence because their uncertainty circles cannot reach it.",
      "Keep all 72 records held from public CALABARZON locality projection until taxon, source locality, date, waterbody and record-specific reuse decisions are separately reviewed.",
    ],
  };
  await writeAtomically(outputPath, `${JSON.stringify(review, null, 2)}\n`);
  console.log(JSON.stringify({
    outputPath: path.relative(root, outputPath).replaceAll("\\", "/"),
    queueRecords: rows.length,
    currentObisMatches: exactOccurrenceIdMatches,
    missing: missingFromCurrentObis,
    unexpected: mismatchedReturnedRows,
    changedFields: changedFieldCount,
    cacheBatches: batchReceipts.length,
    queueCounts,
    status: review.status,
  }, null, 2));
}

function requireInputBytes(relativePath) {
  if (relativePath === "data/research/philippines/raw/national/obis-cas-calabarzon-boundary-review-queue-v1.jsonl") return inputBytes;
  if (relativePath === "data/research/philippines/sources.json") return sourceBytes;
  if (relativePath === "data/research/philippines/national/reviews/obis-cas-ich-calabarzon-geoboundaries-20261107.json") return boundaryBytes;
  throw new Error(`Unexpected review input: ${relativePath}`);
}

let inputBytes;
let sourceBytes;
let boundaryBytes;

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
