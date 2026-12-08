import { describe, expect, it } from 'vitest';
import { Criterion, Player } from '../../api/types';
import { MAX_MISSES, draw, giveUp, guess, livesLeft, newRound, suitsLevel, wasFound } from './whoFits';

const p = (id: number) => ({ player_id: id, name: `P${id}` }) as Player;
const c = (type: Criterion['type'], code: string) => ({ type, code, name: code, image: null }) as Criterion;

describe('who fits', () => {
  const round = newRound([c('team', 'a'), c('team', 'b')], [p(1), p(2)]);

  it('a Player who fits is found; naming them again changes nothing', () => {
    const first = guess(round, p(1));
    expect(first.outcome).toBe('found');
    expect(wasFound(first.round, 1)).toBe(true);
    expect(guess(first.round, p(1)).outcome).toBe('again');
  });

  it('three wrong names end the round', () => {
    let r = round;
    for (let i = 0; i < MAX_MISSES; i++) r = guess(r, p(10 + i)).round;
    expect(livesLeft(r)).toBe(0);
    expect(r.state).toBe('over');
    expect(guess(r, p(1)).outcome).toBe('again');
  });

  it('finding everyone ends it too, and giving up ends it any time', () => {
    const r = guess(guess(round, p(1)).round, p(2)).round;
    expect(r.state).toBe('over');
    expect(giveUp(round).state).toBe('over');
  });
});

describe('draw', () => {
  it('never takes two countries or two decades, which no Player could both have', () => {
    const pool = [c('nationality', 'Spain'), c('nationality', 'Brazil'), c('decade', '1980'), c('team', 'a')];
    for (let seed = 0; seed < 20; seed++) {
      let n = seed;
      const random = () => (n = (n * 9301 + 49297) % 233280) / 233280;
      const picked = draw(pool, 3, random);
      expect(picked.filter((x) => x.type === 'nationality' || x.type === 'decade').length).toBeLessThanOrEqual(1);
    }
  });
});

describe('levels', () => {
  const stars = new Set([1, 2, 3, 4, 5]);
  const top = (...ids: number[]) => ids.map(p);

  it('easy wants plenty who fit, Stars among them', () => {
    expect(suitsLevel('easy', 30, top(1, 2, 3, 4, 90), stars)).toBe(true);
    expect(suitsLevel('easy', 30, top(1, 2, 90), stars)).toBe(false);
    expect(suitsLevel('easy', 8, top(1, 2, 3, 4), stars)).toBe(false);
  });

  it('hard wants few who fit, hardly any Stars', () => {
    expect(suitsLevel('hard', 12, top(1, 90, 91), stars)).toBe(true);
    expect(suitsLevel('hard', 12, top(1, 2, 90), stars)).toBe(false);
    expect(suitsLevel('hard', 60, top(90), stars)).toBe(false);
  });

  it('normal takes any fair number', () => {
    expect(suitsLevel('normal', 5, [], stars)).toBe(true);
    expect(suitsLevel('normal', 151, [], stars)).toBe(false);
  });
});
