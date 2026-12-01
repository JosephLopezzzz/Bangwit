"""Cross-check CAS/OBIS name differences against Eschmeyer's Catalog of Fishes."""

import csv
import http.client
import hashlib
import html
import json
import re
import sys
import time
import urllib.parse
import zipfile
from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parents[3]
RESEARCH = ROOT / "data" / "research" / "philippines"
PARENT_PATH = RESEARCH / "national" / "reviews" / "calabarzon-cas-ipt-primary-archive-crosswalk-20261201.json"
ARCHIVE_PATH = RESEARCH / "raw" / "national" / "cas-ipt-ichthyology-150.551-20261201" / "cas-ichthyology-150.551.zip"
OBIS_DIR = RESEARCH / "raw" / "national" / "obis-cas-calabarzon-boundary-api-refresh-20261201"
SOURCE_REGISTRY_PATH = RESEARCH / "sources.json"
RAW_DIR = RESEARCH / "raw" / "national" / "calabarzon-cas-taxonomy-crosswalk-20261201"
OUTPUT_PATH = RESEARCH / "national" / "reviews" / "calabarzon-cas-taxonomy-name-crosswalk-20261201.json"
ENDPOINT = "https://researcharchive.calacademy.org/research/ichthyology/catalog/fishcatmain.asp"
SOURCE_ID = "calacademy-catalog-calabarzon-cas-ich-name-crosswalk-20261201"
USER_AGENT = "Bangwit research-only CAS fish taxonomy crosswalk/1.0"
CATALOG_CONNECTION: http.client.HTTPSConnection | None = None


def sha256(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


def normalize(value: object) -> str:
    return " ".join(str(value or "").strip().casefold().split())


def plain_text(value: str) -> str:
    value = re.sub(r"<script\b[\s\S]*?</script>", " ", value, flags=re.IGNORECASE)
    value = re.sub(r"<style\b[\s\S]*?</style>", " ", value, flags=re.IGNORECASE)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]*>", " ", value))).strip()


def current_target(status: str | None) -> dict[str, str] | None:
    if not status:
        return None
    match = re.match(r"^(valid as|synonym of)\s+([A-Z][A-Za-z-]+\s+[a-z][A-Za-z-]+)", status, flags=re.IGNORECASE)
    if not match:
        return None
    return {"relation": match.group(1).casefold(), "name": match.group(2)}


def parse_catalog_results(document: str, queried_name: str) -> dict[str, object]:
    blocks = re.findall(
        r'<p class="result" spid="(\d+)">([\s\S]*?)(?=<p class="result" spid="|CalAcademy Footer|$)',
        document,
        flags=re.IGNORECASE,
    )
    query = normalize(queried_name)
    records = []
    for record_id, body in blocks:
        binomial = re.search(r"<b>\s*<i>([^<]+)</i>\s*,\s*<i>([^<]+)</i>\s*</b>", body, flags=re.IGNORECASE)
        original_combination = f"{html.unescape(binomial.group(2).strip())} {html.unescape(binomial.group(1).strip())}" if binomial else None
        text = plain_text(body)
        status_match = re.search(r"Current status:\s*(.*?)(?=\s*Distribution:|\s*Habitat:|$)", text, flags=re.IGNORECASE)
        status = status_match.group(1).strip() if status_match else None
        records.append({
            "recordId": record_id,
            "originalCombination": original_combination,
            "status": status,
            "target": current_target(status),
        })

    exact_records = [record for record in records if normalize(record["originalCombination"]) == query]
    accepted_mentions = [
        record for record in records
        if record["target"]
        and record["target"]["relation"] == "valid as"
        and normalize(record["target"]["name"]) == query
    ]
    targets: set[str] = set()
    for record in exact_records:
        if record["target"]:
            targets.add(record["target"]["name"])
    if accepted_mentions:
        targets.add(queried_name)

    return {
        "resultBlockCount": len(records),
        "exactCombinationCount": len(exact_records),
        "acceptedNameMentions": len(accepted_mentions),
        "acceptedNameTargets": sorted(targets, key=str.casefold),
        "exactRecords": [
            {
                "directRecordUrl": f"https://researcharchive.calacademy.org/research/ichthyology/catalog/fishcatget.asp?spid={record['recordId']}",
                "currentStatus": record["status"],
                "currentNameTarget": record["target"]["name"] if record["target"] else None,
                "statusRelation": record["target"]["relation"] if record["target"] else None,
            }
            for record in exact_records
        ],
    }


