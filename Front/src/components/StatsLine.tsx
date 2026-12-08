import { Link } from 'react-router-dom';
import { Game, Stats, WIN_NAMES, currentStreak, today } from '../data/stats';
import css from './StatsLine.module.css';

/** One quiet line under a finished game: the day streak and this game's record. */
const StatsLine = ({ game, stats }: { game: Game; stats: Stats | null }) => {
  if (!stats) return null;
  const g = stats.games[game];
  const streak = currentStreak(stats, today());
  return (
    <p className={css.line}>
      <span className={css.streak}>
        {streak} day{streak === 1 ? '' : 's'} in a row
      </span>
      <span>
        {g.won} of {g.played} {WIN_NAMES[game].won}
        {g.run > 1 ? `, ${g.run} in a row` : ''}
      </span>
      <Link to="/stats">Your stats</Link>
    </p>
  );
};

export default StatsLine;
