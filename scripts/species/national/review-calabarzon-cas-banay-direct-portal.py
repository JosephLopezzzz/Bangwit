"""Check the public CAS Specify portal for direct Banay record notes and images."""

import csv
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import urllib.parse
import urllib.request
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path


ROOT = Path(__file__).resolve().parents[3]
RESEARCH = ROOT / "data" / "research" / "philippines"
ARCHIVE_PATH = RESEARCH / "raw" / "national" / "cas-ipt-ichthyology-150.551-20261201" / "cas-ichthyology-150.551.zip"
QUEUE_PATH = RESEARCH / "raw" / "national" / "obis-cas-calabarzon-boundary-review-queue-v1.jsonl"
GBIF_SEARCH_CACHE = RESEARCH / "raw" / "national" / "calabarzon-cas-banay-gbif-hosted-records-20261202" / "gbif-exact-search-responses.json"
RAW_DIR = RESEARCH / "raw" / "national" / "calabarzon-cas-banay-direct-portal-20261202"
OUTPUT_PATH = RESEARCH / "national" / "reviews" / "calabarzon-cas-banay-direct-portal-review-20261202.json"
PARENT_REVIEW = RESEARCH / "national" / "reviews" / "calabarzon-cas-banay-gbif-hosted-records-review-20261202.json"
PORTAL_BASE = "https://specify-portal.calacademy.org/ich/"
PORTAL_DOCS = "https://www.calacademy.org/scientists/ichthyology-collections"
DWCA_NS = {"dwc": "http://rs.tdwg.org/dwc/text/"}


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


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
    location = core.find("dwc:files/dwc:location", DWCA_NS)
    if id_field is None or location is None or not location.text:
        raise RuntimeError("DwC-A occurrence core is missing its row ID or data file")
    field_names[int(id_field.attrib["index"])] = "_coreId"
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
                    raise RuntimeError("Duplicate occurrence ID in pinned CAS archive")
                rows[core_id] = values
    return rows


def request_json(url: str) -> dict:
    request = urllib.request.Request(
        url,
        headers={"Accept": "application/json", "User-Agent": "BangwitResearch/1.0"},
    )
    with urllib.request.urlopen(request, timeout=45) as response:
        return json.loads(response.read().decode("utf-8"))


def cached_or_fetch(path: Path, url: str) -> tuple[dict, bool]:
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8")), True
    result = request_json(url)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return result, False


def portal_query(catalog_number: str, image_only: bool) -> str:
    params = {
        "indent": "off",
        "version": "2.2",
        "rows": "10",
        "fl": "*",
        "wt": "json",
        "q": f"catalogNumber:{catalog_number} AND code:SU",
    }
    if image_only:
        params["fq"] = "img:*"
    return PORTAL_BASE + "select?" + urllib.parse.urlencode(params)


