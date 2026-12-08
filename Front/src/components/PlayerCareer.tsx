import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchHistory } from '../api/client';
import { HistoryEntry, Player } from '../api/types';
import css from './PlayerCareer.module.css';

type Load = { state: 'loading' } | { state: 'error' } | { state: 'done'; history: HistoryEntry[] };

const bigCrest = (url: string) => url.replace('/tiny/', '/big/').replace('/small/', '/big/');

/** A Player's career, club by club: the crest, the League and the Seasons, with a link to their whole page. */
const PlayerCareer = ({
  player,
  profileLink = true,
}: {
  player: Pick<Player, 'player_id' | 'name' | 'img_ref'>;
  profileLink?: boolean;
}) => {
  const [load, setLoad] = useState<Load>({ state: 'loading' });

  useEffect(() => {
    let stale = false;
    setLoad({ state: 'loading' });
    fetchHistory(player.player_id)
      .then((history) => !stale && setLoad({ state: 'done', history }))
      .catch(() => !stale && setLoad({ state: 'error' }));
    return () => {
      stale = true;
    };
  }, [player.player_id]);

  return (
    <section className={css.career} aria-label={`${player.name}'s career`}>
      <header className={css.head}>
        <img src={player.img_ref} alt="" className={css.face} />
        <div>
          <h2 className={css.title}>{player.name}</h2>
          {profileLink && (
            <Link to={`/player/${player.player_id}`} className={css.profile}>
              Titles, managers and teammates →
            </Link>
          )}
        </div>
      </header>
      {load.state === 'loading' && <p className={css.note}>Loading their clubs…</p>}
      {load.state === 'error' && (
        <p className={css.note}>Couldn't load this career. Check that the backend is running.</p>
      )}
      {load.state === 'done' && load.history.length === 0 && (
        <p className={css.note}>No Squads recorded for this player yet.</p>
      )}
      {load.state === 'done' && load.history.length > 0 && (
        <ol className={css.clubs}>
          {load.history.map((h) => (
            <li key={`${h.team_id}-${h.league_id}-${h.years}`} className={css.club}>
              <img src={bigCrest(h.team_img)} alt="" className={css.crest} loading="lazy" />
              <span className={css.team}>{h.team}</span>
              <span className={css.years}>{h.years}</span>
              <span className={css.league}>{h.league ?? 'League not recorded'}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
};

export default PlayerCareer;
