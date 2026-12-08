import { useEffect, useRef, useState } from 'react';
import { Game, Stats, saveResult } from '../data/stats';
import { track } from './track';

/**
 * Records a game once it is over (once per `round`, however often the page renders) and returns your
 * stats after it, or null while the game is still on.
 */
export const useResult = (game: Game, round: unknown, over: boolean, won: boolean): Stats | null => {
  const recorded = useRef<unknown>(null);
  const started = useRef<unknown>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  useEffect(() => {
    if (!over) {
      if (round != null && started.current !== round) {
        started.current = round;
        track(`${game}/started`);
      }
      setStats(null);
      return;
    }
    if (recorded.current === round) return;
    recorded.current = round;
    track(`${game}/${won ? 'won' : 'lost'}`);
    setStats(saveResult(game, won));
  }, [game, round, over, won]);
  return stats;
};
