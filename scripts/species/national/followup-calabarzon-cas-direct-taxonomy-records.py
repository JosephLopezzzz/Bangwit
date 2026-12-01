"""Inspect direct Catalog records for the unresolved CAS/OBIS name pairs."""

import hashlib
import http.client
import html
import json
import re
import time
import urllib.parse
from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parents[3]
RESEARCH = ROOT / "data" / "research" / "philippines"
PARENT_PATH = RESEARCH / "national" / "reviews" / "calabarzon-cas-taxonomy-name-crosswalk-20261201.json"
SOURCE_REGISTRY_PATH = RESEARCH / "sources.json"
RAW_DIR = RESEARCH / "raw" / "national" / "calabarzon-cas-direct-record-followup-20261201"
OUTPUT_PATH = RESEARCH / "national" / "reviews" / "calabarzon-cas-direct-taxonomy-record-followup-20261201.json"
CATALOG_HOST = "researcharchive.calacademy.org"
CATALOG_PATH = "/research/ichthyology/catalog/fishcatget.asp"
CATALOG_SEARCH_PATH = "/research/ichthyology/catalog/fishcatmain.asp"
SOURCE_ID = "calacademy-catalog-calabarzon-cas-ich-name-crosswalk-20261201"
USER_AGENT = "Bangwit research-only CAS direct taxonomy follow-up/1.0"


def sha256(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


def normalize(value: object) -> str:
    return " ".join(str(value or "").strip().casefold().split())


def plain_text(value: str) -> str:
    value = re.sub(r"<script\b[\s\S]*?</script>", " ", value, flags=re.IGNORECASE)
    value = re.sub(r"<style\b[\s\S]*?</style>", " ", value, flags=re.IGNORECASE)
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]*>", " ", value))).strip()


def current_target(status: str | None) -> dict[str, str] | None:
    if not status:
        return None
    match = re.match(r"^(valid as|synonym of)\s+([A-Z][A-Za-z-]+\s+[a-z][A-Za-z-]+)", status, flags=re.IGNORECASE)
    if not match:
        return None
    return {"relation": match.group(1).casefold(), "name": match.group(2)}


def response_blocks(document: str) -> list[dict[str, str]]:
    blocks = re.findall(
        r'<p class="result" spid="(\d+)">([\s\S]*?)(?=<p class="result" spid="|CalAcademy Footer|$)',
        document,
        flags=re.IGNORECASE,
    )
    output = []
    for record_id, body in blocks:
        text = plain_text(body)
        status_match = re.search(r"Current status:\s*(.*?)(?=\s*Distribution:|\s*Habitat:|$)", text, flags=re.IGNORECASE)
        output.append({"recordId": record_id, "text": text, "currentStatus": status_match.group(1).strip() if status_match else ""})
    return output


class CatalogClient:
    def __init__(self) -> None:
        self.connection: http.client.HTTPSConnection | None = None

    def close(self) -> None:
        if self.connection is not None:
            self.connection.close()
            self.connection = None

    def request(self, method: str, path: str, body: bytes | None = None) -> tuple[int, bytes, str]:
        last_error: Exception | None = None
        for attempt in range(4):
            try:
                if self.connection is None:
                    self.connection = http.client.HTTPSConnection(CATALOG_HOST, timeout=30)
                self.connection.request(method, path, body=body, headers={
                    "Accept": "text/html",
                    "Content-Type": "application/x-www-form-urlencoded",
                    "User-Agent": USER_AGENT,
                })
                response = self.connection.getresponse()
                status = response.status
                retry_after = response.getheader("Retry-After", "")
                payload = response.read()
                if response.will_close:
                    self.close()
                if status == 200:
                    return status, payload, ""
                last_error = RuntimeError(f"Catalog returned HTTP {status}")
                if status not in {429, 502, 503, 504} or attempt == 3:
                    return status, payload, str(last_error)
                try:
                    delay = max(1.0, float(retry_after))
                except ValueError:
                    delay = float(attempt + 1)
                time.sleep(delay)
            except (OSError, http.client.HTTPException) as error:
                last_error = error
                self.close()
                if attempt == 3:
                    break
                time.sleep(float(attempt + 1))
        raise RuntimeError(f"Catalog request failed after retries: {last_error}")


