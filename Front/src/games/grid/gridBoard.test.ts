import { describe, expect, it } from 'vitest';
import {
  suitsLevel,
  cellKey,
  fillableCount,
  filledCount,
  found,
  guess,
  isComplete,
  newBoard,
  newlyFound,
  withAnswers,
} from './gridBoard';
import { Criterion } from '../../api/types';

const criterion = (type: Criterion['type'], code: string): Criterion => ({ type, code, name: code, image: null });
const player = (id: number) => ({
  player_id: id,
  name: `P${id}`,
  name_unaccented: `P${id}`,
  birth_date: '',
  img_ref: '',
});

const pool = [
  criterion('nationality', 'Spain'),
  criterion('nationality', 'Brazil'),
  criterion('team', 'a'),
  criterion('team', 'b'),
  criterion('league', 'l1'),
];
const firstPick = () => 0;

describe('newBoard', () => {
  it('never puts a Nationality on a row, and never reuses a Criterion', () => {
    const board = newBoard(pool, 2, 2, firstPick);
    expect(board.cols.map((c) => c.code)).toEqual(['Spain', 'Brazil']);
    expect(board.rows.map((c) => c.code)).toEqual(['a', 'b']);
  });

  it('never puts a birth decade on a row either', () => {
    const board = newBoard([criterion('decade', '1980'), criterion('team', 'a')], 1, 1, firstPick);
    expect(board.cols.map((c) => c.code)).toEqual(['1980']);
    expect(board.rows.map((c) => c.code)).toEqual(['a']);
  });

  it('shrinks instead of leaving empty Criteria when the pool is too small', () => {
    const board = newBoard(pool, 5, 5, firstPick);
    expect(board.cols).toHaveLength(5);
    expect(board.rows).toHaveLength(0);
    expect(newBoard(pool, 3, 2, firstPick).rows).toHaveLength(3);
  });
});

describe('guesses', () => {
  const board = withAnswers(newBoard(pool, 2, 2, firstPick), [
    [[1, 2], [2]],
    [[], [3]],
  ]);

  it('a guess at one Cell only counts there', () => {
    const b = guess(board, player(2), cellKey(0, 0));
    expect(found(b, 0, 0).map((p) => p.player_id)).toEqual([2]);
    expect(found(b, 0, 1)).toEqual([]);
  });

  it("a guess at 'all' counts in every Cell the Player answers", () => {
    const b = guess(board, player(2), 'all');
    expect(found(b, 0, 0).map((p) => p.player_id)).toEqual([2]);
    expect(found(b, 0, 1).map((p) => p.player_id)).toEqual([2]);
    expect(isComplete(b, 0, 1)).toBe(true);
  });

  it('wrong and repeated guesses do not count', () => {
    let b = guess(board, player(9), 'all');
    b = guess(b, player(1), cellKey(0, 0));
    b = guess(b, player(1), 'all');
    expect(found(b, 0, 0).map((p) => p.player_id)).toEqual([1]);
    expect(isComplete(b, 0, 0)).toBe(false);
  });

  it('a guess made before the Answers arrive counts once they do', () => {
    const loading = guess(newBoard(pool, 2, 2, firstPick), player(3), cellKey(1, 1));
    expect(found(loading, 1, 1)).toEqual([]);
    expect(found(withAnswers(loading, board.answers!), 1, 1).map((p) => p.player_id)).toEqual([3]);
  });

  it('a Cell with no Answers is never complete', () => {
    expect(isComplete(board, 1, 0)).toBe(false);
  });
});

describe('progress', () => {
  const board = withAnswers(newBoard(pool, 2, 2, firstPick), [
    [[1, 2], [2]],
    [[], [3]],
  ]);

  it('reports the Cells a guess filled, and only new ones', () => {
    const once = guess(board, player(2), 'all');
    expect(newlyFound(board, once, 2)).toEqual([
      [0, 0],
      [0, 1],
    ]);
    const twice = guess(once, player(2), '0-0');
    expect(newlyFound(once, twice, 2)).toEqual([]);
  });

  it('counts filled and fillable Cells', () => {
    expect(fillableCount(board)).toBe(3);
    expect(filledCount(guess(board, player(3), '1-1'))).toBe(1);
  });
});

describe('levels', () => {
  const stars = new Set([1, 2]);

  it('easy: every slot has a Star who fits', () => {
    expect(suitsLevel([[[1, 9], [2]]], 'easy', stars)).toBe(true);
    expect(suitsLevel([[[1, 9], [9]]], 'easy', stars)).toBe(false);
  });

  it('no level takes a slot nobody fits', () => {
    for (const level of ['easy', 'normal', 'hard'] as const) expect(suitsLevel([[[1], []]], level, stars)).toBe(false);
  });

  it('hard: at most a third of the slots have a Star', () => {
    expect(suitsLevel([[[1], [9], [8]]], 'hard', stars)).toBe(true);
    expect(suitsLevel([[[1], [2], [8]]], 'hard', stars)).toBe(false);
  });
});
