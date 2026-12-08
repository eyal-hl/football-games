import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchBoard, fetchCellAnswers, fetchCriteria, fetchWellKnown } from '../../api/client';
import { LEVELS, Level, readLevel } from '../../data/levels';
import { POOLS } from '../../data/pools';
import { Criterion, CriterionRef, Player } from '../../api/types';
import defaultPresets from '../../data/defaultPresets.json';
import CriterionBadge from '../../components/CriterionBadge';
import PlayerSearch from '../../components/PlayerSearch';
import Sticker from '../../components/Sticker';
import Sheet from '../../components/Sheet';
import PlayerCareer from '../../components/PlayerCareer';
import {
  Board,
  Target,
  cellKey,
  cells,
  fillableCount,
  filledCount,
  found,
  guess,
  isComplete,
  newBoard,
  newlyFound,
  suitsLevel,
  withAnswers,
} from './gridBoard';
import StatsLine from '../../components/StatsLine';
import { useResult } from '../../components/useResult';
import { track } from '../../components/track';
import css from './GridPage.module.css';

type Presets = Record<string, CriterionRef[]>;

/** The built-in Presets, plus any stored by hand in localStorage under `criterionPresets` (same shape). */
const loadPresets = (): Presets => {
  try {
    const custom = JSON.parse(localStorage.getItem('criterionPresets') ?? '{}') as Presets;
    return { ...(defaultPresets as Presets), ...custom };
  } catch {
    return defaultPresets as Presets;
  }
};

const SIZES = [3, 4, 5];
const LEVEL_KEY = 'gridLevel';

type Feedback =
  | { kind: 'placed'; player: Player; count: number }
  | { kind: 'miss'; player: Player; where: string }
  | { kind: 'again'; player: Player }
  | { kind: 'wait'; player: Player };