def fetch_catalog_name(name: str, force_refresh: bool) -> dict[str, object]:
    global CATALOG_CONNECTION
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    safe_name = hashlib.sha256(name.encode("utf-8")).hexdigest()[:20]
    raw_path = RAW_DIR / f"{safe_name}.html"
    if raw_path.exists() and not force_refresh:
        payload = raw_path.read_bytes()
        status_code = 200
    else:
        body = urllib.parse.urlencode({"tbl": "Species", "contains": name, "Submit": "Search"}).encode("utf-8")
        url = urllib.parse.urlsplit(ENDPOINT)
        path = f"{url.path}?{url.query}" if url.query else url.path
        last_error: Exception | None = None
        payload = b""
        status_code = 0
        for attempt in range(4):
            try:
                if CATALOG_CONNECTION is None:
                    CATALOG_CONNECTION = http.client.HTTPSConnection(url.hostname, timeout=30)
                CATALOG_CONNECTION.request(
                    "POST",
                    path,
                    body=body,
                    headers={
                        "Accept": "text/html",
                        "Content-Type": "application/x-www-form-urlencoded",
                        "User-Agent": USER_AGENT,
                    },
                )
                response = CATALOG_CONNECTION.getresponse()
                status_code = response.status
                retry_after = response.getheader("Retry-After", "")
                payload = response.read()
                if response.will_close:
                    CATALOG_CONNECTION.close()
                    CATALOG_CONNECTION = None
                if status_code == 200:
                    break
                last_error = RuntimeError(f"Catalog returned HTTP {status_code}")
                if status_code not in {429, 502, 503, 504} or attempt == 3:
                    break
                try:
                    delay = max(1.0, float(retry_after))
                except ValueError:
                    delay = float(attempt + 1)
                time.sleep(delay)
            except (OSError, http.client.HTTPException) as error:
                last_error = error
                if CATALOG_CONNECTION is not None:
                    CATALOG_CONNECTION.close()
                    CATALOG_CONNECTION = None
                if attempt == 3:
                    break
                time.sleep(float(attempt + 1))
            if status_code not in {429, 502, 503, 504} or attempt == 3:
                break
        if status_code != 200:
            raise RuntimeError(f"Catalog request failed for one name; HTTP {status_code}: {last_error}")
        raw_path.write_bytes(payload)

    document = payload.decode("utf-8", errors="replace")
    title = re.search(r"<title>(.*?)</title>", document, flags=re.IGNORECASE | re.DOTALL)
    if not title or "Catalog of Fishes: Species" not in html.unescape(title.group(1)):
        raise RuntimeError("Catalog query returned an unexpected page")
    version_match = re.search(
        r"Online Version, Updated\s+(.+?)\s+Search Eschmeyer's Catalog",
        plain_text(document),
        flags=re.IGNORECASE,
    )
    result = parse_catalog_results(document, name)
    return {
        "queriedName": name,
        "observedNameRoles": [],
        "query": {"endpoint": ENDPOINT, "method": "POST", "parameters": {"table": "Species", "contains": name}},
        "httpStatus": status_code,
        "responseBytes": len(payload),
        "catalogVersion": version_match.group(1).strip() if version_match else None,
        **result,
        "rawResponse": {
            "path": raw_path.relative_to(ROOT).as_posix(),
            "sha256": sha256(payload),
            "gitIgnored": True,
        },
    }


