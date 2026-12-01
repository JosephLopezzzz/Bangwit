"""Compare refreshed accepted WoRMS targets with exact Catalog of Fishes entries.

Taxon names, catalog pages, and receipts remain in Git-ignored research storage.
The tracked review contains aggregate counts and hashes only.
"""

from __future__ import annotations

import hashlib
import html
import json
import re
import sys
import time
from collections import Counter, defaultdict
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parents[3]
RESEARCH = ROOT / "data/research/philippines"
WORMS_INPUT = RESEARCH / "raw/national/obis-cas-worms-crosswalk-58cb85fe3510"
WORMS_CURRENT = RESEARCH / "raw/national/calabarzon-worms-nonaccepted-refresh-20261202/records.json"
WORMS_REVIEW = RESEARCH / "national/reviews/calabarzon-worms-nonaccepted-refresh-20261202.json"
CLASSIFICATION_HTML = RESEARCH / "raw/national/calabarzon-worms-higher-rank-catalog-20261202/catalog-of-fishes-classification.html"
RAW_DIR = RESEARCH / "raw/national/calabarzon-worms-targets-catalog-20261202"
OUTPUT = RESEARCH / "national/reviews/calabarzon-worms-targets-catalog-review-20261202.json"
CATALOG_URL = "https://researcharchive.calacademy.org/research/ichthyology/catalog/fishcatmain.asp"
SPECIES_HELP_URL = "https://researcharchive.calacademy.org/research/ichthyology/catalog/instr_spec.html"
GENUS_HELP_URL = "https://researcharchive.calacademy.org/research/ichthyology/catalog/instr_gen.html"
PROJECT_URL = "https://www.calacademy.org/scientists/projects/catalog-of-fishes/"
CLASSIFICATION_URL = "https://www.calacademy.org/scientists/catalog-of-fishes-classification/"
MAX_QUERY_LENGTH = 96
USER_AGENT = "Bangwit-research-source-review/0.1"


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def normalize(value: object) -> str:
    return " ".join(str(value or "").strip().casefold().split())


def plain_text(value: str) -> str:
    value = re.sub(r"<script\b[\s\S]*?</script>", " ", value, flags=re.IGNORECASE)
    value = re.sub(r"<style\b[\s\S]*?</style>", " ", value, flags=re.IGNORECASE)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]*>", " ", value))).strip()


class VisibleText(HTMLParser):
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


def load_targets() -> tuple[list[dict[str, object]], dict[int, dict[str, object]]]:
    original: dict[int, dict[str, object]] = {}
    for path in sorted(WORMS_INPUT.glob("batch-*.json")):
        batch = json.loads(path.read_text(encoding="utf-8"))
        for record in batch.get("responses", []):
            if record and record.get("AphiaID") is not None:
                original[int(record["AphiaID"])] = record
    if len(original) != 1146:
        raise RuntimeError(f"Pinned WoRMS source changed: expected 1,146 IDs, found {len(original)}")

    current_snapshot = json.loads(WORMS_CURRENT.read_text(encoding="utf-8"))
    current = {int(record["AphiaID"]): record for record in current_snapshot["responses"]}
    targets: dict[int, dict[str, object]] = {}
    for record in original.values():
        if record.get("status") == "accepted":
            continue
        current_record = current.get(int(record["AphiaID"]))
        if not current_record:
            raise RuntimeError("A pinned non-accepted record is missing from the current WoRMS refresh")
        target_id = current_record.get("valid_AphiaID")
        if target_id is None:
            continue
        target = current.get(int(target_id))
        if not target or target.get("status") != "accepted":
            raise RuntimeError("A current WoRMS accepted-name target is missing or not marked accepted")
        targets[int(target_id)] = target

    result = sorted(
        targets.values(),
        key=lambda record: (str(record.get("rank")), normalize(record.get("scientificname"))),
    )
    ranks = Counter(str(record.get("rank")) for record in result)
    if len(result) != 24 or ranks != Counter({"Species": 21, "Genus": 1, "Subfamily": 2}):
        raise RuntimeError(f"Unexpected current target scope: {len(result)} targets by rank {dict(ranks)}")
    return result, current


