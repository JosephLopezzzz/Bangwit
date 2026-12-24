import type { Language } from "./types";

/**
 * Display-time label resolvers for stored fields.
 * Stored database values remain untampered ("Hindi alam", "Released", etc.),
 * but are rendered cleanly according to current user language.
 */

export function getHabitatLabel(value: string | undefined, lang: Language): string {
  if (!value) return lang === "fil" ? "Uri ng tubig hindi naitala" : "Water type not recorded";
  const normalized = value.trim().toLowerCase();

  switch (normalized) {
    case "saltwater":
    case "dagat":
      return lang === "fil" ? "Dagat" : "Sea";
    case "lake":
      return lang === "fil" ? "Lawa" : "Lake";
    case "river":
      return lang === "fil" ? "Ilog" : "River";
    case "freshwater":
    case "ilog o lawa":
      return lang === "fil" ? "Ilog o lawa" : "River or lake";
    case "brackish":
    case "halo ng alat at tabang":
      return lang === "fil" ? "Halo ng alat at tabang" : "Brackish";
    case "hindi alam":
    case "unknown":
      return lang === "fil" ? "Hindi alam" : "Unknown";
    default:
      return value;
  }
}

export function getDispositionLabel(value: string | undefined, lang: Language): string {
  if (!value) return lang === "fil" ? "Hindi naitala" : "Not recorded";
  const normalized = value.trim().toLowerCase();

  switch (normalized) {
    case "released":
      return lang === "fil" ? "Pinakawalan" : "Released";
    case "kept":
      return lang === "fil" ? "Itinabi" : "Kept";
    case "not recorded":
      return lang === "fil" ? "Hindi naitala" : "Not recorded";
    default:
      return value;
  }
}

export function isUnidentifiedSpecies(name: string | undefined): boolean {
  const normalized = name?.trim().toLowerCase();
  return !normalized || normalized === "hindi pa natukoy" || normalized === "unidentified";
}

export function getSpeciesDisplay(name: string | undefined, lang: Language): string {
  if (!name || isUnidentifiedSpecies(name)) return lang === "fil" ? "Hindi pa natukoy" : "Unidentified";
  return name.trim();
}

export function getFisherTypeLabel(type: string | undefined, lang: Language): string {
  switch (type) {
    case "exploring":
      return lang === "fil" ? "Nag-e-explore pa lang" : "Just exploring";
    case "angler":
      return lang === "fil" ? "Recreational angler" : "Recreational angler";
    case "livelihood":
      return lang === "fil" ? "Mangingisdang pangkabuhayan" : "Livelihood / commercial fisher";
    case "both":
      return lang === "fil" ? "Angler at livelihood fisher" : "Both";
    default:
      return lang === "fil" ? "Preferences not set" : "Preferences not set";
  }
}

export function getPreferredWaterLabel(water: string | undefined, lang: Language): string {
  switch (water) {
    case "any":
      return lang === "fil" ? "Wala pang preference" : "No preference yet";
    case "saltwater":
      return lang === "fil" ? "Dagat o baybayin" : "Sea or coastal";
    case "freshwater":
      return lang === "fil" ? "Ilog o lawa" : "River or lake";
    case "brackish":
      return lang === "fil" ? "Brackish o estuary" : "Brackish or estuary";
    default:
      return lang === "fil" ? "Puwede mong itakda ang uri ng tubig na gusto mo." : "Set your water preference anytime.";
  }
}
