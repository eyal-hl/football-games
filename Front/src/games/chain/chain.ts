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

export interface Chain {
  start: ChainPlayer;
  end: ChainPlayer;
  links: Link[];
}

export type Refusal = 'already-in-chain' | 'never-teammates';

export const newChain = (start: ChainPlayer, end: ChainPlayer): Chain => ({ start, end, links: [] });

/** The Player the next one has to have played with. */
export const last = (chain: Chain): ChainPlayer => chain.links[chain.links.length - 1]?.player ?? chain.start;

export const isSolved = (chain: Chain): boolean => last(chain).player_id === chain.end.player_id;

/** How many handshakes the chain has so far. */
export const steps = (chain: Chain): number => chain.links.length;

const inChain = (chain: Chain, playerId: number) =>
  chain.start.player_id === playerId || chain.links.some((l) => l.player.player_id === playerId);

/**
 * Adds `player`, who shared the Teams in `via` with the current last Player.
 * Returns why not instead, when they never shared a Squad or are already in the chain.
 */
export const extend = (chain: Chain, player: ChainPlayer, via: Connection[]): Chain | Refusal => {
  if (isSolved(chain) || inChain(chain, player.player_id)) return 'already-in-chain';
  if (via.length === 0) return 'never-teammates';
  return { ...chain, links: [...chain.links, { player, via }] };
};

export const undo = (chain: Chain): Chain => ({ ...chain, links: chain.links.slice(0, -1) });

/** How a finished chain compares with the shortest one (`shortest` handshakes). */
export const verdict = (chain: Chain, shortest: number): 'shortest' | 'longer' =>
  steps(chain) <= shortest ? 'shortest' : 'longer';
