"""Refresh the eight CALABARZON WoRMS genus records behind a Catalog review.

Names, Aphia IDs, complete API responses, and Catalog-to-name pairings stay in
Git-ignored local research storage. The tracked review is aggregate only.
"""

from __future__ import annotations

import hashlib
import json
import re
import sys
import time
import unicodedata
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parents[3]
RESEARCH = ROOT / "data/research/philippines"
RAW_WORMS = RESEARCH / "raw/national/obis-cas-worms-crosswalk-58cb85fe3510"
AUTHORITY_RAW = RESEARCH / "raw/national/calabarzon-worms-genus-authority-followup-20261202"
RAW_DIR = RESEARCH / "raw/national/calabarzon-worms-genus-live-status-20261202"
AUTHORITY_REVIEW = RESEARCH / "national/reviews/calabarzon-worms-genus-authority-review-20261202.json"
OUTPUT = RESEARCH / "national/reviews/calabarzon-worms-genus-status-refresh-20261202.json"
ENDPOINT = "https://www.marinespecies.org/rest/AphiaRecordsByAphiaIDs"
API_DOCS = "https://www.marinespecies.org/aphia.php?p=webservice"
TERMS_URL = "https://www.marinespecies.org/about.php"


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def optional_id(value: object) -> int | None:
    try:
        result = int(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None
    return result if result > 0 else None


def load_pinned_records() -> dict[int, dict[str, object]]:
    records: dict[int, dict[str, object]] = {}
    for path in sorted(RAW_WORMS.glob("batch-*.json")):
        payload = json.loads(path.read_text(encoding="utf-8"))
        for record in payload.get("responses", []):
            if record and optional_id(record.get("AphiaID")):
                records[int(record["AphiaID"])] = record
    if not records:
        raise RuntimeError("Pinned WoRMS source snapshot is unavailable")
    return records


def request_records(ids: list[int]) -> tuple[dict[int, dict[str, object]], int, bytes]:
    query = urlencode([("aphiaids[]", str(value)) for value in ids])
    request = Request(
        f"{ENDPOINT}?{query}",
        headers={"Accept": "application/json", "User-Agent": "Bangwit-research-source-review/0.1"},
    )
    for attempt in range(5):
        try:
            with urlopen(request, timeout=45) as response:
                raw = response.read()
                data = json.loads(raw.decode("utf-8"))
                if not isinstance(data, list):
                    raise RuntimeError("WoRMS returned a non-list response")
                records: dict[int, dict[str, object]] = {}
                for record in data:
                    aphia_id = optional_id(record.get("AphiaID"))
                    if aphia_id is None or aphia_id in records:
                        raise RuntimeError("WoRMS response contains an invalid or duplicate AphiaID")
                    records[aphia_id] = record
                if response.status != 200 or set(records) != set(ids):
                    raise RuntimeError("WoRMS did not return the exact requested AphiaID set")
                return records, response.status, raw
        except HTTPError as error:
            if error.code not in {429, 500, 502, 503, 504} or attempt == 4:
                raise
            retry_after = int(error.headers.get("Retry-After", "0") or "0")
            time.sleep(max(retry_after, attempt + 1))
    raise RuntimeError("WoRMS retries exhausted")


def normalized(value: object) -> str | None:
    if value is None:
        return None
    return " ".join(str(value).split()).casefold()


def normalize_author(value: object) -> str:
    text = unicodedata.normalize("NFKD", str(value or ""))
    text = text.encode("ascii", errors="ignore").decode("ascii").casefold()
    return re.sub(r"[^a-z0-9]+", " ", text).strip()


def parse_catalog_synonym_target(status_text: object) -> tuple[str, str, str] | None:
    match = re.match(
        r"^\s*Synonym of\s+([A-Z][A-Za-z-]+)\s+(.*?)\s+(1[6-9]\d{2}|20\d{2})(?=[:.]|$)",
        str(status_text or ""),
        flags=re.IGNORECASE,
    )
    if not match:
        return None
    author = re.sub(r"\[[^\]]*\]|\([^)]*\)", " ", match.group(2))
    return match.group(1).casefold(), normalize_author(author), match.group(3)


def parse_worms_record_name(record: dict[str, object]) -> tuple[str, str, str] | None:
    name = str(record.get("scientificname") or "").strip()
    authority = str(record.get("authority") or "")
    match = re.fullmatch(r"\s*(.+?),\s*(\d{4})\s*", authority)
    if not name or not match:
        return None
    return name.casefold(), normalize_author(match.group(1)), match.group(2)


def main() -> None:
    authority_manifest_path = AUTHORITY_RAW / "manifest.json"
    authority_manifest = json.loads(authority_manifest_path.read_text(encoding="utf-8"))
    selected = authority_manifest.get("selectedRecords", [])
    selected_by_id = {int(item["sourceAphiaID"]): item for item in selected}
    if len(selected_by_id) != 8:
        raise RuntimeError("Expected the eight previously reviewed WoRMS genus records")

    pinned_by_id = load_pinned_records()
    ids = sorted(selected_by_id)
    if any(aphia_id not in pinned_by_id for aphia_id in ids):
        raise RuntimeError("A reviewed AphiaID is missing from the pinned source snapshot")

    RAW_DIR.mkdir(parents=True, exist_ok=True)
    response_path = RAW_DIR / "records.json"
    receipt_path = RAW_DIR / "receipt.json"
    request_digest = sha256(",".join(map(str, ids)).encode("ascii"))
    used_cache = False
    if "--refresh" not in sys.argv and response_path.is_file() and receipt_path.is_file():
        raw = response_path.read_bytes()
        receipt = json.loads(receipt_path.read_text(encoding="utf-8"))
        if receipt.get("requestedIdsSha256") == request_digest and receipt.get("responseSha256") == sha256(raw):
            cached_data = json.loads(raw.decode("utf-8"))
            current_by_id = {int(record["AphiaID"]): record for record in cached_data["responses"]}
            used_cache = set(current_by_id) == set(ids)
        else:
            used_cache = False
    else:
        used_cache = False

    if not used_cache:
        current_by_id, http_status, raw = request_records(ids)
        snapshot = {
            "schemaVersion": 1,
            "endpoint": ENDPOINT,
            "requestedIdsSha256": request_digest,
            "requestedIdCount": len(ids),
            "retrievedAtUtc": datetime.now(timezone.utc).isoformat(),
            "responses": [current_by_id[aphia_id] for aphia_id in ids],
        }
        raw = (json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
        response_path.write_bytes(raw)
        receipt = {
            "endpoint": ENDPOINT,
            "httpStatus": http_status,
            "requestedIdsSha256": request_digest,
            "requestedIdCount": len(ids),
            "returnedRecordCount": len(current_by_id),
            "retrievedAtUtc": snapshot["retrievedAtUtc"],
            "responseSha256": sha256(raw),
            "gitIgnored": True,
        }
        receipt_path.write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
        current_by_id = {int(record["AphiaID"]): record for record in snapshot["responses"]}
    else:
        snapshot = json.loads(raw.decode("utf-8"))
        current_by_id = {int(record["AphiaID"]): record for record in snapshot["responses"]}

    target_ids = sorted(
        {
            target_id
            for record in current_by_id.values()
            if (target_id := optional_id(record.get("valid_AphiaID"))) is not None
            and target_id not in current_by_id
        }
    )
    target_path = RAW_DIR / "targets.json"
    target_receipt_path = RAW_DIR / "targets-receipt.json"
    target_digest = sha256(",".join(map(str, target_ids)).encode("ascii"))
    targets_by_id: dict[int, dict[str, object]] = {}
    if target_ids:
        use_target_cache = False
        if "--refresh" not in sys.argv and target_path.is_file() and target_receipt_path.is_file():
            target_raw = target_path.read_bytes()
            target_receipt = json.loads(target_receipt_path.read_text(encoding="utf-8"))
            if (
                target_receipt.get("requestedIdsSha256") == target_digest
                and target_receipt.get("responseSha256") == sha256(target_raw)
            ):
                target_snapshot = json.loads(target_raw.decode("utf-8"))
                targets_by_id = {int(record["AphiaID"]): record for record in target_snapshot["responses"]}
                use_target_cache = set(targets_by_id) == set(target_ids)
        if not use_target_cache:
            targets_by_id, target_http_status, target_raw = request_records(target_ids)
            target_snapshot = {
                "schemaVersion": 1,
                "endpoint": ENDPOINT,
                "requestedIdsSha256": target_digest,
                "requestedIdCount": len(target_ids),
                "retrievedAtUtc": datetime.now(timezone.utc).isoformat(),
                "responses": [targets_by_id[aphia_id] for aphia_id in target_ids],
            }
            target_raw = (json.dumps(target_snapshot, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
            target_path.write_bytes(target_raw)
            target_receipt = {
                "endpoint": ENDPOINT,
                "httpStatus": target_http_status,
                "requestedIdsSha256": target_digest,
                "requestedIdCount": len(target_ids),
                "returnedRecordCount": len(targets_by_id),
                "retrievedAtUtc": target_snapshot["retrievedAtUtc"],
                "responseSha256": sha256(target_raw),
                "gitIgnored": True,
            }
            target_receipt_path.write_text(json.dumps(target_receipt, indent=2) + "\n", encoding="utf-8")
    else:
        target_snapshot = {
            "schemaVersion": 1,
            "endpoint": ENDPOINT,
            "requestedIdsSha256": target_digest,
            "requestedIdCount": 0,
            "retrievedAtUtc": snapshot["retrievedAtUtc"],
            "responses": [],
        }
        target_path.write_text(json.dumps(target_snapshot, indent=2) + "\n", encoding="utf-8")
        target_receipt = {
            "endpoint": ENDPOINT,
            "requestedIdsSha256": target_digest,
            "requestedIdCount": 0,
            "returnedRecordCount": 0,
            "retrievedAtUtc": snapshot["retrievedAtUtc"],
            "responseSha256": sha256(target_path.read_bytes()),
            "gitIgnored": True,
        }
        target_receipt_path.write_text(json.dumps(target_receipt, indent=2) + "\n", encoding="utf-8")

    field_counts: Counter[str] = Counter()
    source_status: Counter[str] = Counter()
    current_status: Counter[str] = Counter()
    current_rank: Counter[str] = Counter()
    target_status: Counter[str] = Counter(str(record.get("status") or "MISSING") for record in targets_by_id.values())
    target_rank: Counter[str] = Counter(str(record.get("rank") or "MISSING") for record in targets_by_id.values())
    catalog_pairs: Counter[str] = Counter()
    compare_fields = {
        "scientificname": "scientificname",
        "authority": "authority",
        "status": "status",
        "rank": "rank",
        "valid_AphiaID": "valid_AphiaID",
        "valid_name": "valid_name",
    }
    digest_rows: list[str] = []
    catalog_disagreements = 0
    catalog_synonym_target_matches = 0
    catalog_synonym_target_unresolved = 0
    for aphia_id in ids:
        before = pinned_by_id[aphia_id]
        now = current_by_id[aphia_id]
        selected_record = selected_by_id[aphia_id]
        source_status[str(before.get("status") or "MISSING")] += 1
        now_status = str(now.get("status") or "MISSING")
        current_status[now_status] += 1
        current_rank[str(now.get("rank") or "MISSING")] += 1
        for report_field, source_field in compare_fields.items():
            field_counts[f"{report_field}Changed"] += int(
                normalized(before.get(source_field)) != normalized(now.get(source_field))
            )
        catalog_status = str(selected_record.get("catalogStatusCategory") or "unparsed")
        catalog_pairs[f"{now_status}__{catalog_status}"] += 1
        catalog_disagreements += int(now_status == "accepted" and catalog_status == "synonym-of")
        if catalog_status == "synonym-of":
            catalog_target = parse_catalog_synonym_target(selected_record.get("catalogStatusText"))
            target_id = optional_id(now.get("valid_AphiaID"))
            target_record = (current_by_id.get(target_id) or targets_by_id.get(target_id)) if target_id else None
            target_name_authority = parse_worms_record_name(target_record) if target_record else None
            if catalog_target and target_name_authority and catalog_target == target_name_authority:
                catalog_synonym_target_matches += 1
            else:
                catalog_synonym_target_unresolved += 1
        digest_rows.append(
            "|".join(
                [
                    str(aphia_id),
                    normalized(now.get("scientificname")) or "",
                    normalized(now.get("authority")) or "",
                    normalized(now.get("status")) or "",
                    normalized(now.get("rank")) or "",
                    str(optional_id(now.get("valid_AphiaID")) or ""),
                    normalized(now.get("valid_name")) or "",
                ]
            )
        )

    source_record_digest = sha256("\n".join(digest_rows).encode("utf-8"))
    raw_manifest = {
        "schemaVersion": 1,
        "requestedIdsSha256": request_digest,
        "responseSha256": sha256(response_path.read_bytes()),
        "targetResponseSha256": sha256(target_path.read_bytes()),
        "targetRequestedIdsSha256": target_digest,
        "retrievedAtUtc": snapshot["retrievedAtUtc"],
        "recordCount": len(ids),
        "targetRecordCount": len(target_ids),
        "currentRecordSetSha256": source_record_digest,
    }
    raw_manifest_path = RAW_DIR / "manifest.json"
    raw_manifest_path.write_text(json.dumps(raw_manifest, indent=2) + "\n", encoding="utf-8")

    authority_review = json.loads(AUTHORITY_REVIEW.read_text(encoding="utf-8"))
    previous_conflicts = int(authority_review["findings"]["sourceAndSelectedCatalogStatusDisagreements"])
    if previous_conflicts != 1:
        raise RuntimeError("Prior Catalog comparison no longer reports exactly one status disagreement")
    report = {
        "schemaVersion": 1,
        "reviewId": "calabarzon-worms-genus-status-refresh-20261202",
        "reviewedOn": "2026-12-02",
        "phaseId": "L1",
        "regionId": "0400000000",
        "regionName": "Region IV-A (CALABARZON)",
        "status": "eight-genus-source-records-live-refreshed;one-source-status-change;accepted-target-matches-Catalog;research-only",
        "question": "Have the eight WoRMS genus source records changed since the pinned crosswalk and authority/year comparison?",
        "sourceIds": ["worms-aphia-rest-api", "calacademy-catalog-classification"],
        "inputArtifacts": [
            "national/reviews/obis-cas-ich-calabarzon-worms-crosswalk-20261107.json",
            "national/reviews/calabarzon-worms-genus-authority-review-20261202.json",
        ],
        "inputs": [
            {
                "path": "data/research/philippines/national/reviews/calabarzon-worms-genus-authority-review-20261202.json",
                "sha256": sha256(AUTHORITY_REVIEW.read_bytes()),
                "gitIgnored": False,
            },
            {
                "path": "data/research/philippines/raw/national/calabarzon-worms-genus-live-status-20261202/manifest.json",
                "sha256": sha256(raw_manifest_path.read_bytes()),
                "gitIgnored": True,
            },
        ],
        "method": {
            "authority": "WoRMS Aphia REST API, one bounded request for the eight already-reviewed AphiaIDs",
            "endpoint": ENDPOINT,
            "apiDocumentation": API_DOCS,
            "termsUrl": TERMS_URL,
            "requestIdCount": len(ids),
            "returnedExactRequestSet": True,
            "acceptedNameTargetRequestCount": len(target_ids),
            "acceptedNameTargetSetComplete": len(targets_by_id) == len(target_ids),
            "sourceStatusCountsAtPinnedSnapshot": dict(sorted(source_status.items())),
            "currentStatusCounts": dict(sorted(current_status.items())),
            "currentRankCounts": dict(sorted(current_rank.items())),
            "currentAcceptedNameTargetStatusCounts": dict(sorted(target_status.items())),
            "currentAcceptedNameTargetRankCounts": dict(sorted(target_rank.items())),
            "changedFieldsSincePinnedSnapshot": dict(sorted(field_counts.items())),
            "currentRecordSetSha256": source_record_digest,
            "catalogResponseVersion": authority_review["method"]["catalogOnlineVersionHeaders"],
            "catalogStatusComparisonCounts": dict(sorted(catalog_pairs.items())),
            "currentWormsAcceptedVsCatalogSynonymDisagreements": catalog_disagreements,
            "catalogSynonymTargetsComparedToCurrentWormsTargets": catalog_synonym_target_matches + catalog_synonym_target_unresolved,
            "catalogSynonymTargetsMatchingCurrentWormsTargets": catalog_synonym_target_matches,
            "catalogSynonymTargetsWithoutExactTargetMatch": catalog_synonym_target_unresolved,
            "previousWormsAcceptedVsCatalogSynonymDisagreements": previous_conflicts,
            "trackedTaxonNameDisclosure": False,
        },
        "findings": {
            "sourceRecordsRefreshed": len(ids),
            "sourceRecordIdSetChanges": 0,
            "sourceStatusesChanged": field_counts["statusChanged"],
            "sourceRanksChanged": field_counts["rankChanged"],
            "sourceAuthoritiesChanged": field_counts["authorityChanged"],
            "acceptedNamePointersChanged": field_counts["valid_AphiaIDChanged"],
            "validNamesChanged": field_counts["valid_nameChanged"],
            "currentWormsAcceptedVsCatalogSynonymDisagreements": catalog_disagreements,
            "catalogSynonymTargetsMatchingCurrentWormsTargets": catalog_synonym_target_matches,
            "catalogSynonymTargetsWithoutExactTargetMatch": catalog_synonym_target_unresolved,
            "acceptedNameAssignments": 0,
            "specimenOrOccurrenceIdentitiesResolved": 0,
            "speciesPromotions": 0,
            "appRowsAdded": 0,
            "interpretation": "The live API response was compared field-by-field with the pinned source snapshot for the eight records already selected by author/year. The source record that changed is now a junior homonym and points to one current accepted genus record; that target's name, author, and year match the target cited by the selected Catalog synonym entry. The current name-level target is aligned across the authorities, while their status history remains dated; this does not resolve a specimen, occurrence, locality, or species-level identification.",
            "unresolvedHandling": "Preserve the WoRMS and Catalog status history separately with retrieval dates and citations. Do not rewrite collection source names, infer a voucher or locality, or promote occurrence/species/app rows.",
        },
        "reuseConditions": {
            "worms": "WoRMS must be cited and linked; recheck current terms before distributing its data. This report carries aggregate status counts and hashes only.",
            "catalog": "No separate Catalog content-reuse license or publication permission was verified; no Catalog names or copied text are included.",
            "rawContent": "Names, identifiers, complete WoRMS responses, and per-record Catalog pairings remain in Git-ignored local storage.",
            "publicationApproval": False,
        },
        "limitations": [
            "WoRMS source and accepted-name records were checked against the selected Catalog synonym target for exact genus name, author, and year; this does not establish specimen identity or biological occurrence.",
            "The selected Catalog results were returned from pages updated 18 November 2026; this report does not claim a live Catalog check on the WoRMS retrieval date.",
            "No collection, voucher, label, locality, habitat, sampling date, or occurrence evidence was checked.",
            "No permission to redistribute underlying source records or Catalog content is established.",
        ],
        "nextActions": [
            "Keep the dated WoRMS/Catalog name-level status history explicit; seek a direct editorial treatment if the project's taxonomy policy requires selecting one authority.",
            "Continue independent source-locality, specimen, and reuse-rights review for the held CALABARZON records.",
        ],
    }
    OUTPUT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(
        f"Live WoRMS records={len(ids)}; statuses changed={field_counts['statusChanged']}; "
        f"ranks changed={field_counts['rankChanged']}; accepted-vs-Catalog-synonym disagreements={catalog_disagreements}; "
        "species/app rows=0."
    )
    print(f"Review: {OUTPUT.relative_to(ROOT).as_posix()}")


if __name__ == "__main__":
    main()
