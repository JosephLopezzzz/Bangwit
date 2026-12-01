"""Compare the two held CAS Banay records with GBIF interpreted and verbatim routes."""

import hashlib
import json
import time
import urllib.parse
import urllib.request
import csv
import xml.etree.ElementTree as ET
from pathlib import Path
import zipfile


ROOT = Path(__file__).resolve().parents[3]
RESEARCH = ROOT / "data" / "research" / "philippines"
ARCHIVE_PATH = RESEARCH / "raw" / "national" / "cas-ipt-ichthyology-150.551-20261201" / "cas-ichthyology-150.551.zip"
QUEUE_PATH = RESEARCH / "raw" / "national" / "obis-cas-calabarzon-boundary-review-queue-v1.jsonl"
PARENT_REVIEW_PATH = RESEARCH / "national" / "reviews" / "calabarzon-cas-banay-georeference-remarks-review-20261202.json"
RAW_DIR = RESEARCH / "raw" / "national" / "calabarzon-cas-banay-gbif-hosted-records-20261202"
OUTPUT_PATH = RESEARCH / "national" / "reviews" / "calabarzon-cas-banay-gbif-hosted-records-review-20261202.json"
DATASET_KEY = "5d6c10bd-ea31-4363-8b79-58c96d859f5b"
DATASET_SOURCE_ID = "calacademy-cas-ichthyology-gbif-dataset-efh2ib"
GBIF_API = "https://api.gbif.org/v1"
GBIF_API_DOCS = "https://techdocs.gbif.org/en/openapi/v1/occurrence"
DWCA_NS = {"dwc": "http://rs.tdwg.org/dwc/text/"}
WANTED_FIELDS = (
    "stateProvince",
    "locality",
    "waterBody",
    "eventDate",
    "coordinateUncertaintyInMeters",
    "georeferenceProtocol",
    "georeferenceRemarks",
    "geodeticDatum",
)


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def request_json(url: str) -> tuple[dict, bytes]:
    request = urllib.request.Request(
        url,
        headers={"Accept": "application/json", "User-Agent": "BangwitResearch/1.0"},
    )
    with urllib.request.urlopen(request, timeout=45) as response:
        body = response.read()
    return json.loads(body.decode("utf-8")), body


def local_term_name(key: str) -> str:
    return key.rsplit("/", 1)[-1].rsplit(":", 1)[-1]


def find_verbatim_fields(value, result: dict[str, list[str]]) -> None:
    if isinstance(value, dict):
        for key, child in value.items():
            name = local_term_name(str(key))
            if name in WANTED_FIELDS and isinstance(child, (str, int, float)):
                result.setdefault(name, []).append(str(child).strip())
            else:
                find_verbatim_fields(child, result)
    elif isinstance(value, list):
        for child in value:
            if isinstance(child, dict) and "key" in child and "value" in child:
                name = local_term_name(str(child["key"]))
                if name in WANTED_FIELDS and child["value"] is not None:
                    result.setdefault(name, []).append(str(child["value"]).strip())
            else:
                find_verbatim_fields(child, result)


def normalized_verbatim(payload: dict) -> dict[str, str]:
    found: dict[str, list[str]] = {}
    find_verbatim_fields(payload, found)
    result = {}
    for key, values in found.items():
        distinct = list(dict.fromkeys(values))
        if len(distinct) > 1:
            raise RuntimeError(f"GBIF verbatim response contains conflicting {key} values")
        if distinct:
            result[key] = distinct[0]
    return result


def parse_archive_core(archive: zipfile.ZipFile) -> dict[str, dict[str, str]]:
    meta = ET.fromstring(archive.read("meta.xml"))
    core = meta.find("dwc:core", DWCA_NS)
    if core is None:
        raise RuntimeError("DwC-A has no occurrence core")
    field_names = {
        int(field.attrib["index"]): field.attrib["term"].rsplit("/", 1)[-1]
        for field in core.findall("dwc:field", DWCA_NS)
    }
    id_field = core.find("dwc:id", DWCA_NS)
    if id_field is None:
        raise RuntimeError("DwC-A occurrence core has no row identifier")
    field_names[int(id_field.attrib["index"])] = "_coreId"
    location = core.find("dwc:files/dwc:location", DWCA_NS)
    if location is None or not location.text:
        raise RuntimeError("DwC-A occurrence core has no data file")
    header_rows = int(core.attrib.get("ignoreHeaderLines", "0"))
    rows: dict[str, dict[str, str]] = {}
    with archive.open(location.text) as raw:
        text = (line.decode("utf-8") for line in raw)
        for row_number, row in enumerate(csv.reader(text, delimiter="\t")):
            if row_number < header_rows:
                continue
            values = {name: row[index] if index < len(row) else "" for index, name in field_names.items()}
            core_id = values.get("_coreId", "")
            if core_id:
                if core_id in rows:
                    raise RuntimeError("Duplicate DwC-A occurrence core ID")
                rows[core_id] = values
    return rows