const GridPage = () => {
  const presets = useMemo(loadPresets, []);
  const [presetName, setPresetName] = useState(Object.keys(presets)[0]);
  const [size, setSize] = useState(4);
  const [level, setLevel] = useState<Level>(() => readLevel(LEVEL_KEY));
  const [pool, setPool] = useState<Criterion[] | null>(null);
  const [poolError, setPoolError] = useState(false);
  const [deal, setDeal] = useState(0);
  const [board, setBoard] = useState<Board | null>(null);
  const [target, setTarget] = useState<Target>('all');
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [landed, setLanded] = useState<Set<string>>(new Set());
  const [reveal, setReveal] = useState<{ title: string; players: Player[] | null } | null>(null);
  const [career, setCareer] = useState<Player | null>(null);
  /** After giving up: every slot's Players, best-known first, as they arrive. Null while still playing. */
  const boardRef = useRef<Criterion[] | null>(null);
  const [revealed, setRevealed] = useState<Record<string, Player[]> | null>(null);

  useEffect(() => {
    let stale = false;
    setPool(null);
    setPoolError(false);
    fetchCriteria(presets[presetName])
      .then((criteria) => !stale && setPool(criteria))
      .catch(() => !stale && setPoolError(true));
    return () => {
      stale = true;
    };
  }, [presets, presetName]);

  // A new Preset, size or "New board" deals a new board, then loads who fits every slot in one request.
  useEffect(() => {
    if (!pool) return;
    const dealt = newBoard(pool, size, size);
    setBoard(dealt);
    setTarget('all');
    setFeedback(null);
    setLanded(new Set());
    setRevealed(null);
    let stale = false;
    // Deals again (a few times at most) until the board suits the level; shows the first deal meanwhile.
    (async () => {
      const stars = new Set((await fetchWellKnown(POOLS[0].size).catch(() => [])).map((p) => p.player_id));
      let candidate = dealt;
      for (let attempt = 0; attempt < 8 && !stale; attempt++) {
        if (attempt > 0) candidate = newBoard(pool, size, size);
        const answers = await fetchBoard(candidate.rows, candidate.cols);
        if (stale) return;
        if (suitsLevel(answers, level, stars) || attempt === 7 || stars.size === 0) {
          if (candidate === dealt) setBoard((current) => current && withAnswers(current, answers));
          else {
            // A different board than the one shown: start it fresh (a guess made in the meantime is dropped).
            setBoard(withAnswers(candidate, answers));
            setTarget('all');
            setFeedback(null);
          }
          return;
        }
      }
    })().catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [pool, size, deal, level]);

  const targetName = (b: Board, t: Target) => {
    if (t === 'all') return 'the whole board';
    const [r, c] = t.split('-').map(Number);
    return `${b.rows[r].name} and ${b.cols[c].name}`;
  };

  const onGuess = (player: Player) => {
    if (!board) return;
    const after = guess(board, player, target);
    const fresh = newlyFound(board, after, player.player_id);
    setBoard(after);
    if (!board.answers) {
      setFeedback({ kind: 'wait', player });
    } else if (fresh.length) {
      setFeedback({ kind: 'placed', player, count: fresh.length });
      setLanded(new Set(fresh.map(([r, c]) => cellKey(r, c))));
    } else if (board.guesses.some((g) => g.player.player_id === player.player_id)) {
      setFeedback({ kind: 'again', player });
    } else {
      setFeedback({ kind: 'miss', player, where: targetName(board, target) });
    }
  };

  // A board is over once every slot that can be filled is, or you give up.
  const full = !!board?.answers && fillableCount(board) > 0 && filledCount(board) === fillableCount(board);
  const result = useResult('grid', board?.rows, full || revealed !== null, full);

  const giveUp = () => {
    if (!board?.answers) return;
    track('grid/gave-up');
    const dealt = board;
    setRevealed({});
    setTarget('all');
    setFeedback(null);
    cells(dealt)
      .filter(([r, c]) => (dealt.answers?.[r]?.[c]?.length ?? 0) > 0)
      .forEach(([r, c]) =>
        fetchCellAnswers(dealt.rows[r], dealt.cols[c]).then((players) =>
          setRevealed((cur) => (cur && boardRef.current === dealt.rows ? { ...cur, [cellKey(r, c)]: players } : cur))
        )
      );
  };

  const openReveal = (r: number, c: number) => {
    if (!board) return;
    const title = `${board.rows[r].name} and ${board.cols[c].name}`;
    const known = revealed?.[cellKey(r, c)];
    if (known) {
      setReveal({ title, players: known });
      return;
    }
    setReveal({ title, players: null });
    fetchCellAnswers(board.rows[r], board.cols[c]).then((players) =>
      setReveal((cur) => (cur && cur.title === title ? { title, players } : cur))
    );
  };

  boardRef.current = board?.rows ?? null;
  const foundIds = new Set(board?.guesses.map((g) => g.player.player_id));
  const selected = target === 'all' ? null : target.split('-').map(Number);

  return (
    <div className={css.page}>
      <div className={css.intro}>
        <h1 className={css.title}>Grid</h1>
        <p className={css.lede}>
          Each slot wants a player who fits its row and its column. Pick a slot, or guess for the whole board.
        </p>
      </div>

      <div className={css.controls}>
        {revealed ? (
          <p className={css.gaveUp}>
            Every slot now shows a player who fits. <strong>Tap a slot to see them all.</strong>
          </p>
        ) : (
          <PlayerSearch
            label="Guess a player"
            placeholder="Type a name, e.g. Modrić"
            onPick={onGuess}
            hint={board && <>Guessing for {targetName(board, target)}</>}
            context={board ? <>Guessing for {targetName(board, target)}</> : undefined}
            focusOn={target}
          />
        )}
        <label className={css.field}>
          <span>Criteria</span>
          <select className="turf-select" value={presetName} onChange={(e) => setPresetName(e.target.value)}>
            {Object.keys(presets).map((name) => (
              <option key={name} value={name}>
                {name === 'default' ? 'Mixed' : name}
              </option>
            ))}
          </select>
        </label>
        <label className={css.field}>
          <span>Size</span>
          <select className="turf-select" value={size} onChange={(e) => setSize(Number(e.target.value))}>
            {SIZES.map((s) => (
              <option key={s} value={s}>
                {s} by {s}
              </option>
            ))}
          </select>
        </label>
        <label className={css.field}>
          <span>Level</span>
          <select
            className="turf-select"
            value={level}
            onChange={(e) => {
              const next = e.target.value as Level;
              localStorage.setItem(LEVEL_KEY, next);
              setLevel(next);
            }}
          >
            {LEVELS.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className={css.secondary} onClick={() => setDeal((d) => d + 1)}>
          New board
        </button>
        {board?.answers && !revealed && (
          <button type="button" className={css.quiet} onClick={giveUp}>
            Give up
          </button>
        )}
      </div>

      <div className={css.status} aria-live="polite">
        {feedback?.kind === 'placed' && (
          <p className={css.good}>
            {feedback.player.name} fills {feedback.count === 1 ? 'a slot' : `${feedback.count} slots`}.
          </p>
        )}
        {feedback?.kind === 'miss' && (
          <p className={css.bad}>
            {feedback.player.name} doesn't fit {feedback.where}.
          </p>
        )}
        {feedback?.kind === 'again' && <p>{feedback.player.name} is already in the album.</p>}
        {feedback?.kind === 'wait' && (
          <p>Noted {feedback.player.name}. The board is still loading; it counts once it does.</p>
        )}
        {board?.answers && (
          <p className={css.progress}>
            {filledCount(board)} of {fillableCount(board)} slots filled
          </p>
        )}
        <StatsLine game="grid" stats={result} />
      </div>

      {poolError && <p className={css.bad}>Couldn't load the Criteria. Check that the backend is running.</p>}
      {!poolError && !board && <p className={css.loading}>Dealing a board…</p>}

      {board && (
        <div className={css.scroller}>
          <div
            className={css.board}
            style={{ '--cols': board.cols.length } as React.CSSProperties}
            role="grid"
            aria-label="Grid board"
          >
            <div role="row" className={css.row}>
              <button
                type="button"
                role="gridcell"
                className={`${css.corner} ${target === 'all' ? css.on : ''}`}
                aria-pressed={target === 'all'}
                onClick={() => setTarget('all')}
              >
                Whole board
              </button>
              {board.cols.map((col, c) => (
                <div
                  role="columnheader"
                  key={`c-${col.type}-${col.code}`}
                  className={`${css.head} ${selected?.[1] === c ? css.hot : ''}`}
                >
                  <CriterionBadge criterion={col} />
                </div>
              ))}
            </div>
            {board.rows.map((row, r) => (
              <div role="row" className={css.row} key={`r-${row.type}-${row.code}`}>
                <div role="rowheader" className={`${css.head} ${selected?.[0] === r ? css.hot : ''}`}>
                  <CriterionBadge criterion={row} />
                </div>
                {board.cols.map((col, c) => {
                  const key = cellKey(r, c);
                  const total = board.answers?.[r]?.[c]?.length ?? null;
                  const got = found(board, r, c);
                  const latest = got[got.length - 1];
                  const shown = !latest && revealed ? revealed[key]?.[0] : undefined;
                  const label =
                    total === null
                      ? `${row.name} and ${col.name}: loading`
                      : `${row.name} and ${col.name}: ${total} fit, ${got.length} found`;
                  return (
                    <button
                      type="button"
                      role="gridcell"
                      key={key}
                      aria-label={label}
                      aria-pressed={target === key}
                      className={[
                        css.slot,
                        target === key ? css.on : '',
                        total === 0 ? css.empty : '',
                        isComplete(board, r, c) ? css.complete : '',
                        shown ? css.given : '',
                      ].join(' ')}
                      disabled={total === 0}
                      onClick={() => (revealed ? total && openReveal(r, c) : setTarget(target === key ? 'all' : key))}
                    >
                      {total === null && <span className={css.count}>…</span>}
                      {total === 0 && <span className={css.count}>Nobody fits</span>}
                      {total !== null && total > 0 && !latest && !shown && (
                        <span className={css.count}>{revealed ? '…' : `${total} fit`}</span>
                      )}
                      {shown && (
                        <>
                          <Sticker key={shown.player_id} name={shown.name} image={shown.img_ref} />
                          <span className={css.tally}>{total === 1 ? 'Only one' : `+${(total ?? 1) - 1}`}</span>
                        </>
                      )}
                      {latest && (
                        <>
                          <Sticker
                            key={latest.player_id}
                            name={latest.name}
                            image={latest.img_ref}
                            landing={landed.has(key)}
                          />
                          <span className={css.tally}>
                            {got.length}/{total}
                          </span>
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}

      {board && selected && !revealed && (
        <div className={css.selection}>
          <p>
            Slot: <strong>{targetName(board, target)}</strong>
          </p>
          {found(board, selected[0], selected[1]).length > 0 && (
            <ul className={css.foundList} aria-label="Found for this slot">
              {found(board, selected[0], selected[1]).map((p) => (
                <li key={p.player_id}>
                  <button type="button" className={css.link} onClick={() => setCareer(p)}>
                    {p.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button type="button" className={css.secondary} onClick={() => openReveal(selected[0], selected[1])}>
            Show everyone who fits
          </button>
        </div>
      )}

      <Sheet open={!!reveal} onClose={() => setReveal(null)} label="Players who fit">
        {reveal && (
          <div className={css.reveal}>
            <h2>{reveal.title}</h2>
            {reveal.players === null ? (
              <p>Loading…</p>
            ) : (
              <>
                <p>
                  {reveal.players.length === 1 ? 'One player fits' : `${reveal.players.length} players fit`}, best known
                  first.
                </p>
                <ul>
                  {reveal.players.map((p) => (
                    <li key={p.player_id}>
                      <button type="button" className={css.revealRow} onClick={() => setCareer(p)}>
                        <img src={p.img_ref} alt="" loading="lazy" />
                        <span>
                          <span className={css.revealName}>{p.name}</span>
                          {foundIds.has(p.player_id) && <span className={css.yours}>You found this one</span>}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </Sheet>

      <Sheet open={!!career} onClose={() => setCareer(null)} label="Career">
        {career && <PlayerCareer player={career} />}
      </Sheet>
    </div>
  );
};

export default GridPage;