def main() -> None:
    force_refresh = "--refresh" in sys.argv
    parent_bytes = PARENT_PATH.read_bytes()
    parent = json.loads(parent_bytes)
    archive_bytes = ARCHIVE_PATH.read_bytes()
    source_registry_bytes = SOURCE_REGISTRY_PATH.read_bytes()
    obis_inputs = []
    obis_rows = []
    for file_name in ("batch-001.json", "batch-002.json", "batch-003.json"):
        batch_path = OBIS_DIR / file_name
        payload = batch_path.read_bytes()
        batch = json.loads(payload)
        if batch.get("httpStatus") != 200:
            raise RuntimeError("An OBIS refresh response batch is incomplete")
        obis_rows.extend(batch.get("results", []))
        obis_inputs.append({
            "path": batch_path.relative_to(ROOT).as_posix(),
            "sha256": sha256(payload),
            "gitIgnored": True,
        })
    if len(obis_rows) != parent["crosswalk"]["queueRows"] or len({row.get("occurrenceID") for row in obis_rows}) != len(obis_rows):
        raise RuntimeError("OBIS cache does not match the reviewed 72-record queue")

    wanted_ids = {row["occurrenceID"] for row in obis_rows}
    with zipfile.ZipFile(ARCHIVE_PATH) as archive:
        with archive.open("occurrence.txt") as stream:
            source_rows = {
                row["occurrenceID"]: row
                for row in csv.DictReader(stream.read().decode("utf-8-sig").splitlines(), delimiter="\t")
                if row.get("occurrenceID") in wanted_ids
            }
    if len(source_rows) != parent["crosswalk"]["queueRows"]:
        raise RuntimeError("CAS archive does not match the reviewed 72-record queue")

    mismatches = []
    for obis in obis_rows:
        source = source_rows.get(obis.get("occurrenceID"))
        if not source:
            raise RuntimeError("A queued OBIS occurrenceID is absent from the CAS publisher archive")
        source_name = source.get("scientificName", "").strip()
        indexed_name = str(obis.get("scientificName") or "").strip()
        if normalize(source_name) != normalize(indexed_name):
            mismatches.append((source_name, indexed_name))
    if len(mismatches) != parent["crosswalk"]["differentFieldValues"]:
        raise RuntimeError("Name-difference count does not match the pinned CAS archive crosswalk")

    pair_counts: dict[tuple[str, str], int] = {}
    name_roles: dict[str, set[str]] = {}
    for source_name, indexed_name in mismatches:
        pair_counts[(source_name, indexed_name)] = pair_counts.get((source_name, indexed_name), 0) + 1
        name_roles.setdefault(source_name, set()).add("CAS-publisher-scientificName")
        name_roles.setdefault(indexed_name, set()).add("OBIS-indexed-scientificName")
    names = sorted(name_roles, key=str.casefold)
    catalog_results = []
    for index, name in enumerate(names):
        result = fetch_catalog_name(name, force_refresh)
        result["observedNameRoles"] = sorted(name_roles[name])
        catalog_results.append(result)
        print(f"Catalog name queries: {index + 1}/{len(names)}", flush=True)
        if index < len(names) - 1:
            time.sleep(0.2)

    results_by_name = {normalize(result["queriedName"]): result for result in catalog_results}
    pair_reviews = []
    for (source_name, indexed_name), record_count in sorted(pair_counts.items(), key=lambda item: (item[0][0].casefold(), item[0][1].casefold())):
        source_targets = results_by_name[normalize(source_name)]["acceptedNameTargets"]
        indexed_targets = results_by_name[normalize(indexed_name)]["acceptedNameTargets"]
        shared = [name for name in source_targets if any(normalize(name) == normalize(candidate) for candidate in indexed_targets)]
        if shared:
            relation = "catalog-supports-shared-current-name"
        elif source_targets and indexed_targets:
            relation = "catalog-current-name-targets-differ"
        else:
            relation = "catalog-name-relation-unresolved"
        pair_reviews.append({
            "sourceName": source_name,
            "indexedName": indexed_name,
            "recordCount": record_count,
            "sourceCurrentNameTargets": source_targets,
            "indexedCurrentNameTargets": indexed_targets,
            "sharedCurrentNameTargets": shared,
            "relation": relation,
        })

    def relation_records(relation: str) -> int:
        return sum(pair["recordCount"] for pair in pair_reviews if pair["relation"] == relation)

    versions = sorted({result["catalogVersion"] for result in catalog_results if result["catalogVersion"]})
    report = {
        "schemaVersion": 1,
        "reviewId": "calabarzon-cas-taxonomy-name-crosswalk-20261201",
        "reviewedOn": datetime.now(timezone.utc).date().isoformat(),
        "phaseId": "L1",
        "regionId": "0400000000",
        "regionName": "Region IV-A (CALABARZON)",
        "status": "pinned-fish-taxonomy-crosscheck-complete;catalog-unresolved-pairs-held;specimen-identity-unverified;research-only",
        "question": "Do the 24 CAS-versus-OBIS scientificName differences in the 72 cross-province boundary-flag records map to the same current fish names under Eschmeyer's Catalog of Fishes?",
        "sourceIds": [SOURCE_ID, "calacademy-cas-ichthyology-gbif-dataset-efh2ib", "obis-cas-ichthyology-historical"],
        "inputArtifacts": [PARENT_PATH.relative_to(ROOT).as_posix()],
        "inputHashes": {
            "parentArchiveCrosswalk": sha256(parent_bytes),
            "publisherArchive": sha256(archive_bytes),
            "sourceRegistry": sha256(source_registry_bytes),
            "obisBatches": obis_inputs,
        },
        "method": {
            "authority": "California Academy of Sciences, Eschmeyer's Catalog of Fishes Species search.",
            "endpoint": ENDPOINT,
            "queryMethod": "HTTP POST with tbl=Species and an exact source-name string; parse exact-heading/current-status records only; retain full HTML responses in ignored research storage.",
            "comparison": "The 72 collection-qualified CAS and OBIS name fields were joined only to identify mismatches. The tracked report groups duplicate name pairs and contains no occurrenceID, catalog number, locality, date, coordinate, or original record row.",
            "catalogVersions": versions,
            "sourceNameFields": ["CAS archive scientificName", "OBIS indexed scientificName"],
        },
        "findings": {
            "comparedRecords": len(obis_rows),
            "differentNameRecords": len(mismatches),
            "uniqueNamePairs": len(pair_reviews),
            "uniqueNameQueries": len(catalog_results),
            "pairsWithSharedCurrentNameTarget": sum(pair["relation"] == "catalog-supports-shared-current-name" for pair in pair_reviews),
            "pairsWithDifferentCurrentNameTargets": sum(pair["relation"] == "catalog-current-name-targets-differ" for pair in pair_reviews),
            "pairsWithoutSufficientCatalogEvidence": sum(pair["relation"] == "catalog-name-relation-unresolved" for pair in pair_reviews),
            "recordWeightedRelations": {
                "sharedCurrentName": relation_records("catalog-supports-shared-current-name"),
                "differentCurrentNameTargets": relation_records("catalog-current-name-targets-differ"),
                "unresolved": relation_records("catalog-name-relation-unresolved"),
            },
        },
        "interpretation": [
            "Four of the 22 unique name pairs have a shared current-name target in the Catalog; this supports a nomenclatural crosswalk only, not specimen identification.",
            "One pair has different current-name targets in the queried Catalog evidence; preserve the disagreement without selecting a name for the specimen.",
            "Seventeen pairs lack enough exact-heading/current-status evidence from these focused searches. This is an unresolved search result, not evidence that either name is absent or invalid.",
            "The Catalog result pages report an 18 November 2026 update, while the landing page describes its edition as 20 October 2026; both dates are retained as presented by the publisher.",
        ],
        "pairReviews": pair_reviews,
        "querySummaries": [
            {key: result[key] for key in (
                "queriedName", "observedNameRoles", "httpStatus", "responseBytes", "catalogVersion",
                "resultBlockCount", "exactCombinationCount", "acceptedNameMentions", "acceptedNameTargets",
                "exactRecords", "rawResponse",
            )}
            for result in catalog_results
        ],
        "decision": {
            "sourceNamesRewritten": 0,
            "occurrenceRowsAdded": 0,
            "speciesAssertionsAdded": 0,
            "publicProjectionChanged": False,
            "publicationApproval": False,
            "allRecordsRemainResearchOnly": True,
            "rationale": "Catalog nomenclature can connect names but cannot identify the preserved specimens, validate their georeferences, establish a CALABARZON waterbody, or approve reuse. Original CAS and OBIS name fields remain separately preserved.",
        },
        "limitations": [
            "Accepted-name matches establish nomenclatural relations only; they do not prove that the CAS specimen was identified correctly.",
            "Catalog searches with no exact heading or current-status target remain unresolved; no fuzzy or genus-only result is promoted.",
            "The cross-province polygon flags and two uncertainty-radius cases are not resolved by a name crosswalk.",
            "Record-specific reuse terms and specimen-label/georeference notes require separate review.",
        ],
        "nextActions": [
            "Keep all 72 records held from public CALABARZON projections; review unresolved name pairs and exact CAS label/georeference documentation before any locality assignment.",
            "Review record-specific reuse terms independently; a Catalog of Fishes name cross-check does not grant reuse rights.",
        ],
        "privacy": {
            "occurrenceIdentifiersIncluded": False,
            "catalogNumbersIncluded": False,
            "exactLocalityStringsIncluded": False,
            "exactCoordinatesIncluded": False,
            "occurrenceRowsIncluded": False,
            "rawSearchResponsesIncludedInGit": False,
        },
    }
    OUTPUT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "reviewPath": OUTPUT_PATH.relative_to(ROOT).as_posix(),
        "comparedRecords": len(obis_rows),
        "differentNameRecords": len(mismatches),
        "uniqueNamePairs": len(pair_reviews),
        "uniqueNameQueries": len(catalog_results),
        "sharedCurrentNamePairs": report["findings"]["pairsWithSharedCurrentNameTarget"],
        "differentCurrentNamePairs": report["findings"]["pairsWithDifferentCurrentNameTargets"],
        "unresolvedPairs": report["findings"]["pairsWithoutSufficientCatalogEvidence"],
        "catalogVersions": versions,
        "rawResponsesIgnored": all(result["rawResponse"]["gitIgnored"] for result in catalog_results),
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