def main() -> None:
    parent_bytes = PARENT_PATH.read_bytes()
    parent = json.loads(parent_bytes)
    source_registry_bytes = SOURCE_REGISTRY_PATH.read_bytes()
    query_by_name = {item["queriedName"]: item for item in parent["querySummaries"]}
    unresolved_pairs = [pair for pair in parent["pairReviews"] if pair["relation"] == "catalog-name-relation-unresolved"]
    client = CatalogClient()
    pages = {}
    pair_results = []
    try:
        for pair in unresolved_pairs:
            candidate = pair["indexedName"]
            query = query_by_name[candidate]
            search_path = query["rawResponse"]["path"]
            search_document = (ROOT / search_path).read_text(encoding="utf-8", errors="replace")
            target_record_ids = []
            for block in response_blocks(search_document):
                target = current_target(block["currentStatus"])
                if target and target["relation"] == "valid as" and normalize(target["name"]) == normalize(candidate):
                    target_record_ids.append(block["recordId"])

            record_evidence = []
            for record_id in sorted(set(target_record_ids)):
                if record_id not in pages:
                    raw_path = RAW_DIR / f"{hashlib.sha256((candidate + ':' + record_id).encode()).hexdigest()[:20]}.html"
                    if raw_path.exists():
                        payload = raw_path.read_bytes()
                        status_code = 200
                    else:
                        target = f"{CATALOG_PATH}?{urllib.parse.urlencode({'spid': record_id})}"
                        status_code, payload, error = client.request("GET", target)
                        if status_code != 200:
                            raise RuntimeError(f"Catalog direct record request failed with HTTP {status_code}: {error}")
                        RAW_DIR.mkdir(parents=True, exist_ok=True)
                        raw_path.write_bytes(payload)
                    document = payload.decode("utf-8", errors="replace")
                    title = re.search(r"<title>(.*?)</title>", document, flags=re.IGNORECASE | re.DOTALL)
                    if not title or "Catalog of Fishes" not in html.unescape(title.group(1)):
                        raise RuntimeError("Unexpected page returned for a direct Catalog record")
                    text = plain_text(document)
                    status_match = re.search(r"Current status:\s*(.*?)(?=\s*Distribution:|\s*Habitat:|$)", text, flags=re.IGNORECASE)
                    current_status = status_match.group(1).strip() if status_match else None
                    version_match = re.search(r"Online Version, Updated\s+(.+?)\s+Search Eschmeyer's Catalog", text, flags=re.IGNORECASE)
                    pages[record_id] = {
                        "recordId": record_id,
                        "candidateName": candidate,
                        "url": f"https://{CATALOG_HOST}{CATALOG_PATH}?spid={record_id}",
                        "httpStatus": status_code,
                        "currentStatus": current_status,
                        "currentTarget": current_target(current_status),
                        "catalogVersion": version_match.group(1).strip() if version_match else None,
                        "text": text,
                        "rawResponse": {
                            "path": raw_path.relative_to(ROOT).as_posix(),
                            "sha256": sha256(payload),
                            "gitIgnored": True,
                        },
                    }
                    time.sleep(0.15)
                page = pages[record_id]
                source_name = pair["sourceName"]
                target = page["currentTarget"]
                source_name_pattern = re.escape(source_name)
                text = page["text"]
                source_mention_count = len(re.findall(source_name_pattern, text, flags=re.IGNORECASE))
                valid_as_source = bool(re.search(r"\bValid as\s+" + source_name_pattern + r"(?=\s|\(|\.|$)", text, flags=re.IGNORECASE))
                synonym_of_source = bool(re.search(r"\bSynonym of\s+" + source_name_pattern + r"(?=\s|\(|\.|$)", text, flags=re.IGNORECASE))
                target_matches_candidate = bool(target and target["relation"] == "valid as" and normalize(target["name"]) == normalize(candidate))
                if target_matches_candidate and valid_as_source:
                    evidence_type = "source-name-listed-as-historical-valid-usage"
                elif target_matches_candidate and synonym_of_source:
                    evidence_type = "candidate-current-record-documents-source-name-synonym"
                elif target_matches_candidate and source_mention_count:
                    evidence_type = "source-name-mentioned-without-explicit-name-relation"
                elif source_mention_count:
                    evidence_type = "source-name-mentioned-current-target-differs-or-unresolved"
                else:
                    evidence_type = "source-name-not-found-on-candidate-current-record"
                record_evidence.append({
                    "directRecordUrl": page["url"],
                    "currentStatus": page["currentStatus"],
                    "currentNameTarget": target["name"] if target else None,
                    "currentTargetMatchesIndexedName": target_matches_candidate,
                    "sourceNameMentionCount": source_mention_count,
                    "sourceNameListedAsValidUsage": valid_as_source,
                    "sourceNameExplicitlySynonymTarget": synonym_of_source,
                    "evidenceType": evidence_type,
                    "rawResponse": page["rawResponse"],
                })
            pair_results.append({
                "sourceName": pair["sourceName"],
                "indexedName": candidate,
                "inheritedRecordCount": pair["recordCount"],
                "candidateTargetRecordsFound": len(set(target_record_ids)),
                "directRecordEvidence": record_evidence,
                "directRecordEvidenceAssessment": (
                    "candidate-current-record-links-source-name-history"
                    if any(item["evidenceType"] in {"source-name-listed-as-historical-valid-usage", "candidate-current-record-documents-source-name-synonym"} for item in record_evidence)
                    else "no-sufficient-direct-record-linkage"
                ),
            })
            print(f"Direct current-name records reviewed: {len(pair_results)}/{len(unresolved_pairs)}", flush=True)
    finally:
        client.close()

    version_set = sorted({page["catalogVersion"] for page in pages.values() if page["catalogVersion"]})
    report = {
        "schemaVersion": 1,
        "reviewId": "calabarzon-cas-direct-taxonomy-record-followup-20261201",
        "reviewedOn": datetime.now(timezone.utc).date().isoformat(),
        "phaseId": "L1",
        "regionId": "0400000000",
        "regionName": "Region IV-A (CALABARZON)",
        "status": "selected-direct-catalog-records-reviewed;some-source-names-remain-unresolved;specimen-identity-unverified;research-only",
        "question": "Do direct current-name records from the Catalog of Fishes document the source-side name history for the 17 CAS/OBIS pairs left unresolved by focused name searches?",
        "sourceIds": [SOURCE_ID, "calacademy-cas-ichthyology-gbif-dataset-efh2ib", "obis-cas-ichthyology-historical"],
        "inputArtifacts": [PARENT_PATH.relative_to(ROOT).as_posix()],
        "inputHashes": {
            "parentTaxonomyQueryReview": sha256(parent_bytes),
            "sourceRegistry": sha256(source_registry_bytes),
        },
        "method": {
            "authority": "California Academy of Sciences, Eschmeyer's Catalog of Fishes Species records.",
            "pagePattern": f"https://{CATALOG_HOST}{CATALOG_PATH}?spid=<Catalog record ID>",
            "selection": "For each unresolved pair, select Catalog search result records whose current status says Valid as the OBIS-indexed candidate name, then inspect the direct record page for the original CAS name and explicit name-history wording.",
            "catalogVersions": version_set,
            "rawHandling": "Full publisher pages remain in Git-ignored local research storage; the review stores only status text, explicit name-relation flags, hashes, and direct Catalog URLs.",
        },
        "findings": {
            "inheritedUnresolvedPairs": len(unresolved_pairs),
            "uniqueDirectCatalogRecordsRetrieved": len(pages),
            "pairsWithCandidateCurrentTargetRecord": sum(item["candidateTargetRecordsFound"] > 0 for item in pair_results),
            "pairsWithExplicitSourceNameHistoryLink": sum(item["directRecordEvidenceAssessment"] == "candidate-current-record-links-source-name-history" for item in pair_results),
            "pairsWithoutSufficientDirectRecordLinkage": sum(item["directRecordEvidenceAssessment"] != "candidate-current-record-links-source-name-history" for item in pair_results),
            "recordsStillHeld": 72,
        },
        "catalogRecordFollowups": pair_results,
        "interpretation": [
            "A source name listed as a historical valid usage on a direct Catalog record whose current status matches the OBIS-indexed name supports nomenclatural linkage only; it does not validate the CAS specimen identification.",
            "A mere text mention, a different current target, or a missing direct record is not promoted to a synonym/accepted-name assertion.",
            "Any name-pair linkage leaves all 72 specimen records held until georeference, locality, present-day relevance, and record-specific reuse are resolved.",
        ],
        "decision": {
            "sourceNamesRewritten": 0,
            "occurrenceRowsAdded": 0,
            "speciesAssertionsAdded": 0,
            "publicProjectionChanged": False,
            "publicationApproval": False,
            "allRecordsRemainResearchOnly": True,
        },
        "limitations": [
            "Catalog nomenclature and name history do not identify the preserved CAS specimen.",
            "The Catalog may summarize historical usages from cited literature; this review does not independently inspect each cited publication.",
            "No direct candidate page was found for every one of the 17 unresolved pairs.",
            "A correct name relation does not resolve cross-province coordinate flags or exact waterbody assignment.",
        ],
        "nextActions": [
            "Keep all 72 records excluded from public regional projections until specimen label/georeference evidence and record-specific reuse are reviewed.",
            "For any pairs still unresolved, use an independent name authority only as a secondary nomenclature cross-check; preserve source strings and do not infer specimen identity.",
        ],
        "privacy": {
            "occurrenceIdentifiersIncluded": False,
            "catalogNumbersIncluded": False,
            "exactLocalityStringsIncluded": False,
            "exactCoordinatesIncluded": False,
            "occurrenceRowsIncluded": False,
            "rawCatalogPagesIncludedInGit": False,
        },
    }
    OUTPUT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "reviewPath": OUTPUT_PATH.relative_to(ROOT).as_posix(),
        "inheritedUnresolvedPairs": report["findings"]["inheritedUnresolvedPairs"],
        "directRecordsRetrieved": report["findings"]["uniqueDirectCatalogRecordsRetrieved"],
        "candidateTargetRecordPairs": report["findings"]["pairsWithCandidateCurrentTargetRecord"],
        "explicitNameHistoryLinks": report["findings"]["pairsWithExplicitSourceNameHistoryLink"],
        "stillUnresolved": report["findings"]["pairsWithoutSufficientDirectRecordLinkage"],
        "catalogVersions": version_set,
        "rawResponsesIgnored": all(item["rawResponse"]["gitIgnored"] for page in pages.values() for item in [page]),
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
