/**
 * The state of one Grid Game: its Criteria, every Cell's Answers, and the guesses made.
 * Pure: no React, no fetch. What a Cell shows is derived from these, so a guess made
 * before the Answers arrive still counts once they do.
 */
import { Level } from '../../data/levels';
import { Criterion, Player } from '../../api/types';

/** `${row}-${col}`, or 'all' for a guess aimed at the whole board. */
export type Target = string;

export interface Guess {
  player: Player;
  target: Target;
}

export interface Board {
  rows: Criterion[];
  cols: Criterion[];
  /** answers[r][c] = player_ids that satisfy rows[r] and cols[c]; null while loading. */
  answers: number[][][] | null;
  guesses: Guess[];
}

export const cellKey = (row: number, col: number): Target => `${row}-${col}`;

/** Kinds a Player has only one of: two of the same kind can never share an Answer. */
const SINGLE_VALUED: Criterion['type'][] = ['nationality', 'decade', 'national'];

/**
 * A new board with Criteria drawn at random from `pool`. Rows never use a Nationality or a birth
 * decade, because two of those can't share an Answer. The board shrinks if the pool is too small.
 */
export const newBoard = (pool: Criterion[], rowCount: number, colCount: number, random = Math.random): Board => {
  const remaining = [...pool];
  const take = (count: number, allowed: (c: Criterion) => boolean): Criterion[] => {
    const taken: Criterion[] = [];
    while (taken.length < count) {
      const candidates = remaining.filter(allowed);
      if (candidates.length === 0) break;
      const pick = candidates[Math.floor(random() * candidates.length)];
      remaining.splice(remaining.indexOf(pick), 1);
      taken.push(pick);
    }
    return taken;
  };
  const cols = take(colCount, () => true);
  const rows = take(rowCount, (c) => !SINGLE_VALUED.includes(c.type));
  return { rows, cols, answers: null, guesses: [] };
};

/**
 * Whether a board's answers suit a level. Easy: every slot has a Star who fits. Normal: every slot can be
 * filled. Hard: every slot can be filled, but no more than a third of them by a Star.
 */
export const suitsLevel = (answers: number[][][], level: Level, stars: Set<number>): boolean => {
  const slots = answers.flat();
  if (slots.some((ids) => ids.length === 0)) return false;
  const withStar = slots.filter((ids) => ids.some((id) => stars.has(id))).length;
  if (level === 'easy') return withStar === slots.length;
  if (level === 'hard') return withStar <= slots.length / 3;
  return true;
};

export const withAnswers = (board: Board, answers: number[][][]): Board => ({ ...board, answers });

export const guess = (board: Board, player: Player, target: Target): Board => ({
  ...board,
  guesses: [...board.guesses, { player, target }],
});

/** Players correctly guessed for a Cell, oldest first, each counted once. */
export const found = (board: Board, row: number, col: number): Player[] => {
  const answers = board.answers?.[row]?.[col];
  if (!answers) return [];
  const key = cellKey(row, col);
  const seen = new Set<number>();
  return board.guesses
    .filter((g) => g.target === key || g.target === 'all')
    .map((g) => g.player)
    .filter((p) => answers.includes(p.player_id) && !seen.has(p.player_id) && seen.add(p.player_id));
};

export const isComplete = (board: Board, row: number, col: number): boolean => {
  const answers = board.answers?.[row]?.[col];
  return !!answers && answers.length > 0 && found(board, row, col).length === answers.length;
};

/** Every Cell as [row, col]. */
export const cells = (board: Board): [number, number][] =>
  board.rows.flatMap((_, r) => board.cols.map((_, c) => [r, c] as [number, number]));

/** Cells where the Player became found between `before` and `after` (i.e. by the latest guess). */
export const newlyFound = (before: Board, after: Board, playerId: number): [number, number][] =>
  cells(after).filter(
    ([r, c]) =>
      found(after, r, c).some((p) => p.player_id === playerId) &&
      !found(before, r, c).some((p) => p.player_id === playerId)
  );

/** How many Cells have at least one Player found. */
export const filledCount = (board: Board): number =>
  cells(board).filter(([r, c]) => found(board, r, c).length > 0).length;

/** How many Cells at least one Player fits (the Cells that can be filled at all). */
export const fillableCount = (board: Board): number =>
  cells(board).filter(([r, c]) => (board.answers?.[r]?.[c]?.length ?? 0) > 0).length;
