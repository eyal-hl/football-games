import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { fetchCriteria, fetchMatching } from '../api/client';
import { Criterion, CriterionRef, Matching, Player } from '../api/types';
import CriterionPicker from '../components/CriterionPicker';
import PlayerSearch from '../components/PlayerSearch';
import PlayerCareer from '../components/PlayerCareer';
import Sheet from '../components/Sheet';
import { shareLink } from '../components/share';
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
  award: 'Won',
  national: 'Played for',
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
  { label: 'World Cup winners who played for Real Madrid', refs: ['award:world_cup', 'team:real_madrid'] },
  { label: 'Teammates of both Messi and Ronaldo', refs: ['player:28003', 'player:8198'] },
];

/** A small padlock: closed when the condition is a must. */
const Padlock = ({ closed }: { closed: boolean }) => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
    <rect x="3" y="7" width="10" height="8" rx="1.5" fill="currentColor" />
    <path
      d={closed ? 'M5 7V5a3 3 0 0 1 6 0v2' : 'M5 7V5a3 3 0 0 1 5.8-1'}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    />
  </svg>
);

type Load = { state: 'loading' } | { state: 'error'; message: string } | { state: 'done'; matching: Matching };

/** Players who meet every condition, each at any point in their career. The conditions live in the URL. */
const CombosPage = () => {
  const [params, setParams] = useSearchParams();
  const refs = params
    .getAll('c')
    .map(toRef)
    .filter((r): r is CriterionRef => r !== null);
  const key = refs.map(fromRef).join('|');
  // Locked conditions are musts; the "at least" count is over the others.
  const locked = new Set(params.getAll('m').filter((m) => key.split('|').includes(m)));
  const optional = refs.filter((r) => !locked.has(fromRef(r)));
  // How many of the unlocked conditions a player must meet: all of them unless the URL says fewer.
  const need = Math.min(Number(params.get('n')) || optional.length, optional.length);
  const lockKey = [...locked].sort().join('|');
  const [shown, setShown] = useState<Criterion[]>([]);
  const [load, setLoad] = useState<Load | null>(null);
  const [career, setCareer] = useState<Player | null>(null);
  // The player whose met and missed conditions are open (only when not every one is needed).
  const [opened, setOpened] = useState<number | null>(null);
  const [shared, setShared] = useState(false);
  const share = async () => {
    const title = shown.map((c) => `${READS[c.type]} ${c.name}`).join(' and ');
    setShared((await shareLink(`Combos: ${title}`, `combos?${params.toString()}`)) === 'copied');
  };
  const named = (r: CriterionRef) => shown.find((c) => fromRef(c) === fromRef(r));

  const write = (next: string[], lockedNext: Set<string>, n: number) => {
    const keep = [...lockedNext].filter((m) => next.includes(m));
    const free = next.length - keep.length;
    setParams(
      next.length ? { c: next, ...(keep.length ? { m: keep } : {}), ...(n < free ? { n: String(n) } : {}) } : {},
      {
        replace: false,
      }
    );
  };
  // Any change to the conditions goes back to needing all of them; only the select asks for fewer.
  const setRefs = (next: string[], n = Infinity) => write(next, locked, n);
  const toggleLock = (ref: string) => {
    const next = new Set(locked);
    if (next.has(ref)) next.delete(ref);
    else next.add(ref);
    write(refs.map(fromRef), next, Infinity);
  };
  const add = (ref: string) => !key.split('|').includes(ref) && setRefs([...refs.map(fromRef), ref]);
  const remove = (ref: string) => setRefs(refs.map(fromRef).filter((r) => r !== ref));

  useEffect(() => {
    setShared(false);
    const asked = key ? (key.split('|').map(toRef) as CriterionRef[]) : [];
    const musts = lockKey ? lockKey.split('|') : [];
    const free = asked.filter((r) => !musts.includes(fromRef(r)));
    if (!asked.length) {
      setShown([]);
      setLoad(null);
      return;
    }
    const controller = new AbortController();
    fetchCriteria(asked).then(setShown, () => undefined);
    setLoad({ state: 'loading' });
    fetchMatching(
      free,
      controller.signal,
      need < free.length ? need : undefined,
      asked.filter((r) => musts.includes(fromRef(r)))
    )
      .then((matching) => setLoad({ state: 'done', matching }))
      .catch(
        (e) =>
          e.name !== 'AbortError' &&
          setLoad({
            state: 'error',
            message:
              need === free.length && asked.filter((r) => r.type === 'nationality').length > 1
                ? 'A player has only one country here. Remove one of them.'
                : "Search isn't answering. Is the backend running?",
          })
      );
    return () => controller.abort();
  }, [key, need, lockKey]);

  const total = load?.state === 'done' ? load.matching.total : null;

  return (
    <div className={css.page}>
      <header className={css.head}>
        <h1 className={css.title}>Combos</h1>
        <p className={css.lede}>
          Stack up anything a career can hold: clubs, leagues, titles, managers, teammates, a country. See every player
          who ticks them, at any point in their career. Lock the musts and ask for at least a few of the rest.
        </p>
      </header>

      {shown.length > 0 && (
        <ul className={css.conditions} aria-label="Conditions">
          {shown.map((c, i) => (
            <li key={fromRef(c)} className={css.conditionItem}>
              {i > 0 && <span className={css.and}>and </span>}
              <span className={`${css.condition} ${locked.has(fromRef(c)) ? css.locked : ''}`}>
                {shown.length >= 2 && (
                  <button
                    type="button"
                    className={css.lock}
                    aria-pressed={locked.has(fromRef(c))}
                    onClick={() => toggleLock(fromRef(c))}
                    title={locked.has(fromRef(c)) ? 'A must. Tap to make it optional' : 'Tap to make it a must'}
                    aria-label={`${READS[c.type]} ${c.name} is a must`}
                  >
                    <Padlock closed={locked.has(fromRef(c))} />
                  </button>
                )}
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

      {optional.length >= 2 && (
        <label className={css.need}>
          {locked.size > 0
            ? `Must meet the locked ${locked.size === 1 ? 'one' : locked.size}, and`
            : 'Show players who meet'}
          <select value={need} onChange={(e) => setRefs(refs.map(fromRef), Number(e.target.value))}>
            {Array.from({ length: optional.length }, (_, i) => optional.length - i).map((n) => (
              <option key={n} value={n}>
                {n === optional.length ? `all ${n}` : `at least ${n}`}
              </option>
            ))}
          </select>
          {locked.size > 0 ? `of the other ${optional.length}` : 'of these'}
        </label>
      )}
      {refs.length >= 3 && locked.size === 0 && need < optional.length && (
        <p className={css.hint}>Tap the lock on a condition to make it a must, whatever the count says.</p>
      )}

      <section className={css.adders} aria-label="Add a condition">
        <CriterionPicker
          label={
            shown.length
              ? 'And another'
              : 'A club, league, title, manager, country, position, shirt number or birth decade'
          }
          placeholder="e.g. Chelsea, Zidane, #10, 1980s"
          kinds={[
            'team',
            'league',
            'title',
            'award',
            'manager',
            'national',
            'nationality',
            'position',
            'number',
            'decade',
          ]}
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
                  ? need < optional.length
                    ? `Nobody meets ${need} of those`
                    : 'Nobody fits all of that'
                  : total === 1
                    ? 'One player fits'
                    : `${total.toLocaleString()} players fit`}
            </h2>
            <span className={css.summaryActions}>
              <button type="button" className={css.textButton} onClick={share}>
                {shared ? 'Link copied' : 'Share'}
              </button>
              <button type="button" className={css.textButton} onClick={() => setRefs([])}>
                Start over
              </button>
            </span>
          </div>
          {load?.state === 'error' && <p className={css.bad}>{load.message}</p>}
          {load?.state === 'done' && load.matching.total > load.matching.players.length && (
            <p className={css.muted}>
              The first {load.matching.players.length}
              {need < optional.length ? ', most conditions met first, then best known' : ', best known first'}.
            </p>
          )}
          {load?.state === 'done' && load.matching.total === 0 && (
            <p className={css.muted}>Remove a condition and try again.</p>
          )}
          {load?.state === 'done' && (
            <ul className={css.cards}>
              {load.matching.players.map((p, i) => {
                const partial = need < optional.length;
                const open = partial && opened === p.player_id;
                return (
                  <li key={p.player_id} className={css.card}>
                    <button type="button" className={css.row} onClick={() => setCareer(p)}>
                      <img src={p.img_ref} alt="" className={css.face} loading="lazy" />
                      <span className={css.who}>
                        <span className={css.name}>{p.name}</span>
                        <span className={css.detail}>{p.birth_date && `b. ${p.birth_date.slice(0, 4)}`}</span>
                      </span>
                    </button>
                    {partial && (
                      <button
                        type="button"
                        className={css.metToggle}
                        aria-expanded={open}
                        onClick={() => setOpened(open ? null : p.player_id)}
                        title="Which ones?"
                      >
                        {load.matching.met[i]} of {optional.length}
                        {locked.size ? ' others' : ''}
                        <span aria-hidden="true">{open ? ' ▴' : ' ▾'}</span>
                      </button>
                    )}
                    {open && (
                      <ul className={css.metList}>
                        {optional.map((r, k) => {
                          const hit = load.matching.which?.[i]?.includes(k);
                          const c = named(r);
                          return (
                            <li key={fromRef(r)} className={hit ? css.hit : css.miss}>
                              <span aria-hidden="true">{hit ? '✓' : '✗'}</span>
                              <span className="visually-hidden">{hit ? 'Meets' : 'Misses'} </span>
                              {c ? `${READS[c.type]} ${c.name}` : fromRef(r)}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </li>
                );
              })}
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
