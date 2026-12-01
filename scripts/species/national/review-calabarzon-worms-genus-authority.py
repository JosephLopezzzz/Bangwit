"""Disambiguate multiply matched CALABARZON WoRMS genus labels by authority/year.

The exact labels, Aphia IDs and Catalog record IDs remain in Git-ignored research
storage. The tracked review contains aggregate results and digests only.
"""

from __future__ import annotations

import hashlib
import html
import importlib.util
import json
import re
import sys
import time
import unicodedata
from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parents[3]
RESEARCH = ROOT / "data/research/philippines"
WORMS_REVIEW = RESEARCH / "national/reviews/obis-cas-ich-calabarzon-worms-crosswalk-20261107.json"
PRIOR_REVIEW = RESEARCH / "national/reviews/calabarzon-worms-genus-catalog-review-20261202.json"
PRIOR_RAW = RESEARCH / "raw/national/calabarzon-worms-genus-catalog-20261202"
RAW_DIR = RESEARCH / "raw/national/calabarzon-worms-genus-authority-followup-20261202"
OUTPUT = RESEARCH / "national/reviews/calabarzon-worms-genus-authority-review-20261202.json"
GENUS_SCRIPT = Path(__file__).with_name("review-calabarzon-worms-genus-catalog-search.py")
MAX_QUERY_LENGTH = 90


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def load_genus_script():
    spec = importlib.util.spec_from_file_location("calabarzon_genus_catalog", GENUS_SCRIPT)
    if spec is None or spec.loader is None:
        raise RuntimeError("Could not load the existing bounded genus search parser")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def repair_utf8_mojibake(value: str) -> str:
    """Repair UTF-8 text first decoded as ISO-8859-1 in legacy Catalog HTML."""
    result = value
    for _ in range(2):
        try:
            repaired = result.encode("latin-1").decode("utf-8")
        except (UnicodeEncodeError, UnicodeDecodeError):
            break
        if repaired == result:
            break
        result = repaired
    return result


def normalize_author(value: str) -> str:
    folded = unicodedata.normalize("NFKD", repair_utf8_mojibake(value))
    ascii_text = folded.encode("ascii", errors="ignore").decode("ascii").casefold()
    return re.sub(r"[^a-z0-9]+", " ", ascii_text).strip()


def source_author_year(authority: object) -> tuple[str, str]:
    match = re.fullmatch(r"\s*(.+?),\s*(\d{4})\s*", str(authority or ""))
    if not match:
        raise RuntimeError(f"WoRMS authority did not contain a parseable author/year: {authority!r}")
    return normalize_author(match.group(1)), match.group(2)


def catalog_author_year(genus_name: str, text: str) -> tuple[str, str] | None:
    fixed_text = repair_utf8_mojibake(html.unescape(text))
    match = re.match(
        re.escape(genus_name) + r"\s+(.*?)\s+(1[6-9]\d{2}|20\d{2})(?=[:.,])",
        fixed_text,
        flags=re.IGNORECASE,
    )
    if not match:
        return None
    author = re.sub(r"\[[^\]]*\]|\([^)]*\)", " ", match.group(1))
    return normalize_author(author), match.group(2)


