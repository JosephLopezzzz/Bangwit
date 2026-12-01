"""Review literature for the two CALABARZON WoRMS records without valid-name pointers.

The input WoRMS snapshot is ignored local research data. The tracked report has
aggregate outcomes and hashes only; it does not publish names, AphiaIDs, or
copied source text.
"""

from __future__ import annotations

import hashlib
import json
from collections import Counter
from pathlib import Path


ROOT = Path(__file__).resolve().parents[3]
RESEARCH = ROOT / "data/research/philippines"
CURRENT = RESEARCH / "raw/national/calabarzon-worms-nonaccepted-refresh-20261202/records.json"
REFRESH_REVIEW = RESEARCH / "national/reviews/calabarzon-worms-nonaccepted-refresh-20261202.json"
OUTPUT = RESEARCH / "national/reviews/calabarzon-worms-pointerless-citation-review-20261202.json"


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def main() -> None:
    raw = CURRENT.read_bytes()
    snapshot = json.loads(raw)
    records = [
        record
        for record in snapshot.get("responses", [])
        if record and record.get("valid_AphiaID") is None and record.get("status") != "accepted"
    ]
    status_counts = Counter(str(record.get("status") or "missing") for record in records)
    rank_counts = Counter(str(record.get("rank") or "missing") for record in records)
    if len(records) != 2 or status_counts != Counter({"nomen dubium": 1, "unassessed": 1}):
        raise RuntimeError(f"Expected two pointerless records with one nomen dubium and one unassessed; got {dict(status_counts)}")
    if rank_counts != Counter({"Species": 2}):
        raise RuntimeError(f"Unexpected pointerless taxonomic ranks: {dict(rank_counts)}")

    canonical = "\n".join(
        "|".join(
            str(record.get(key) or "")
            for key in ("AphiaID", "scientificname", "authority", "rank", "status", "valid_AphiaID", "modified")
        )
        for record in sorted(records, key=lambda row: (str(row.get("status")), int(row["AphiaID"])))
    ).encode("utf-8")
    refresh_review_bytes = REFRESH_REVIEW.read_bytes()
    report = {
        "schemaVersion": 1,
        "reviewId": "calabarzon-worms-pointerless-citation-review-20261202",
        "reviewedOn": "2026-12-02",
        "phaseId": "L1",
        "regionId": "0400000000",
        "regionName": "Region IV-A (CALABARZON)",
        "status": "two-pointerless-WoRMS-labels-reviewed;no-accepted-name-assigned;research-only",
        "question": "Do published nomenclatural sources support assigning accepted-name pointers to the two current WoRMS records that have none?",
        "sourceIds": [
            "worms-aphia-rest-api",
            "fao-whitehead-1985-clupeoid",
            "itis-clupeoid-taxonomic-report",
            "hokkaido-kim-2002-mullidae-phylogeny",
        ],
        "inputArtifacts": ["national/reviews/calabarzon-worms-nonaccepted-refresh-20261202.json"],
        "inputs": [
            {
                "path": "data/research/philippines/national/reviews/calabarzon-worms-nonaccepted-refresh-20261202.json",
                "sha256": digest(refresh_review_bytes),
                "gitIgnored": False,
            },
            {
                "path": "data/research/philippines/raw/national/calabarzon-worms-nonaccepted-refresh-20261202/records.json",
                "sha256": digest(raw),
                "gitIgnored": True,
            },
        ],
        "method": {
            "authority": "World Register of Marine Species Aphia REST snapshot, checked against cited taxonomic literature and current indexed taxon records.",
            "sourceRecordCount": len(records),
            "sourceStatusCounts": dict(sorted(status_counts.items())),
            "sourceRankCounts": dict(sorted(rank_counts.items())),
            "recordsWithoutValidAphiaId": len(records),
            "pointerlessSetSha256": digest(canonical),
            "literatureHandling": "Used source citations and displayed taxon relationships as nomenclatural context. No long source text was copied; no unpublished editorial decision or specimen determination was inferred.",
            "trackedTaxonNameDisclosure": False,
        },
        "findings": {
            "recordsReviewed": 2,
            "recordsWithConflictingHistoricalTreatments": 1,
            "recordsWithHistoricalCombinationCandidateButNoExplicitCurrentWoRMSLink": 1,
            "acceptedNameAssignments": 0,
            "sourceRecordStatusesChanged": 0,
            "specimenOrOccurrenceIdentitiesResolved": 0,
            "speciesPromotions": 0,
            "appRowsAdded": 0,
            "interpretation": "One record remains nomen dubium in current WoRMS and FAO's specialist catalogue; ITIS instead marks the old name valid only tentatively, citing personal communication and acknowledging the conflicting treatment. The second record remains unassessed in WoRMS. A systematic treatment places the historical genus under the accepted goatfish genus and includes its type species among recognized species, but current WoRMS does not explicitly link this exact unassessed record to an accepted Aphia record.",
            "unresolvedHandling": "Keep both source labels unchanged and held. Do not assign an accepted-name pointer, combine records, or infer a specimen identity from genus-level nomenclature or a historical combination alone.",
        },
        "referenceChecks": [
            {
                "sourceId": "fao-whitehead-1985-clupeoid",
                "outcome": "The FAO catalogue lists the historical name as a nomen-dubium synonym under a separately recognized accepted species and separately recognizes a similarly spelled name by another author. This is a historical classification, not a specimen-level link to the CALABARZON source record.",
            },
            {
                "sourceId": "itis-clupeoid-taxonomic-report",
                "outcome": "The ITIS report records a tentative competing use of the older name and explicitly describes the choice as tentative; this does not resolve the source record.",
            },
            {
                "sourceId": "hokkaido-kim-2002-mullidae-phylogeny",
                "outcome": "A later systematic treatment places the historical genus among the generic names under the accepted goatfish genus and includes its type species in that genus; this is nomenclatural context, not a verified current WoRMS synonym link for the CALABARZON source record.",
            },
        ],
        "reuseConditions": {
            "content": "Only bibliographic metadata, aggregate findings, and source links are recorded; no source text, image, or taxon-name list is redistributed.",
            "fao": "The FAO catalogue permits acknowledged educational/non-commercial reuse and prohibits resale without permission; no catalogue text is reproduced here.",
            "otherSources": "No separate content-reuse permission was established for the remaining taxonomic sources.",
            "publicationApproval": False,
        },
        "limitations": [
            "A WoRMS status and a literature name relationship do not identify a physical specimen, confirm an occurrence, or validate locality, date, habitat, or source determinations.",
            "The older clupeoid name has conflicting historical treatments; the sources do not justify overriding its current WoRMS pointerless status.",
            "The historical genus-level relationship does not by itself establish that the exact source-record combination is an accepted synonym in current WoRMS.",
            "The underlying collection records and image/label evidence were not re-examined in this nomenclature review.",
        ],
        "nextActions": [
            "Review the eight multiply matched WoRMS genus labels against their Catalog author/year citations; keep status disagreements distinct and do not infer specimen identity.",
            "Continue holding both pointerless source records unless a direct editorial or specimen-linked taxonomic source supplies an explicit relationship.",
        ],
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(
        f"Pointerless species records: {len(records)}; statuses={dict(sorted(status_counts.items()))}; "
        "accepted-name assignments=0; specimen/occurrence identities=0; app rows=0."
    )
    print(f"Review: {OUTPUT.relative_to(ROOT).as_posix()}")


if __name__ == "__main__":
    main()
