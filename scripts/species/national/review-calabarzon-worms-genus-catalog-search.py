"""Cross-check the 96 CALABARZON WoRMS genus labels against Catalog search.

Raw genus names and Catalog result pages are kept under Git-ignored research
storage. The tracked review contains aggregate match/status counts only.
"""

from __future__ import annotations

import hashlib
import html
import json
import re
import sys
import time
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parents[3]
RESEARCH = ROOT / "data/research/philippines"
WORMS_REVIEW = RESEARCH / "national/reviews/obis-cas-ich-calabarzon-worms-crosswalk-20261107.json"
RAW_WORMS = RESEARCH / "raw/national/obis-cas-worms-crosswalk-58cb85fe3510"
RAW_DIR = RESEARCH / "raw/national/calabarzon-worms-genus-catalog-20261202"
OUTPUT = RESEARCH / "national/reviews/calabarzon-worms-genus-catalog-review-20261202.json"
CATALOG_URL = "https://researcharchive.calacademy.org/research/ichthyology/catalog/fishcatmain.asp"
GENUS_HELP_URL = "https://researcharchive.calacademy.org/research/ichthyology/catalog/instr_gen.html"
MAX_QUERY_LENGTH = 90  # The official search form's input has maxlength=100.
USER_AGENT = "Bangwit-research-source-review/0.1"


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


