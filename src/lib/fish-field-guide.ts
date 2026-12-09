import lagunaStudy from "../data/laguna-de-bay-specimen-evidence.json";
import taalMuseum from "../data/taal-cas-gbif-evidence.json";
import diet from "../data/feeding-guides.json";
import type { ExplorerText } from "../types/species-explorer";
import { fieldStudies, type StudyEntry } from "./field-guide-studies";
import { EXPLORER_ASSERTIONS } from "./species-explorer/adapters";
import { isExplorerAssertionEligible } from "./species-explorer/selectors";

export type Habitat = "lakes" | "rivers" | "seas";
export type Place = "laguna" | "taal" | "palico" | "sulu" | "tayabas" | "manila" | "limbones" | "cavite-coast";
export const placeNames: Record<Place, ExplorerText> = {
  laguna: { en: "Laguna de Bay", fil: "Laguna de Bay" },
  taal: { en: "Taal Lake", fil: "Lawa ng Taal" },
  palico: { en: "Palico–Lian River", fil: "Ilog Palico–Lian" },
  sulu: { en: "Sulu Sea", fil: "Dagat Sulu" },
  tayabas: { en: "Tayabas Bay", fil: "Look ng Tayabas" },
  manila: { en: "Manila Bay", fil: "Look ng Maynila" },
  limbones: { en: "Limbones Cove", fil: "Limbones Cove" },
  "cavite-coast": { en: "Cavite coast", fil: "Baybayin ng Cavite" },
};
export const habitatNames: Record<Habitat, ExplorerText> = {
  seas: { en: "Seas", fil: "Dagat" },
  lakes: { en: "Lakes", fil: "Lawa" },
  rivers: { en: "Rivers & streams", fil: "Ilog at sapa" },
};
export type GuideRecord = {
  place: Place;
  habitat: Habitat;
  region: string | null;
  source: string;
  url: string;
  kind: ExplorerText;
  year: string;
  locality: string;
  sites: readonly string[];
  credit: string;
  licenseUrl: string | null;
};
export type GuideFish = {
  id: string;
  name: string;
  common: ExplorerText | null;
  studies?: StudyEntry[];
  aliases: string[];
  records: GuideRecord[];
};
const placesByScope: Record<string, Place> = {
  "ph-wb-limbones-cove": "limbones",
  "ph-wb-manila-bay": "manila",
  "ph-wb-taal-lake": "taal",
  "ph-wb-palico-lian-river": "palico",
};
const catalog = new Map<string, GuideFish>();
for (const row of EXPLORER_ASSERTIONS) {
  if (!isExplorerAssertionEligible(row, { kind: "country", id: "philippines" })) continue;
  const scope = row.eligibleScopes.find((s) => s.kind === "waterbody" && isExplorerAssertionEligible(row, s));
  const place = scope ? placesByScope[scope.id] : row.batchId.startsWith("cavite-") ? "cavite-coast" : undefined;
  if (!place) continue;
  const entry: GuideFish = catalog.get(row.taxon.id) ?? {
    id: row.taxon.id,
    name: row.taxon.scientificName,
    common: row.commonName,
    aliases: [],
    records: [],
  };
  entry.aliases.push(row.recordedName);
  const specimen = row.evidenceKind === "historical-specimen";
  const lake = place === "taal";
  entry.records.push({
    place,
    habitat: lake ? "lakes" : place === "palico" ? "rivers" : "seas",
    region: row.eligibleScopes.some(
      (s) => s.kind === "region" && s.id === "map-region:iv-a" && isExplorerAssertionEligible(row, s),
    )
      ? "CALABARZON"
      : null,
    source: row.source.title,
    url: row.source.url,
    credit: row.source.citation,
    licenseUrl: row.source.licenseUrl,
    year: (specimen ? row.observedOn : row.source.publicationDate)?.slice(0, 4) ?? "",
    kind: specimen
      ? { en: "Museum record", fil: "Tala ng museo" }
      : lake
        ? { en: "Published checklist", fil: "Listahan sa pag-aaral" }
        : { en: "Published river survey", fil: "Sarbey sa ilog" },
    locality: row.reportedLocality,
    sites: row.siteLabels,
  });
  catalog.set(entry.id, entry);
}

