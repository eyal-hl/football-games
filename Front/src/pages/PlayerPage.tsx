import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fetchProfile } from '../api/client';
import { Held, Profile } from '../api/types';
import CriterionBadge from '../components/CriterionBadge';
import PlayerCareer from '../components/PlayerCareer';
import Sticker from '../components/Sticker';
import css from './PlayerPage.module.css';

type Load = { state: 'loading' } | { state: 'missing' } | { state: 'error' } | { state: 'done'; profile: Profile };

const season = (y: number) => `${y}/${String((y + 1) % 100).padStart(2, '0')}`;

/** '2009/10, 2010/11', or the first and last when there are many. */
const seasons = (years: number[]) =>
  years.length > 4 ? `${season(years[0])} to ${season(years[years.length - 1])}` : years.map(season).join(', ');

const HeldList = ({
  title,
  items,
  empty,
  showYears = true,
}: {
  title: string;
  items: Held[];
  empty: string;
  showYears?: boolean;
}) => (
  <section className={css.section}>
    <h2 className={css.heading}>{title}</h2>
    {items.length === 0 ? (
      <p className={css.muted}>{empty}</p>
    ) : (
      <ul className={css.held}>
        {items.map((h) => (
          <li key={h.criterion.code} className={css.heldItem}>
            <CriterionBadge criterion={h.criterion} />
            <span className={css.count}>
              {h.years.length > 1 && <strong>×{h.years.length} </strong>}
              {showYears && seasons(h.years)}
            </span>
          </li>
        ))}
      </ul>
    )}
  </section>
);

/** One Player: their career, titles, managers, and best-known Teammates (each a link to their own page). */
const PlayerPage = () => {
  const id = Number(useParams().id);
  const [load, setLoad] = useState<Load>({ state: 'loading' });

  useEffect(() => {
    let stale = false;
    setLoad({ state: 'loading' });
    window.scrollTo(0, 0);
    fetchProfile(id)
      .then((profile) => {
        if (stale) return;
        setLoad({ state: 'done', profile });
        document.title = `${profile.player.name} · Football Explorer`;
      })
      .catch((e: Error) => !stale && setLoad({ state: /404/.test(e.message) ? 'missing' : 'error' }));
    return () => {
      stale = true;
    };
  }, [id]);

  if (load.state === 'loading') return <p className={css.page}>Loading…</p>;
  if (load.state === 'missing') return <p className={css.page}>No player with that id.</p>;
  if (load.state === 'error') return <p className={css.page}>Couldn't load this player. Try again in a moment.</p>;

  const { player, titles, awards, managers, teammates, national, caps } = load.profile;
  const born = player.birth_date && new Date(player.birth_date).getFullYear();
  const country = national ? `${national.name}, ${caps} ${caps === 1 ? 'cap' : 'caps'}` : player.nationality;
  return (
    <div className={css.page}>
      <p className={css.facts}>
        {national?.image && <img src={national.image} alt="" className={css.flag} />}
        {[country, born && `born ${born}`].filter(Boolean).join(' · ')}
      </p>
      <div className={css.columns}>
        <div className={css.card}>
          <PlayerCareer player={player} profileLink={false} />
        </div>
        <div className={css.side}>
          {awards.length > 0 && <HeldList title="Awards" items={awards} empty="" showYears={false} />}
          <HeldList title="Titles" items={titles} empty="No titles we track." />
          <HeldList title="Played under" items={managers} empty="None of the managers we track." />
        </div>
      </div>
      <section className={css.section}>
        <h2 className={css.heading}>Best-known teammates</h2>
        <ul className={css.mates}>
          {teammates.map((p) => (
            <li key={p.player_id}>
              <Link to={`/player/${p.player_id}`} className={css.mate}>
                <Sticker name={p.name} image={p.img_ref} size="small" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};

export default PlayerPage;