class ResultParagraphs(HTMLParser):
    """Capture only Catalog result paragraphs that identify a genus record."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.current_id: str | None = None
        self.current_parts: list[str] = []
        self.results: list[dict[str, str]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() != "p":
            return
        values = dict(attrs)
        classes = (values.get("class") or "").split()
        record_id = values.get("genid")
        if "result" in classes and record_id:
            self.current_id = record_id
            self.current_parts = []

    def handle_data(self, data: str) -> None:
        if self.current_id is not None:
            self.current_parts.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "p" and self.current_id is not None:
            text = re.sub(r"\s+", " ", html.unescape(" ".join(self.current_parts))).strip()
            self.results.append({"catalogRecordId": self.current_id, "text": text})
            self.current_id = None
            self.current_parts = []


def load_worms_genera() -> list[dict[str, object]]:
    records: dict[int, dict[str, object]] = {}
    for path in sorted(RAW_WORMS.glob("batch-*.json")):
        cached = json.loads(path.read_text(encoding="utf-8"))
        for record in cached.get("responses", []):
            if record and record.get("AphiaID") is not None:
                records[int(record["AphiaID"])] = record
    genera = sorted(
        (record for record in records.values() if record.get("rank") == "Genus"),
        key=lambda record: (str(record["scientificname"]).casefold(), int(record["AphiaID"])),
    )
    if len(genera) != 96 or len({str(record["scientificname"]).casefold() for record in genera}) != 96:
        raise RuntimeError(f"Pinned WoRMS genus input changed unexpectedly: {len(genera)} unique genus-rank records")
    return genera


def make_batches(genera: list[dict[str, object]]) -> list[list[dict[str, object]]]:
    batches: list[list[dict[str, object]]] = []
    batch: list[dict[str, object]] = []
    query_length = 0
    for record in genera:
        name = str(record["scientificname"])
        token_length = len(name) + 2  # quotes around an exact phrase
        addition = token_length + (4 if batch else 0)  # " or "
        if batch and query_length + addition > MAX_QUERY_LENGTH:
            batches.append(batch)
            batch = []
            query_length = 0
            addition = token_length
        batch.append(record)
        query_length += addition
    if batch:
        batches.append(batch)
    return batches


def parse_catalog_result(text: str, record_id: str) -> dict[str, str | None]:
    name_match = re.match(r"^([A-Z][A-Za-z-]+)\b", text)
    if not name_match:
        return {"catalogRecordId": record_id, "recordName": None, "statusCategory": "unparsed", "statusText": None}
    current = re.split(r"\bCurrent status:\s*", text, maxsplit=1, flags=re.IGNORECASE)
    if len(current) == 1:
        return {
            "catalogRecordId": record_id,
            "recordName": name_match.group(1),
            "statusCategory": "current-status-not-listed",
            "statusText": None,
        }
    status_text = re.split(r"\s+[A-Z][A-Za-z-]*idae:", current[1], maxsplit=1)[0].strip(" .;\t")
    lowered = status_text.casefold()
    if lowered.startswith("valid as "):
        category = "valid-as"
    elif lowered.startswith("synonym of "):
        category = "synonym-of"
    elif "unavailable" in lowered:
        category = "unavailable"
    else:
        category = "other-current-status"
    return {
        "catalogRecordId": record_id,
        "recordName": name_match.group(1),
        "statusCategory": category,
        "statusText": status_text,
    }


def request_batch(query: str) -> tuple[bytes, int]:
    form = urlencode({"tbl": "Genus", "contains": query, "Submit": "Search"}).encode("ascii")
    request = Request(
        CATALOG_URL,
        data=form,
        headers={
            "Accept": "text/html",
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": USER_AGENT,
        },
        method="POST",
    )
    for attempt in range(5):
        try:
            with urlopen(request, timeout=60) as response:
                return response.read(), response.status
        except HTTPError as error:
            if error.code not in {429, 500, 502, 503, 504} or attempt == 4:
                raise
            retry_after = int(error.headers.get("Retry-After", "0") or "0")
            time.sleep(max(retry_after, attempt + 1))
    raise RuntimeError("Catalog search retries exhausted")


def load_or_fetch_batch(batch_number: int, query: str, names: list[str]) -> tuple[bytes, dict[str, object], bool]:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    stem = f"batch-{batch_number:03d}"
    html_path = RAW_DIR / f"{stem}.html"
    receipt_path = RAW_DIR / f"{stem}-receipt.json"
    query_hash = sha256(query.encode("utf-8"))
    names_hash = sha256("\n".join(names).encode("utf-8"))
    if "--refresh" not in sys.argv and html_path.is_file() and receipt_path.is_file():
        raw = html_path.read_bytes()
        receipt = json.loads(receipt_path.read_text(encoding="utf-8"))
        if (
            receipt.get("querySha256") == query_hash
            and receipt.get("queriedNamesSha256") == names_hash
            and receipt.get("sha256") == sha256(raw)
        ):
            return raw, receipt, True

    raw, status = request_batch(query)
    decoded = raw.decode("iso-8859-1", errors="replace")
    version_match = re.search(r"Online Version,\s*<[^>]*>\s*Updated\s+([^<]+)", decoded, flags=re.IGNORECASE)
    if not version_match:
        version_match = re.search(r"Online Version,\s*Updated\s+([^<]+)", decoded, flags=re.IGNORECASE)
    result_count_match = re.search(r"\[\s*(\d+)\s*\]\s*records", decoded, flags=re.IGNORECASE)
    if status != 200 or not result_count_match:
        raise RuntimeError(f"Catalog batch {batch_number} returned no parseable search summary (HTTP {status})")
    receipt: dict[str, object] = {
        "url": CATALOG_URL,
        "httpStatus": status,
        "query": query,
        "querySha256": query_hash,
        "queriedNames": names,
        "queriedNamesSha256": names_hash,
        "reportedResultCount": int(result_count_match.group(1)),
        "catalogOnlineHeader": version_match.group(1).strip() if version_match else None,
        "retrievedAtUtc": datetime.now(timezone.utc).isoformat(),
        "byteLength": len(raw),
        "sha256": sha256(raw),
        "gitIgnored": True,
    }
    html_path.write_bytes(raw)
    receipt_path.write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    return raw, receipt, False


def main() -> None:
    worms_review = json.loads(WORMS_REVIEW.read_text(encoding="utf-8"))
    genera = load_worms_genera()
    batches = make_batches(genera)
    query_digest_input = "\n".join(
        f"{record['scientificname']}\t{record['AphiaID']}" for record in genera
    ).encode("utf-8")
    by_name: dict[str, list[dict[str, str | None]]] = {
        str(record["scientificname"]).casefold(): [] for record in genera
    }
    receipts: list[dict[str, object]] = []
    version_headers: dict[str, int] = {}

    for index, batch in enumerate(batches, start=1):
        names = [str(record["scientificname"]) for record in batch]
        query = " or ".join(f'"{name}"' for name in names)
        if len(query) > MAX_QUERY_LENGTH:
            raise RuntimeError(f"Search form query exceeded its safe length: {len(query)}")
        raw, receipt, was_cached = load_or_fetch_batch(index, query, names)
        decoded = raw.decode("iso-8859-1", errors="replace")
        parser = ResultParagraphs()
        parser.feed(decoded)
        if len(parser.results) != int(receipt["reportedResultCount"]):
            raise RuntimeError(
                f"Catalog batch {index} was incomplete: page reports {receipt['reportedResultCount']} records, "
                f"but {len(parser.results)} genus records were parsed"
            )
        batch_names = {name.casefold() for name in names}
        for raw_result in parser.results:
            parsed = parse_catalog_result(raw_result["text"], raw_result["catalogRecordId"])
            record_name = parsed.get("recordName")
            if record_name and str(record_name).casefold() in batch_names:
                by_name[str(record_name).casefold()].append(parsed)
        header = str(receipt.get("catalogOnlineHeader") or "MISSING")
        version_headers[header] = version_headers.get(header, 0) + 1
        receipts.append({
            "batch": index,
            "queriedNames": len(names),
            "reportedResultCount": receipt["reportedResultCount"],
            "parsedResultCount": len(parser.results),
            "retrievedAtUtc": receipt["retrievedAtUtc"],
            "catalogOnlineHeader": receipt.get("catalogOnlineHeader"),
            "responseSha256": receipt["sha256"],
        })
        print(
            f"Catalog batch {index}/{len(batches)}: {len(names)} queried names; "
            f"{len(parser.results)} records parsed; cached={was_cached}",
            flush=True,
        )
        time.sleep(0.35)

    exact_counts = {name: len(items) for name, items in by_name.items()}
    exact_name_found = sum(count > 0 for count in exact_counts.values())
    single_exact_record = sum(count == 1 for count in exact_counts.values())
    multiple_exact_records = sum(count > 1 for count in exact_counts.values())
    no_exact_record = sum(count == 0 for count in exact_counts.values())
    label_outcome_counts: dict[str, int] = {}
    single_record_status_counts: dict[str, int] = {}
    source_status_counts: dict[str, int] = {}
    combined_counts: dict[str, int] = {}
    for source in genera:
        name = str(source["scientificname"]).casefold()
        source_status = str(source.get("status") or "MISSING")
        source_status_counts[source_status] = source_status_counts.get(source_status, 0) + 1
        items = by_name[name]
        if len(items) == 0:
            category = "no-exact-catalog-record"
        elif len(items) > 1:
            category = "multiple-exact-catalog-records"
        else:
            category = str(items[0]["statusCategory"])
        label_outcome_counts[category] = label_outcome_counts.get(category, 0) + 1
        if len(items) == 1:
            single_record_status_counts[category] = single_record_status_counts.get(category, 0) + 1
        combined = f"WoRMS-{source_status}__Catalog-{category}"
        combined_counts[combined] = combined_counts.get(combined, 0) + 1

    raw_manifest = {
        "schemaVersion": 1,
        "queryInputSha256": sha256(query_digest_input),
        "batchCount": len(receipts),
        "catalogVersionHeaders": version_headers,
        "batches": receipts,
    }
    (RAW_DIR / "manifest.json").write_text(json.dumps(raw_manifest, indent=2) + "\n", encoding="utf-8")
    if len(by_name) != 96 or exact_name_found + no_exact_record != 96:
        raise RuntimeError("The exact-name result accounting does not reconcile to the 96 pinned genus labels")

    review = {
        "schemaVersion": 1,
        "reviewId": "calabarzon-worms-genus-catalog-review-20261202",
        "reviewedOn": "2026-12-02",
        "phaseId": "L1",
        "regionId": "0400000000",
        "regionName": "Region IV-A (CALABARZON)",
        "status": "exact-Catalog-genus-search-complete;aggregate-nomenclature-crosscheck;research-only",
        "question": "How do the 96 genus-rank labels in the pinned CALABARZON WoRMS crosswalk compare with exact-name records in the California Academy of Sciences Catalog of Fishes?",
        "sourceIds": ["worms-aphia-rest-api", "calacademy-catalog-classification"],
        "inputArtifacts": ["national/reviews/obis-cas-ich-calabarzon-worms-crosswalk-20261107.json"],
        "inputs": [
            {
                "path": "data/research/philippines/national/reviews/obis-cas-ich-calabarzon-worms-crosswalk-20261107.json",
                "sha256": sha256(WORMS_REVIEW.read_bytes()),
                "gitIgnored": False,
            },
            {
                "path": "data/research/philippines/raw/national/calabarzon-worms-genus-catalog-20261202/manifest.json",
                "sha256": sha256((RAW_DIR / "manifest.json").read_bytes()),
                "gitIgnored": True,
            },
        ],
        "method": {
            "authority": "Eschmeyer's Catalog of Fishes genus search, California Academy of Sciences",
            "searchUrl": CATALOG_URL,
            "searchInstructions": GENUS_HELP_URL,
            "catalogProjectPage": "https://www.calacademy.org/scientists/projects/catalog-of-fishes/",
            "onlineVersionHeaders": version_headers,
            "batchCount": len(receipts),
            "maximumQueryLength": MAX_QUERY_LENGTH,
            "queryConstruction": "Exact quoted source genus names grouped using the Catalog's documented OR syntax. Result pages were parsed as complete only when the reported record count equaled the number of result paragraphs.",
            "exactEntryPolicy": "Only a result paragraph whose leading Catalog record name exactly equals a queried WoRMS genus label is counted. Returned but non-exact substring matches are excluded.",
            "higherRankIdsInPinnedWoRMSCrosswalk": 158,
            "genusRankLabelsSearched": len(genera),
            "genusNameLabelSha256": sha256(query_digest_input),
            "sourceStatusCounts": dict(sorted(source_status_counts.items())),
            "sourceLabelOutcomeCounts": dict(sorted(label_outcome_counts.items())),
            "singleExactRecordStatusCounts": dict(sorted(single_record_status_counts.items())),
            "jointStatusCounts": dict(sorted(combined_counts.items())),
            "trackedTaxonNameDisclosure": False,
        },
        "findings": {
            "exactCatalogRecordFoundForSourceLabels": exact_name_found,
            "sourceLabelsWithSingleExactCatalogRecord": single_exact_record,
            "sourceLabelsWithoutExactCatalogRecord": no_exact_record,
            "sourceLabelsWithMultipleExactCatalogRecords": multiple_exact_records,
            "catalogStatusCountsForSingleExactRecords": dict(sorted(single_record_status_counts.items())),
            "sourceLabelOutcomeCounts": dict(sorted(label_outcome_counts.items())),
            "interpretation": "Catalog record status is nomenclatural context only. It does not identify the CAS specimen, verify an OBIS publisher determination, or establish a CALABARZON occurrence.",
            "unmatchedHandling": "A source label without an exact Catalog result remains unresolved; no match is not evidence of invalidity or absence.",
            "occurrenceOrSpecimenIdentitiesResolved": 0,
            "speciesPromotions": 0,
            "appRowsAdded": 0,
            "all158HigherRankRecordsRemainSpeciesUnresolved": True,
        },
        "reuseConditions": {
            "catalogTerms": "No separate Catalog content-reuse license or publication permission was verified.",
            "trackedContent": "The report contains aggregate counts and a label-set digest only; no source taxon names or Catalog record text are copied.",
            "rawContent": "All exact search names, result pages and per-query receipts remain in Git-ignored local storage.",
            "publicationApproval": False,
        },
        "limitations": [
            "A global fish nomenclature catalog is not a regional species checklist or occurrence source.",
            "A valid or synonym genus entry does not validate a species identification or the identity of any specimen.",
            "Source genus labels do not establish species-level identity; all 158 higher-rank source records remain species-unresolved.",
            "Catalog source terms were not verified for public redistribution; the tracked report omits names and copied Catalog content.",
        ],
        "nextActions": [
            "Resolve the two unmatched family-group labels and 26 non-accepted WoRMS-status records with exact source and nomenclatural evidence; do not infer specimen identity.",
            "Continue independent locality, waterbody, and reuse checks for the CALABARZON source records; this nomenclature crosswalk establishes none of those facts.",
        ],
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(review, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(
        f"Genus labels: {len(genera)}; exact Catalog record found: {exact_name_found}; "
        f"no exact record: {no_exact_record}; multiple exact records: {multiple_exact_records}.",
        flush=True,
    )
    print(
        f"Single-record Catalog statuses: {json.dumps(dict(sorted(single_record_status_counts.items())))}; "
        f"ambiguous labels: {multiple_exact_records}; species/app rows added: 0.",
        flush=True,
    )
    print(f"Review: {OUTPUT.relative_to(ROOT).as_posix()}", flush=True)


if __name__ == "__main__":
    main()
