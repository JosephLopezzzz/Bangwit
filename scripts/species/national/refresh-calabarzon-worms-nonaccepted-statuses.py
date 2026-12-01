"""Refresh the bounded CALABARZON non-accepted WoRMS record queue.

Source names and full API records remain in Git-ignored research storage. The
tracked review records aggregate status/pointer checks only; it does not infer
specimen identity, occurrence, or local species presence.
"""

from __future__ import annotations

import hashlib
import json
import sys
import time
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parents[3]
RESEARCH = ROOT / "data/research/philippines"
SOURCE_REVIEW = RESEARCH / "national/reviews/obis-cas-ich-calabarzon-worms-crosswalk-20261107.json"
RAW_INPUT = RESEARCH / "raw/national/obis-cas-worms-crosswalk-58cb85fe3510"
RAW_DIR = RESEARCH / "raw/national/calabarzon-worms-nonaccepted-refresh-20261202"
OUTPUT = RESEARCH / "national/reviews/calabarzon-worms-nonaccepted-refresh-20261202.json"
ENDPOINT = "https://www.marinespecies.org/rest/AphiaRecordsByAphiaIDs"
API_DOCS = "https://www.marinespecies.org/aphia.php?p=webservice"
TERMS_URL = "https://www.marinespecies.org/about.php"
BATCH_SIZE = 50


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def optional_id(value: object) -> int | None:
    try:
        result = int(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None
    return result if result > 0 else None


def load_source_records() -> dict[int, dict[str, object]]:
    records: dict[int, dict[str, object]] = {}
    for path in sorted(RAW_INPUT.glob("batch-*.json")):
        cached = json.loads(path.read_text(encoding="utf-8"))
        for record in cached.get("responses", []):
            if record and optional_id(record.get("AphiaID")):
                records[int(record["AphiaID"])] = record
    if len(records) != 1146:
        raise RuntimeError(f"Pinned WoRMS input changed: expected 1,146 IDs, found {len(records)}")
    return records


def request_records(ids: list[int]) -> tuple[list[dict[str, object]], int]:
    pairs = [("aphiaids[]", str(aphia_id)) for aphia_id in ids]
    url = f"{ENDPOINT}?{urlencode(pairs)}"
    request = Request(
        url,
        headers={
            "Accept": "application/json",
            "User-Agent": "Bangwit-research-source-review/0.1",
        },
    )
    for attempt in range(5):
        try:
            with urlopen(request, timeout=45) as response:
                body = json.loads(response.read().decode("utf-8"))
                if not isinstance(body, list):
                    raise RuntimeError("WoRMS returned a non-list response")
                return body, response.status
        except HTTPError as error:
            if error.code not in {429, 500, 502, 503, 504} or attempt == 4:
                raise
            retry_after = int(error.headers.get("Retry-After", "0") or "0")
            time.sleep(max(retry_after, attempt + 1))
    raise RuntimeError("WoRMS retries exhausted")


def save_or_load_snapshot(requested_ids: list[int]) -> tuple[dict[int, dict[str, object]], dict[str, object]]:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    payload_path = RAW_DIR / "records.json"
    receipt_path = RAW_DIR / "receipt.json"
    query_digest = sha256(",".join(map(str, requested_ids)).encode("ascii"))
    if "--refresh" not in sys.argv and payload_path.is_file() and receipt_path.is_file():
        payload = payload_path.read_bytes()
        receipt = json.loads(receipt_path.read_text(encoding="utf-8"))
        if receipt.get("queryIdsSha256") == query_digest and receipt.get("responseSha256") == sha256(payload):
            snapshot = json.loads(payload)
            by_id = {int(record["AphiaID"]): record for record in snapshot["responses"]}
            if set(by_id) == set(requested_ids):
                return by_id, receipt

    responses: list[dict[str, object]] = []
    batch_receipts: list[dict[str, object]] = []
    for offset in range(0, len(requested_ids), BATCH_SIZE):
        ids = requested_ids[offset : offset + BATCH_SIZE]
        records, http_status = request_records(ids)
        by_id: dict[int, dict[str, object]] = {}
        for record in records:
            aphia_id = optional_id(record.get("AphiaID"))
            if aphia_id is not None:
                if aphia_id in by_id:
                    raise RuntimeError(f"WoRMS returned duplicate AphiaID {aphia_id}")
                by_id[aphia_id] = record
        if http_status != 200 or set(by_id) != set(ids):
            missing = sorted(set(ids) - set(by_id))
            extra = sorted(set(by_id) - set(ids))
            raise RuntimeError(
                f"WoRMS batch {len(batch_receipts) + 1} incomplete: "
                f"missing={len(missing)}, unexpected={len(extra)}, HTTP={http_status}"
            )
        responses.extend(by_id[aphia_id] for aphia_id in ids)
        batch_receipts.append(
            {
                "batch": len(batch_receipts) + 1,
                "requestedIds": len(ids),
                "returnedRecords": len(records),
                "httpStatus": http_status,
            }
        )
        print(
            f"WoRMS refresh batch {len(batch_receipts)}: {len(ids)} requested, "
            f"{len(records)} returned",
            flush=True,
        )
        time.sleep(0.25)

    snapshot = {
        "schemaVersion": 1,
        "endpoint": ENDPOINT,
        "queryIdsSha256": query_digest,
        "requestedIds": requested_ids,
        "retrievedAtUtc": datetime.now(timezone.utc).isoformat(),
        "responses": responses,
    }
    payload = (json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    payload_path.write_bytes(payload)
    receipt: dict[str, object] = {
        "endpoint": ENDPOINT,
        "httpStatus": 200,
        "queryIdsSha256": query_digest,
        "requestedIdCount": len(requested_ids),
        "responseRecordCount": len(responses),
        "batchReceipts": batch_receipts,
        "retrievedAtUtc": snapshot["retrievedAtUtc"],
        "responseSha256": sha256(payload),
        "gitIgnored": True,
    }
    receipt_path.write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    return {int(record["AphiaID"]): record for record in responses}, receipt


def sorted_counts(values: Counter[str]) -> dict[str, int]:
    return dict(sorted(values.items()))


def main() -> None:
    source_review_bytes = SOURCE_REVIEW.read_bytes()
    source_records = load_source_records()
    nonaccepted = sorted(
        (record for record in source_records.values() if record.get("status") != "accepted"),
        key=lambda record: int(record["AphiaID"]),
    )
    if len(nonaccepted) != 26:
        raise RuntimeError(f"Pinned non-accepted queue changed: expected 26 records, found {len(nonaccepted)}")

    requested_ids = {int(record["AphiaID"]) for record in nonaccepted}
    requested_ids.update(
        target_id
        for record in nonaccepted
        if (target_id := optional_id(record.get("valid_AphiaID"))) is not None
    )
    ordered_ids = sorted(requested_ids)
    current_by_id, receipt = save_or_load_snapshot(ordered_ids)

    status_before = Counter(str(record.get("status") or "MISSING") for record in nonaccepted)
    status_current = Counter(
        str(current_by_id[int(record["AphiaID"])].get("status") or "MISSING")
        for record in nonaccepted
    )
    before_by_rank_status = Counter(
        f"{record.get('rank') or 'MISSING'}__{record.get('status') or 'MISSING'}"
        for record in nonaccepted
    )
    current_by_rank_status = Counter(
        f"{current_by_id[int(record['AphiaID'])].get('rank') or 'MISSING'}__"
        f"{current_by_id[int(record['AphiaID'])].get('status') or 'MISSING'}"
        for record in nonaccepted
    )
    status_changed = sum(
        record.get("status") != current_by_id[int(record["AphiaID"])].get("status")
        for record in nonaccepted
    )
    pointer_changed = 0
    pointer_presence_changed = 0
    name_pointer_changed = 0
    target_status: Counter[str] = Counter()
    target_rank: Counter[str] = Counter()
    targets_returned = 0
    targets_accepted = 0
    pointer_count = 0
    missing_current_pointer = 0
    family_target_rank: Counter[str] = Counter()
    source_target_digest_rows: list[str] = []
    for old_record in nonaccepted:
        aphia_id = int(old_record["AphiaID"])
        current = current_by_id[aphia_id]
        old_pointer = optional_id(old_record.get("valid_AphiaID"))
        current_pointer = optional_id(current.get("valid_AphiaID"))
        old_has_pointer = old_pointer is not None
        current_has_pointer = current_pointer is not None
        pointer_count += int(current_has_pointer)
        pointer_changed += int(old_pointer != current_pointer)
        pointer_presence_changed += int(old_has_pointer != current_has_pointer)
        if old_record.get("valid_name") and current.get("valid_name"):
            name_pointer_changed += int(
                str(old_record["valid_name"]).strip().casefold()
                != str(current["valid_name"]).strip().casefold()
            )
        if not current_has_pointer:
            missing_current_pointer += 1
        target = current_by_id.get(current_pointer) if current_pointer is not None else None
        if target is not None:
            targets_returned += 1
            target_status_value = str(target.get("status") or "MISSING")
            target_rank_value = str(target.get("rank") or "MISSING")
            target_status[target_status_value] += 1
            target_rank[target_rank_value] += 1
            targets_accepted += int(target_status_value == "accepted")
            if current.get("rank") == "Family":
                family_target_rank[target_rank_value] += 1
        current_valid_name = str(current.get("valid_name") or "MISSING")
        source_target_digest_rows.append(
            f"{aphia_id}|{current.get('status')}|{current_pointer}|{current_valid_name}"
        )

    snapshot_digest_rows = [
        f"{aphia_id}|{record.get('status')}|{record.get('rank')}|{record.get('valid_AphiaID')}"
        for aphia_id, record in sorted(current_by_id.items())
    ]
    raw_manifest = {
        "schemaVersion": 1,
        "queryIdsSha256": receipt["queryIdsSha256"],
        "responseSha256": receipt["responseSha256"],
        "retrievedAtUtc": receipt["retrievedAtUtc"],
        "responseCount": receipt["responseRecordCount"],
        "recordStatusRankSha256": sha256("\n".join(snapshot_digest_rows).encode("utf-8")),
        "sourceToCurrentTargetSha256": sha256("\n".join(source_target_digest_rows).encode("utf-8")),
    }
    manifest_path = RAW_DIR / "manifest.json"
    manifest_path.write_text(json.dumps(raw_manifest, indent=2) + "\n", encoding="utf-8")
    manifest_hash = sha256(manifest_path.read_bytes())

    review = {
        "schemaVersion": 1,
        "reviewId": "calabarzon-worms-nonaccepted-refresh-20261202",
        "reviewedOn": "2026-12-02",
        "phaseId": "L1",
        "regionId": "0400000000",
        "regionName": "Region IV-A (CALABARZON)",
        "status": "bounded-live-WoRMS-status-refresh;26-nonaccepted-records;research-only",
        "question": "Do current WoRMS records retain the statuses and accepted-name pointers recorded in the 7 November CALABARZON crosswalk for its 26 non-accepted IDs?",
        "sourceIds": ["worms-aphia-rest-api"],
        "inputArtifacts": ["national/reviews/obis-cas-ich-calabarzon-worms-crosswalk-20261107.json"],
        "inputs": [
            {
                "path": "data/research/philippines/national/reviews/obis-cas-ich-calabarzon-worms-crosswalk-20261107.json",
                "sha256": sha256(source_review_bytes),
                "gitIgnored": False,
            },
            {
                "path": "data/research/philippines/raw/national/calabarzon-worms-nonaccepted-refresh-20261202/manifest.json",
                "sha256": manifest_hash,
                "gitIgnored": True,
            },
        ],
        "method": {
            "authority": "World Register of Marine Species Aphia REST service",
            "endpoint": ENDPOINT,
            "documentation": API_DOCS,
            "terms": TERMS_URL,
            "currentRetrievedAtUtc": receipt["retrievedAtUtc"],
            "recordsRequested": len(ordered_ids),
            "recordsReturned": receipt["responseRecordCount"],
            "httpStatus": receipt["httpStatus"],
            "batchCount": len(receipt["batchReceipts"]),
            "batchReceipts": receipt["batchReceipts"],
            "sourceIdsRefreshed": len(nonaccepted),
            "pinnedSourceStatusCounts": sorted_counts(status_before),
            "pinnedSourceRankStatusCounts": sorted_counts(before_by_rank_status),
            "currentSourceStatusCounts": sorted_counts(status_current),
            "currentSourceRankStatusCounts": sorted_counts(current_by_rank_status),
            "sourceRecordStatusesChanged": status_changed,
            "acceptedIdPointerChanges": pointer_changed,
            "acceptedIdPointerPresenceChanges": pointer_presence_changed,
            "acceptedNameStringChanges": name_pointer_changed,
            "currentAcceptedIdPointersPresent": pointer_count,
            "currentAcceptedIdPointersMissing": missing_current_pointer,
            "currentTargetRecordsReturned": targets_returned,
            "currentTargetStatusCounts": sorted_counts(target_status),
            "currentTargetRankCounts": sorted_counts(target_rank),
            "currentTargetRecordsAccepted": targets_accepted,
            "familyRecordTargetRankCounts": sorted_counts(family_target_rank),
            "recordStatusRankSha256": raw_manifest["recordStatusRankSha256"],
            "sourceToCurrentTargetSha256": raw_manifest["sourceToCurrentTargetSha256"],
            "trackedTaxonNameDisclosure": False,
        },
        "findings": {
            "sourceNonacceptedRecordsRefreshed": len(nonaccepted),
            "currentSourceStatusCounts": sorted_counts(status_current),
            "sourceRecordStatusesChanged": status_changed,
            "currentAcceptedIdPointersPresent": pointer_count,
            "currentAcceptedIdPointersMissing": missing_current_pointer,
            "currentTargetRecordsReturned": targets_returned,
            "currentTargetRecordsAccepted": targets_accepted,
            "familyRecordTargetRankCounts": sorted_counts(family_target_rank),
            "specimenOrOccurrenceIdentitiesResolved": 0,
            "speciesPromotions": 0,
            "appRowsAdded": 0,
            "interpretation": "This refresh verifies only what the current WoRMS API reports for the pinned names and IDs. A synonym, spelling, rank, or accepted-name pointer does not validate the original publisher determination, identify a specimen, establish a Cavite occurrence, or prove current local presence.",
            "unresolvedHandling": "Records with missing/changed pointers or statuses remain held for source-level review. A stable WoRMS status is not independent taxonomic confirmation.",
        },
        "reuseConditions": {
            "terms": "WoRMS states taxonomic text/content is CC BY with attribution and prohibits redistribution of the entire database without prior written agreement.",
            "trackedContent": "Only aggregate status/pointer counts and hashes are included; no taxon names, AphiaIDs, source record text, or occurrence data are copied.",
            "rawContent": "The bounded API response and receipt are held in Git-ignored local storage; this is not a database dump.",
            "publicationApproval": False,
        },
        "limitations": [
            "Aphia/WoRMS reports taxonomic names and relationships; it does not verify CAS specimens or their locality records.",
            "A current accepted-name pointer is nomenclatural linkage, not an independent taxonomic decision or evidence of regional occurrence.",
            "The two family rank-change records need comparison of their current target ranks against an independent fish classification.",
            "The 24 species/genus-level records with accepted-name pointers need independent name/status checks; the two without pointers remain unresolved.",
            "No source-specific occurrence, coordinate, date, waterbody, safety, catchability, or publication claim is admitted.",
        ],
        "nextActions": [
            "Compare the two current family-group targets and the 24 redirected genus/species labels against exact records in the Catalog of Fishes; preserve ambiguous/no-match results.",
            "Keep the two records without current accepted-name pointers unresolved and do not infer species identity or local presence.",
            "Continue the eight multiply matched genus labels as a separate manual nomenclatural queue.",
        ],
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(review, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(
        f"Refreshed {len(nonaccepted)} non-accepted records; status changes={status_changed}; "
        f"current pointers={pointer_count}, missing={missing_current_pointer}; "
        f"accepted targets={targets_accepted}; app rows added=0.",
        flush=True,
    )
    print(f"Review: {OUTPUT.relative_to(ROOT).as_posix()}", flush=True)


if __name__ == "__main__":
    main()
