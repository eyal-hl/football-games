import { Link } from 'react-router-dom';
import css from './Home.module.css';

/** Two foil badges joined by a plus, and a few names under them: Who fits? in miniature. */
const MiniFits = () => (
  <div className={css.fits} aria-hidden="true">
    <span className={css.fitsBadge} />
    <span className={css.fitsPlus}>+</span>
    <span className={css.fitsBadge} />
    <span className={css.fitsNames}>
      <span />
      <span />
      <span />
    </span>
  </div>
);

/** A 3 by 3 album page with one sticker in: the Grid in miniature. */
const MiniAlbum = () => (
  <div className={css.album} aria-hidden="true">
    {Array.from({ length: 9 }, (_, i) =>
      i === 4 ? (
        <span key={i} className={css.miniSticker}>
          <span />
        </span>
      ) : (
        <span key={i} className={css.miniSlot} />
      )
    )}
  </div>
);

/** Three players joined in club colours: Connections in miniature. */
const MiniGraph = () => (
  <svg className={css.graph} viewBox="0 0 240 150" aria-hidden="true">
    <path d="M50 105 Q 120 40 190 100" stroke="#E8B931" strokeWidth="3" fill="none" />
    <path d="M50 105 Q 85 140 120 40" stroke="#7FC8F8" strokeWidth="3" fill="none" />
    <path d="M120 40 L 190 100" stroke="#FF8A7F" strokeWidth="3" fill="none" />
    <path d="M120 40 Q 165 55 190 100" stroke="#9BE3A6" strokeWidth="3" fill="none" />
    {[
      [50, 105],
      [120, 40],
      [190, 100],
    ].map(([x, y]) => (
      <g key={`${x}-${y}`}>
        <circle cx={x} cy={y} r="17" fill="#F4F6F1" />
        <circle cx={x} cy={y} r="13" fill="#C9D6CD" />
      </g>
    ))}
  </svg>
);

/** Stickers in a row, joined hand to hand: Chain in miniature. */
const MiniChain = () => (
  <svg className={css.graph} viewBox="0 0 240 150" aria-hidden="true">
    <path d="M40 75 H 200" stroke="#E8B931" strokeWidth="3" strokeDasharray="0" fill="none" />
    {[40, 93, 147].map((x) => (
      <g key={x}>
        <rect x={x - 18} y="52" width="36" height="46" rx="3" fill="#F4F6F1" />
        <circle cx={x} cy="70" r="9" fill="#C9D6CD" />
      </g>
    ))}
    <rect
      x="182"
      y="52"
      width="36"
      height="46"
      rx="3"
      fill="none"
      stroke="#C9D6CD"
      strokeWidth="2"
      strokeDasharray="5 4"
    />
  </svg>
);

/** A career as slots: two clubs turned over, the rest still hidden. Who am I? in miniature. */
const MiniCareer = () => (
  <svg className={css.graph} viewBox="0 0 240 150" aria-hidden="true">
    {[0, 1, 2, 3].map((i) => (
      <rect
        key={i}
        x="40"
        y={14 + i * 32}
        width="160"
        height="26"
        rx="3"
        fill={i < 2 ? '#F4F6F1' : 'none'}
        stroke={i < 2 ? (i === 1 ? '#E8B931' : 'none') : '#C9D6CD'}
        strokeWidth="2"
        strokeDasharray={i < 2 ? '0' : '5 4'}
      />
    ))}
    <circle cx="56" cy="27" r="7" fill="#C9D6CD" />
    <circle cx="56" cy="59" r="7" fill="#C9D6CD" />
  </svg>
);

const Home = () => (
  <div className={css.page}>
    <section className={css.hero}>
      <h1 className={css.headline}>Who played where, and with whom?</h1>
      <p className={css.lede}>
        Five games built on every squad, season by season, from Transfermarkt. Test what you know about who was in which
        dressing room.
      </p>
    </section>

    <section className={css.games} aria-label="Games">
      <Link to="/grid" className={css.game}>
        <MiniAlbum />
        <div className={css.text}>
          <h2>Grid</h2>
          <p>
            Fill an album page. Every slot wants a player who fits its row and its column: a club, a league, a country,
            a trophy.
          </p>
          <span className={css.cta}>Play the grid</span>
        </div>
      </Link>
      <Link to="/connections" className={css.game}>
        <MiniGraph />
        <div className={css.text}>
          <h2>Connections</h2>
          <p>Put players on a page and see every club where any two of them shared a squad.</p>
          <span className={css.cta}>Explore connections</span>
        </div>
      </Link>
      <Link to="/chain" className={css.game}>
        <MiniChain />
        <div className={css.text}>
          <h2>Chain</h2>
          <p>Get from one player to another through teammates, one handshake at a time, then see the shortest way.</p>
          <span className={css.cta}>Play the chain</span>
        </div>
      </Link>
      <Link to="/who-am-i" className={css.game}>
        <MiniCareer />
        <div className={css.text}>
          <h2>Who am I?</h2>
          <p>A career, one club at a time, oldest first. Name the player before you run out of clubs.</p>
          <span className={css.cta}>Guess the player</span>
        </div>
      </Link>
      <Link to="/who-fits" className={css.game}>
        <MiniFits />
        <div className={css.text}>
          <h2>Who fits?</h2>
          <p>Two or three boxes to tick: a club, a country, a trophy. Name everyone you can who ticks them all.</p>
          <span className={css.cta}>Start naming</span>
        </div>
      </Link>
    </section>

    <section className={css.tools} aria-label="Look things up">
      <h2>Or just look things up</h2>
      <p>
        <Link to="/players">Players</Link> finds who was in which squad: a club, a season, a country, a shirt number.{' '}
        <Link to="/combos">Combos</Link> finds who ticks every box across a whole career: two clubs, a title, a manager,
        a teammate.
      </p>
    </section>
  </div>
);

export default Home;