def make_batches(records: list[dict[str, object]]) -> list[list[dict[str, object]]]:
    batches: list[list[dict[str, object]]] = []
    batch: list[dict[str, object]] = []
    length = 0
    for record in records:
        name = str(record["scientificname"])
        extra = len(name) + 2 + (4 if batch else 0)
        if batch and length + extra > MAX_QUERY_LENGTH:
            batches.append(batch)
            batch = []
            length = 0
            extra = len(name) + 2
        batch.append(record)
        length += extra
    if batch:
        batches.append(batch)
    return batches


def parse_result_blocks(document: str, table: str) -> list[dict[str, str | None]]:
    attr = "spid" if table == "Species" else "genid"
    blocks = re.findall(
        rf'<p class="result" {attr}="(\d+)">([\s\S]*?)(?=<p class="result" {attr}="|CalAcademy Footer|$)',
        document,
        flags=re.IGNORECASE,
    )
    results: list[dict[str, str | None]] = []
    for record_id, body in blocks:
        if table == "Species":
            name_match = re.search(
                r"<b>\s*<i>([^<]+)</i>\s*,\s*<i>([^<]+)</i>\s*</b>",
                body,
                flags=re.IGNORECASE,
            )
            name = (
                f"{html.unescape(name_match.group(2).strip())} {html.unescape(name_match.group(1).strip())}"
                if name_match
                else None
            )
        else:
            name_match = re.search(r"<b>\s*<i>([^<]+)</i>\s*</b>", body, flags=re.IGNORECASE)
            name = html.unescape(name_match.group(1).strip()) if name_match else None
        text = plain_text(body)
        status_match = re.search(
            r"Current status:\s*(.*?)(?=\s*Distribution:|\s*Habitat:|$)",
            text,
            flags=re.IGNORECASE,
        )
        status = status_match.group(1).strip() if status_match else None
        results.append({"catalogRecordId": record_id, "name": name, "status": status})
    return results


def status_category(status: str | None) -> str:
    if not status:
        return "current-status-not-listed"
    lowered = status.casefold()
    if lowered.startswith("valid"):
        return "valid"
    if lowered.startswith("synonym of"):
        return "synonym-of"
    if "unavailable" in lowered:
        return "unavailable"
    return "other-current-status"


def request_page(table: str, query: str) -> tuple[bytes, int]:
    form = urlencode({"tbl": table, "contains": query, "Submit": "Search"}).encode("ascii")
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
    raise RuntimeError("Catalog retries exhausted")


def load_or_fetch(table: str, batch_index: int, names: list[str]) -> tuple[bytes, dict[str, object], bool]:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    stem = f"{table.casefold()}-{batch_index:03d}"
    page_path = RAW_DIR / f"{stem}.html"
    receipt_path = RAW_DIR / f"{stem}-receipt.json"
    query = " or ".join(f'"{name}"' for name in names)
    query_hash = sha256(query.encode("utf-8"))
    name_hash = sha256("\n".join(names).encode("utf-8"))
    if "--refresh" not in sys.argv and page_path.is_file() and receipt_path.is_file():
        raw = page_path.read_bytes()
        receipt = json.loads(receipt_path.read_text(encoding="utf-8"))
        if (
            receipt.get("querySha256") == query_hash
            and receipt.get("queriedNamesSha256") == name_hash
            and receipt.get("responseSha256") == sha256(raw)
        ):
            return raw, receipt, True

    raw, http_status = request_page(table, query)
    decoded = raw.decode("utf-8", errors="replace")
    result_count_match = re.search(r"\[\s*(\d+)\s*\]\s*records", decoded, flags=re.IGNORECASE)
    if http_status != 200 or not result_count_match:
        raise RuntimeError(f"Catalog {table} batch {batch_index} had no valid search result summary")
    version = re.search(
        r"Online Version,\s*Updated\s+(.+?)\s+Search Eschmeyer's Catalog",
        plain_text(decoded),
        flags=re.IGNORECASE,
    )
    receipt: dict[str, object] = {
        "table": table,
        "url": CATALOG_URL,
        "httpStatus": http_status,
        "query": query,
        "querySha256": query_hash,
        "queriedNames": names,
        "queriedNamesSha256": name_hash,
        "reportedResultCount": int(result_count_match.group(1)),
        "catalogOnlineHeader": version.group(1).strip() if version else None,
        "retrievedAtUtc": datetime.now(timezone.utc).isoformat(),
        "byteLength": len(raw),
        "responseSha256": sha256(raw),
        "gitIgnored": True,
    }
    page_path.write_bytes(raw)
    receipt_path.write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    return raw, receipt, False