def ambiguous_cached_labels(genus_module, genera: list[dict[str, object]]) -> tuple[list[dict[str, object]], set[str], int]:
    """Find the exact multiply matched set, restricting rows to their query batch."""
    batches = genus_module.make_batches(genera)
    counts: dict[str, int] = {str(row["scientificname"]).casefold(): 0 for row in genera}
    ids_by_name: dict[str, set[str]] = {name: set() for name in counts}
    for index, batch in enumerate(batches, start=1):
        names = [str(row["scientificname"]) for row in batch]
        receipt_path = PRIOR_RAW / f"batch-{index:03d}-receipt.json"
        html_path = PRIOR_RAW / f"batch-{index:03d}.html"
        if not receipt_path.is_file() or not html_path.is_file():
            raise FileNotFoundError(f"Prior Catalog batch {index} or receipt is missing")
        receipt = json.loads(receipt_path.read_text(encoding="utf-8"))
        raw = html_path.read_bytes()
        expected_query = " or ".join(f'"{name}"' for name in names)
        if receipt.get("query") != expected_query or receipt.get("sha256") != sha256(raw):
            raise RuntimeError(f"Prior Catalog batch {index} failed its query/content receipt")
        parser = genus_module.ResultParagraphs()
        parser.feed(raw.decode("iso-8859-1", errors="replace"))
        if len(parser.results) != int(receipt["reportedResultCount"]):
            raise RuntimeError(f"Prior Catalog batch {index} was not complete")
        batch_names = {name.casefold() for name in names}
        for result in parser.results:
            parsed = genus_module.parse_catalog_result(result["text"], result["catalogRecordId"])
            record_name = parsed.get("recordName")
            if record_name and str(record_name).casefold() in batch_names:
                key = str(record_name).casefold()
                counts[key] += 1
    by_name = {str(row["scientificname"]).casefold(): row for row in genera}
    multiple = [by_name[name] for name, count in counts.items() if count > 1]
    multiple_names = {str(row["scientificname"]).casefold() for row in multiple}
    catalog_ids: set[str] = set()
    for index, batch in enumerate(batches, start=1):
        names = [str(row["scientificname"]) for row in batch]
        receipt = json.loads((PRIOR_RAW / f"batch-{index:03d}-receipt.json").read_text(encoding="utf-8"))
        parser = genus_module.ResultParagraphs()
        parser.feed((PRIOR_RAW / f"batch-{index:03d}.html").read_bytes().decode("iso-8859-1", errors="replace"))
        batch_names = {name.casefold() for name in names}
        for result in parser.results:
            parsed = genus_module.parse_catalog_result(result["text"], result["catalogRecordId"])
            name = parsed.get("recordName")
            if name and str(name).casefold() in batch_names & multiple_names:
                key = str(name).casefold()
                ids_by_name[key].add(str(result["catalogRecordId"]))
                catalog_ids.add(str(result["catalogRecordId"]))
    total = sum(counts[name] for name in multiple_names)
    if any(len(ids_by_name[name]) != counts[name] for name in multiple_names):
        raise RuntimeError("The prior multiply matched labels contain duplicate Catalog record IDs")
    if len(multiple) != 8 or total != 18:
        raise RuntimeError(f"Expected 8 labels and 18 exact Catalog candidates; got {len(multiple)} and {total}")
    if len(catalog_ids) != total:
        raise RuntimeError("The prior multiply matched labels do not have 18 unique Catalog record IDs")
    return multiple, catalog_ids, total


def make_batches(records: list[dict[str, object]]) -> list[list[dict[str, object]]]:
    batches: list[list[dict[str, object]]] = []
    current: list[dict[str, object]] = []
    length = 0
    for record in records:
        name = str(record["scientificname"])
        token = len(name) + 2
        added = token + (4 if current else 0)
        if current and length + added > MAX_QUERY_LENGTH:
            batches.append(current)
            current = []
            length = 0
            added = token
        current.append(record)
        length += added
    if current:
        batches.append(current)
    return batches


def fetch_batch(genus_module, batch_number: int, names: list[str]) -> tuple[bytes, dict[str, object], bool]:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    query = " or ".join(f'"{name}"' for name in names)
    if len(query) > MAX_QUERY_LENGTH:
        raise RuntimeError(f"Focused Catalog query exceeds its safe length: {len(query)}")
    query_hash = sha256(query.encode("utf-8"))
    names_hash = sha256("\n".join(names).encode("utf-8"))
    stem = f"batch-{batch_number:03d}"
    html_path = RAW_DIR / f"{stem}.html"
    receipt_path = RAW_DIR / f"{stem}-receipt.json"
    if "--refresh" not in sys.argv and html_path.is_file() and receipt_path.is_file():
        raw = html_path.read_bytes()
        receipt = json.loads(receipt_path.read_text(encoding="utf-8"))
        if (
            receipt.get("querySha256") == query_hash
            and receipt.get("queriedNamesSha256") == names_hash
            and receipt.get("sha256") == sha256(raw)
        ):
            return raw, receipt, True
    raw, status = genus_module.request_batch(query)
    decoded = raw.decode("iso-8859-1", errors="replace")
    version = re.search(r"Online Version,\s*<[^>]*>\s*Updated\s+([^<]+)", decoded, flags=re.I)
    if not version:
        version = re.search(r"Online Version,\s*Updated\s+([^<]+)", decoded, flags=re.I)
    count = re.search(r"\[\s*(\d+)\s*\]\s*records", decoded, flags=re.I)
    parser = genus_module.ResultParagraphs()
    parser.feed(decoded)
    if status != 200 or not count or len(parser.results) != int(count.group(1)):
        raise RuntimeError(f"Fresh Catalog query {batch_number} is incomplete (HTTP {status})")
    receipt: dict[str, object] = {
        "url": genus_module.CATALOG_URL,
        "httpStatus": status,
        "query": query,
        "querySha256": query_hash,
        "queriedNames": names,
        "queriedNamesSha256": names_hash,
        "reportedResultCount": int(count.group(1)),
        "parsedResultCount": len(parser.results),
        "catalogOnlineHeader": version.group(1).strip() if version else None,
        "retrievedAtUtc": datetime.now(timezone.utc).isoformat(),
        "sha256": sha256(raw),
        "byteLength": len(raw),
        "gitIgnored": True,
    }
    html_path.write_bytes(raw)
    receipt_path.write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return raw, receipt, False


