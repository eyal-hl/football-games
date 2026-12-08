import { describe, expect, it } from 'vitest';
import { spells } from './spells';

const h = (team_id: string, years: string) => ({
  player_id: '1',
  team_id,
  team: team_id,
  team_img: '',
  years,
  league_id: null,
  league: null,
  league_img: null,
});

describe('spells', () => {
  it('joins back-to-back spells at the same Team', () => {
    expect(spells([h('mu', '1990-1991'), h('mu', '1992-2013')]).map((s) => s.years)).toEqual(['1990-2013']);
  });

  it('keeps a return to a Team after a gap, and other Teams, apart', () => {
    const out = spells([h('mu', '2003-2008'), h('rm', '2009-2017'), h('mu', '2021')]);
    expect(out.map((s) => `${s.team_id} ${s.years}`)).toEqual(['mu 2003-2008', 'rm 2009-2017', 'mu 2021']);
  });

  it('joins single Seasons', () => {
    expect(spells([h('av', '2024'), h('av', '2025')])[0].years).toBe('2024-2025');
  });
});
