import releaseRegistry from "../../data/species-explorer-release-registry.json" with { type: "json" };
import type { ExplorerAssertion, ExplorerScope } from "../../types/species-explorer";

function sameScope(a: ExplorerScope, b: ExplorerScope) {
  return a.kind === b.kind && a.id === b.id;
}

export function isExplorerAssertionEligible(assertion: ExplorerAssertion, scope: ExplorerScope) {
  const batch = releaseRegistry.batches.find(
    (item) => item.batchId === assertion.batchId && item.decision === "eligible-existing-public-scope",
  );
  const record = batch?.records.find(
    (item) =>
      item.assertionId === assertion.id &&
      item.authority === assertion.taxon.authority &&
      item.acceptedId === assertion.taxon.authorityId &&
      item.scientificName === assertion.taxon.scientificName,
  );
  return (
    Boolean(
      record &&
        batch?.sourceId === assertion.source.id &&
        record.eligibleScopes.some((candidate) => candidate.kind === scope.kind && candidate.id === scope.id),
    ) &&
    assertion.releaseStatus === "eligible" &&
    assertion.rightsStatus === "eligible" &&
    assertion.currentPresence === false &&
    assertion.coordinates === null &&
    assertion.taxon.reviewStatus === "reviewed" &&
    assertion.taxon.rank === "species" &&
    assertion.taxon.id === `${assertion.taxon.authority}:${assertion.taxon.authorityId}` &&
    assertion.eligibleScopes.some((candidate) => sameScope(candidate, scope))
  );
}

