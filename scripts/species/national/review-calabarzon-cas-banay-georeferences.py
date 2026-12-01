"""Review CAS georeference fields for the two CALABARZON boundary-sensitive records."""

import csv
import hashlib
import json
import zipfile
from pathlib import Path
import xml.etree.ElementTree as ET


ROOT = Path(__file__).resolve().parents[3]
RESEARCH = ROOT / "data" / "research" / "philippines"
ARCHIVE_PATH = RESEARCH / "raw" / "national" / "cas-ipt-ichthyology-150.551-20261201" / "cas-ichthyology-150.551.zip"
QUEUE_PATH = RESEARCH / "raw" / "national" / "obis-cas-calabarzon-boundary-review-queue-v1.jsonl"
BOUNDARY_REVIEW_PATH = RESEARCH / "national" / "reviews" / "obis-cas-ich-calabarzon-geoboundaries-20261107.json"
ARCHIVE_REVIEW_PATH = RESEARCH / "national" / "reviews" / "calabarzon-cas-ipt-primary-archive-crosswalk-20261201.json"
SOURCE_REGISTRY_PATH = RESEARCH / "sources.json"
OUTPUT_PATH = RESEARCH / "national" / "reviews" / "calabarzon-cas-banay-georeference-remarks-review-20261202.json"
SOURCE_IDS = [
    "calacademy-cas-ichthyology-gbif-dataset-efh2ib",
    "geoboundaries-phl-adm2-2020-simplified",
]
DWCA_NS = {"dwc": "http://rs.tdwg.org/dwc/text/"}
MATCH_FIELDS = [
    "stateProvince",
    "locality",
    "higherGeography",
    "waterBody",
    "eventDate",
    "basisOfRecord",
    "decimalLatitude",
    "decimalLongitude",
    "coordinateUncertaintyInMeters",
]


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def path_hash(path: Path) -> str:
    return sha256(path.read_bytes())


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
                    raise RuntimeError(f"Duplicate DwC-A core ID: {core_id}")
                rows[core_id] = values
    return rows


def parse_media_ids(archive: zipfile.ZipFile, target_ids: set[str]) -> int:
    meta = ET.fromstring(archive.read("meta.xml"))
    extension = meta.find("dwc:extension", DWCA_NS)
    if extension is None:
        return 0
    location = extension.find("dwc:files/dwc:location", DWCA_NS)
    core_id = extension.find("dwc:coreid", DWCA_NS)
    if location is None or not location.text or core_id is None:
        raise RuntimeError("Malformed media extension")
    index = int(core_id.attrib["index"])
    header_rows = int(extension.attrib.get("ignoreHeaderLines", "0"))
    count = 0
    with archive.open(location.text) as raw:
        text = (line.decode("utf-8") for line in raw)
        for row_number, row in enumerate(csv.reader(text, delimiter="\t")):
            if row_number >= header_rows and index < len(row) and row[index] in target_ids:
                count += 1
    return count


