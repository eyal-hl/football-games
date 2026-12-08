import { useEffect, useRef, useState } from 'react';
import { fetchHistory, fetchWellKnown } from '../../api/client';
import { Player } from '../../api/types';
import { POOLS } from '../../data/pools';
import PlayerSearch from '../../components/PlayerSearch';
import Sticker from '../../components/Sticker';
import { spells } from '../chain/spells';
import { Round, birthYearShown, clue, giveUp, guess, hiddenCount, newRound, score } from './whoAmI';
import StatsLine from '../../components/StatsLine';
import { useResult } from '../../components/useResult';
import css from './WhoAmIPage.module.css';

const POOL_KEY = 'whoAmIPool';
/** Careers this short give too little to go on. */
const MIN_CLUBS = 3;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Name the Player from their clubs, shown one at a time, oldest first. */
const WhoAmIPage = () => {
  const [poolSize, setPoolSize] = useState(() => Number(localStorage.getItem(POOL_KEY)) || POOLS[0].size);
  const [round, setRound] = useState<Round | null>(null);
  const [error, setError] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const deal = useRef(0);

  const next = async (size = poolSize) => {
    const mine = ++deal.current;
    setRound(null);
    setError(false);
    setNote(null);
    try {
      const pool = await fetchWellKnown(size);
      for (let attempt = 0; attempt < 8; attempt++) {
        const answer = pool[Math.floor(Math.random() * pool.length)];
        const clubs = spells(await fetchHistory(answer.player_id));
        if (clubs.length >= MIN_CLUBS || attempt === 7) {
          if (mine === deal.current) setRound(newRound(answer, clubs));
          return;
        }
      }
    } catch {
      if (mine === deal.current) setError(true);
    }
  };

  useEffect(() => {
    next();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onGuess = (player: Player) => {
    if (!round) return;
    const after = guess(round, player);
    setRound(after);
    setNote(
      after.state === 'won'
        ? null
        : after === round
          ? `You already tried ${player.name}.`
          : `Not ${player.name}.${hiddenCount(after) < hiddenCount(round) ? ' Here’s another club.' : ''}`
    );
  };

  const playing = round?.state === 'playing';
  const result = useResult('whoami', round?.answer, !!round && !playing, round?.state === 'won');
  const clubsSoFar = round ? round.clubs.slice(0, round.shown).map((c) => c.team) : [];

  return (
    <div className={css.page}>
      <header className={css.head}>
        <div className={css.titleRow}>
          <h1 className={css.title}>Who am I?</h1>
          <button type="button" className={css.secondary} onClick={() => next()}>
            {playing ? 'Skip' : 'Next player'}
          </button>
        </div>
        <p className={css.lede}>A career, one club at a time. Name the player in as few clubs as you can.</p>
        <label className={css.pool}>
          Players from
          <select
            className="turf-select"
            value={poolSize}
            onChange={(e) => {
              const size = Number(e.target.value);
              setPoolSize(size);
              localStorage.setItem(POOL_KEY, String(size));
              next(size);
            }}
          >
            {POOLS.map((p) => (
              <option key={p.size} value={p.size}>
                {p.label} (top {p.size.toLocaleString()})
              </option>
            ))}
          </select>
        </label>
      </header>

      {error && <p className={css.bad}>Couldn't pick a player. Is the backend running?</p>}
      {!error && !round && <p className={css.muted}>Picking a career…</p>}

      {round && (
        <section className={css.card} aria-label="The career">
          <div className={css.mystery}>
            {round.state === 'playing' ? (
              <div className={css.unknown} aria-label="Unknown player">
                ?
              </div>
            ) : (
              <Sticker name={round.answer.name} image={round.answer.img_ref} landing />
            )}
            <div className={css.verdict} aria-live="polite">
              {round.state === 'won' && (
                <>
                  <p className={css.good}>
                    {round.answer.name}, with {plural(score(round), 'club')} showing.
                  </p>
                  <p className={css.muted}>
                    {score(round) === 1 ? 'From the first club alone. Remarkable.' : `Out of ${round.clubs.length}.`}
                  </p>
                </>
              )}
              {round.state === 'lost' && <p className={css.plain}>It was {round.answer.name}.</p>}
              <StatsLine game="whoami" stats={result} />
              {round.state === 'playing' && (
                <>
                  <p className={css.plain}>{plural(round.clubs.length, 'club')} in this career.</p>
                  {birthYearShown(round) && round.answer.birth_date && (
                    <p className={css.muted}>Born in {round.answer.birth_date.slice(0, 4)}.</p>
                  )}
                </>
              )}
            </div>
          </div>

          <ol className={css.clubs}>
            {round.clubs.map(
              (c, i) =>
                (i < round.shown || !playing) && (
                  <li
                    key={`${c.team_id}-${c.years}`}
                    className={`${css.club} ${i === round.shown - 1 && playing ? css.fresh : ''}`}
                  >
                    <img src={c.team_img} alt="" className={css.crest} />
                    <span className={css.clubText}>
                      <span className={css.clubName}>{c.team}</span>
                      <span className={css.clubMeta}>{[c.years, c.league].filter(Boolean).join(' · ')}</span>
                    </span>
                  </li>
                )
            )}
            {/* The clubs still to come, as one slot, so the guess stays in view. */}
            {playing && round.shown < round.clubs.length && (
              <li className={css.hidden}>{plural(round.clubs.length - round.shown, 'more club')} to come</li>
            )}
          </ol>

          {round.misses.length > 0 && <p className={css.misses}>Not: {round.misses.map((m) => m.name).join(', ')}</p>}

          {!playing && (
            <div className={css.actions}>
              <button type="button" className={css.primary} onClick={() => next()}>
                Next player
              </button>
            </div>
          )}

          {playing && (
            <div className={css.controls}>
              <PlayerSearch
                label="Who is it?"
                placeholder="Type a name"
                onPick={onGuess}
                hint={note}
                context={<>Clubs so far: {clubsSoFar.join(' → ')}</>}
              />
              <div className={css.actions}>
                <button
                  type="button"
                  className={css.secondary}
                  onClick={() => setRound(clue(round))}
                  disabled={birthYearShown(round) || (!round.answer.birth_date && round.shown >= round.clubs.length)}
                >
                  {round.shown < round.clubs.length ? 'Show another club' : 'Show birth year'}
                </button>
                <button type="button" className={css.textButton} onClick={() => setRound(giveUp(round))}>
                  Give up
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};

export default WhoAmIPage;
