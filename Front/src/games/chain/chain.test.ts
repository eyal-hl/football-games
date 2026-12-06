import { describe, expect, it } from 'vitest';
import { extend, isSolved, last, newChain, steps, undo, verdict, Chain } from './chain';

const p = (id: number) => ({ player_id: id, name: `P${id}`, img_ref: '' });
const juve = [{ team_name: 'Juventus FC', years: '2011-2014' }];

describe('chain', () => {
  const start = newChain(p(1), p(9));

  it('starts at the start Player with no handshakes', () => {
    expect(last(start).player_id).toBe(1);
    expect(steps(start)).toBe(0);
    expect(isSolved(start)).toBe(false);
  });

  it('adds a Teammate of the last Player', () => {
    const c = extend(start, p(2), juve) as Chain;
    expect(last(c).player_id).toBe(2);
    expect(c.links[0].via).toEqual(juve);
  });

  it("refuses someone who never shared a Squad with the last Player", () => {
    expect(extend(start, p(2), [])).toBe('never-teammates');
  });

  it('refuses a Player already in the chain, the start included', () => {
    const c = extend(start, p(2), juve) as Chain;
    expect(extend(c, p(2), juve)).toBe('already-in-chain');
    expect(extend(c, p(1), juve)).toBe('already-in-chain');
  });

  it('is solved when the end Player is reached, and then takes no more', () => {
    const c = extend(extend(start, p(2), juve) as Chain, p(9), juve) as Chain;
    expect(isSolved(c)).toBe(true);
    expect(steps(c)).toBe(2);
    expect(extend(c, p(3), juve)).toBe('already-in-chain');
  });

  it('undoes the last handshake', () => {
    const c = extend(start, p(2), juve) as Chain;
    expect(undo(c)).toEqual(start);
  });

  it('compares with the shortest chain', () => {
    const c = extend(extend(start, p(2), juve) as Chain, p(9), juve) as Chain;
    expect(verdict(c, 2)).toBe('shortest');
    expect(verdict(c, 1)).toBe('longer');
  });
});
