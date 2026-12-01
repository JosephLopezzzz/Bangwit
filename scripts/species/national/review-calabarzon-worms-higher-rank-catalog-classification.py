"""Compare CALABARZON WoRMS family/subfamily labels with the current CoF hierarchy.

This is a nomenclatural cross-check only. Source taxon names and the downloaded
classification are retained in ignored research storage, not the tracked report.
"""

from __future__ import annotations

import hashlib
import html
import json
import re
import sys
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parents[3]
RESEARCH = ROOT / "data/research/philippines"
WORMS_REVIEW = RESEARCH / "national/reviews/obis-cas-ich-calabarzon-worms-crosswalk-20261107.json"
RAW_WORMS = RESEARCH / "raw/national/obis-cas-worms-crosswalk-58cb85fe3510"
RAW_DIR = RESEARCH / "raw/national/calabarzon-worms-higher-rank-catalog-20261202"
RAW_HTML = RAW_DIR / "catalog-of-fishes-classification.html"
RAW_META = RAW_DIR / "catalog-of-fishes-classification-receipt.json"
OUTPUT = RESEARCH / "national/reviews/calabarzon-worms-higher-rank-catalog-review-20261202.json"
CATALOG_URL = "https://www.calacademy.org/scientists/catalog-of-fishes-classification/"
CATALOG_PROJECT_URL = "https://www.calacademy.org/scientists/projects/catalog-of-fishes/"


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