def main() -> None:
    archive_bytes = ARCHIVE_PATH.read_bytes()
    queue_bytes = QUEUE_PATH.read_bytes()
    queue = [json.loads(line) for line in queue_bytes.decode("utf-8").splitlines() if line.strip()]
    candidates = [row for row in queue if row.get("uncertaintyRadiusCanReachReportedProvinceBoundary")]
    if len(candidates) != 2:
        raise RuntimeError(f"Expected two boundary-sensitive records; found {len(candidates)}")

    with zipfile.ZipFile(ARCHIVE_PATH) as archive:
        archive_rows = parse_archive_core(archive)
    source_rows = []
    for candidate in candidates:
        row = archive_rows.get(candidate.get("occurrenceID"))
        if row is None:
            raise RuntimeError("A selected record is absent from the pinned publisher archive")
        source_rows.append(row)

    RAW_DIR.mkdir(parents=True, exist_ok=True)
    search_path = RAW_DIR / "gbif-exact-search-responses.json"
    verbatim_path = RAW_DIR / "gbif-verbatim-responses.json"
    cached_search = json.loads(search_path.read_text(encoding="utf-8")) if search_path.exists() else None
    cached_verbatim = json.loads(verbatim_path.read_text(encoding="utf-8")) if verbatim_path.exists() else None
    use_cache = (
        isinstance(cached_search, list)
        and isinstance(cached_verbatim, list)
        and len(cached_search) == len(candidates)
        and len(cached_verbatim) == len(candidates)
    )
    search_responses = []
    verbatim_responses = []
    comparisons = []
    for index, (candidate, source) in enumerate(zip(candidates, source_rows), start=1):
        query = urllib.parse.urlencode({
            "datasetKey": DATASET_KEY,
            "occurrenceId": candidate["occurrenceID"],
            "limit": 5,
        })
        if use_cache:
            search = cached_search[index - 1]["body"]
        else:
            search, _ = request_json(f"{GBIF_API}/occurrence/search?{query}")
        matches = [
            item for item in search.get("results", [])
            if item.get("datasetKey") == DATASET_KEY
            and item.get("occurrenceID") == candidate["occurrenceID"]
        ]
        if search.get("count") != 1 or len(matches) != 1:
            raise RuntimeError("Exact GBIF dataset/occurrence lookup did not return one matching record")
        interpreted = matches[0]
        gbif_id = interpreted.get("key")
        if not isinstance(gbif_id, int):
            raise RuntimeError("Exact GBIF result is missing its numeric record key")

        if use_cache:
            verbatim = cached_verbatim[index - 1]["body"]
        else:
            verbatim, _ = request_json(f"{GBIF_API}/occurrence/{gbif_id}/verbatim")
        verbatim_fields = normalized_verbatim(verbatim)
        checked = [
            "stateProvince",
            "locality",
            "waterBody",
            "eventDate",
            "coordinateUncertaintyInMeters",
            "georeferenceProtocol",
            "georeferenceRemarks",
        ]
        field_matches = {}
        for field in checked:
            source_value = str(source.get(field, "")).strip()
            gbif_value = verbatim_fields.get(field, "")
            if source_value != gbif_value:
                raise RuntimeError(f"Pinned archive and GBIF verbatim value differ for {field}")
            field_matches[field] = True
        if str(source.get("geodeticDatum", "")).strip():
            raise RuntimeError("Pinned archive datum is no longer blank; revisit the prior report")
        if verbatim_fields.get("geodeticDatum", "").strip():
            raise RuntimeError("GBIF verbatim includes a datum; revisit the interpreted-datum finding")

        search_responses.append({"index": index, "body": search})
        verbatim_responses.append({"index": index, "body": verbatim})
        comparisons.append({
            "recordIndex": index,
            "exactDatasetOccurrenceMatch": True,
            "publisherFieldsMatchingGbifVerbatim": field_matches,
            "publisherDatumMissing": True,
            "gbifVerbatimDatumMissing": True,
            "gbifInterpretedDatum": interpreted.get("geodeticDatum"),
            "gbifMediaCount": len(interpreted.get("media", [])) if isinstance(interpreted.get("media"), list) else None,
        })
        if index < len(candidates) and not use_cache:
            time.sleep(0.25)

    if not use_cache:
        search_bytes = (json.dumps(search_responses, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
        verbatim_bytes = (json.dumps(verbatim_responses, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
        search_path.write_bytes(search_bytes)
        verbatim_path.write_bytes(verbatim_bytes)
    else:
        search_bytes = search_path.read_bytes()
        verbatim_bytes = verbatim_path.read_bytes()

    parent = read_json(PARENT_REVIEW_PATH)
    report = {
        "schemaVersion": 1,
        "reviewId": "calabarzon-cas-banay-gbif-hosted-records-review-20261202",
        "reviewedOn": "2026-12-02",
        "phaseId": "L1",
        "regionId": "0400000000",
        "regionName": "Region IV-A (CALABARZON)",
        "status": "exact-gbif-hosted-records-and-verbatim-compared;interpreted-datum-not-present-in-verbatim;no-media-indexed;locality-unresolved;research-only",
        "question": "Does GBIF's hosted CAS route provide extra source or label evidence that resolves the two held Banay locality records?",
        "sourceIds": [DATASET_SOURCE_ID],
        "inputArtifacts": [PARENT_REVIEW_PATH.relative_to(ROOT).as_posix()],
        "inputs": [
            {"path": ARCHIVE_PATH.relative_to(ROOT).as_posix(), "sha256": sha256(archive_bytes), "gitIgnored": True},
            {"path": QUEUE_PATH.relative_to(ROOT).as_posix(), "sha256": sha256(queue_bytes), "gitIgnored": True},
            {"path": PARENT_REVIEW_PATH.relative_to(ROOT).as_posix(), "sha256": sha256(PARENT_REVIEW_PATH.read_bytes()), "gitIgnored": False},
            {"path": search_path.relative_to(ROOT).as_posix(), "sha256": sha256(search_bytes), "gitIgnored": True},
            {"path": verbatim_path.relative_to(ROOT).as_posix(), "sha256": sha256(verbatim_bytes), "gitIgnored": True},
        ],
        "method": {
            "publisherArchive": "California Academy of Sciences, CAS Ichthyology DwC-A v150.551",
            "providerRoute": "GBIF Occurrence API exact dataset/occurrence search followed by the documented occurrence verbatim endpoint",
            "apiDocumentation": GBIF_API_DOCS,
            "selection": "Reuse only the two rows flagged by the prior boundary-uncertainty screen; exact source occurrence identifiers were matched against the pinned publisher archive and then queried in the same GBIF dataset.",
            "requests": {"exactSearches": len(search_responses), "verbatimFetches": len(verbatim_responses)},
            "fieldsCompared": list(comparisons[0]["publisherFieldsMatchingGbifVerbatim"]),
            "privacyHandling": "Occurrence identifiers, GBIF keys, catalogue values, verbatim remarks, and coordinates remain only in ignored raw responses; none are copied into this tracked report.",
            "sourceRights": "The publisher archive declares CC0-1.0. This bounded metadata review is not approval to publish app rows or coordinates.",
        },
        "findings": {
            "exactRecordsMatched": len(comparisons),
            "publisherGeographicAndGeoreferenceFieldsMatchGbifVerbatim": all(
                all(item["publisherFieldsMatchingGbifVerbatim"].values()) for item in comparisons
            ),
            "publisherAndGbifVerbatimDatumAbsent": all(
                item["publisherDatumMissing"] and item["gbifVerbatimDatumMissing"] for item in comparisons
            ),
            "gbifInterpretedDatumValues": sorted({item["gbifInterpretedDatum"] for item in comparisons if item["gbifInterpretedDatum"]}),
            "gbifMediaCounts": sorted({item["gbifMediaCount"] for item in comparisons if item["gbifMediaCount"] is not None}),
            "perRecordFieldComparisons": comparisons,
            "additionalLabelOrCollectionNoteEvidenceFound": False,
            "gbifVerbatimAddsPrimaryLocalitySupport": False,
        },
        "interpretation": [
            "The two exact GBIF records return source-locality, waterbody, date, uncertainty, and georeference fields that match the pinned CAS archive's values. The GBIF verbatim route therefore supplies no new primary locality evidence.",
            "The original CAS archive and GBIF verbatim record both omit geodeticDatum, while the GBIF interpreted search result supplies WGS84. Treat that as a GBIF interpretation, not a datum stated in the publisher's original record.",
            "GBIF reports no attached occurrence media for these records. This does not prove that images are unavailable through a direct CAS collection page or another route.",
            "GBIF indexing is a hosted representation of the publisher records, not an independent examination of specimens, labels, or collection notes.",
        ],
        "decision": {
            "BanayRiverAssignmentChanged": False,
            "ProvinceAssignmentChanged": False,
            "GeometryAdded": False,
            "OccurrenceRowsAdded": 0,
            "SpeciesAssertionsAdded": 0,
            "PublicProjectionChanged": False,
            "PublicationApproval": False,
            "allRecordsRemainResearchOnly": True,
        },
        "limitations": [
            "This API comparison checks GBIF's indexed and verbatim representations only; it does not inspect the physical specimens or original labels.",
            "A zero media count in GBIF is not evidence that a collection image is absent from CAS or another provider.",
            "The georeference note already documented in the parent review explicitly leaves the named river unresolved; no new primary evidence was found here.",
        ],
        "nextActions": [
            "Keep both records research-only and unassigned to a confirmed waterbody or province.",
            "Check the direct CAS collection-record route for a label image or primary collection note; if none is publicly available, retain the unresolved hold and continue other CALABARZON sources.",
        ],
    }
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Exact GBIF records compared: {len(comparisons)}; extra primary locality evidence: none.")
    print(f"GBIF interpreted datum is absent from source/verbatim: {report['findings']['gbifInterpretedDatumValues']}")
    print(f"GBIF media counts: {report['findings']['gbifMediaCounts']}")
    print(f"Review: {OUTPUT_PATH.relative_to(ROOT).as_posix()}")


if __name__ == "__main__":
    main()
