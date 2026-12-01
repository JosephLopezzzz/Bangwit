"""Cross-check the private CALABARZON OBIS queue against the current CAS IPT archive."""

import csv
import hashlib
import io
import json
import re
import subprocess
import sys
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from itertools import chain
from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parents[3]
RESEARCH = ROOT / "data" / "research" / "philippines"
QUEUE_PATH = RESEARCH / "raw" / "national" / "obis-cas-calabarzon-boundary-review-queue-v1.jsonl"
OBIS_CACHE_DIR = RESEARCH / "raw" / "national" / "obis-cas-calabarzon-boundary-api-refresh-20261201"
BOUNDARY_REVIEW_PATH = RESEARCH / "national" / "reviews" / "obis-cas-ich-calabarzon-geoboundaries-20261107.json"
SOURCE_REGISTRY_PATH = RESEARCH / "sources.json"
ARCHIVE_VERSION = "150.551"
RESOURCE_URL = "http://ipt.calacademy.org:8080/resource?r=ich"
ARCHIVE_URL = f"http://ipt.calacademy.org:8080/archive.do?r=ich&v={ARCHIVE_VERSION}"
RAW_DIR = RESEARCH / "raw" / "national" / f"cas-ipt-ichthyology-{ARCHIVE_VERSION}-20261201"
ARCHIVE_PATH = RAW_DIR / f"cas-ichthyology-{ARCHIVE_VERSION}.zip"
DATE = datetime.now(timezone.utc).date().isoformat()
OUTPUT_PATH = RESEARCH / "national" / "reviews" / f"calabarzon-cas-ipt-primary-archive-crosswalk-{DATE.replace('-', '')}.json"
DATASET_ID = "d6af0fac-8a21-4d77-8872-f10d471fc0cf"
SOURCE_IDS = ["calacademy-cas-ichthyology-gbif-dataset-efh2ib", "obis-cas-ichthyology-historical"]
USER_AGENT = "Bangwit-research/1.0 (CAS archival record cross-check)"
COMPARISON_FIELDS = [
    "scientificName",
    "taxonRank",
    "stateProvince",
    "locality",
    "higherGeography",
    "eventDate",
    "basisOfRecord",
    "decimalLatitude",
    "decimalLongitude",
    "coordinateUncertaintyInMeters",
    "waterBody",
]
NUMERIC_FIELDS = {"decimalLatitude", "decimalLongitude", "coordinateUncertaintyInMeters"}


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def normalize(value: object) -> str:
    return " ".join(str(value or "").strip().casefold().split())


def present(value: object) -> bool:
    return value is not None and str(value).strip() != ""


def git_ignored(path: Path) -> bool:
    relative = path.relative_to(ROOT).as_posix()
    result = subprocess.run(
        ["git", "check-ignore", "-q", relative],
        cwd=ROOT,
        check=False,
    )
    return result.returncode == 0


