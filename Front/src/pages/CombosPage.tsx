import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { fetchCriteria, fetchMatching } from '../api/client';
import { Criterion, CriterionRef, Matching, Player } from '../api/types';
import CriterionPicker from '../components/CriterionPicker';
import PlayerSearch from '../components/PlayerSearch';
import PlayerCareer from '../components/PlayerCareer';
import Sheet from '../components/Sheet';
import css from './Explore.module.css';

/** How each condition reads on its card: "Played for" Chelsea. */
const READS: Record<Criterion['type'], string> = {
  team: 'Played for',
  league: 'Played in',
  title: 'Won',
  manager: 'Played under',
  nationality: 'From',
  player: 'Played with',
  position: 'Played as',
  number: 'Wore',
  decade: 'Born in the',
};

const toRef = (text: string): CriterionRef | null => {
  const [type, ...code] = text.split(':');
  return type in READS && code.length ? { type: type as CriterionRef['type'], code: code.join(':') } : null;
};
const fromRef = (r: CriterionRef) => `${r.type}:${r.code}`;

const EXAMPLES: { label: string; refs: string[] }[] = [
  { label: 'Manchester United and Chelsea', refs: ['team:manchester_united', 'team:fc_chelsea'] },
  { label: 'Real Madrid and Barcelona', refs: ['team:real_madrid', 'team:fc_barcelona'] },
  { label: 'Under Ferguson and Mourinho', refs: ['manager:sir_alex_ferguson', 'manager:jose_mourinho'] },
  {
    label: 'Argentines who won the Champions League',
    refs: ['nationality:Argentina', 'title:uefa_champions_league_winner'],
  },
  { label: 'Teammates of both Messi and Ronaldo', refs: ['player:28003', 'player:8198'] },
];

type Load = { state: 'loading' } | { state: 'error'; message: string } | { state: 'done'; matching: Matching };

/** Players who meet every condition, each at any point in their career. The conditions live in the URL. */
const CombosPage = () => {
  const [params, setParams] = useSearchParams();
  const refs = params
    .getAll('c')
    .map(toRef)
    .filter((r): r is CriterionRef => r !== null);
  const key = refs.map(fromRef).join('|');
  const [shown, setShown] = useState<Criterion[]>([]);
  const [load, setLoad] = useState<Load | null>(null);
  const [career, setCareer] = useState<Player | null>(null);

  const setRefs = (next: string[]) => setParams(next.length ? { c: next } : {}, { replace: false });
  const add = (ref: string) => !key.split('|').includes(ref) && setRefs([...refs.map(fromRef), ref]);
  const remove = (ref: string) => setRefs(refs.map(fromRef).filter((r) => r !== ref));

  useEffect(() => {
    const asked = key ? (key.split('|').map(toRef) as CriterionRef[]) : [];
    if (!asked.length) {
      setShown([]);
      setLoad(null);
      return;
    }
    const controller = new AbortController();
    fetchCriteria(asked).then(setShown, () => undefined);
    setLoad({ state: 'loading' });
    fetchMatching(asked, controller.signal)
      .then((matching) => setLoad({ state: 'done', matching }))
      .catch(
        (e) =>
          e.name !== 'AbortError' &&
          setLoad({
            state: 'error',
            message:
              asked.filter((r) => r.type === 'nationality').length > 1
                ? 'A player has only one country here. Remove one of them.'
                : "Search isn't answering. Is the backend running?",
          })
      );
    return () => controller.abort();
  }, [key]);

  const total = load?.state === 'done' ? load.matching.total : null;

  return (
    <div className={css.page}>
      <header className={css.head}>
        <h1 className={css.title}>Combos</h1>
        <p className={css.lede}>
          Stack up anything a career can hold: clubs, leagues, titles, managers, teammates, a country. See every player
          who ticks all of them, at any point in their career.
        </p>
      </header>

      {shown.length > 0 && (
        <ul className={css.conditions} aria-label="Conditions">
          {shown.map((c, i) => (
            <li key={fromRef(c)} className={css.conditionItem}>
              {i > 0 && <span className={css.and}>and </span>}
              <span className={css.condition}>
                {c.image ? (
                  <img src={c.image} alt="" className={c.type === 'manager' || c.type === 'player' ? css.round : ''} />
                ) : (
                  <span />
                )}
                <span className={css.conditionText}>
                  <span className={css.conditionKind}>{READS[c.type]}</span>
                  <span className={css.conditionName}>{c.name}</span>
                </span>
                <button
                  type="button"
                  className={css.remove}
                  onClick={() => remove(fromRef(c))}
                  aria-label={`Remove ${READS[c.type]} ${c.name}`}
                >
                  ×
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      <section className={css.adders} aria-label="Add a condition">
        <CriterionPicker
          label={
            shown.length
              ? 'And another'
              : 'A club, league, title, manager, country, position, shirt number or birth decade'
          }
          placeholder="e.g. Chelsea, Zidane, #10, 1980s"
          kinds={['team', 'league', 'title', 'manager', 'nationality', 'position', 'number', 'decade']}
          onPick={(c) => add(fromRef(c))}
        />
        <PlayerSearch
          label="Or someone they played with"
          placeholder="e.g. Pirlo"
          onPick={(p) => add(`player:${p.player_id}`)}
          context="Played with…"
        />
      </section>

      {refs.length === 0 ? (
        <section className={css.examples} aria-label="Try one">
          <p>Not sure where to start? Try one:</p>
          <ul>
            {EXAMPLES.map((e) => (
              <li key={e.label}>
                <button type="button" className={css.example} onClick={() => setRefs(e.refs)}>
                  {e.label}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <section className={css.results} aria-live="polite" aria-busy={load?.state === 'loading'}>
          <div className={css.summary}>
            <h2 className={css.question}>
              {total === null
                ? 'Looking…'
                : total === 0
                  ? 'Nobody fits all of that'
                  : total === 1
                    ? 'One player fits'
                    : `${total.toLocaleString()} players fit`}
            </h2>
            <button type="button" className={css.textButton} onClick={() => setRefs([])}>
              Start over
            </button>
          </div>
          {load?.state === 'error' && <p className={css.bad}>{load.message}</p>}
          {load?.state === 'done' && load.matching.total > load.matching.players.length && (
            <p className={css.muted}>
              The {load.matching.players.length} with the longest careers. Add a condition to narrow it.
            </p>
          )}
          {load?.state === 'done' && load.matching.total === 0 && (
            <p className={css.muted}>Remove a condition and try again.</p>
          )}
          {load?.state === 'done' && (
            <ul className={css.cards}>
              {load.matching.players.map((p) => (
                <li key={p.player_id}>
                  <button type="button" className={css.row} onClick={() => setCareer(p)}>
                    <img src={p.img_ref} alt="" className={css.face} loading="lazy" />
                    <span className={css.who}>
                      <span className={css.name}>{p.name}</span>
                      {p.birth_date && <span className={css.detail}>b. {p.birth_date.slice(0, 4)}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <Sheet open={!!career} onClose={() => setCareer(null)} label="Career">
        {career && <PlayerCareer player={career} />}
      </Sheet>
    </div>
  );
};

export default CombosPage;