def main() -> None:
    archive_bytes = ARCHIVE_PATH.read_bytes()
    queue_bytes = QUEUE_PATH.read_bytes()
    queue = [json.loads(line) for line in queue_bytes.decode("utf-8").splitlines() if line.strip()]
    candidates = [row for row in queue if row.get("uncertaintyRadiusCanReachReportedProvinceBoundary")]
    if len(candidates) != 2:
        raise RuntimeError(f"Expected two boundary-sensitive queue records; found {len(candidates)}")

    with zipfile.ZipFile(ARCHIVE_PATH) as archive:
        core = parse_archive_core(archive)
        media_count = parse_media_ids(archive, {row["occurrenceID"] for row in candidates})
    matched = []
    for candidate in candidates:
        source = core.get(candidate["occurrenceID"])
        if source is None:
            raise RuntimeError("Boundary-sensitive record is absent from the pinned CAS archive")
        for field in MATCH_FIELDS:
            left = str(source.get(field, "")).strip()
            right = str(candidate.get(field, "")).strip()
            if field in {"decimalLatitude", "decimalLongitude", "coordinateUncertaintyInMeters"}:
                if not left or not right or abs(float(left) - float(right)) > 1e-9:
                    raise RuntimeError(f"Queue/archive mismatch in {field}")
            elif left != right:
                raise RuntimeError(f"Queue/archive mismatch in {field}")
        matched.append(source)

    archive_review = json.loads(ARCHIVE_REVIEW_PATH.read_text(encoding="utf-8"))
    boundary_review = json.loads(BOUNDARY_REVIEW_PATH.read_text(encoding="utf-8"))
    if sha256(archive_bytes) != archive_review.get("source", {}).get("archiveSha256"):
        raise RuntimeError("Pinned source archive hash does not match its archive crosswalk review")
    expected_queue_hash = (
        boundary_review.get("sourceOccurrences", {})
        .get("localBoundaryReviewQueue", {})
        .get("sha256")
    )
    if sha256(queue_bytes) != expected_queue_hash:
        raise RuntimeError("Boundary review queue hash does not match its source review")
    registry = json.loads(SOURCE_REGISTRY_PATH.read_text(encoding="utf-8"))
    registry_entries = registry if isinstance(registry, list) else registry.get("sources", registry.get("entries", []))
    present_ids = {entry.get("id") for entry in registry_entries}
    if not set(SOURCE_IDS).issubset(present_ids):
        raise RuntimeError("A source ID used by this review is missing from sources.json")

    remarks = [row.get("georeferenceRemarks", "").strip() for row in matched]
    if not all(remarks) or len(set(remarks)) != 1:
        raise RuntimeError("Expected identical, non-empty georeference remarks on both records")
    uncertainty = sorted({float(row["coordinateUncertaintyInMeters"]) for row in matched})
    datum_missing = sum(not row.get("geodeticDatum", "").strip() for row in matched)
    shared_field_number = len({row.get("fieldNumber", "").strip() for row in matched}) == 1
    same_coordinates = len({(row.get("decimalLatitude"), row.get("decimalLongitude")) for row in matched}) == 1
    same_locality = len({(row.get("stateProvince"), row.get("locality"), row.get("waterBody")) for row in matched}) == 1

    report = {
        "schemaVersion": 1,
        "reviewId": "calabarzon-cas-banay-georeference-remarks-review-20261202",
        "reviewedOn": "2026-12-02",
        "phaseId": "L1",
        "regionId": "0400000000",
        "regionName": "Region IV-A (CALABARZON)",
        "status": "publisher-georeference-fields-reviewed;Banay-River-locality-unresolved;research-only",
        "question": "Do the publisher georeference protocol and remarks support assigning the two boundary-sensitive CAS records to Banay River or a province?",
        "sourceIds": SOURCE_IDS,
        "inputArtifacts": [
            BOUNDARY_REVIEW_PATH.relative_to(ROOT).as_posix(),
            ARCHIVE_REVIEW_PATH.relative_to(ROOT).as_posix(),
        ],
        "inputs": [
            {"path": ARCHIVE_PATH.relative_to(ROOT).as_posix(), "sha256": sha256(archive_bytes), "gitIgnored": True},
            {"path": QUEUE_PATH.relative_to(ROOT).as_posix(), "sha256": sha256(queue_bytes), "gitIgnored": True},
            {"path": BOUNDARY_REVIEW_PATH.relative_to(ROOT).as_posix(), "sha256": path_hash(BOUNDARY_REVIEW_PATH), "gitIgnored": False},
            {"path": ARCHIVE_REVIEW_PATH.relative_to(ROOT).as_posix(), "sha256": path_hash(ARCHIVE_REVIEW_PATH), "gitIgnored": False},
            {"path": SOURCE_REGISTRY_PATH.relative_to(ROOT).as_posix(), "sha256": path_hash(SOURCE_REGISTRY_PATH), "gitIgnored": False},
        ],
        "method": {
            "publisher": "California Academy of Sciences, CAS Ichthyology DwC-A v150.551",
            "selection": "Select only the two records flagged by the earlier coarse polygon screen because their reported coordinate-uncertainty radii reach the reported province boundary; match by exact occurrenceID in the version-pinned publisher archive.",
            "fieldsReviewed": ["stateProvince", "locality", "waterBody", "eventDate", "fieldNumber equality only", "geodeticDatum", "coordinateUncertaintyInMeters", "georeferenceProtocol", "georeferenceRemarks", "occurrenceRemarks"],
            "taxonomyExcluded": "The publisher and indexed scientificName values are not forced to match; source-versus-index name differences are handled by the separate CAS taxonomy crosswalk.",
            "privacyHandling": "The tracked review excludes occurrence IDs, catalog numbers, field-number values, exact coordinates, person names, and verbatim georeference remarks; it stores a remark hash and a concise paraphrase.",
            "sourceRights": "The pinned archive EML declares CC0-1.0. This records source metadata only and does not approve Bangwit publication.",
        },
        "findings": {
            "recordsReviewed": len(matched),
            "namesInPublisherRecords": sorted({row.get("scientificName", "") for row in matched}),
            "sameCollectionFieldNumber": shared_field_number,
            "samePublishedCoordinate": same_coordinates,
            "sameProvinceLocalityAndWaterBody": same_locality,
            "reportedProvince": matched[0].get("stateProvince"),
            "reportedLocality": matched[0].get("locality"),
            "reportedWaterBody": matched[0].get("waterBody"),
            "eventDate": matched[0].get("eventDate"),
            "georeferenceProtocol": matched[0].get("georeferenceProtocol"),
            "georeferenceRemarksSha256": sha256(remarks[0].encode("utf-8")),
            "georeferenceRemarksSummary": "The publisher's note says the named river could not be located, discusses Banaybanay town and nearby streams, and says the uncertainty covers the town vicinity.",
            "georeferenceRemarksPresentOnBoth": len(remarks),
            "coordinateUncertaintyMeters": uncertainty,
            "geodeticDatumMissingCount": datum_missing,
            "occurrenceRemarksMissingCount": sum(not row.get("occurrenceRemarks", "").strip() for row in matched),
            "mediaExtensionRowsForTheseOccurrences": media_count,
            "coarseBoundaryContext": {
                "reportedProvince": candidates[0].get("stateProvince"),
                "polygonHit": candidates[0].get("pointInsideAdministrativeUnitNames"),
                "reportedProvinceBoundaryDistanceMeters": candidates[0].get("reportedProvinceBoundaryDistanceMeters"),
                "screenVersion": boundary_review.get("boundarySource", {}).get("representedYear"),
                "screenUse": "simplified administrative land polygon; coarse conflict hint only",
            },
        },
        "interpretation": [
            "The CAS publisher calls the records Banay River, but its shared georeference remark explicitly says that the georeferencer could not locate Banay River and that the uncertainty covers the vicinity of Banaybanay town. Treat the waterBody field as an unverified source assertion, not a confirmed river placement.",
            "The two published coordinates are identical, their uncertainty radius is 3,036 m, the geodetic datum is blank on both, and the prior simplified-boundary screen places the point outside reported Laguna only about 6 m from its boundary. This cannot reliably resolve a province, municipality, or waterbody.",
            "No media-extension rows are attached to these two occurrences in this pinned archive. This does not prove that a label image or additional provider record is unavailable elsewhere.",
            "The exact occurrence date and source names are historical preserved-specimen metadata. They do not establish present-day presence, abundance, catchability, safety, or fishing access.",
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
            "This batch contains the publisher's DwC occurrence and multimedia tables, not a scan or transcription of the original specimen label or a field collection note beyond the published georeference remarks.",
            "The 2020 simplified provincial polygon and its distance estimate are only a coarse screening aid; they do not represent municipal-water limits, river geometry, or a survey-grade/legal boundary.",
            "The iDigBio legacy search endpoint returned HTTP 410 during a supplementary lookup; this is an access-path retirement, not evidence that the specimens, labels, or any other provider record are absent.",
            "No additional CAS record page or label photo was downloaded.",
        ],
        "nextActions": [
            "Keep these two records research-only and exclude them from Banay River or province-specific public map projections.",
            "If an open CAS collection record or label image is later located, compare it against the shared field number and the publisher's explicit uncertainty remark before reconsidering the locality.",
            "Continue the CALABARZON backlog with the remaining unresolved taxonomy and waterbody-source tasks; do not treat this pair review as a species-coverage completion milestone.",
        ],
    }
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Records reviewed: {len(matched)}; direct river placement remains unresolved.")
    print(f"Review: {OUTPUT_PATH.relative_to(ROOT).as_posix()}")


if __name__ == "__main__":
    main()
