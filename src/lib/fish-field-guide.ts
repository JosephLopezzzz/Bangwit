import reviewedTaxa from "../data/field-guide-taxa.json";
import malolos from "../data/bulacan-manila-bay-gbif-evidence.json";
import manila from "../data/manila-bay-shared-gbif-evidence.json";
import molawin from "../data/makiling-gbif-evidence.json";
import pansipit from "../data/pansipit-river-gbif-evidence.json";
import pasig from "../data/pasig-river-species-evidence.json";
import lagunaStudy from "../data/laguna-de-bay-specimen-evidence.json";
import taalMuseum from "../data/taal-cas-gbif-evidence.json";
import diet from "../data/feeding-guides.json";
import type { ExplorerText } from "../types/species-explorer";
import { fieldStudies, type StudyEntry } from "./field-guide-studies";
import { EXPLORER_ASSERTIONS } from "./species-explorer/adapters";
import { isExplorerAssertionEligible } from "./species-explorer/selectors";

export type Habitat = "lakes" | "rivers" | "seas";
export type Place =
  | "laguna"
  | "taal"
  | "palico"
  | "sulu"
  | "tayabas"
  | "manila"
  | "limbones"
  | "cavite-coast"
  | "molawin"
  | "pansipit"
  | "pasig"
  | "san-miguel";
export const placeNames: Record<Place, ExplorerText> = {
  molawin: { en: "Molawin Creek", fil: "Batis ng Molawin" },
  pansipit: { en: "Pansipit River", fil: "Ilog Pansipit" },
  pasig: { en: "Pasig River", fil: "Ilog Pasig" },
  "san-miguel": { en: "San Miguel Bay", fil: "Look ng San Miguel" },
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
  dateType: "published" | "collected" | "sampled";
  correctionUrl?: string;
  itemUrl?: string;
  locator?: ExplorerText;
  samplingPeriod?: ExplorerText;
  locality: string;
  sites: readonly string[];
  credit: string;
  licenseUrl: string | null;
};
const dateLabels: Record<GuideRecord["dateType"], ExplorerText> = {
  published: { en: "Published", fil: "Inilathala" },
  collected: { en: "Collected", fil: "Nakolekta" },
  sampled: { en: "Sampling", fil: "Panahon ng pagkuha ng sampol" },
};
export function recordDate(record: GuideRecord, lang: keyof ExplorerText) {
  if (!record.year) return "";
  return dateLabels[record.dateType][lang] + " " + (record.samplingPeriod?.[lang] ?? record.year);
}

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
type TaxonReview = {
  id: string;
  authority: string;
  common?: ExplorerText;
  aliases?: string[];
  sections?: string[];
  nameSource?: { page: number; region: string };
};
const reviews: Record<string, TaxonReview> = reviewedTaxa;

export function taxonSource(fish: GuideFish) {
  const review = reviews[fish.name];
  if (!review || review.id !== fish.id) return;
  const [authority, key] = review.authority.split(":");
  return {
    label: authority === "worms" ? "WoRMS" : "GBIF",
    url:
      authority === "worms"
        ? "https://www.marinespecies.org/aphia.php?p=taxdetails&id=" + key
        : "https://www.gbif.org/species/" + key,
    nameSource: review.nameSource,
  };
}