// Two independent published summaries. Place precision is sea/bay only; dates are sampling periods.
catalog.set("worms:272273", {
  id: "worms:272273",
  name: "Sardinella lemuru",
  common: { en: "Bali sardine", fil: "Tamban" },
  aliases: ["Tamban", "Bali sardine"],
  records: [
    {
      place: "sulu",
      habitat: "seas",
      region: null,
      year: "2008–2012",
      kind: { en: "Fishery survey", fil: "Sarbey sa pangisdaan" },
      source: "Assessment of Small Pelagic Species Landed in ARMM, Sulu Sea",
      url: "https://doi.org/10.31398/tpjf/25.1.2017C0016",
      locality: "Sulu Sea",
      sites: [],
      credit: "The Philippine Journal of Fisheries, 25(1), 183–192 (2018).",
      licenseUrl: null,
    },
    {
      place: "tayabas",
      habitat: "seas",
      region: "CALABARZON",
      year: "2014–2016",
      kind: { en: "Fishery study", fil: "Pag-aaral sa pangisdaan" },
      source: "Reproductive Biology of Bali Sardines Sardinella lemuru in Tayabas Bay, Quezon, Philippines",
      url: "https://www.nfrdi.da.gov.ph/tpjf/vol30_2/Reproductive%20Biology%20of%20Bali%20Sardines%20Sardinella%20lemuru%20Bleeker%201853%20in%20Tayabas%20Bay%20Quezon%20Philippines.pdf",
      locality: "Tayabas Bay, Quezon",
      sites: [],
      credit: "Ramos & Roque, The Philippine Journal of Fisheries, 30(2), 229–237 (2023).",
      licenseUrl: null,
    },
  ],
});
// Match reviewed binomials across existing study displays. Keep the originals
// accessible at their section, without granting additional geographic scopes.
for (const study of fieldStudies) {
  const dietEntry = diet.taxa.find((d) => d.scientificName === study.name);
  let entry = [...catalog.values()].find((f) => f.name === study.name);
  if (!entry) {
    const id = dietEntry ? "worms:" + dietEntry.aphiaId : study.name.toLowerCase().replaceAll(" ", "-");
    entry = { id, name: study.name, common: dietEntry?.commonName ?? null, aliases: [], records: [] };
    catalog.set(id, entry);
  }
  entry.studies ??= [];
  entry.studies.push(study);
}
for (const guide of diet.taxa) {
  const id = "worms:" + guide.aphiaId;
  if (![...catalog.values()].some((f) => f.name === guide.scientificName)) {
    catalog.set(id, { id, name: guide.scientificName, common: guide.commonName, aliases: [], records: [] });
  }
}
// These archived records have independently reviewed named-lake associations.
for (const a of taalMuseum.assertions) {
  const fish = [...catalog.values()].find((f) => f.name === a.scientificName.split(" ").slice(0, 2).join(" "));
  if (!fish) continue;
  for (const raw of a.records) {
    fish.aliases.push(raw.scientificName);
    fish.records.push({
      place: "taal",
      habitat: "lakes",
      region: "CALABARZON",
      kind: { en: "Museum record", fil: "Tala ng museo" },
      year: raw.eventDate?.slice(0, 4) ?? "",
      locality: a.reportedLocalities.join(" · "),
      sites: [],
      source: taalMuseum.source.title,
      url: raw.url,
      credit: taalMuseum.source.citation,
      licenseUrl: taalMuseum.source.licenseUrl,
    });
  }
}
const lagunaFish = [...catalog.values()].find(
  (f) => f.name === lagunaStudy.assertion.scientificName.split(" ").slice(0, 2).join(" "),
);
if (lagunaFish) {
  lagunaFish.records.push({
    place: "laguna",
    habitat: "lakes",
    region: null,
    kind: { en: "Lake specimen · landing record", fil: "Ispesimen mula sa lawa · tala sa daungan" },
    year: lagunaStudy.assertion.collectionDate.slice(0, 4),
    locality: "Brgy. Calahan, Cardona, Rizal",
    sites: [],
    source: lagunaStudy.source.title,
    url: lagunaStudy.source.articleUrl,
    credit: lagunaStudy.source.citation,
    licenseUrl: lagunaStudy.source.licenseUrl,
  });
}
export const guideFish = Array.from(catalog.values());
export function fishDiet(fish: GuideFish) {
  return diet.taxa.find((item) => "worms:" + item.aphiaId === fish.id && item.scientificName === fish.name);
}
export function findFish(query: string, habitat: Habitat | null) {
  const norm = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase();
  const term = norm(query);
  return guideFish.filter(
    (fish) =>
      (!habitat ||
        fish.records.some((r) => r.habitat === habitat) ||
        fish.studies?.some((s) => s.habitat === habitat)) &&
      [fish.name, fish.common?.en, fish.common?.fil, ...fish.aliases].some((n) => n && norm(n).includes(term)),
  );
}