def summarize_search_table(
    table: str,
    records: list[dict[str, object]],
) -> tuple[dict[str, list[dict[str, str | None]]], list[dict[str, object]], dict[str, int]]:
    by_target = {normalize(record["scientificname"]): [] for record in records}
    batch_summaries: list[dict[str, object]] = []
    version_headers: Counter[str] = Counter()
    for index, batch in enumerate(make_batches(records), start=1):
        names = [str(record["scientificname"]) for record in batch]
        query = " or ".join(f'"{name}"' for name in names)
        if len(query) > MAX_QUERY_LENGTH:
            raise RuntimeError(f"Catalog query exceeds the form limit ({len(query)} characters)")
        raw, receipt, was_cached = load_or_fetch(table, index, names)
        parsed = parse_result_blocks(raw.decode("utf-8", errors="replace"), table)
        if len(parsed) != int(receipt["reportedResultCount"]):
            raise RuntimeError(
                f"Catalog {table} batch {index} incomplete: "
                f"page reports {receipt['reportedResultCount']} records, parser found {len(parsed)}"
            )
        batch_names = {normalize(name) for name in names}
        for result in parsed:
            result_name = normalize(result.get("name"))
            if result_name in batch_names:
                by_target[result_name].append(result)
        version = str(receipt.get("catalogOnlineHeader") or "MISSING")
        version_headers[version] += 1
        batch_summaries.append(
            {
                "batch": index,
                "table": table,
                "targetCount": len(names),
                "reportedResultCount": receipt["reportedResultCount"],
                "parsedResultCount": len(parsed),
                "cached": was_cached,
                "responseSha256": receipt["responseSha256"],
            }
        )
        print(
            f"Catalog {table} batch {index}/{len(make_batches(records))}: "
            f"{len(names)} targets; {len(parsed)} results; cached={was_cached}",
            flush=True,
        )
        time.sleep(0.35)
    return by_target, batch_summaries, dict(sorted(version_headers.items()))


def target_counts(records: list[dict[str, object]], by_target: dict[str, list[dict[str, str | None]]]) -> dict[str, object]:
    outcomes: Counter[str] = Counter()
    statuses: Counter[str] = Counter()
    for record in records:
        matches = by_target[normalize(record["scientificname"])]
        if not matches:
            outcomes["no-exact-catalog-record"] += 1
        elif len(matches) > 1:
            outcomes["multiple-exact-catalog-records"] += 1
        else:
            outcomes["single-exact-catalog-record"] += 1
            statuses[status_category(matches[0]["status"])] += 1
    return {
        "targetCount": len(records),
        "outcomeCounts": dict(sorted(outcomes.items())),
        "singleExactRecordStatusCounts": dict(sorted(statuses.items())),
    }


