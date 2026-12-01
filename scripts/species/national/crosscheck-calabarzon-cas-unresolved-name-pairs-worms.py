"""Secondary exact-name WoRMS check for ten held CALABARZON CAS name pairs."""

from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path


ROOT = Path(__file__).resolve().parents[3]
RESEARCH = ROOT / "data" / "research" / "philippines"
FOLLOWUP_PATH = RESEARCH / "national" / "reviews" / "calabarzon-cas-direct-taxonomy-record-followup-20261201.json"
CROSSWALK_PATH = RESEARCH / "national" / "reviews" / "calabarzon-cas-taxonomy-name-crosswalk-20261201.json"
RAW_DIR = RESEARCH / "raw" / "national" / "calabarzon-cas-unresolved-name-pairs-worms-20261202"
RAW_PATH = RAW_DIR / "aphia-exact-name-responses.json"
OUTPUT_PATH = RESEARCH / "national" / "reviews" / "calabarzon-cas-unresolved-name-pairs-worms-review-20261202.json"
API_ROOT = "https://www.marinespecies.org/rest"
API_DOCS = "https://www.marinespecies.org/rest/"
TERMS_URL = "https://www.marinespecies.org/about.php"
CAS_SOURCE_ID = "calacademy-cas-ichthyology-gbif-dataset-efh2ib"
WORMS_SOURCE_ID = "worms-aphia-rest-api"


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def exact_query_url(name: str) -> str:
    return f"{API_ROOT}/AphiaRecordsByName/{urllib.parse.quote(name, safe='')}?like=false&marine_only=false"


def fetch(name: str) -> dict:
    url = exact_query_url(name)
    request = urllib.request.Request(
        url,
        headers={"Accept": "application/json", "User-Agent": "BangwitResearch/1.0"},
    )
    try:
        with urllib.request.urlopen(request, timeout=45) as response:
            raw = response.read()
            return {
                "queriedName": name,
                "httpStatus": response.status,
                "responseBytes": len(raw),
                "url": url,
                "body": json.loads(raw.decode("utf-8")),
            }
    except urllib.error.HTTPError as error:
        raw = error.read()
        try:
            body = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            body = {"error": raw.decode("utf-8", "replace")[:500]}
        return {
            "queriedName": name,
            "httpStatus": error.code,
            "responseBytes": len(raw),
            "url": url,
            "body": body,
        }


def exact_records(result: dict) -> list[dict]:
    body = result.get("body")
    records = body if isinstance(body, list) else [body] if isinstance(body, dict) else []
    name = str(result.get("queriedName", "")).strip().casefold()
    return [
        item for item in records
        if isinstance(item, dict)
        and str(item.get("scientificname", "")).strip().casefold() == name
    ]


def record_summary(record: dict) -> dict:
    status = str(record.get("status") or "").strip()
    accepted_name = record.get("scientificname") if status.casefold() == "accepted" else record.get("valid_name")
    return {
        "matchedScientificName": record.get("scientificname"),
        "status": status or None,
        "acceptedNameTarget": accepted_name,
        "aphiaId": record.get("AphiaID"),
        "validAphiaId": record.get("valid_AphiaID"),
        "rank": record.get("rank"),
        "isMarine": record.get("isMarine"),
        "recordUrl": record.get("url"),
    }


