/**
 * The state of one Grid Game: its Criteria, every Cell's Answers, and the guesses made.
 * Pure: no React, no fetch. What a Cell shows is derived from these, so a guess made
 * before the Answers arrive still counts once they do.
 */
import { playerSchema } from '../../utils/api.interfaces';
import { Criterion } from '../../utils/interfaces';

/** `${row}-${col}`, or 'all' for a guess aimed at the whole board. */
export type Target = string;

export interface Guess {
  player: playerSchema;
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

/**
 * A new board with Criteria drawn at random from `pool`. Rows never use a Nationality, because
 * two Nationalities can't share an Answer. The board shrinks if the pool is too small.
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
  const rows = take(rowCount, (c) => c.type !== 'nationality');
  return { rows, cols, answers: null, guesses: [] };
};

export const withAnswers = (board: Board, answers: number[][][]): Board => ({ ...board, answers });

export const guess = (board: Board, player: playerSchema, target: Target): Board => ({
  ...board,
  guesses: [...board.guesses, { player, target }],
});

/** Players correctly guessed for a Cell, oldest first, each counted once. */
export const found = (board: Board, row: number, col: number): playerSchema[] => {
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
