/**
 * How hard a round is, for the games that deal their own conditions (Grid, Who fits?). A level is judged by
 * the Stars pool (POOLS[0]): easy rounds can be answered with Stars, hard ones mostly need deeper knowledge.
 * Chain and Who am I? pick their level through the pool their players are drawn from instead.
 */
export type Level = 'easy' | 'normal' | 'hard';

export const LEVELS: { id: Level; label: string }[] = [
  { id: 'easy', label: 'Easy' },
  { id: 'normal', label: 'Normal' },
  { id: 'hard', label: 'Hard' },
];

export const readLevel = (key: string): Level => {
  const stored = localStorage.getItem(key);
  return LEVELS.some((l) => l.id === stored) ? (stored as Level) : 'normal';
};
