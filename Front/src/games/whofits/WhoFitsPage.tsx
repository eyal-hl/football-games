import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { fetchCriteria, fetchMatching, fetchWellKnown } from '../../api/client';
import { LEVELS, Level, readLevel } from '../../data/levels';
import { POOLS } from '../../data/pools';
import { Criterion, CriterionRef, Player } from '../../api/types';
import defaultPresets from '../../data/defaultPresets.json';
import CriterionBadge from '../../components/CriterionBadge';
import CriterionPicker from '../../components/CriterionPicker';
import PlayerSearch from '../../components/PlayerSearch';
import PlayerCareer from '../../components/PlayerCareer';
import Sheet from '../../components/Sheet';
import Sticker from '../../components/Sticker';
import { shareLink } from '../../components/share';
import { Round, draw, suitsLevel, giveUp, guess, livesLeft, newRound, toRef, wasFound } from './whoFits';
import StatsLine from '../../components/StatsLine';
import { useResult } from '../../components/useResult';
import { track } from '../../components/track';
import css from './WhoFitsPage.module.css';

const COUNT_KEY = 'whoFitsCount';
const LEVEL_KEY = 'whoFitsLevel';
const POOL: CriterionRef[] = (defaultPresets as Record<string, CriterionRef[]>).default;

/** At most this many conditions in a round you make yourself. */
const MOST_CONDITIONS = 4;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const fromText = (text: string): CriterionRef | null => {
  const [type, ...code] = text.split(':');
  return code.length ? ({ type, code: code.join(':') } as CriterionRef) : null;
};

type Note = { kind: 'good' | 'bad' | 'plain'; text: string } | null;