def main() -> None:
    genus_module = load_genus_script()
    genera = genus_module.load_worms_genera()
    prior_review = json.loads(PRIOR_REVIEW.read_text(encoding="utf-8"))
    worms_review = json.loads(WORMS_REVIEW.read_text(encoding="utf-8"))
    ambiguous, prior_ids, prior_candidate_total = ambiguous_cached_labels(genus_module, genera)
    if prior_review["findings"]["sourceLabelsWithMultipleExactCatalogRecords"] != len(ambiguous):
        raise RuntimeError("The prior aggregate report does not match the cached multiple-record set")
    if len({row.get("status") for row in ambiguous}) != 1 or ambiguous[0].get("status") != "accepted":
        raise RuntimeError("The eight source labels no longer share the expected WoRMS accepted status")

    selection_by_name: dict[str, dict[str, object]] = {}
    fresh_ids: set[str] = set()
    receipts: list[dict[str, object]] = []
    current_status_counts: dict[str, int] = {}
    fresh_batches = make_batches(ambiguous)
    for index, batch in enumerate(fresh_batches, start=1):
        names = [str(row["scientificname"]) for row in batch]
        raw, receipt, cached = fetch_batch(genus_module, index, names)
        parser = genus_module.ResultParagraphs()
        parser.feed(raw.decode("iso-8859-1", errors="replace"))
        if len(parser.results) != int(receipt["reportedResultCount"]):
            raise RuntimeError(f"Fresh focused Catalog page {index} failed completeness check")
        by_name = {str(row["scientificname"]).casefold(): row for row in batch}
        exact: dict[str, list[tuple[dict[str, str], dict[str, str | None]]]] = {key: [] for key in by_name}
        for result in parser.results:
            parsed = genus_module.parse_catalog_result(result["text"], result["catalogRecordId"])
            name = parsed.get("recordName")
            if name and str(name).casefold() in exact:
                key = str(name).casefold()
                exact[key].append((result, parsed))
                fresh_ids.add(str(result["catalogRecordId"]))
        for key, rows in exact.items():
            if not rows:
                raise RuntimeError("Fresh focused Catalog results omitted an exact genus label")
            source = by_name[key]
            expected_author, expected_year = source_author_year(source.get("authority"))
            selections = []
            for result, parsed in rows:
                observed = catalog_author_year(str(source["scientificname"]), result["text"])
                if observed == (expected_author, expected_year):
                    selections.append((result, parsed))
            if len(selections) != 1:
                raise RuntimeError(f"Expected one authority/year match for a source label; got {len(selections)}")
            result, parsed = selections[0]
            category = str(parsed.get("statusCategory") or "unparsed")
            current_status_counts[category] = current_status_counts.get(category, 0) + 1
            selection_by_name[key] = {
                "sourceName": source["scientificname"],
                "sourceAphiaID": source["AphiaID"],
                "sourceAuthority": source["authority"],
                "catalogRecordId": result["catalogRecordId"],
                "catalogAuthorityYear": f"{expected_author}|{expected_year}",
                "catalogStatusCategory": category,
                "catalogStatusText": parsed.get("statusText"),
            }
        receipts.append({
            "batch": index,
            "queriedNames": len(names),
            "reportedResultCount": receipt["reportedResultCount"],
            "parsedResultCount": len(parser.results),
            "catalogOnlineHeader": receipt.get("catalogOnlineHeader"),
            "retrievedAtUtc": receipt.get("retrievedAtUtc"),
            "responseSha256": receipt["sha256"],
            "cached": cached,
        })
        print(f"Fresh focused Catalog batch {index}/{len(fresh_batches)}: {len(names)} labels; complete={True}; cached={cached}", flush=True)
        time.sleep(0.5)

    if len(selection_by_name) != 8 or len(fresh_ids) != 18:
        raise RuntimeError(f"Focused fresh search accounting mismatch: selected={len(selection_by_name)} candidate IDs={len(fresh_ids)}")
    if fresh_ids != prior_ids:
        raise RuntimeError("Fresh and prior complete queries do not return the same 18 unique Catalog record IDs")
    if current_status_counts != {"valid-as": 7, "synonym-of": 1}:
        raise RuntimeError(f"Unexpected selected Catalog status categories: {current_status_counts}")

    source_authority_digest = "\n".join(
        f"{row['AphiaID']}\t{row['scientificname']}\t{row.get('authority')}\t{row.get('status')}"
        for row in ambiguous
    ).encode("utf-8")
    selected_canonical = "\n".join(
        f"{item['catalogRecordId']}\t{item['catalogAuthorityYear']}\t{item['catalogStatusCategory']}"
        for _, item in sorted(selection_by_name.items())
    ).encode("utf-8")
    fresh_manifest = {
        "schemaVersion": 1,
        "queryInputSha256": sha256(source_authority_digest),
        "previousCatalogCandidateCount": prior_candidate_total,
        "freshCatalogCandidateCount": len(fresh_ids),
        "freshCatalogCandidateIdsMatchPrevious": True,
        "batchCount": len(receipts),
        "catalogVersionHeaders": {
            key: sum(1 for batch in receipts if batch["catalogOnlineHeader"] == key)
            for key in sorted({str(batch["catalogOnlineHeader"]) for batch in receipts})
        },
        "batches": receipts,
        "selectedRecords": [item for _, item in sorted(selection_by_name.items())],
        "trackedSelectionSetSha256": sha256(selected_canonical),
    }
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    (RAW_DIR / "manifest.json").write_text(json.dumps(fresh_manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    source_status_counts: dict[str, int] = {}
    for row in ambiguous:
        status = str(row.get("status") or "missing")
        source_status_counts[status] = source_status_counts.get(status, 0) + 1
    version_headers = fresh_manifest["catalogVersionHeaders"]
    report = {
        "schemaVersion": 1,
        "reviewId": "calabarzon-worms-genus-authority-review-20261202",
        "reviewedOn": "2026-12-02",
        "phaseId": "L1",
        "regionId": "0400000000",
        "regionName": "Region IV-A (CALABARZON)",
        "status": "eight-multi-match-genus-labels-authority-year-disambiguated;one-current-status-conflict;research-only",
        "question": "Do the cited WoRMS author/year values select one of the complete exact-name Catalog records for the eight multiply matched genus labels?",
        "sourceIds": ["worms-aphia-rest-api", "calacademy-catalog-classification"],
        "inputArtifacts": [
            "national/reviews/obis-cas-ich-calabarzon-worms-crosswalk-20261107.json",
            "national/reviews/calabarzon-worms-genus-catalog-review-20261202.json",
        ],
        "inputs": [
            {
                "path": "data/research/philippines/national/reviews/obis-cas-ich-calabarzon-worms-crosswalk-20261107.json",
                "sha256": sha256(WORMS_REVIEW.read_bytes()),
                "gitIgnored": False,
            },
            {
                "path": "data/research/philippines/national/reviews/calabarzon-worms-genus-catalog-review-20261202.json",
                "sha256": sha256(PRIOR_REVIEW.read_bytes()),
                "gitIgnored": False,
            },
            {
                "path": "data/research/philippines/raw/national/calabarzon-worms-genus-authority-followup-20261202/manifest.json",
                "sha256": sha256((RAW_DIR / "manifest.json").read_bytes()),
                "gitIgnored": True,
            },
        ],
        "method": {
            "authority": "Eschmeyer's Catalog of Fishes exact genus search, California Academy of Sciences",
            "searchUrl": genus_module.CATALOG_URL,
            "searchInstructions": genus_module.GENUS_HELP_URL,
            "catalogProjectPage": "https://www.calacademy.org/scientists/projects/catalog-of-fishes/",
            "catalogOnlineVersionHeaders": version_headers,
            "focusedBatchCount": len(receipts),
            "sourceLabelCount": len(ambiguous),
            "completeExactCandidateRecords": len(fresh_ids),
            "priorAndFreshCandidateRecordIdsEqual": True,
            "sourceStatusCounts": dict(sorted(source_status_counts.items())),
            "selectionRule": "For each exact genus-name result set, compare normalized author-family names and publication year from the WoRMS authority to the Catalog heading; remove Catalog author initials and editorial parentheticals before exact comparison. Require exactly one match.",
            "sourceAuthorityYearMatchCount": len(selection_by_name),
            "uniqueSelectionCount": len(selection_by_name),
            "selectedCatalogStatusCounts": dict(sorted(current_status_counts.items())),
            "sourceAuthoritySetSha256": sha256(source_authority_digest),
            "selectedCatalogSetSha256": fresh_manifest["trackedSelectionSetSha256"],
            "trackedTaxonNameDisclosure": False,
        },
        "findings": {
            "multiplyMatchedSourceLabels": len(ambiguous),
            "exactCatalogCandidatesBeforeAuthorityYearCheck": prior_candidate_total,
            "uniqueCatalogRecordsAfterAuthorityYearCheck": len(selection_by_name),
            "labelsWithOneAuthorYearMatch": len(selection_by_name),
            "labelsWithNoAuthorYearMatch": 0,
            "labelsWithMultipleAuthorYearMatches": 0,
            "sourceWoRMSStatusCounts": dict(sorted(source_status_counts.items())),
            "selectedCatalogStatusCounts": dict(sorted(current_status_counts.items())),
            "sourceAndSelectedCatalogStatusDisagreements": 1,
            "sourceStatusChanges": 0,
            "acceptedNameAssignments": 0,
            "specimenOrOccurrenceIdentitiesResolved": 0,
            "speciesPromotions": 0,
            "appRowsAdded": 0,
            "interpretation": "The cited authority and year select one exact Catalog genus record for each of the eight labels. Seven selected Catalog records are currently categorized as valid as; one is categorized as a synonym, while its corresponding WoRMS source record remains accepted. Keep that status disagreement explicit. The author/year match is nomenclatural context only and does not identify an underlying specimen, establish a CALABARZON occurrence, or resolve any genus label to species.",
            "unresolvedHandling": "Preserve the original WoRMS name, authority, status, and source record. Retain the selected Catalog record only as an attributed name-level cross-reference; do not rewrite occurrences, infer specimen identity, or promote species/app rows.",
        },
        "reuseConditions": {
            "catalogTerms": "No separate Catalog content-reuse license or publication permission was verified.",
            "trackedContent": "Only aggregate counts and hashes are published; focal genus names, Aphia IDs, Catalog record IDs, and copied Catalog text remain out of tracked output.",
            "rawContent": "Exact source labels, query receipts, complete result pages, and selected record details are stored in Git-ignored local research storage.",
            "publicationApproval": False,
        },
        "limitations": [
            "Author/year matching distinguishes nomenclatural records only; it does not validate the historical organism identification or match a museum specimen.",
            "The selected Catalog source is a nomenclature authority, not a CALABARZON species checklist, locality, or occurrence source.",
            "One Catalog-versus-WoRMS status disagreement remains and may reflect the taxonomic treatment currently followed by each authority.",
            "The source genus labels remain unresolved at species rank, and no source-specific locality, waterbody, date, or reuse permission is established.",
        ],
        "nextActions": [
            "Keep the one status disagreement visible in future nomenclature reviews; do not treat an author/year match as a specimen or occurrence resolution.",
            "Continue the separate source-locality, specimen, and redistribution-rights review for the held CALABARZON records.",
        ],
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(
        f"WoRMS genus labels: {len(ambiguous)}; exact Catalog candidates={prior_candidate_total}; "
        f"unique authority/year matches={len(selection_by_name)}; selected status counts={dict(sorted(current_status_counts.items()))}; "
        "status disagreements=1; species/app rows=0."
    )
    print(f"Review: {OUTPUT.relative_to(ROOT).as_posix()}")


if __name__ == "__main__":
    main()
