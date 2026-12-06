import { useEffect, useState } from 'react';
import { fetchHistory } from '../../api/client';
import { HistoryEntry } from '../../api/types';
import { spells } from './spells';
import css from './ChainPage.module.css';

/** One lookup per Player per visit: easy mode shows the same Players again and again. */
const cache = new Map<number, Promise<HistoryEntry[]>>();

const historyOf = (playerId: number) => {
  if (!cache.has(playerId)) {
    const pending = fetchHistory(playerId);
    pending.catch(() => cache.delete(playerId));
    cache.set(playerId, pending);
  }
  return cache.get(playerId)!;
};

/** Easy mode's hint: every club a Player was in, with the Seasons. */
const ClubList = ({ playerId }: { playerId: number }) => {
  const [history, setHistory] = useState<HistoryEntry[] | null | 'error'>(null);

  useEffect(() => {
    let stale = false;
    setHistory(null);
    historyOf(playerId)
      .then((h) => !stale && setHistory(spells(h)))
      .catch(() => !stale && setHistory('error'));
    return () => {
      stale = true;
    };
  }, [playerId]);

  if (history === null) return <span className={css.clubsNote}>Loading clubs…</span>;
  if (history === 'error') return <span className={css.clubsNote}>Couldn't load their clubs.</span>;
  if (history.length === 0) return <span className={css.clubsNote}>No clubs recorded.</span>;
  return (
    <ul className={css.clubs} aria-label="Clubs">
      {history.map((h) => (
        <li key={`${h.team_id}-${h.years}`} className={css.club}>
          <img src={h.team_img} alt="" loading="lazy" />
          {h.team} <span className={css.clubYears}>{h.years}</span>
        </li>
      ))}
    </ul>
  );
};

export default ClubList;