/** Name as many players as you can who meet every condition, at any point in their career. */
const WhoFitsPage = () => {
  const [params, setParams] = useSearchParams();
  const [count, setCount] = useState(() => Number(localStorage.getItem(COUNT_KEY)) || 2);
  const [level, setLevel] = useState<Level>(() => readLevel(LEVEL_KEY));
  const [round, setRound] = useState<Round | null>(null);
  const [error, setError] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const [fresh, setFresh] = useState<number | null>(null);
  const [career, setCareer] = useState<Player | null>(null);
  const [copied, setCopied] = useState(false);
  const [custom, setCustom] = useState<Criterion[]>([]);
  const [customNote, setCustomNote] = useState<string | null>(null);
  const customBox = useRef<HTMLDetailsElement>(null);
  const pool = useRef<Criterion[] | null>(null);
  const deal = useRef(0);

  /** Plays these Criteria: everyone who fits them is fetched up front. */
  const play = async (criteria: Criterion[], mine: number) => {
    const fits = await fetchMatching(criteria, undefined, undefined, [], 1000);
    if (mine !== deal.current) return false;
    setRound(newRound(criteria, fits.players));
    setParams({ c: criteria.map(toRef) }, { replace: true });
    return true;
  };

  /** A new round: the Criteria in the link, or a random draw with a fair number of players who fit. */
  const next = async (n = count, shared: CriterionRef[] = [], lvl = level) => {
    const mine = ++deal.current;
    setRound(null);
    setError(false);
    setNote(null);
    setCopied(false);
    try {
      if (shared.length) {
        const criteria = await fetchCriteria(shared);
        if (criteria.length && (await play(criteria, mine))) return;
      }
      pool.current ??= await fetchCriteria(POOL);
      const stars = new Set((await fetchWellKnown(POOLS[0].size)).map((p) => p.player_id));
      for (let attempt = 0; attempt < 16; attempt++) {
        const criteria = draw(pool.current, n);
        const { total, players } = await fetchMatching(criteria, undefined, undefined, [], 20);
        if (mine !== deal.current) return;
        if (suitsLevel(lvl, total, players, stars) || attempt === 15) {
          if (total > 0 && (await play(criteria, mine))) return;
        }
      }
      if (mine === deal.current) setError(true);
    } catch {
      if (mine === deal.current) setError(true);
    }
  };

  const addCustom = (c: Criterion) => {
    setCustomNote(null);
    if (custom.some((x) => toRef(x) === toRef(c)) || custom.length >= MOST_CONDITIONS) return;
    setCustom([...custom, c]);
  };
  const addTeammate = async (p: Player) => {
    const [c] = await fetchCriteria([{ type: 'player', code: String(p.player_id) }]);
    if (c) addCustom(c);
  };

  /** Plays the conditions you chose, as long as somebody fits them all. */
  const playCustom = async () => {
    track('whofits/custom-round');
    const mine = ++deal.current;
    setCustomNote('Checking…');
    try {
      const { total } = await fetchMatching(custom, undefined, undefined, [], 1);
      if (mine !== deal.current) return;
      if (total === 0) {
        setCustomNote('Nobody fits all of those. Take one away.');
        return;
      }
      setNote(null);
      setCopied(false);
      if (await play(custom, mine)) {
        setCustom([]);
        setCustomNote(null);
        if (customBox.current) customBox.current.open = false;
      }
    } catch {
      setCustomNote("Couldn't check those. Is the backend running?");
    }
  };

  useEffect(() => {
    next(
      count,
      params
        .getAll('c')
        .map(fromText)
        .filter((r): r is CriterionRef => r !== null)
    );
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onGuess = (player: Player) => {
    if (!round) return;
    const { round: after, outcome } = guess(round, player);
    setRound(after);
    setFresh(outcome === 'found' ? player.player_id : null);
    setNote(
      outcome === 'found'
        ? { kind: 'good', text: `${player.name} fits.` }
        : outcome === 'again'
          ? { kind: 'plain', text: `You already named ${player.name}.` }
          : { kind: 'bad', text: `${player.name} doesn’t fit all of them.` }
    );
  };

  const share = async () => {
    if (!round) return;
    const title = round.criteria.map((c) => c.name).join(' + ');
    setCopied((await shareLink(`Who fits? ${title}`, `who-fits?${params.toString()}`)) === 'copied');
  };

  const playing = round?.state === 'playing';
  // A win: naming at least half of everyone who fits.
  const result = useResult(
    'whofits',
    round?.answers,
    round?.state === 'over',
    !!round && round.found.length * 2 >= round.answers.length
  );

  return (
    <div className={css.page}>
      <header className={css.head}>
        <div className={css.titleRow}>
          <h1 className={css.title}>Who fits?</h1>
          {round && (
            <button type="button" className={css.secondary} onClick={share}>
              {copied ? 'Link copied' : 'Share'}
            </button>
          )}
          <button type="button" className={css.secondary} onClick={() => next()}>
            {playing ? 'New conditions' : 'Play again'}
          </button>
        </div>
        <p className={css.lede}>Name as many players as you can who tick every box, at any point in their career.</p>
        <label className={css.pool}>
          Conditions
          <select
            className="turf-select"
            value={count}
            onChange={(e) => {
              const n = Number(e.target.value);
              setCount(n);
              localStorage.setItem(COUNT_KEY, String(n));
              next(n);
            }}
          >
            <option value={2}>2</option>
            <option value={3}>3</option>
          </select>
        </label>
        <label className={css.pool}>
          Level
          <select
            className="turf-select"
            value={level}
            onChange={(e) => {
              const lvl = e.target.value as Level;
              setLevel(lvl);
              localStorage.setItem(LEVEL_KEY, lvl);
              next(count, [], lvl);
            }}
          >
            {LEVELS.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <details className={css.custom} ref={customBox}>
          <summary>Make your own</summary>
          {custom.length > 0 && (
            <ul className={css.chosen} aria-label="Your conditions">
              {custom.map((c) => (
                <li key={toRef(c)}>
                  {c.image && <img src={c.image} alt="" />}
                  {c.name}
                  <button
                    type="button"
                    onClick={() => setCustom(custom.filter((x) => toRef(x) !== toRef(c)))}
                    aria-label={`Remove ${c.name}`}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
          {custom.length < MOST_CONDITIONS && (
            <div className={css.customBody}>
              <CriterionPicker
                label={custom.length ? 'And another' : 'A club, league, title, manager, country…'}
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
                onPick={addCustom}
              />
              <PlayerSearch label="Or someone they played with" placeholder="e.g. Pirlo" onPick={addTeammate} />
            </div>
          )}
          <div className={css.customActions}>
            <button type="button" className={css.primary} onClick={playCustom} disabled={custom.length < 1}>
              {custom.length
                ? `Play ${custom.length === 1 ? 'this one' : `these ${custom.length}`}`
                : 'Pick a condition or two'}
            </button>
            {customNote && <span className={css.muted}>{customNote}</span>}
          </div>
        </details>
      </header>

      {error && <p className={css.bad}>Couldn't find conditions to play. Is the backend running?</p>}
      {!error && !round && <p className={css.muted}>Finding conditions with enough players…</p>}

      {round && (
        <>
          <ul className={css.criteria} aria-label="Conditions">
            {round.criteria.map((c, i) => (
              <li key={toRef(c)}>
                {i > 0 && <span className={css.plus}>+</span>}
                <div className={css.criterion}>
                  <CriterionBadge criterion={c} />
                </div>
              </li>
            ))}
          </ul>

          <div className={css.score} aria-live="polite">
            <span className={css.big}>
              {round.found.length} <span className={css.of}>of {round.answers.length}</span>
            </span>
            <span className={css.lives} aria-label={`${livesLeft(round)} wrong names left`}>
              {Array.from({ length: 3 }, (_, i) => (
                <span key={i} className={i < livesLeft(round) ? css.life : css.lost} aria-hidden="true" />
              ))}
            </span>
          </div>

          {playing && (
            <div className={css.controls}>
              <PlayerSearch
                label="A player who fits them all"
                placeholder="Type a name"
                onPick={onGuess}
                results="inline"
                context={<span>{round.criteria.map((c) => c.name).join(' + ')}</span>}
                focusOn={round}
              />
              <div className={css.noteBox}>{note && <p className={css[note.kind]}>{note.text}</p>}</div>
              <button type="button" className={css.textButton} onClick={() => setRound(giveUp(round))}>
                Show everyone who fits
              </button>
            </div>
          )}

          {playing && round.found.length > 0 && (
            <ul className={css.stickers} aria-label="Found so far">
              {[...round.found].reverse().map((p) => (
                <li key={p.player_id}>
                  <Sticker name={p.name} image={p.img_ref} size="small" landing={p.player_id === fresh} />
                </li>
              ))}
            </ul>
          )}

          {!playing && (
            <section className={css.result}>
              <h2 className={css.verdict}>
                {round.found.length === round.answers.length
                  ? `Every one of them. All ${round.answers.length}.`
                  : `You named ${round.found.length} of ${plural(round.answers.length, 'player')}.`}
              </h2>
              <StatsLine game="whofits" stats={result} />
              <ul className={css.everyone}>
                {round.answers.map((p) => (
                  <li key={p.player_id}>
                    <button
                      type="button"
                      className={`${css.row} ${wasFound(round, p.player_id) ? css.yours : ''}`}
                      onClick={() => setCareer(p)}
                    >
                      <img src={p.img_ref} alt="" loading="lazy" />
                      <span>{p.name}</span>
                      {wasFound(round, p.player_id) && <span className={css.tick}>yours</span>}
                    </button>
                  </li>
                ))}
              </ul>
              {round.misses.length > 0 && (
                <p className={css.muted}>Didn’t fit: {round.misses.map((m) => m.name).join(', ')}.</p>
              )}
            </section>
          )}
        </>
      )}

      <Sheet open={!!career} onClose={() => setCareer(null)} label="Career">
        {career && <PlayerCareer player={career} />}
      </Sheet>
    </div>
  );
};

export default WhoFitsPage;
