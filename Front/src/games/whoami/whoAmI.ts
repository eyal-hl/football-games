/**
 * One round of Who am I?: a Player's clubs are shown one at a time, oldest first, and the player
 * guesses who it is. Every wrong guess, or asking for a clue, shows one more club. Pure.
 */
import { HistoryEntry, Player } from '../../api/types';

export interface Round {
  answer: Player;
  /** The answer's clubs, one per spell, oldest first. */
  clubs: HistoryEntry[];
  /** How many clubs are showing (at least 1). */
  shown: number;
  /** Wrong guesses, oldest first. */
  misses: Player[];
  state: 'playing' | 'won' | 'lost';
}

export const newRound = (answer: Player, clubs: HistoryEntry[]): Round => ({
  answer,
  clubs,
  shown: Math.min(1, clubs.length),
  misses: [],
  state: 'playing',
});

/** One more club. Once every club is showing, the last clue is the birth year (see `birthYearShown`). */
export const clue = (round: Round): Round =>
  round.state === 'playing' ? { ...round, shown: Math.min(round.shown + 1, round.clubs.length + 1) } : round;

export const guess = (round: Round, player: Player): Round => {
  if (round.state !== 'playing') return round;
  if (player.player_id === round.answer.player_id) return { ...round, state: 'won' };
  if (round.misses.some((m) => m.player_id === player.player_id)) return round;
  return clue({ ...round, misses: [...round.misses, player] });
};

export const giveUp = (round: Round): Round =>
  round.state === 'playing' ? { ...round, state: 'lost', shown: round.clubs.length } : round;

/** After every club, one more clue: the year they were born. */
export const birthYearShown = (round: Round): boolean => round.shown > round.clubs.length;

/** Clubs still hidden while playing; all of them once the round is over. */
export const hiddenCount = (round: Round): number =>
  round.state === 'playing' ? Math.max(round.clubs.length - round.shown, 0) : 0;

/** Clues used to get there: how many clubs were showing when it was solved (1 is perfect). */
export const score = (round: Round): number => round.shown;
