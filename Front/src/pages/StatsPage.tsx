import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Game, WIN_NAMES, currentStreak, emptyStats, loadStats, today } from '../data/stats';
import css from './StatsPage.module.css';

const ROUTES: Record<Game, string> = { grid: '/grid', chain: '/chain', whoami: '/who-am-i', whofits: '/who-fits' };

/** Your record in every game, kept in this browser only. */
const StatsPage = () => {
  const [stats, setStats] = useState(loadStats);
  const streak = currentStreak(stats, today());
  const reset = () => {
    if (!window.confirm('Clear all your stats in this browser?')) return;
    localStorage.removeItem('stats');
    setStats(emptyStats());
  };
  return (
    <div className={css.page}>
      <header>
        <h1 className={css.title}>Your stats</h1>
        <p className={css.lede}>Kept in this browser only. Nobody else sees them.</p>
      </header>
      <section className={css.days}>
        <span className={css.big}>{streak}</span>
        <span>
          day{streak === 1 ? '' : 's'} in a row
          <br />
          <span className={css.muted}>Best: {stats.days.best}</span>
        </span>
      </section>
      <ul className={css.games}>
        {(Object.keys(WIN_NAMES) as Game[]).map((game) => {
          const g = stats.games[game];
          return (
            <li key={game}>
              <h2>
                <Link to={ROUTES[game]}>{WIN_NAMES[game].title}</Link>
              </h2>
              <dl>
                <div>
                  <dt>Played</dt>
                  <dd>{g.played}</dd>
                </div>
                <div>
                  <dt>{WIN_NAMES[game].won[0].toUpperCase() + WIN_NAMES[game].won.slice(1)}</dt>
                  <dd>
                    {g.won}
                    {g.played > 0 && <span className={css.muted}> ({Math.round((100 * g.won) / g.played)}%)</span>}
                  </dd>
                </div>
                <div>
                  <dt>In a row now / best</dt>
                  <dd>
                    {g.run} / {g.bestRun}
                  </dd>
                </div>
              </dl>
            </li>
          );
        })}
      </ul>
      <button type="button" className={css.reset} onClick={reset}>
        Clear my stats
      </button>
    </div>
  );
};

export default StatsPage;
