/** Finding Criteria by name in the catalogue, the way a fan types: accents and case don't matter. Pure. */
import { Criterion } from '../api/types';

export const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * Criteria of the given kinds whose name contains `text`, best match first: names that start with it,
 * then names with a word that starts with it, then the rest; shorter names first within each.
 */
export const filterCriteria = (
  catalogue: Criterion[],
  text: string,
  kinds: Criterion['type'][],
  limit = 8
): Criterion[] => {
  const query = fold(text);
  if (!query) return [];
  const rank = (name: string) => {
    if (name.startsWith(query)) return 0;
    if (name.split(/[\s\-.]+/).some((word) => word.startsWith(query))) return 1;
    return name.includes(query) ? 2 : -1;
  };
  return catalogue
    .filter((c) => kinds.includes(c.type))
    .map((c) => ({ c, name: fold(c.name) }))
    .map(({ c, name }) => ({ c, name, rank: rank(name) }))
    .filter(({ rank }) => rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.name.length - b.name.length || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map(({ c }) => c);
};
