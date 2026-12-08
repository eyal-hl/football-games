import { describe, expect, it } from 'vitest';
import { currentStreak, emptyStats, record } from './stats';

describe('stats', () => {
  it('counts games, wins and runs of wins per game', () => {
    let s = emptyStats();
    s = record(s, 'chain', true, '2026-12-01');
    s = record(s, 'chain', true, '2026-12-01');
    s = record(s, 'chain', false, '2026-12-01');
    expect(s.games.chain).toEqual({ played: 3, won: 2, run: 0, bestRun: 2 });
    expect(s.games.grid.played).toBe(0);
  });

  it('days in a row grow once a day, and restart after a missed day', () => {
    let s = emptyStats();
    s = record(s, 'grid', true, '2026-12-30');
    s = record(s, 'whoami', true, '2026-12-30');
    s = record(s, 'grid', false, '2026-12-31');
    s = record(s, 'grid', false, '2027-01-01');
    expect(s.days).toEqual({ streak: 3, best: 3, last: '2027-01-01' });
    expect(currentStreak(s, '2027-01-02')).toBe(3);
    expect(currentStreak(s, '2027-01-03')).toBe(0);
    s = record(s, 'grid', false, '2027-01-05');
    expect(s.days.streak).toBe(1);
    expect(s.days.best).toBe(3);
  });
});
