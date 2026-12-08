import { Link, NavLink } from 'react-router-dom';
import css from './TopBar.module.css';

const TopBar = () => (
  <header className={css.bar}>
    <a className="visually-hidden" href="#main">
      Skip to content
    </a>
    <Link to="/" className={css.wordmark}>
      Football Explorer
    </Link>
    <nav aria-label="Games" className={css.nav}>
      <NavLink to="/grid" className={({ isActive }) => (isActive ? css.active : undefined)}>
        Grid
      </NavLink>
      <NavLink to="/connections" className={({ isActive }) => (isActive ? css.active : undefined)}>
        Connections
      </NavLink>
      <NavLink to="/chain" className={({ isActive }) => (isActive ? css.active : undefined)}>
        Chain
      </NavLink>
      <NavLink to="/who-am-i" className={({ isActive }) => (isActive ? css.active : undefined)}>
        Who am I?
      </NavLink>
      <NavLink to="/who-fits" className={({ isActive }) => (isActive ? css.active : undefined)}>
        Who fits?
      </NavLink>
    </nav>
    <nav aria-label="Look things up" className={`${css.nav} ${css.tools}`}>
      <NavLink to="/players" className={({ isActive }) => (isActive ? css.active : undefined)}>
        Players
      </NavLink>
      <NavLink to="/combos" className={({ isActive }) => (isActive ? css.active : undefined)}>
        Combos
      </NavLink>
      <NavLink to="/stats" className={({ isActive }) => (isActive ? css.active : undefined)}>
        Your stats
      </NavLink>
    </nav>
  </header>
);

export default TopBar;
