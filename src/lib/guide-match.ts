import { findFish, type GuideFish, guideFish } from "./fish-field-guide";

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

/** The guide entry for a logged catch. A name shared by several fish matches none of them. */
export function matchGuideFish(species: string, guideId?: string): GuideFish | undefined {
  if (guideId) return guideFish.find((fish) => fish.id === guideId);
  const name = normalize(species);
  if (!name) return undefined;
  const matches = guideFish.filter((fish) =>
    [fish.name, fish.common?.en, fish.common?.fil].some((value) => value && normalize(value) === name),
  );
  return matches.length === 1 ? matches[0] : undefined;
}

/** Guide fish for what someone is typing, with names that start that way first. */
export function suggestFish(query: string, limit = 5): GuideFish[] {
  const term = normalize(query);
  if (term.length < 2) return [];
  const rank = (fish: GuideFish) => {
    const names = [fish.common?.fil, fish.common?.en, fish.name, ...fish.aliases].filter(Boolean) as string[];
    return Number(!names.some((name) => normalize(name).startsWith(term))) * 2 + Number(!fish.common);
  };
  return findFish(query, null)
    .map((fish) => ({ fish, order: rank(fish) }))
    .sort((a, b) => a.order - b.order || a.fish.name.localeCompare(b.fish.name))
    .slice(0, limit)
    .map(({ fish }) => fish);
}

export { getGuideVisual } from "./species-images";
