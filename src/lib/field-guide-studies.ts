import angat from "../data/angat-gbif-species-evidence.json";
import malolos from "../data/bulacan-manila-bay-gbif-evidence.json";
import laguna from "../data/laguna-de-bay-specimen-evidence.json";
import makiling from "../data/makiling-gbif-evidence.json";
import manila from "../data/manila-bay-shared-gbif-evidence.json";
import palawan from "../data/palawan-stiphodon-evidence.json";
import pansipit from "../data/pansipit-river-gbif-evidence.json";
import pasig from "../data/pasig-river-species-evidence.json";
import taal from "../data/taal-cas-gbif-evidence.json";
import type { Habitat } from "./fish-field-guide";

// Index only the published assertions already shown in Sources. Held leads and
// inferred coordinates never travel through this catalog index.
export type StudyEntry = { section: string; habitat: Habitat; name: string; water: string };

export function studyReference(study: StudyEntry) {
  if (study.section === "angat") {
    const row = angat.assertions[0].records[0];
    return { title: "CAS · " + row.catalogNumber + " · " + row.eventDate, url: row.url };
  }
  if (study.section === "palawan") {
    const observations =
      study.name === palawan.speciesNameAsPublished
        ? palawan.assertions.map((row) => row.locality.split(",")[0])
        : palawan.additionalSpeciesObservations
            .filter((row) => row.speciesName === study.name)
            .map((row) => row.locality.split(";")[0]);
    return {
      title: "Maeda & Palla (2015)",
      url: palawan.source.articleUrl,
      areas: [...new Set(observations)].join(" · "),
    };
  }
}
function index(section: string, habitat: Habitat, water: string, names: string[]): StudyEntry[] {
  return Array.from(new Set(names.map((name) => name.split(" ").slice(0, 2).join(" ")))).map((name) => ({
    section,
    habitat,
    water,
    name,
  }));
}
export const fieldStudies = [
  ...index(
    "angat",
    "rivers",
    "Angat Dam / Angat River",
    angat.assertions.map((r) => r.scientificName),
  ),
  ...index(
    "malolos",
    "seas",
    "Manila Bay · Malolos",
    malolos.assertions.map((r) => r.scientificName),
  ),
  ...index("laguna", "lakes", "Laguna de Bay", [laguna.assertion.scientificName]),
  ...index(
    "molawin",
    "rivers",
    "Molawin Creek",
    makiling.assertions.map((r) => r.scientificName),
  ),
  ...index(
    "manila",
    "seas",
    "Manila Bay",
    manila.records.map((r) => r.acceptedScientificName),
  ),
  ...index(
    "pansipit",
    "rivers",
    "Pansipit River",
    pansipit.assertions.map((r) => r.scientificName),
  ),
  ...index("pasig", "rivers", "Pasig River", [pasig.assertion.acceptedScientificName]),
  ...index(
    "taal-museum",
    "lakes",
    "Taal Lake",
    taal.assertions.map((r) => r.scientificName),
  ),
  ...index("palawan", "rivers", "Palawan", [
    palawan.speciesNameAsPublished,
    ...palawan.additionalSpeciesObservations.map((r) => r.speciesName),
  ]),
];
