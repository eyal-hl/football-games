import { describe, expect, it } from 'vitest';
import {
  extend,
  extendBack,
  first,
  isSharedSolution,
  isSolved,
  join,
  last,
  newChain,
  readShare,
  shareQuery,
  steps,
  undo,
  verdict,
  Chain,
} from './chain';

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

  it('refuses someone who never shared a Squad with the last Player', () => {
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

  const chelsea = [{ team_name: 'Chelsea FC', years: '2015' }];
  const milan = [{ team_name: 'AC Milan', years: '2009' }];

  it('adds a Teammate of the target to the end side', () => {
    const c = extendBack(start, p(8), chelsea) as Chain;
    expect(first(c).player_id).toBe(8);
    expect(last(c).player_id).toBe(1);
    expect(steps(c)).toBe(1);
    expect(isSolved(c)).toBe(false);
  });

  it('refuses the target, or anyone already in the chain, on the end side', () => {
    expect(extendBack(start, p(9), chelsea)).toBe('already-in-chain');
    const c = extendBack(start, p(8), chelsea) as Chain;
    expect(extendBack(c, p(8), chelsea)).toBe('already-in-chain');
    expect(extend(c, p(8), chelsea)).toBe('already-in-chain');
    expect(extend(c, p(9), chelsea)).toBe('already-in-chain');
  });

  it('joins the two sides into one strand, read from the start', () => {
    // 1 -juve- 2 ... 7 -milan- 8 -chelsea- 9
    let c = extend(start, p(2), juve) as Chain;
    c = extendBack(c, p(8), chelsea) as Chain;
    c = extendBack(c, p(7), milan) as Chain;
    const bridge = [{ team_name: 'Inter', years: '2012' }];
    const done = join(c, bridge) as Chain;
    expect(isSolved(done)).toBe(true);
    expect(steps(done)).toBe(4);
    expect(done.back).toEqual([]);
    expect(done.links.map((l) => [l.player.player_id, l.via[0].team_name])).toEqual([
      [2, 'Juventus FC'],
      [7, 'Inter'],
      [8, 'AC Milan'],
      [9, 'Chelsea FC'],
    ]);
  });

  it('undoes the newest handshake, on whichever side', () => {
    const one = extend(start, p(2), juve) as Chain;
    const two = extendBack(one, p(8), chelsea) as Chain;
    expect(undo(two)).toEqual(one);
    expect(undo(one)).toEqual(start);
  });
});

describe('avoided players', () => {
  const via = [{ team_name: 'A', years: '2010' }] as never;
  it('refuses them on either side, but never the pair itself', () => {
    const chain = newChain(p(1), p(9), [p(5), p(1)]);
    expect(chain.avoid).toEqual([p(5)]);
    expect(extend(chain, p(5), via)).toBe('avoided');
    expect(extendBack(chain, p(5), via)).toBe('avoided');
    expect(extend(chain, p(4), via)).not.toBe('avoided');
  });
});

describe('sharing', () => {
  const via = [{ team_name: 'A', years: '2010' }] as never;
  it('a pair to solve carries the pair and what to avoid', () => {
    const q = shareQuery(newChain(p(1), p(9), [p(5), p(6)]));
    expect(q).toBe('from=1&to=9&avoid=5,6');
    const params = new URLSearchParams(q);
    expect(readShare(params)).toEqual({ from: 1, to: 9, avoid: [5, 6], route: [] });
    expect(isSharedSolution(params)).toBe(false);
  });
  it('a solved chain carries its route, start to end', () => {
    let chain = extend(newChain(p(1), p(9)), p(3), via) as Chain;
    chain = extendBack(chain, p(7), via) as Chain;
    chain = join(chain, via) as Chain;
    const params = new URLSearchParams(shareQuery(chain));
    expect(readShare(params)).toEqual({ from: 1, to: 9, avoid: [], route: [3, 7] });
    expect(isSharedSolution(params)).toBe(true);
    expect(shareQuery(chain, false)).toBe('from=1&to=9');
  });
  it('ignores links without a real pair', () => {
    expect(readShare(new URLSearchParams('from=1&to=1'))).toBeNull();
    expect(readShare(new URLSearchParams('from=x&to=2'))).toBeNull();
  });
});
