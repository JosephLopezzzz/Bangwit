/** Public explorer DTOs. Historical assertions are never current-presence or catchability claims. */
export type ExplorerText = { en: string; fil: string };
export type ExplorerScopeKind = "country" | "region" | "province" | "waterbody";
export type ExplorerScope = { kind: ExplorerScopeKind; id: string };
export type ExplorerWaterType = "freshwater" | "saltwater" | "mixed";
export type ExplorerSpeciesGroup = "fish" | "crustacean" | "mollusk" | "unknown";
export type ExplorerTaxon = {
  id: string;
  authority: "worms" | "gbif" | "col-xr" | "catalog-of-fishes";
  authorityId: string;
  scientificName: string;
  rank: "species" | "genus" | "family" | "unknown";
  taxonomyUrl: string;
  reviewStatus: "reviewed" | "unreviewed";
};
export type ExplorerSource = {
  id: string;
  title: string;
  citation: string;
  url: string;
  license: string | null;
  licenseUrl: string | null;
  permissionType: string | null;
  publicationDate: string | null;
};
export type ExplorerAssertion = {
  id: string;
  batchId: string;
  releaseStatus: "eligible" | "held";
  rightsStatus: "eligible" | "held";
  taxon: ExplorerTaxon;
  recordedName: string;
  group: ExplorerSpeciesGroup;
  waterTypes: readonly ExplorerWaterType[];
  commonName: ExplorerText | null;
  evidenceKind: "historical-specimen" | "literature-checklist" | "survey-table";
  source: ExplorerSource;
  itemUrl?: string;
  locator?: ExplorerText;
  observedOn: string | null;
  reviewedOn: string;
  reportedLocality: string;
  localityPrecision: "broad-locality" | "named-waterbody" | "marked-survey-sites";
  siteLabels: readonly string[];
  eligibleScopes: readonly ExplorerScope[];
  limitations: readonly ExplorerText[];
  currentPresence: false;
  coordinates: null;
};
