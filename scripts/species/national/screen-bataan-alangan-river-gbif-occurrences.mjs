import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const runDate = "2026-12-01";
const runDateCompact = runDate.replaceAll("-", "");
const checklistKey = "7ddf754f-d193-4cc9-b351-99906754a03b";
const taxonKey = "8VR36";
const taxonFile = "data/research/philippines/raw/national/camiling-river-colxr-occurrence-screen-20261127/taxon-match-actinopterygii.json";
const expectedTaxonSha256 = "01e8f9b1849920667c67c91d22f0d6129c2b89c5368239d3aa6775e8bdc33c29";
const rawDirectory = `data/research/philippines/raw/national/alangan-river-colxr-screen-${runDateCompact}`;
const reportPath = `data/research/philippines/national/reviews/central-luzon-bataan-alangan-river-colxr-screen-${runDateCompact}.json`;

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function writeImmutable(relativePath, bytes) {
  const absolutePath = resolve(root, relativePath);
  try {
    const existing = await readFile(absolutePath);
    if (existing.equals(bytes)) return;
    throw new Error(`Refusing to overwrite changed research snapshot: ${relativePath}`);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  await mkdir(dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, bytes, { flag: "wx" });
}

async function requestJson(url) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: {
          accept: "application/json",
          "user-agent": "Bangwit research-only Alangan River GBIF screen/1.0",
        },
        signal: AbortSignal.timeout(45000),
      });
      const bytes = Buffer.from(await response.arrayBuffer());
      if (!response.ok) throw new Error(`GBIF returned HTTP ${response.status} for ${url}`);
      return { value: JSON.parse(bytes.toString("utf8")), bytes };
    } catch (error) {
      lastError = error;
      if (attempt < 2) await new Promise((resolvePromise) => setTimeout(resolvePromise, 1500 * (attempt + 1)));
    }
  }
  throw lastError;
}

const taxonBytes = await readFile(resolve(root, taxonFile));
assert.equal(sha256(taxonBytes), expectedTaxonSha256, "Pinned CoL XR Actinopterygii match changed; review before rerunning.");
const taxonMatch = JSON.parse(taxonBytes.toString("utf8"));
assert.equal(String(taxonMatch.usage?.key), taxonKey);
assert.equal(taxonMatch.usage?.name, "Actinopterygii");
assert.equal(taxonMatch.usage?.status, "ACCEPTED");
assert.equal(taxonMatch.diagnostics?.matchType, "EXACT");

const queryPlan = [
  {
    id: "fish-waterbody-alangan-exact",
    field: "waterBody",
    term: "Alangan River",
    taxonFiltered: true,
    inspectCandidates: true,
    purpose: "Exact GBIF waterBody field query using the BPSU-named river system.",
  },
  {
    id: "fish-locality-alangan-river",
    field: "locality",
    term: "Alangan River",
    taxonFiltered: true,
    inspectCandidates: true,
    purpose: "Exact locality field query using the full river name.",
  },
  {
    id: "fish-locality-alangan-bataan",
    field: "locality",
    term: "Alangan",
    stateProvince: "Bataan",
    taxonFiltered: true,
    inspectCandidates: true,
    purpose: "Short locality-string variant paired with the province text filter.",
  },
  {
    id: "all-taxa-locality-alangan-bataan",
    field: "locality",
    term: "Alangan",
    stateProvince: "Bataan",
    taxonFiltered: false,
    inspectCandidates: true,
    purpose: "All-taxa locality control; results are not treated as fish evidence without record review.",
  },
  {
    id: "fish-positive-control-manila-bay",
    field: "waterBody",
    term: "Manila Bay",
    taxonFiltered: true,
    inspectCandidates: false,
    purpose: "Positive-control waterbody text query for the same country and taxon filter.",
  },
];

await mkdir(resolve(root, rawDirectory), { recursive: true });
const queryResults = [];
for (const query of queryPlan) {
  const url = new URL("https://api.gbif.org/v1/occurrence/search");
  url.searchParams.set("country", "PH");
  url.searchParams.set("occurrenceStatus", "PRESENT");
  url.searchParams.set("limit", "0");
  url.searchParams.set("offset", "0");
  if (query.stateProvince) url.searchParams.set("stateProvince", query.stateProvince);
  url.searchParams.set(query.field, query.term);
  if (query.taxonFiltered) {
    url.searchParams.set("checklistKey", checklistKey);
    url.searchParams.set("taxonKey", taxonKey);
  }

  const { value, bytes } = await requestJson(url);
  const rawPath = `${rawDirectory}/${query.id}.json`;
  await writeImmutable(rawPath, bytes);
  const row = {
    ...query,
    requestUrl: url.toString(),
    count: Number(value.count ?? 0),
    resultRowsReturned: Array.isArray(value.results) ? value.results.length : 0,
    rawResponse: { path: rawPath, bytes: bytes.length, sha256: sha256(bytes) },
  };

  if (query.inspectCandidates && row.count > 0) {
    const candidateUrl = new URL(url);
    candidateUrl.searchParams.set("limit", String(Math.min(row.count, 100)));
    const candidateResponse = await requestJson(candidateUrl);
    const candidatePath = `${rawDirectory}/${query.id}-candidate-page.json`;
    await writeImmutable(candidatePath, candidateResponse.bytes);
    row.candidatePage = {
      requestUrl: candidateUrl.toString(),
      returned: candidateResponse.value.results?.length ?? 0,
      rawResponse: { path: candidatePath, bytes: candidateResponse.bytes.length, sha256: sha256(candidateResponse.bytes) },
    };
  }

  queryResults.push(row);
  console.log(`${query.id}: ${row.count}${row.candidatePage ? ` (retrieved ${row.candidatePage.returned} candidates)` : ""}`);
  await new Promise((resolvePromise) => setTimeout(resolvePromise, 200));
}

const fishQueries = queryResults.filter(({ taxonFiltered, inspectCandidates }) => taxonFiltered && inspectCandidates);
const localityControl = queryResults.find(({ id }) => id === "all-taxa-locality-alangan-bataan");
const positiveControl = queryResults.find(({ id }) => id === "fish-positive-control-manila-bay");
const result = {
  queriedOn: runDate,
  taxonomicFilter: { checklistKey, taxonKey, name: "Actinopterygii", rank: "GIGACLASS", checklist: "Catalogue of Life Extended Release" },
  fishFilteredAlanganTextQueries: fishQueries.length,
  fishFilteredAlanganTextPositiveQueries: fishQueries.filter(({ count }) => count > 0).length,
  fishFilteredAlanganTextZeroQueries: fishQueries.filter(({ count }) => count === 0).length,
  allTaxaAlanganLocalityCount: localityControl.count,
  manilaBayFishPositiveControlCount: positiveControl.count,
  occurrenceRowsFetchedForCandidateQueries: fishQueries.reduce((sum, query) => sum + (query.candidatePage?.returned ?? 0), 0),
  speciesAssertionsAdded: 0,
  occurrenceRowsAdded: 0,
  publicAppRowsAdded: 0,
  queryResults,
};

const resultPath = `${rawDirectory}/query-summary.json`;
await writeImmutable(resultPath, Buffer.from(`${JSON.stringify(result, null, 2)}\n`));
console.log(`Raw count responses saved under ${rawDirectory}; candidate summary ${resultPath}`);