def main() -> None:
    targets, current_by_id = load_targets()
    rank_groups: dict[str, list[dict[str, object]]] = defaultdict(list)
    for target in targets:
        rank_groups[str(target["rank"])].append(target)
    search_ranks = {
        "Species": rank_groups["Species"],
        "Genus": rank_groups["Genus"],
    }
    by_rank: dict[str, dict[str, list[dict[str, str | None]]]] = {}
    batch_summaries: list[dict[str, object]] = []
    version_headers: Counter[str] = Counter()
    rank_summaries: dict[str, dict[str, object]] = {}
    for table, records in search_ranks.items():
        exact, batches, headers = summarize_search_table(table, records)
        by_rank[table] = exact
        batch_summaries.extend(batches)
        version_headers.update(headers)
        rank_summaries[table] = target_counts(records, exact)

    parser = VisibleText()
    class_raw = CLASSIFICATION_HTML.read_bytes()
    parser.feed(class_raw.decode("utf-8", errors="replace"))
    visible = re.sub(r"\s+", " ", html.unescape(" ".join(parser.parts)))
    classification_entries = {
        (rank.casefold(), name.casefold())
        for rank, name in re.findall(r"\b(Family|Subfamily)\s+([A-Za-z][A-Za-z-]+)", visible)
    }
    subfamily_targets = rank_groups["Subfamily"]
    subfamily_matches = sum(
        ("subfamily", normalize(record["scientificname"])) in classification_entries
        for record in subfamily_targets
    )
    rank_summaries["Subfamily"] = {
        "targetCount": len(subfamily_targets),
        "exactNameAndRankMatches": subfamily_matches,
        "unmatched": len(subfamily_targets) - subfamily_matches,
    }

    outcome_by_rank = {
        rank: rank_summaries[rank]
        for rank in ("Species", "Genus", "Subfamily")
    }
    exact_targets = (
        sum(
            1
            for rank in ("Species", "Genus")
            for result_list in by_rank[rank].values()
            if result_list
        )
        + subfamily_matches
    )
    query_digest = sha256(
        "\n".join(
            f"{record['rank']}|{record['scientificname']}|{record['AphiaID']}"
            for record in targets
        ).encode("utf-8")
    )
    raw_manifest = {
        "schemaVersion": 1,
        "catalogVersionHeaders": dict(sorted(version_headers.items())),
        "batchCount": len(batch_summaries),
        "batches": batch_summaries,
        "classificationFileSha256": sha256(class_raw),
        "targetSetSha256": query_digest,
        "resultAccountingPassed": True,
    }
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    raw_manifest_path = RAW_DIR / "manifest.json"
    raw_manifest_path.write_text(json.dumps(raw_manifest, indent=2) + "\n", encoding="utf-8")

    refresh_review_path = "data/research/philippines/national/reviews/calabarzon-worms-nonaccepted-refresh-20261202.json"
    refresh_review_bytes = WORMS_REVIEW.read_bytes()
    review = {
        "schemaVersion": 1,
        "reviewId": "calabarzon-worms-targets-catalog-review-20261202",
        "reviewedOn": "2026-12-02",
        "phaseId": "L1",
        "regionId": "0400000000",
        "regionName": "Region IV-A (CALABARZON)",
        "status": "exact-Catalog-crosscheck-for-current-WoRMS-targets;aggregate-nomenclature-review;research-only",
        "question": "Do the 24 accepted WoRMS targets for the CALABARZON non-accepted-name queue have exact matching entries in the same-rank Catalog of Fishes records?",
        "sourceIds": ["worms-aphia-rest-api", "calacademy-catalog-classification"],
        "inputArtifacts": ["national/reviews/calabarzon-worms-nonaccepted-refresh-20261202.json"],
        "inputs": [
            {
                "path": refresh_review_path,
                "sha256": sha256(refresh_review_bytes),
                "gitIgnored": False,
            },
            {
                "path": "data/research/philippines/raw/national/calabarzon-worms-targets-catalog-20261202/manifest.json",
                "sha256": sha256(raw_manifest_path.read_bytes()),
                "gitIgnored": True,
            },
        ],
        "method": {
            "authority": "Eschmeyer's Catalog of Fishes species/genus search and hierarchical classification, California Academy of Sciences",
            "speciesSearchUrl": CATALOG_URL,
            "speciesInstructions": SPECIES_HELP_URL,
            "genusInstructions": GENUS_HELP_URL,
            "classificationUrl": CLASSIFICATION_URL,
            "catalogProjectPage": PROJECT_URL,
            "classificationVersion": "2026-10-20",
            "searchPageVersionHeaders": dict(sorted(version_headers.items())),
            "queryConstruction": "Exact quoted accepted WoRMS target names grouped by same rank with Catalog-documented OR syntax; queries are bounded to the search form length.",
            "resultCompleteness": "Every result page was parsed only when its displayed record count equaled the parsed result-block count.",
            "exactEntryPolicy": "Only Catalog result headings exactly equal to the current WoRMS target name are counted. Non-exact substring matches are excluded.",
            "targetRanks": {rank: len(rank_groups[rank]) for rank in ("Species", "Genus", "Subfamily")},
            "targetSetSha256": query_digest,
            "batchCount": len(batch_summaries),
            "resultBatches": batch_summaries,
            "targetOutcomeCountsByRank": outcome_by_rank,
            "trackedTaxonNameDisclosure": False,
        },
        "findings": {
            "currentWoRMSTargetsCrosschecked": len(targets),
            "exactCatalogNameAndRankMatches": exact_targets,
            "outcomesByRank": outcome_by_rank,
            "catalogSearchStatusCountsForSingleExactRecordsByRank": {
                rank: values.get("singleExactRecordStatusCounts", {})
                for rank, values in rank_summaries.items()
                if rank in {"Species", "Genus"}
            },
            "currentWoRMSTargetsWithoutExactCatalogRecord": sum(
                values.get("outcomeCounts", {}).get("no-exact-catalog-record", 0)
                for rank, values in rank_summaries.items()
                if rank in {"Species", "Genus"}
            )
            + rank_summaries["Subfamily"]["unmatched"],
            "currentWoRMSTargetsWithMultipleExactCatalogRecords": sum(
                values.get("outcomeCounts", {}).get("multiple-exact-catalog-records", 0)
                for rank, values in rank_summaries.items()
                if rank in {"Species", "Genus"}
            ),
            "specimenOrOccurrenceIdentitiesResolved": 0,
            "speciesPromotions": 0,
            "appRowsAdded": 0,
            "interpretation": "Exact same-rank Catalog entries corroborate only a nomenclatural label. They do not validate the source publisher's determination, connect an OBIS record to a physical specimen, or establish a CALABARZON occurrence.",
            "unresolvedHandling": "Keep any no-match or multi-record target unresolved. Even a single valid Catalog entry does not independently verify the WoRMS synonym/rank relationship or the original specimen.",
        },
        "reuseConditions": {
            "catalogTerms": "No separate Catalog content-reuse license or permission to redistribute search text was verified.",
            "trackedContent": "The review contains only aggregate match/status counts and a target-set digest; it omits all taxon names, IDs, and copied Catalog text.",
            "rawContent": "Exact target names, complete Catalog pages, and per-query receipts remain in Git-ignored local storage.",
            "publicationApproval": False,
        },
        "limitations": [
            "Catalog search is a secondary nomenclatural source, not a Philippine regional checklist or occurrence source.",
            "WoRMS target status and Catalog name status may differ; the two authorities are summarized separately rather than forced into a single accepted-name assertion.",
            "The Catalog search results do not establish physical identity for any CAS record.",
            "Two source records have no current WoRMS accepted-name pointer and are outside this 24-target comparison.",
            "The eight genus labels with multiple exact Catalog records remain a separate ambiguity queue.",
        ],
        "nextActions": [
            "Review the two WoRMS records without accepted-name pointers and the eight multiply matched genus labels using direct source citations or authoritative taxonomic references.",
            "Keep all record-name and occurrence relationships research-only until locality, date, original determination, and reuse evidence are independently resolved.",
        ],
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(review, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(
        f"Targets: {len(targets)}; exact Catalog name/rank matches: {exact_targets}; "
        f"species outcomes={json.dumps(rank_summaries['Species'])}; "
        f"genus outcomes={json.dumps(rank_summaries['Genus'])}; "
        f"subfamily matches={subfamily_matches}/{len(subfamily_targets)}; app rows added=0.",
        flush=True,
    )
    print(f"Review: {OUTPUT.relative_to(ROOT).as_posix()}", flush=True)


if __name__ == "__main__":
    main()