def main() -> None:
    archive_bytes = ARCHIVE_PATH.read_bytes()
    queue_bytes = QUEUE_PATH.read_bytes()
    queue = [json.loads(line) for line in queue_bytes.decode("utf-8").splitlines() if line.strip()]
    candidates = [row for row in queue if row.get("uncertaintyRadiusCanReachReportedProvinceBoundary")]
    if len(candidates) != 2:
        raise RuntimeError(f"Expected two boundary-sensitive records; found {len(candidates)}")
    if not GBIF_SEARCH_CACHE.exists():
        raise FileNotFoundError("The exact GBIF search snapshot is required to link the held CAS records")
    gbif_search = json.loads(GBIF_SEARCH_CACHE.read_text(encoding="utf-8"))
    if len(gbif_search) != len(candidates):
        raise RuntimeError("GBIF search snapshot does not contain the two expected records")

    with zipfile.ZipFile(ARCHIVE_PATH) as archive:
        publisher_rows = parse_archive_core(archive)
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    record_responses = []
    image_responses = []
    comparisons = []
    cache_used = True

    jobs = []
    for index, indexed in enumerate(gbif_search, start=1):
        catalog_number = str(indexed["body"]["results"][0].get("catalogNumber", "")).strip()
        if not catalog_number:
            raise RuntimeError("GBIF search snapshot has no catalog number for the held record")
        jobs.extend([
            (index, "record", RAW_DIR / f"portal-record-{index}.json", portal_query(catalog_number, False)),
            (index, "image", RAW_DIR / f"portal-image-filter-{index}.json", portal_query(catalog_number, True)),
        ])
    responses = {}
    with ThreadPoolExecutor(max_workers=4) as pool:
        for (index, kind, _path, _url), (response, reused) in zip(
            jobs, pool.map(lambda job: cached_or_fetch(job[2], job[3]), jobs)
        ):
            responses[(index, kind)] = response
            cache_used = cache_used and reused

    for index, (candidate, indexed) in enumerate(zip(candidates, gbif_search), start=1):
        gbif_record = indexed["body"]["results"][0]
        catalog_number = str(gbif_record.get("catalogNumber", "")).strip()
        source = publisher_rows.get(candidate.get("occurrenceID"))
        if not catalog_number or source is None or str(source.get("catalogNumber", "")).strip() != catalog_number:
            raise RuntimeError("CAS catalog-number crosswalk to the pinned publisher archive failed")

        record = responses[(index, "record")]
        image = responses[(index, "image")]
        record_responses.append({"index": index, "body": record})
        image_responses.append({"index": index, "body": image})

        response = record.get("response", {})
        docs = response.get("docs", [])
        if response.get("numFound") != 1 or len(docs) != 1:
            raise RuntimeError("Exact CAS Specify collection-code/catalog query did not return one record")
        doc = docs[0]
        if (
            str(doc.get("catalogNumber", "")).strip() != catalog_number
            or str(doc.get("code", "")).strip().upper() not in {"SU", "CAS-SU"}
        ):
            raise RuntimeError("CAS Specify record did not match the selected collection and catalog item")

        image_response = image.get("response", {})
        if image_response.get("numFound") != 0 or image_response.get("docs", []):
            raise RuntimeError("CAS Specify image-only query returned a result; review media evidence manually")

        field_matches = {
            "locality": str(doc.get("localityName", "")).strip() == str(source.get("locality", "")).strip(),
            "waterBody": str(doc.get("text2", "")).strip() == str(source.get("waterBody", "")).strip(),
            "province": str(doc.get("State", "")).strip() == str(source.get("stateProvince", "")).strip(),
            "uncertainty": (
                bool(doc.get("maxUncertaintyEst"))
                and abs(float(doc["maxUncertaintyEst"]) - float(source.get("coordinateUncertaintyInMeters", "nan"))) < 1e-6
                and str(doc.get("maxUncertaintyEstUnit", "")).strip().lower() in {"m", "meter", "meters"}
            ),
        }
        if not all(field_matches.values()):
            raise RuntimeError("CAS portal locality/geography/uncertainty fields do not match the pinned publisher record")

        comparisons.append({
            "recordIndex": index,
            "uniqueCodeAndCatalogMatch": True,
            "publisherFieldMatches": field_matches,
            "collectionRemarksPopulated": bool(str(doc.get("remarks", "")).strip()),
            "determinationRemarksPopulated": bool(str(doc.get("det_remarks", "")).strip()),
            "datumPopulated": bool(str(doc.get("datum", "")).strip()),
            "imageFieldPopulated": bool(doc.get("img")),
            "imageOnlyQueryResultCount": image_response.get("numFound"),
        })

    record_bundle = (json.dumps(record_responses, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    image_bundle = (json.dumps(image_responses, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    record_bundle_path = RAW_DIR / "portal-record-responses.json"
    image_bundle_path = RAW_DIR / "portal-image-filter-responses.json"
    record_bundle_path.write_bytes(record_bundle)
    image_bundle_path.write_bytes(image_bundle)

    report = {
        "schemaVersion": 1,
        "reviewId": "calabarzon-cas-banay-direct-portal-review-20261202",
        "reviewedOn": "2026-12-02",
        "phaseId": "L1",
        "regionId": "0400000000",
        "regionName": "Region IV-A (CALABARZON)",
        "status": "direct-CAS-public-portal-records-matched;no-public-remarks-or-image-hit;reuse-restricted;locality-unresolved;research-only",
        "question": "Does the public CAS Specify portal add a label image, collection note, or locality support for the two held records?",
        "sourceIds": ["calacademy-cas-ichthyology-gbif-dataset-efh2ib"],
        "inputArtifacts": [
            "national/reviews/calabarzon-cas-banay-georeference-remarks-review-20261202.json",
            PARENT_REVIEW.relative_to(RESEARCH).as_posix(),
        ],
        "inputs": [
            {"path": ARCHIVE_PATH.relative_to(ROOT).as_posix(), "sha256": sha256(archive_bytes), "gitIgnored": True},
            {"path": QUEUE_PATH.relative_to(ROOT).as_posix(), "sha256": sha256(queue_bytes), "gitIgnored": True},
            {"path": GBIF_SEARCH_CACHE.relative_to(ROOT).as_posix(), "sha256": sha256(GBIF_SEARCH_CACHE.read_bytes()), "gitIgnored": True},
            {"path": record_bundle_path.relative_to(ROOT).as_posix(), "sha256": sha256(record_bundle), "gitIgnored": True},
            {"path": image_bundle_path.relative_to(ROOT).as_posix(), "sha256": sha256(image_bundle), "gitIgnored": True},
        ],
        "method": {
            "collectionPortal": PORTAL_BASE,
            "termsPage": PORTAL_DOCS,
            "selection": "Select the two held rows from the pinned CAS archive; identify each in the public Specify portal using the source catalog number and its SU/CAS-SU collection code, then run an image-only portal filter.",
            "requests": {"exactRecordSearches": len(record_responses), "imageOnlySearches": len(image_responses)},
            "fieldsCompared": ["localityName/locality", "water-body field", "province", "coordinate-uncertainty value and unit"],
            "privacyHandling": "Catalog numbers, internal portal IDs, full response records, and all coordinates remain in Git-ignored raw responses. The tracked report contains only aggregate field checks.",
            "imageHandling": "Only the portal image-presence filter was queried. No specimen image was opened, downloaded, copied, or redistributed.",
            "reuseTerms": "CAS states collection data/images are generally for non-profit research, education, and conservation; no commercial use without express written consent; no repackaging, resale, or redistribution. This portal review does not grant Bangwit publication rights.",
        },
        "findings": {
            "exactPortalRecordsMatched": len(comparisons),
            "allSelectedLocalityWaterbodyProvinceAndUncertaintyFieldsMatchPublisherArchive": all(
                all(item["publisherFieldMatches"].values()) for item in comparisons
            ),
            "recordsWithPopulatedCollectionRemarks": sum(item["collectionRemarksPopulated"] for item in comparisons),
            "recordsWithPopulatedDeterminationRemarks": sum(item["determinationRemarksPopulated"] for item in comparisons),
            "recordsWithPopulatedDatum": sum(item["datumPopulated"] for item in comparisons),
            "recordsWithImageField": sum(item["imageFieldPopulated"] for item in comparisons),
            "recordsReturnedByImageOnlyFilter": sum(item["imageOnlyQueryResultCount"] for item in comparisons),
            "perRecordChecks": comparisons,
            "labelImageOrAdditionalPrimaryLocalityEvidenceFound": False,
        },
        "interpretation": [
            "The portal returns one exact SU collection record for each selected catalog item. Its locality, water-body, province, and uncertainty fields match the version-pinned CAS publisher archive; this repeats source data rather than independently resolving the named river.",
            "The returned records have no populated collection-remarks, determination-remarks, or datum fields, and the public image-only filter returns no result for either item. No label image or additional collection note was found in this portal route.",
            "A zero image-filter result is limited to this public portal query. It does not prove that an uncataloged label image or another internal/provider image route does not exist.",
            "The CAS collection page restricts redistribution and commercial reuse. No data or images were copied to the app, and no publication approval is inferred from the public search result or GBIF CC0 metadata.",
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
            "The portal is an online collection database record, not an inspection of a physical specimen label or a separate georeferencing source.",
            "The exact public portal query and response snapshot are retained only in Git-ignored research storage; catalog IDs and coordinates are excluded from this tracked report.",
            "CAS's official terms prohibit repackaging and redistribution without permission; no app-facing use is approved by this review.",
        ],
        "nextActions": [
            "Keep both records research-only and unassigned to Banay River, Laguna, or NCR.",
            "Do not reuse CAS record content or images in Bangwit without resolving the publisher-specific redistribution terms; continue the next independent CALABARZON fish/waterbody source task.",
        ],
    }
    OUTPUT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Direct CAS portal records matched: {len(comparisons)}; image-only results: {report['findings']['recordsReturnedByImageOnlyFilter']}; locality hold unchanged.")
    print(f"Portal snapshots reused from cache: {cache_used}")
    print(f"Review: {OUTPUT_PATH.relative_to(ROOT).as_posix()}")


if __name__ == "__main__":
    main()
