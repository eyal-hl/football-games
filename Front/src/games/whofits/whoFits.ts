/**
 * Who fits?: two or three Criteria, and the player names as many Players as they can who meet them all,
 * each at any point in their career. Three wrong names end the round. Pure: the page fetches who fits.
 */
import { Criterion, CriterionRef, Player } from '../../api/types';

export const MAX_MISSES = 3;
/** A round is only worth playing if this few to this many Players fit. */
export const FEWEST = 5;
export const MOST = 150;

export interface Round {
  criteria: Criterion[];
  /** Everyone who fits, best-known first. */
  answers: Player[];
  found: Player[];
  misses: Player[];
  state: 'playing' | 'over';
}

export type Outcome = 'found' | 'miss' | 'again';

export const newRound = (criteria: Criterion[], answers: Player[]): Round => ({
  criteria,
  answers,
  found: [],
  misses: [],
  state: 'playing',
});

const has = (players: Player[], id: number) => players.some((p) => p.player_id === id);

/** Names a Player: found if they fit, a miss otherwise; again if already named. */
export const guess = (round: Round, player: Player): { round: Round; outcome: Outcome } => {
  if (round.state !== 'playing' || has(round.found, player.player_id) || has(round.misses, player.player_id))
    return { round, outcome: 'again' };
  if (has(round.answers, player.player_id)) {
    const found = [...round.found, player];
    return {
      round: { ...round, found, state: found.length === round.answers.length ? 'over' : 'playing' },
      outcome: 'found',
    };
  }
  const misses = [...round.misses, player];
  return { round: { ...round, misses, state: misses.length >= MAX_MISSES ? 'over' : 'playing' }, outcome: 'miss' };
};

export const giveUp = (round: Round): Round => ({ ...round, state: 'over' });

export const livesLeft = (round: Round): number => MAX_MISSES - round.misses.length;

/** Whether `player` was named by the player (to mark them in the full list). */
export const wasFound = (round: Round, playerId: number): boolean => has(round.found, playerId);

/** Kinds a Player has only one of: two of them can never both hold. */
const SINGLE_VALUED: Criterion['type'][] = ['nationality', 'decade'];

/** `count` Criteria at random from `pool`, at most one of the kinds a Player has only one of. */
export const draw = (pool: Criterion[], count: number, random = Math.random): Criterion[] => {
  const left = [...pool];
  const picked: Criterion[] = [];
  while (picked.length < count && left.length) {
    const pick = left.splice(Math.floor(random() * left.length), 1)[0];
    const single = SINGLE_VALUED.includes(pick.type);
    if (single && picked.some((c) => SINGLE_VALUED.includes(c.type))) continue;
    picked.push(pick);
  }
  return picked;
};

export const toRef = (c: Criterion | CriterionRef): string => `${c.type}:${c.code}`;