class VisibleText(HTMLParser):
    """Extract visible page text, ignoring scripts, styles, and hidden templates."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.ignored_depth = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() in {"script", "style", "noscript", "template"}:
            self.ignored_depth += 1

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() in {"script", "style", "noscript", "template"} and self.ignored_depth:
            self.ignored_depth -= 1

    def handle_data(self, data: str) -> None:
        if not self.ignored_depth:
            self.parts.append(data)


def fetch_catalog() -> tuple[bytes, dict[str, object]]:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    if "--refresh" not in sys.argv and RAW_HTML.is_file() and RAW_META.is_file():
        raw = RAW_HTML.read_bytes()
        receipt = json.loads(RAW_META.read_text(encoding="utf-8"))
        if receipt.get("sha256") == sha256(raw) and receipt.get("url") == CATALOG_URL:
            return raw, receipt

    request = Request(
        CATALOG_URL,
        headers={
            "Accept": "text/html",
            "User-Agent": "Bangwit-research-source-review/0.1",
        },
    )
    with urlopen(request, timeout=60) as response:
        raw = response.read()
        receipt: dict[str, object] = {
            "url": CATALOG_URL,
            "projectVersionPage": CATALOG_PROJECT_URL,
            "httpStatus": response.status,
            "retrievedAtUtc": datetime.now(timezone.utc).isoformat(),
            "contentType": response.headers.get("Content-Type"),
            "byteLength": len(raw),
            "sha256": sha256(raw),
            "gitIgnored": True,
        }
    RAW_HTML.write_bytes(raw)
    RAW_META.write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    return raw, receipt


def load_worms_records() -> dict[int, dict[str, object]]:
    records: dict[int, dict[str, object]] = {}
    for path in sorted(RAW_WORMS.glob("batch-*.json")):
        cached = json.loads(path.read_text(encoding="utf-8"))
        for record in cached.get("responses", []):
            if record and record.get("AphiaID") is not None:
                records[int(record["AphiaID"])] = record
    return records


def main() -> None:
    worms_review = json.loads(WORMS_REVIEW.read_text(encoding="utf-8"))
    records = load_worms_records()
    higher = [record for record in records.values() if record.get("rank") in {"Family", "Genus", "Subfamily"}]
    family_subfamily = [record for record in higher if record.get("rank") in {"Family", "Subfamily"}]
    if len(higher) != 158 or len(family_subfamily) != 62:
        raise RuntimeError(f"Pinned WoRMS crosswalk changed unexpectedly: {len(higher)} higher-rank records; {len(family_subfamily)} family/subfamily records")

    raw, receipt = fetch_catalog()
    parser = VisibleText()
    parser.feed(raw.decode("utf-8", errors="replace"))
    visible_text = re.sub(r"\s+", " ", html.unescape(" ".join(parser.parts)))
    catalog_entries = {
        (rank.casefold(), name.casefold())
        for rank, name in re.findall(r"\b(Family|Subfamily)\s+([A-Za-z][A-Za-z-]+)", visible_text)
    }

    exact_matches = [
        record for record in family_subfamily
        if (str(record["rank"]).casefold(), str(record["scientificname"]).casefold()) in catalog_entries
    ]
    exact_match_ids = {int(record["AphiaID"]) for record in exact_matches}
    rank_change_candidates = []
    for record in family_subfamily:
        if record.get("rank") != "Family" or int(record["AphiaID"]) in exact_match_ids:
            continue
        name = str(record.get("scientificname", ""))
        if name.endswith("idae") and ("subfamily", f"{name[:-4]}inae".casefold()) in catalog_entries:
            rank_change_candidates.append(record)

    unmatched = [
        record for record in family_subfamily
        if record not in exact_matches and record not in rank_change_candidates
    ]
    statuses: dict[str, int] = {}
    for record in family_subfamily:
        status = str(record.get("status") or "MISSING")
        statuses[status] = statuses.get(status, 0) + 1

    canonical_taxa = "\n".join(
        f"{record['rank']}\t{record['scientificname']}\t{record['AphiaID']}"
        for record in sorted(family_subfamily, key=lambda row: (str(row["rank"]), str(row["scientificname"]).casefold()))
    ).encode("utf-8")
    if (len(exact_matches), len(rank_change_candidates), len(unmatched)) != (58, 2, 2):
        raise RuntimeError(
            "Pinned CoF comparison changed: expected 58 exact matches, 2 family-to-subfamily string candidates, "
            f"and 2 unmatched labels; received {len(exact_matches)}, {len(rank_change_candidates)}, {len(unmatched)}"
        )

    review = {
        "schemaVersion": 1,
        "reviewId": "calabarzon-worms-higher-rank-catalog-review-20261202",
        "reviewedOn": "2026-12-02",
        "phaseId": "L1",
        "regionId": "0400000000",
        "regionName": "Region IV-A (CALABARZON)",
        "status": "family-subfamily-classification-crosscheck;two-rank-change-candidates;two-labels-unmatched;research-only",
        "question": "How do the family- and subfamily-rank labels in the pinned CALABARZON WoRMS crosswalk compare with the California Academy of Sciences fish classification?",
        "sourceIds": ["worms-aphia-rest-api", "calacademy-catalog-classification"],
        "inputArtifacts": ["national/reviews/obis-cas-ich-calabarzon-worms-crosswalk-20261107.json"],
        "inputs": [
            {
                "path": "data/research/philippines/national/reviews/obis-cas-ich-calabarzon-worms-crosswalk-20261107.json",
                "sha256": sha256(WORMS_REVIEW.read_bytes()),
                "gitIgnored": False,
            },
            {
                "path": str(receipt.get("path", "data/research/philippines/raw/national/calabarzon-worms-higher-rank-catalog-20261202/catalog-of-fishes-classification.html")),
                "sha256": str(receipt["sha256"]),
                "gitIgnored": True,
            },
        ],
        "method": {
            "authority": "Eschmeyer's Catalog of Fishes hierarchical classification, California Academy of Sciences",
            "classificationUrl": CATALOG_URL,
            "versionSource": CATALOG_PROJECT_URL,
            "catalogVersion": "2026-10-20",
            "catalogCitation": "Eschmeyer's Catalog of Fishes. California Academy of Sciences. Version of 20 October 2026; classification page accessed 2026-12-02.",
            "comparison": "Case-insensitive exact name and exact rank comparison against visible Family/Subfamily labels in the classification page. A secondary candidate check mechanically converts a WoRMS family ending in -idae to a possible Catalog subfamily ending in -inae; that string pattern is not treated as a synonym or taxon-concept proof.",
            "higherRankIdsInPinnedWoRMSCrosswalk": len(higher),
            "familyAndSubfamilyIdsReviewed": len(family_subfamily),
            "familyAndSubfamilyRanks": {"Family": 59, "Subfamily": 3},
            "genusRankIdsNotReviewedHere": len(higher) - len(family_subfamily),
            "sourceStatusCountsForFamilySubfamilySlice": dict(sorted(statuses.items())),
            "trackedTaxonNameDisclosure": False,
            "taxonQuerySha256": sha256(canonical_taxa),
        },
        "findings": {
            "exactNameAndRankMatches": len(exact_matches),
            "familyToSubfamilyStringCandidates": len(rank_change_candidates),
            "unmatchedExactOrRankCandidateLabels": len(unmatched),
            "interpretation": "The matching labels support only that a fish-name classification uses the same name at the same or candidate lower family-group rank. They do not identify any CAS specimen or verify the OBIS publisher's determination.",
            "unmatchedHandling": "Two labels have no exact same-rank entry or mechanical family-to-subfamily string candidate in this classification snapshot; keep both unresolved. An unlocated label is not evidence of absence or invalidity.",
            "occurrenceOrSpecimenIdentitiesResolved": 0,
            "speciesPromotions": 0,
            "appRowsAdded": 0,
            "all158HigherRankRecordsRemainSpeciesUnresolved": True,
        },
        "reuseConditions": {
            "catalogTerms": "No separate Catalog content-reuse license or publication permission was verified for this comparison.",
            "trackedContent": "Only aggregate counts and a query digest are stored in this report; no fish taxon names or copied classification text are included.",
            "rawContent": "The source HTML snapshot and WoRMS responses remain in Git-ignored local research storage.",
            "publicationApproval": False,
        },
        "limitations": [
            "The Catalog hierarchy is an independent fish-name checklist, not a specimen-level determination, regional occurrence checklist, or locality source.",
            "A family-to-subfamily spelling candidate does not prove synonymy, placement, or source intent.",
            "This review checks only 59 family and 3 subfamily records; 96 genus-rank records remain unreviewed against this checklist.",
            "The complete 158-higher-rank queue and 26 non-accepted WoRMS status records remain separate research queues; overlaps are not resolved by this aggregate comparison.",
            "No source-specific permission to redistribute Catalog content was found or inferred.",
        ],
        "nextActions": [
            "Review the 96 genus-rank records against the pinned Catalog search results, preserving valid, synonym, unavailable, and no-match distinctions.",
            "Resolve the two unmatched family-group labels and 26 non-accepted WoRMS-status records with exact source and nomenclatural evidence.",
            "Keep all 158 higher-rank source IDs from being projected as species or occurrence rows.",
        ],
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(review, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Family/subfamily WoRMS labels: {len(family_subfamily)}; exact same-rank Catalog labels: {len(exact_matches)}; family-to-subfamily string candidates: {len(rank_change_candidates)}; unmatched: {len(unmatched)}.")
    print(f"Genus-rank higher taxa still queued: {len(higher) - len(family_subfamily)}; species promotions/app rows: 0.")
    print(f"Review: {OUTPUT.relative_to(ROOT).as_posix()}")


if __name__ == "__main__":
    main()
