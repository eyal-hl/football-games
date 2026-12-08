/**
 * A Chain game: link a start Player to an end Player through Teammates, one handshake at a time.
 * Pure: no React, no fetch. The page looks up Connections and hands them in.
 */
import { Connection } from '../../api/types';

export interface ChainPlayer {
  player_id: number;
  name: string;
  img_ref: string;
}

/** One handshake: a Player and the Teams they shared with the Player before them. */
export interface Link {
  player: ChainPlayer;
  via: Connection[];
}

/**
 * A chain grows from both ends. `links` run from the start; `back` runs from the end inward, each Link's
 * `via` shared with the Player after it (the one before it in `back`, or the end). They meet when joined.
 */
export interface Chain {
  start: ChainPlayer;
  end: ChainPlayer;
  links: Link[];
  back: Link[];
  /** Which side each handshake was added to, oldest first, so undo takes back the newest. */
  sides: Side[];
  /** Players the chain may not go through, chosen with the pair. */
  avoid: ChainPlayer[];
}

export type Side = 'start' | 'end';

export type Refusal = 'already-in-chain' | 'never-teammates' | 'avoided';

export const newChain = (start: ChainPlayer, end: ChainPlayer, avoid: ChainPlayer[] = []): Chain => ({
  start,
  end,
  links: [],
  back: [],
  sides: [],
  avoid: avoid.filter((p) => p.player_id !== start.player_id && p.player_id !== end.player_id),
});

const avoided = (chain: Chain, playerId: number) => chain.avoid.some((p) => p.player_id === playerId);

/** The Player the start side reaches so far. */
export const last = (chain: Chain): ChainPlayer => chain.links[chain.links.length - 1]?.player ?? chain.start;

export const isSolved = (chain: Chain): boolean => last(chain).player_id === chain.end.player_id;

/** The Player the end side reaches so far: the end itself until something is added there. */
export const first = (chain: Chain): ChainPlayer => chain.back[chain.back.length - 1]?.player ?? chain.end;

/** How many handshakes the chain has so far, on both sides. */
export const steps = (chain: Chain): number => chain.links.length + chain.back.length;

const inChain = (chain: Chain, playerId: number) =>
  chain.start.player_id === playerId ||
  (chain.back.length > 0 && chain.end.player_id === playerId) ||
  [...chain.links, ...chain.back].some((l) => l.player.player_id === playerId);

/**
 * Adds `player`, who shared the Teams in `via` with the current last Player.
 * Returns why not instead, when they never shared a Squad or are already in the chain.
 */
export const extend = (chain: Chain, player: ChainPlayer, via: Connection[]): Chain | Refusal => {
  if (isSolved(chain) || inChain(chain, player.player_id)) return 'already-in-chain';
  if (avoided(chain, player.player_id)) return 'avoided';
  if (via.length === 0) return 'never-teammates';
  return { ...chain, links: [...chain.links, { player, via }], sides: [...chain.sides, 'start'] };
};

/** Adds `player`, who shared the Teams in `via` with the Player the end side has reached (`first`). */
export const extendBack = (chain: Chain, player: ChainPlayer, via: Connection[]): Chain | Refusal => {
  if (isSolved(chain) || inChain(chain, player.player_id) || player.player_id === chain.end.player_id)
    return 'already-in-chain';
  if (avoided(chain, player.player_id)) return 'avoided';
  if (via.length === 0) return 'never-teammates';
  return { ...chain, back: [...chain.back, { player, via }], sides: [...chain.sides, 'end'] };
};

/**
 * Closes the chain: `via` is what `last` shared with `first`. The end side is folded into `links`, read
 * from the start, so a solved chain is one strand ending at the end Player.
 */
export const join = (chain: Chain, via: Connection[]): Chain | Refusal => {
  if (isSolved(chain)) return 'already-in-chain';
  if (via.length === 0) return 'never-teammates';
  const players = [...chain.back.map((l) => l.player).reverse(), chain.end];
  const vias = [via, ...chain.back.map((l) => l.via).reverse()];
  const tail = players.map((player, i) => ({ player, via: vias[i] }));
  return { ...chain, links: [...chain.links, ...tail], back: [], sides: [...chain.sides, 'start'] };
};

/** Takes back the newest handshake, on whichever side it was added. */
export const undo = (chain: Chain): Chain => {
  const side = chain.sides[chain.sides.length - 1];
  if (!side) return chain;
  const sides = chain.sides.slice(0, -1);
  return side === 'start'
    ? { ...chain, links: chain.links.slice(0, -1), sides }
    : { ...chain, back: chain.back.slice(0, -1), sides };
};

/** How a finished chain compares with the shortest one (`shortest` handshakes). */
export const verdict = (chain: Chain, shortest: number): 'shortest' | 'longer' =>
  steps(chain) <= shortest ? 'shortest' : 'longer';

/** What a shared link holds: the pair, the Players to avoid, and (once solved) the route between. */
export interface Shared {
  from: number;
  to: number;
  avoid: number[];
  /** The Players between start and end, in order; empty for a pair still to solve. */
  route: number[];
}

const ids = (text: string | null) =>
  (text ?? '')
    .split(',')
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0);

/**
 * The query string for a link to this chain: the pair and what to avoid, plus the route once solved,
 * unless `withRoute` is false (the pair alone, as a challenge).
 */
export const shareQuery = (chain: Chain, withRoute = true): string => {
  const params = new URLSearchParams({ from: String(chain.start.player_id), to: String(chain.end.player_id) });
  if (chain.avoid.length) params.set('avoid', chain.avoid.map((p) => p.player_id).join(','));
  if (withRoute && isSolved(chain))
    params.set(
      'route',
      chain.links
        .slice(0, -1)
        .map((l) => l.player.player_id)
        .join(',')
    );
  return params.toString().replace(/%2C/g, ',');
};

/** Reads a shared link back; null when it doesn't name a pair. */
export const readShare = (params: URLSearchParams): Shared | null => {
  const [from] = ids(params.get('from'));
  const [to] = ids(params.get('to'));
  if (!from || !to || from === to) return null;
  return { from, to, avoid: ids(params.get('avoid')), route: params.has('route') ? ids(params.get('route')) : [] };
};

/** Was this shared link to a solved chain? (A direct handshake has an empty route, but a route param.) */
export const isSharedSolution = (params: URLSearchParams) => params.has('route');
