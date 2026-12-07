import { describe, expect, it } from 'vitest';
import { birthYearShown, clue, giveUp, guess, hiddenCount, newRound } from './whoAmI';
import { HistoryEntry, Player } from '../../api/types';

const player = (id: number): Player => ({
  player_id: id,
  name: `P${id}`,
  name_unaccented: `P${id}`,
  birth_date: null,
  img_ref: '',
});
const club = (team: string): HistoryEntry => ({
  player_id: '1',
  team_id: team,
  team,
  team_img: '',
  years: '2000',
  league_id: null,
  league: null,
  league_img: null,
});
const round = () => newRound(player(1), [club('a'), club('b'), club('c')]);

describe('Who am I?', () => {
  it('starts with the first club showing', () => {
    expect(round().shown).toBe(1);
    expect(hiddenCount(round())).toBe(2);
  });

  it('a wrong guess shows one more club; the same wrong guess twice costs nothing', () => {
    const once = guess(round(), player(2));
    expect(once.shown).toBe(2);
    expect(guess(once, player(2)).shown).toBe(2);
    expect(once.misses.map((m) => m.player_id)).toEqual([2]);
  });

  it('the right guess wins and keeps how many clubs it took', () => {
    const won = guess(clue(round()), player(1));
    expect(won.state).toBe('won');
    expect(won.shown).toBe(2);
    expect(guess(won, player(3))).toBe(won);
  });

  it('after every club, the last clue is the birth year', () => {
    const all = clue(clue(round()));
    expect(birthYearShown(all)).toBe(false);
    const last = clue(all);
    expect(birthYearShown(last)).toBe(true);
    expect(clue(last).shown).toBe(last.shown);
  });

  it('giving up shows every club', () => {
    const lost = giveUp(round());
    expect(lost.state).toBe('lost');
    expect(hiddenCount(lost)).toBe(0);
  });
});