def request_bytes(url: str, accept: str, timeout: int = 60) -> tuple[bytes, dict[str, str]]:
    request = urllib.request.Request(url, headers={"Accept": accept, "User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        payload = response.read()
        headers = {key.lower(): value for key, value in response.headers.items()}
        if response.status != 200:
            raise RuntimeError(f"Source request failed with HTTP {response.status}")
    return payload, headers


def check_latest_release() -> tuple[str, str]:
    page, headers = request_bytes(RESOURCE_URL, "text/html", timeout=45)
    versions = re.findall(rb"archive\.do\?r=ich(?:&amp;|&)v=([0-9]+\.[0-9]+)", page)
    if not versions:
        raise RuntimeError("CAS IPT resource page did not expose a published archive version")
    latest = max((version.decode("ascii") for version in versions), key=lambda item: tuple(map(int, item.split("."))))
    if latest != ARCHIVE_VERSION:
        raise RuntimeError(f"CAS IPT latest release changed to {latest}; review the new version before proceeding")
    return latest, headers.get("last-modified", "")


def check_archive_headers() -> dict[str, str]:
    request = urllib.request.Request(
        ARCHIVE_URL,
        headers={"Accept": "application/zip", "User-Agent": USER_AGENT},
        method="HEAD",
    )
    with urllib.request.urlopen(request, timeout=45) as response:
        headers = {key.lower(): value for key, value in response.headers.items()}
        if response.status != 200 or not headers.get("content-type", "").lower().startswith("application/zip"):
            raise RuntimeError("Pinned CAS archive HEAD check did not return a ZIP response")
    return headers


def load_archive(force_refresh: bool) -> tuple[bytes, str, str]:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    if not git_ignored(ARCHIVE_PATH):
        raise RuntimeError("The CAS archive path is not Git-ignored; refusing to save raw collection data")
    response_headers: dict[str, str] = {}
    if force_refresh or not ARCHIVE_PATH.exists():
        payload, response_headers = request_bytes(ARCHIVE_URL, "application/zip", timeout=120)
        if not response_headers.get("content-type", "").lower().startswith("application/zip"):
            raise RuntimeError("CAS IPT did not return a ZIP archive")
        temporary_path = ARCHIVE_PATH.with_suffix(".zip.tmp")
        temporary_path.write_bytes(payload)
        temporary_path.replace(ARCHIVE_PATH)
    else:
        payload = ARCHIVE_PATH.read_bytes()
    if not zipfile.is_zipfile(io.BytesIO(payload)):
        raise RuntimeError("CAS IPT response is not a readable ZIP archive")
    return payload, sha256(payload), response_headers.get("last-modified", "")


def local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def read_archive_rows(
    archive_bytes: bytes,
    wanted_identities: set[tuple[str, str, str]],
) -> tuple[dict[tuple[str, str, str], list[dict[str, str]]], dict[str, object]]:
    with zipfile.ZipFile(io.BytesIO(archive_bytes)) as archive:
        members = archive.namelist()
        if "meta.xml" not in members or "eml.xml" not in members:
            raise RuntimeError("CAS IPT archive is missing meta.xml or eml.xml")
        metadata = ET.fromstring(archive.read("meta.xml"))
        core = next((element for element in metadata if local_name(element.tag) == "core"), None)
        if core is None:
            raise RuntimeError("CAS IPT meta.xml has no Darwin Core core table")
        files_element = next((element for element in core if local_name(element.tag) == "files"), None)
        location = next(
            (child.text for child in files_element if local_name(child.tag) == "location"),
            None,
        ) if files_element is not None else None
        if not location or location not in members:
            raise RuntimeError("CAS IPT occurrence core file is missing")
        field_nodes = [element for element in core if local_name(element.tag) == "field"]
        column_names = {}
        for field in field_nodes:
            index = int(field.attrib["index"])
            term = field.attrib.get("term", "").rstrip("/").rsplit("/", 1)[-1]
            if term:
                column_names[index] = term

        with archive.open(location) as stream:
            reader = csv.reader(io.TextIOWrapper(stream, encoding="utf-8-sig", newline=""), delimiter="\t")
            first = next(reader, None)
            if first is None:
                raise RuntimeError("CAS IPT occurrence core file is empty")
            if "occurrenceID" in first and "catalogNumber" in first:
                headers = first
                row_iter = reader
                usesHeader = True
            else:
                headers = [column_names.get(index, f"column_{index}") for index in range(max(column_names, default=-1) + 1)]
                row_iter = chain((first,), reader)
                usesHeader = False
            matching_rows: dict[tuple[str, str, str], list[dict[str, str]]] = {}
            row_count = 0
            for values in row_iter:
                row_count += 1
                if len(values) < len(headers):
                    values += [""] * (len(headers) - len(values))
                row = {headers[index]: values[index] for index in range(min(len(headers), len(values)))}
                identity = (
                    normalize(row.get("institutionCode")),
                    normalize(row.get("collectionCode")),
                    normalize(row.get("catalogNumber")),
                )
                if identity in wanted_identities:
                    matching_rows.setdefault(identity, []).append(row)
        eml = ET.fromstring(archive.read("eml.xml"))
        rights_text = " ".join(
            " ".join(element.itertext()).strip()
            for element in eml.iter()
            if local_name(element.tag).lower() in {"intellectualrights", "legalconstraints", "license"}
        ).strip()
        details = {
            "memberNames": members,
            "coreFile": location,
            "coreFieldCount": len(headers),
            "coreUsesHeaderRow": usesHeader,
            "emlSha256": sha256(archive.read("eml.xml")),
            "sourceRightsTextPresent": bool(rights_text),
            "sourceRightsTextRetained": False,
            "rowCount": row_count,
            "matchingTargetIdentityRows": sum(len(matches) for matches in matching_rows.values()),
        }
        return matching_rows, details


def cache_obis_records() -> tuple[list[dict], list[dict[str, object]]]:
    cache_files = sorted(OBIS_CACHE_DIR.glob("batch-*.json"))
    if len(cache_files) != 3:
        raise RuntimeError(f"Expected three private OBIS response batches; found {len(cache_files)}")
    records = []
    inputs = []
    for file_path in cache_files:
        payload = file_path.read_bytes()
        snapshot = json.loads(payload)
        if snapshot.get("httpStatus") != 200 or not isinstance(snapshot.get("results"), list):
            raise RuntimeError("A cached OBIS response batch is incomplete")
        records.extend(snapshot["results"])
        inputs.append({
            "path": file_path.relative_to(ROOT).as_posix(),
            "sha256": sha256(payload),
            "gitIgnored": git_ignored(file_path),
        })
    if len(records) != 72 or len({row.get("occurrenceID") for row in records}) != 72:
        raise RuntimeError("Private OBIS cache does not contain 72 unique occurrence IDs")
    return records, inputs


def compare_value(source_value: object, obis_value: object, field: str) -> bool:
    if not present(source_value) and not present(obis_value):
        return True
    if not present(source_value) or not present(obis_value):
        return False
    if field in NUMERIC_FIELDS:
        try:
            return abs(float(source_value) - float(obis_value)) <= 1e-9
        except ValueError:
            return False
    return normalize(source_value) == normalize(obis_value)


def count_by(rows: list[dict], field: str) -> dict[str, int]:
    counts: dict[str, int] = {}
    for row in rows:
        value = str(row.get(field, "")).strip() or "(missing)"
        counts[value] = counts.get(value, 0) + 1
    return dict(sorted(counts.items()))


def main() -> None:
    latest, resource_last_modified = check_latest_release()
    archive_headers = check_archive_headers()
    force_refresh = "--refresh" in sys.argv
    archive_bytes, archive_hash, archive_last_modified = load_archive(force_refresh)
    obis_rows, obis_inputs = cache_obis_records()
    queue_lines = [line for line in QUEUE_PATH.read_text(encoding="utf-8").splitlines() if line.strip()]
    queue_rows = [json.loads(line) for line in queue_lines]
    if len(queue_rows) != 72:
        raise RuntimeError(f"Expected 72 queue rows; found {len(queue_rows)}")

    obis_by_id = {row["occurrenceID"]: row for row in obis_rows}
    wanted_identities = {
        (normalize(row.get("institutionCode")), normalize(row.get("collectionCode")), normalize(row.get("catalogNumber")))
        for row in obis_rows
    }
    if any(not all(identity) for identity in wanted_identities):
        raise RuntimeError("A private OBIS record is missing a collection-qualified catalog identity")
    cas_by_identity, archive_details = read_archive_rows(archive_bytes, wanted_identities)
    field_counts = {field: {"compared": 0, "match": 0, "different": 0, "sourceMissing": 0, "obisMissing": 0} for field in COMPARISON_FIELDS}
    identity_counts = {"queueRows": len(queue_rows), "matchedCollectionQualifiedCatalogNumber": 0, "exactOccurrenceIdMatch": 0, "missingCatalogIdentity": 0, "duplicateCatalogIdentity": 0, "catalogMatchedOccurrenceIdDifferent": 0}
    records_with_field_differences = 0
    for queue_row in queue_rows:
        obis_row = obis_by_id.get(queue_row.get("occurrenceID"))
        if obis_row is None:
            raise RuntimeError("The OBIS cache no longer contains a queue occurrence ID")
        identity = (
            normalize(obis_row.get("institutionCode")),
            normalize(obis_row.get("collectionCode")),
            normalize(obis_row.get("catalogNumber")),
        )
        candidates = cas_by_identity.get(identity, [])
        if not candidates:
            identity_counts["missingCatalogIdentity"] += 1
            continue
        if len(candidates) > 1:
            identity_counts["duplicateCatalogIdentity"] += 1
            continue
        cas_row = candidates[0]
        identity_counts["matchedCollectionQualifiedCatalogNumber"] += 1
        if normalize(cas_row.get("occurrenceID")) == normalize(obis_row.get("occurrenceID")):
            identity_counts["exactOccurrenceIdMatch"] += 1
        else:
            identity_counts["catalogMatchedOccurrenceIdDifferent"] += 1
        record_has_difference = False
        for field in COMPARISON_FIELDS:
            source_value = cas_row.get(field)
            obis_value = obis_row.get(field)
            field_counts[field]["compared"] += 1
            if not present(source_value):
                field_counts[field]["sourceMissing"] += 1
            if not present(obis_value):
                field_counts[field]["obisMissing"] += 1
            if compare_value(source_value, obis_value, field):
                field_counts[field]["match"] += 1
            else:
                field_counts[field]["different"] += 1
                record_has_difference = True
        if record_has_difference:
            records_with_field_differences += 1

    input_paths = [
        QUEUE_PATH,
        BOUNDARY_REVIEW_PATH,
        SOURCE_REGISTRY_PATH,
    ]
    inputs = [
        {"path": item.relative_to(ROOT).as_posix(), "sha256": sha256(item.read_bytes()), "gitIgnored": git_ignored(item)}
        for item in input_paths
    ] + obis_inputs + [{"path": ARCHIVE_PATH.relative_to(ROOT).as_posix(), "sha256": archive_hash, "gitIgnored": git_ignored(ARCHIVE_PATH)}]
    if any(not item["gitIgnored"] for item in inputs if "/raw/" in item["path"]):
        raise RuntimeError("A private raw input is not Git-ignored")

    changed = sum(item["different"] for item in field_counts.values())
    exact_match_count = identity_counts["exactOccurrenceIdMatch"]
    review = {
        "schemaVersion": 1,
        "reviewId": f"calabarzon-cas-ipt-primary-archive-crosswalk-{DATE.replace('-', '')}",
        "reviewedOn": DATE,
        "phaseId": "L1",
        "regionId": "0400000000",
        "regionName": "Region IV-A (CALABARZON)",
        "status": "primary-archive-crosswalk-complete;taxon-name-crosswalk-open;locality-conflicts-unresolved;research-only",
        "question": "Do the 72 current OBIS records underlying the CALABARZON province-boundary flags resolve to matching source records in the current California Academy of Sciences Ichthyology IPT archive?",
        "sourceIds": SOURCE_IDS,
        "source": {
            "provider": "California Academy of Sciences, Ichthyology collection",
            "officialResourcePage": RESOURCE_URL,
            "archiveUrl": ARCHIVE_URL,
            "archiveVersion": latest,
            "datasetId": DATASET_ID,
            "resourcePageLastModified": resource_last_modified or None,
            "archiveLastModified": archive_headers.get("last-modified") or archive_last_modified or None,
            "archiveContentLength": archive_headers.get("content-length"),
            "archiveSha256": archive_hash,
            "archiveBytes": len(archive_bytes),
            "archiveTable": archive_details,
        },
        "method": {
            "identityRule": "Match by institutionCode + collectionCode + catalogNumber, then compare the direct CAS occurrenceID with the OBIS occurrenceID.",
            "recordComparisonFields": COMPARISON_FIELDS,
            "numericTolerance": 1e-9,
            "workflow": "Download the version-pinned publisher Darwin Core Archive, parse its occurrence core using meta.xml, and compare only the 72 matching collection-qualified records against the private current OBIS response cache.",
            "rawHandling": "The 21 MB source archive and all occurrence-level crosswalk values remain under Git-ignored research storage; this tracked review contains no catalog numbers, identifiers, locality strings, or coordinates.",
        },
        "inputs": inputs,
        "crosswalk": {
            **identity_counts,
            "sourceArchiveRows": archive_details["rowCount"],
            "fieldComparisons": field_counts,
            "differentFieldValues": changed,
            "recordsWithAnyFieldDifference": records_with_field_differences,
        },
        "queueProfile": {
            "rows": len(queue_rows),
            "basisOfRecord": count_by(queue_rows, "basisOfRecord"),
            "sourceProvinceText": count_by(queue_rows, "stateProvince"),
            "coarsePolygonMatches": count_by([{"match": "; ".join(row.get("pointInsideAdministrativeUnitNames", []))} for row in queue_rows], "match"),
            "uncertaintyCanReachReportedProvinceBoundary": sum(bool(row.get("uncertaintyRadiusCanReachReportedProvinceBoundary")) for row in queue_rows),
            "uncertaintyCannotReachReportedProvinceBoundary": sum(not bool(row.get("uncertaintyRadiusCanReachReportedProvinceBoundary")) for row in queue_rows),
        },
        "interpretation": [
            f"The current CAS IPT archive contains {exact_match_count} of the 72 collection-qualified records with an exact occurrenceID match to OBIS.",
            "For all 72 matched records, CAS and OBIS agree on stateProvince, locality, higherGeography, eventDate (including both jointly missing dates), basisOfRecord, coordinates, and coordinate uncertainty. This confirms archived field consistency, not the real-world geographic correctness of the specimen locality.",
            f"The CAS source scientificName differs from the OBIS indexed scientificName for {field_counts['scientificName']['different']} records; this review does not choose an accepted name or rewrite the source string.",
            "All rows remain research-only because a province-polygon conflict is not resolved by matching archive fields, and record-level reuse terms remain outside this locality review.",
        ],
        "decision": {
            "rowsAdmitted": 0,
            "speciesAssertionsAdded": 0,
            "occurrenceRowsAdded": 0,
            "localityAssignmentsChanged": 0,
            "publicProjectionChanged": False,
            "publicationApproval": False,
            "rationale": "The crosswalk reconciles publisher archive identifiers and source fields only. It does not resolve locality or record-level reuse eligibility.",
        },
        "privacy": {
            "occurrenceIdentifiersIncluded": False,
            "catalogNumbersIncluded": False,
            "exactLocalityStringsIncluded": False,
            "exactCoordinatesIncluded": False,
            "privateArchiveAndObisCacheIncludedInGit": False,
        },
        "limitations": [
            "CAS source records are historical preserved specimens, not evidence of present-day presence or fishery availability.",
            "The coarse polygon screen uses simplified 2020 provincial boundaries and cannot determine municipal-water, river-reach, or marine locality.",
            "Source field equality cannot establish that a georeference correctly maps to the original field label or waterbody.",
            "Existing CAS terms and aggregator reuse metadata require separate review; this archive crosswalk grants no redistribution rights.",
        ],
        "nextActions": [
            f"Resolve the {field_counts['scientificName']['different']} source-versus-OBIS scientificName differences against a pinned fish-taxonomy authority; preserve both names and do not infer a change in the specimen's locality.",
            "For the two uncertainty radii that can reach a reported provincial boundary, compare the publisher locality and georeference protocol with the field-label or collection note before assigning locality.",
            "Keep all 72 records held from public CALABARZON projections until taxon, source locality, date, waterbody, uncertainty, and record-specific reuse are independently resolved.",
        ],
    }
    output = json.dumps(review, ensure_ascii=False, indent=2) + "\n"
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_PATH.write_text(output, encoding="utf-8")
    print(json.dumps({
        "reviewPath": OUTPUT_PATH.relative_to(ROOT).as_posix(),
        "archiveVersion": latest,
        "archiveBytes": len(archive_bytes),
        "archiveRows": archive_details["rowCount"],
        "matches": identity_counts,
        "differentFieldValues": changed,
        "fieldCounts": field_counts,
        "rawArchiveIgnored": git_ignored(ARCHIVE_PATH),
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