def main() -> None:
    followup = json.loads(FOLLOWUP_PATH.read_text(encoding="utf-8"))
    unresolved_pairs = [
        pair for pair in followup.get("catalogRecordFollowups", [])
        if pair.get("directRecordEvidenceAssessment") == "no-sufficient-direct-record-linkage"
    ]
    if len(unresolved_pairs) != 10:
        raise RuntimeError(f"Expected ten unresolved name pairs from the pinned CAS follow-up; found {len(unresolved_pairs)}")
    queried_names = list(dict.fromkeys(
        name for pair in unresolved_pairs for name in (pair["sourceName"], pair["indexedName"])
    ))

    if RAW_PATH.exists():
        raw_bytes = RAW_PATH.read_bytes()
        results = json.loads(raw_bytes.decode("utf-8"))
        if [item.get("queriedName") for item in results] != queried_names:
            raise RuntimeError("Cached WoRMS name sequence does not match the unresolved pair input")
        cache_used = True
    else:
        RAW_DIR.mkdir(parents=True, exist_ok=True)
        with ThreadPoolExecutor(max_workers=5) as pool:
            results = list(pool.map(fetch, queried_names))
        raw_bytes = (json.dumps(results, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
        RAW_PATH.write_bytes(raw_bytes)
        cache_used = False

    by_name = {result["queriedName"]: result for result in results}
    pairs = []
    counts = {
        "sharedAcceptedNameTarget": 0,
        "differentAcceptedNameTargets": 0,
        "unresolvedOrAmbiguous": 0,
    }
    for pair in unresolved_pairs:
        source_result = by_name[pair["sourceName"]]
        indexed_result = by_name[pair["indexedName"]]
        source_matches = exact_records(source_result)
        indexed_matches = exact_records(indexed_result)
        source_summaries = [record_summary(item) for item in source_matches]
        indexed_summaries = [record_summary(item) for item in indexed_matches]

        relation = "no-exact-or-ambiguous-WoRMS-match"
        source_targets = {
            str(item.get("acceptedNameTarget") or "").strip().casefold()
            for item in source_summaries
            if item.get("acceptedNameTarget")
        }
        indexed_targets = {
            str(item.get("acceptedNameTarget") or "").strip().casefold()
            for item in indexed_summaries
            if item.get("acceptedNameTarget")
        }
        if len(source_summaries) == 1 and len(indexed_summaries) == 1 and len(source_targets) == 1 and len(indexed_targets) == 1:
            if source_targets == indexed_targets:
                relation = "same-WoRMS-accepted-name-target-secondary-nomenclature-only"
                counts["sharedAcceptedNameTarget"] += 1
            else:
                relation = "different-WoRMS-accepted-name-targets-specimen-identity-unresolved"
                counts["differentAcceptedNameTargets"] += 1
        else:
            counts["unresolvedOrAmbiguous"] += 1

        pairs.append({
            "sourceName": pair["sourceName"],
            "indexedName": pair["indexedName"],
            "sourceNameExactMatchCount": len(source_summaries),
            "indexedNameExactMatchCount": len(indexed_summaries),
            "sourceNameRecords": source_summaries,
            "indexedNameRecords": indexed_summaries,
            "woRMSRelation": relation,
        })

    http_failures = [
        {"queriedName": item["queriedName"], "httpStatus": item["httpStatus"]}
        for item in results if item.get("httpStatus") != 200
    ]
    if http_failures:
        raise RuntimeError(f"WoRMS API requests were not all successful; statuses: {http_failures}")

    followup_bytes = FOLLOWUP_PATH.read_bytes()
    crosswalk_bytes = CROSSWALK_PATH.read_bytes()
    report = {
        "schemaVersion": 1,
        "reviewId": "calabarzon-cas-unresolved-name-pairs-worms-review-20261202",
        "reviewedOn": "2026-12-02",
        "phaseId": "L1",
        "regionId": "0400000000",
        "regionName": "Region IV-A (CALABARZON)",
        "status": "ten-CAS-name-pairs-secondary-WoRMS-exact-name-crosscheck;not-specimen-identity;research-only",
        "question": "Does a second, expert-edited marine name register place either side of the ten unresolved CAS/OBIS name pairs under the same accepted name?",
        "sourceIds": [CAS_SOURCE_ID, WORMS_SOURCE_ID],
        "inputArtifacts": [
            FOLLOWUP_PATH.relative_to(RESEARCH).as_posix(),
            CROSSWALK_PATH.relative_to(RESEARCH).as_posix(),
        ],
        "inputs": [
            {"path": FOLLOWUP_PATH.relative_to(ROOT).as_posix(), "sha256": sha256(followup_bytes), "gitIgnored": False},
            {"path": CROSSWALK_PATH.relative_to(ROOT).as_posix(), "sha256": sha256(crosswalk_bytes), "gitIgnored": False},
            {"path": RAW_PATH.relative_to(ROOT).as_posix(), "sha256": sha256(raw_bytes), "gitIgnored": True},
        ],
        "method": {
            "authority": "World Register of Marine Species (WoRMS), expert-edited Aphia taxonomic register",
            "endpoint": f"{API_ROOT}/AphiaRecordsByName/{{ScientificName}}?like=false&marine_only=false",
            "apiDocumentation": API_DOCS,
            "queries": {"unresolvedPairs": len(unresolved_pairs), "uniqueExactNames": len(queried_names), "httpFailures": 0},
            "exactMatchPolicy": "Only exact case-insensitive scientificname equality from the exact-name endpoint is counted. Fuzzy or partial matches are not used. Accepted-name targets are recorded as secondary nomenclatural cross-checks only.",
            "limitation": "WoRMS is not an independent examination of the CAS specimen, label, source record, or original taxonomic determination; it does not establish that the publisher intended the indexed taxon for that specimen.",
            "reuseTerms": "WoRMS text/content is CC BY with attribution; the site states the complete database may not be redistributed absent prior written agreement. Only this bounded name cross-check is recorded; no bulk database copy is made.",
            "cacheUsed": cache_used,
        },
        "findings": {
            "pairsReviewed": len(pairs),
            "pairRelationCounts": counts,
            "pairs": pairs,
            "catalogOfFishesDirectEvidenceStatusChanged": False,
        },
        "interpretation": [
            "A shared WoRMS accepted-name target is secondary nomenclatural context only. It cannot repair the missing direct CAS source-name-history link or establish specimen identity.",
            "Different WoRMS accepted-name targets flag a naming conflict for review; they do not decide which taxon the CAS specimen represents.",
            "Keep CAS and GBIF scientificName strings unchanged in source records. Do not map a name pair into a new occurrence, species assertion, image, or public app row from this cross-check alone.",
        ],
        "decision": {
            "sourceStringsChanged": False,
            "specimenIdentitiesResolved": 0,
            "occurrenceRowsAdded": 0,
            "speciesAssertionsAdded": 0,
            "publicProjectionChanged": False,
            "publicationApproval": False,
            "all72CASBoundaryFlagRecordsRemainResearchOnly": True,
        },
        "limitations": [
            "The queried WoRMS API is a secondary authority; taxonomic registers can differ and change over time.",
            "Aphia exact-name lookup results do not prove a physical specimen's identification or the publisher's historical name usage.",
            "CAS redistribution and publication restrictions documented in the source registry remain applicable.",
        ],
        "nextActions": [
            "Keep all CAS/OBIS mismatches held unless record-specific primary CAS evidence establishes name history and the applicable reuse terms are resolved.",
            "Continue the separate higher-rank/non-accepted WoRMS queue against an explicitly pinned fish checklist; do not treat this ten-pair cross-check as regional fish coverage.",
        ],
    }
    OUTPUT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Unresolved CAS/OBIS pairs checked: {len(pairs)}; shared WoRMS target: {counts['sharedAcceptedNameTarget']}; different targets: {counts['differentAcceptedNameTargets']}; unresolved/ambiguous: {counts['unresolvedOrAmbiguous']}.")
    print("CAS source-name history or specimen identity resolved: 0; all CAS records remain held.")
    print(f"Review: {OUTPUT_PATH.relative_to(ROOT).as_posix()}")


if __name__ == "__main__":
    main()
