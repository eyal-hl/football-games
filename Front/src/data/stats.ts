/**
 * Your own record, kept in this browser only: per game, how many played and won, the current and best run
 * of wins, and how many days in a row you've played anything. Pure functions plus a load/save pair.
 */
export type Game = 'grid' | 'chain' | 'whoami' | 'whofits';

export interface GameStats {
  played: number;
  won: number;
  /** Wins in a row, now and at best. */
  run: number;
  bestRun: number;
}

export interface Stats {
  games: Record<Game, GameStats>;
  /** Days in a row with at least one game finished, now and at best, and the last such day (YYYY-MM-DD). */
  days: { streak: number; best: number; last: string | null };
}

/** What counts as a win, as each game's stats page says it. */
export const WIN_NAMES: Record<Game, { title: string; won: string }> = {
  grid: { title: 'Grid', won: 'full boards' },
  chain: { title: 'Chain', won: 'as short as the shortest' },
  whoami: { title: 'Who am I?', won: 'named' },
  whofits: { title: 'Who fits?', won: 'named half or more' },
};

const empty = (): GameStats => ({ played: 0, won: 0, run: 0, bestRun: 0 });

export const emptyStats = (): Stats => ({
  games: { grid: empty(), chain: empty(), whoami: empty(), whofits: empty() },
  days: { streak: 0, best: 0, last: null },
});

/** The calendar day before `day` (YYYY-MM-DD), in UTC so it never depends on the hour. */
const dayBefore = (day: string) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

/** One finished game, on `today` (YYYY-MM-DD). */
export const record = (stats: Stats, game: Game, won: boolean, today: string): Stats => {
  const g = stats.games[game];
  const run = won ? g.run + 1 : 0;
  const { days } = stats;
  const streak = days.last === today ? days.streak : days.last === dayBefore(today) ? days.streak + 1 : 1;
  return {
    games: {
      ...stats.games,
      [game]: { played: g.played + 1, won: g.won + (won ? 1 : 0), run, bestRun: Math.max(g.bestRun, run) },
    },
    days: { streak, best: Math.max(days.best, streak), last: today },
  };
};

/** The day streak as it stands today: it lapses once a whole day goes by without a game. */
export const currentStreak = (stats: Stats, today: string): number =>
  stats.days.last === today || stats.days.last === dayBefore(today) ? stats.days.streak : 0;

const KEY = 'stats';

export const today = () => new Date().toISOString().slice(0, 10);

export const loadStats = (): Stats => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Stats | null;
    if (!saved) return emptyStats();
    const base = emptyStats();
    return { games: { ...base.games, ...saved.games }, days: { ...base.days, ...saved.days } };
  } catch {
    return emptyStats();
  }
};

/** Records a finished game in this browser and returns the new stats. */
export const saveResult = (game: Game, won: boolean): Stats => {
  const next = record(loadStats(), game, won, today());
  localStorage.setItem(KEY, JSON.stringify(next));
  return next;
};