const catalog = new Map<string, GuideFish>();
for (const row of EXPLORER_ASSERTIONS) {
  if (!isExplorerAssertionEligible(row, { kind: "country", id: "philippines" })) continue;
  if (reviews[row.taxon.scientificName]?.authority !== row.taxon.id) continue;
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
    itemUrl: row.itemUrl,
    locator: row.locator,
    source: row.source.title,
    url: row.source.url,
    credit: row.source.citation,
    licenseUrl: row.source.licenseUrl,
    dateType: specimen ? "collected" : "published",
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
const sardine: GuideFish = {
  id: "worms:272273",
  name: "Sardinella lemuru",
  common: { en: "Bali sardine", fil: "Tamban" },
  aliases: ["Tamban", "Bali sardine"],
  records: [
    {
      place: "sulu",
      habitat: "seas",
      region: null,
      dateType: "sampled",
      year: "2008–2012",
      locator: { en: "Abstract, p. 183", fil: "Abstrak, p. 183" },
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
      dateType: "sampled",
      year: "2014–2017",
      samplingPeriod: { en: "March 2014 – February 2017", fil: "Marso 2014 – Pebrero 2017" },
      locator: { en: "Section 2.2, p. 230", fil: "Bahagi 2.2, p. 230" },
      kind: { en: "Fishery study", fil: "Pag-aaral sa pangisdaan" },
      source: "Reproductive Biology of Bali Sardines Sardinella lemuru in Tayabas Bay, Quezon, Philippines",
      url: "https://www.nfrdi.da.gov.ph/tpjf/vol30_2/Reproductive%20Biology%20of%20Bali%20Sardines%20Sardinella%20lemuru%20Bleeker%201853%20in%20Tayabas%20Bay%20Quezon%20Philippines.pdf",
      locality: "Tayabas Bay",
      sites: [],
      credit: "Ramos & Roque, The Philippine Journal of Fisheries, 30(2), 229–237 (2023).",
      licenseUrl: null,
    },
  ],
};
catalog.set(sardine.id, sardine);
// An entry must be admitted for this study as well as this taxon.
for (const study of fieldStudies) {
  const review = reviews[study.name];
  if (!review?.sections?.includes(study.section)) continue;
  const entry: GuideFish = catalog.get(review.id) ?? {
    id: review.id,
    name: study.name,
    common: null,
    aliases: [],
    records: [],
  };
  if (entry.name !== study.name) continue;
  catalog.set(entry.id, entry);
  entry.studies ??= [];
  entry.studies.push(study);
}
for (const guide of diet.taxa) {
  const id = "worms:" + guide.aphiaId;
  const review = reviews[guide.scientificName];
  if (review?.authority !== id) continue;
  const entry = catalog.get(review.id) ?? { id, name: guide.scientificName, common: null, aliases: [], records: [] };
  entry.common ??= guide.commonName;
  catalog.set(entry.id, entry);
}
function studyFish(scientificName: string, section: string) {
  const name = scientificName.split(" ").slice(0, 2).join(" ");
  const review = reviews[name];
  if (!review?.sections?.includes(section)) return;
  const fish = catalog.get(review.id);
  return fish?.name === name ? fish : undefined;
}
for (const a of taalMuseum.assertions) {
  const fish = studyFish(a.scientificName, "taal-museum");
  if (!fish) continue;
  for (const raw of a.records) {
    fish.aliases.push(raw.scientificName);
    fish.records.push({
      place: "taal",
      habitat: "lakes",
      region: "CALABARZON",
      kind: { en: "Museum record", fil: "Tala ng museo" },
      dateType: "collected",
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
const lagunaFish = studyFish(lagunaStudy.assertion.scientificName, "laguna");
if (lagunaFish) {
  lagunaFish.records.push({
    place: "laguna",
    habitat: "lakes",
    region: null,
    kind: { en: "Lake specimen · landing record", fil: "Ispesimen mula sa lawa · tala sa daungan" },
    correctionUrl: lagunaStudy.source.corrigendum.url,
    dateType: "collected",
    year: lagunaStudy.assertion.collectionDate.slice(0, 4),
    locality: lagunaStudy.source.corrigendum.correctedLocality,
    sites: [],
    source: lagunaStudy.source.title,
    url: lagunaStudy.source.articleUrl,
    credit: lagunaStudy.source.citation,
    licenseUrl: lagunaStudy.source.licenseUrl,
  });
}
// The museum ID is the release key. Unreviewed rows cannot acquire map coverage.
const museumPlaces: Record<string, { id: string; place: "manila" | "molawin" | "pansipit" }> = {
  "1317449658": { id: "oxyurichthys-microlepis", place: "manila" },
  "1319522719": { id: "drombus-ocyurus", place: "manila" },
  "1321058846": { id: "butis-koilomatodon", place: "manila" },
  "1319034597": { id: "rastrelliger-kanagurta", place: "manila" },
  "2284279207": { id: "encrasicholina-heteroloba", place: "manila" },
  "1057609166": { id: "gulaphallus-mirabilis", place: "molawin" },
  "1057609207": { id: "gulaphallus-mirabilis", place: "molawin" },
  "3426419841": { id: "gulaphallus-mirabilis", place: "molawin" },
  "666702436": { id: "zenarchopterus-gilli", place: "pansipit" },
  "666647455": { id: "ambassis-nalua", place: "pansipit" },
  "666647458": { id: "ambassis-ambassis", place: "pansipit" },
  "666647460": { id: "bathygobius-cyclopterus", place: "pansipit" },
};
function addSpecimen(
  fish: GuideFish | undefined,
  raw: { gbifId: number | string; eventDate?: string | null; catalogNumber: string; license: string },
  locality: string,
  citation: string,
) {
  const reviewed = museumPlaces[raw.gbifId];
  if (!fish || reviewed?.id !== fish.id || raw.license !== "CC0-1.0") return;
  const { place } = reviewed;
  fish.records.push({
    place,
    habitat: place === "manila" ? "seas" : "rivers",
    region: place === "manila" ? null : "CALABARZON",
    source: "GBIF · " + raw.catalogNumber,
    url: "https://www.gbif.org/occurrence/" + raw.gbifId,
    credit: citation,
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    year: raw.eventDate?.slice(0, 4) ?? "",
    dateType: "collected",
    kind: { en: "Museum record", fil: "Tala ng museo" },
    locality,
    sites: [],
  });
}
for (const row of manila.records) {
  addSpecimen(studyFish(row.acceptedScientificName, "manila"), row, row.reportedLocality, manila.dataset.citation);
}
for (const a of malolos.assertions) {
  for (const row of a.records)
    addSpecimen(studyFish(a.scientificName, "malolos"), row, a.reportedLocality, malolos.source.citation);
}
for (const a of pansipit.assertions) {
  for (const row of a.records)
    addSpecimen(studyFish(a.scientificName, "pansipit"), row, a.reportedLocality, pansipit.source.citation);
}
for (const a of molawin.assertions) {
  for (const row of a.records) {
    const dataset = molawin.sources.find((source) => source.id === row.datasetId);
    if (dataset) addSpecimen(studyFish(a.scientificName, "molawin"), row, a.reportedLocality, dataset.citation);
  }
}
const catfish = studyFish(pasig.assertion.acceptedScientificName, "pasig");
if (catfish && pasig.source.license === "CC-BY-4.0") {
  catfish.records.push({
    place: "pasig",
    habitat: "rivers",
    region: null,
    source: pasig.source.title,
    url: pasig.source.articleUrl,
    credit: pasig.source.citation,
    licenseUrl: pasig.source.licenseUrl,
    kind: { en: "Study samples", fil: "Mga sampol sa pag-aaral" },
    dateType: "collected",
    year: pasig.assertion.collectionDate.slice(0, 4),
    locality: pasig.assertion.reportedLocality,
    sites: [],
  });
}
const sulu = sardine.records.find((record) => record.place === "sulu");
if (sulu) catalog.get("rastrelliger-kanagurta")?.records.push(sulu);
catalog.get("worms:218641")?.records.push({
  place: "san-miguel",
  habitat: "seas",
  region: null,
  source: "Fisheries and Biology of Otolithes ruber Catch of Small-scale Fisherfolk in San Miguel Bay, Philippines",
  url: "https://journalarrb.com/index.php/ARRB/article/view/1809",
  credit: "Bergonio (2023), Annual Research & Review in Biology 38(2), 35–51. DOI 10.9734/arrb/2023/v38i230572.",
  licenseUrl: null,
  kind: { en: "Onboard survey", fil: "Sarbey sa bangka" },
  dateType: "sampled",
  year: "2018",
  locality: "San Miguel Bay",
  sites: [],
  locator: { en: "Abstract, p. 35", fil: "Abstrak, p. 35" },
});
for (const fish of catalog.values()) {
  const review = reviews[fish.name];
  if (review?.id !== fish.id) continue;
  if (review.common) fish.common = review.common;
  fish.aliases.push(...(review.aliases ?? []));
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
