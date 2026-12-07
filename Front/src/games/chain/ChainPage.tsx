import { CSSProperties, Fragment, useEffect, useRef, useState } from 'react';
import { fetchConnection, fetchPath, fetchWellKnown } from '../../api/client';
import { Connection, Player } from '../../api/types';
import { teamColor } from '../../data/teamColor';
import PlayerSearch from '../../components/PlayerSearch';
import Sticker from '../../components/Sticker';
import ClubList from './ClubList';
import { Chain, ChainPlayer, Link, extend, isSolved, last, newChain, steps, undo } from './chain';
import css from './ChainPage.module.css';

const EASY_KEY = 'chainEasyMode';
const POOL_KEY = 'chainPool';

/** Who random pairs are drawn from: the N best-known Players. */
const POOLS = [
  { size: 300, label: 'Stars' },
  { size: 1500, label: 'Well known' },
  { size: 6000, label: 'Deep cuts' },
];

const pickTwo = (pool: ChainPlayer[]): [ChainPlayer, ChainPlayer] => {
  const a = pool[Math.floor(Math.random() * pool.length)];
  let b = a;
  while (b.player_id === a.player_id) b = pool[Math.floor(Math.random() * pool.length)];
  return [a, b];
};

const surname = (name: string) => name.split(' ').slice(-1)[0];
const handshakes = (n: number) => `${n} handshake${n === 1 ? '' : 's'}`;

type Note = { kind: 'bad' | 'plain'; text: string } | null;

/** The chains found so far, shortest first; each one avoids the middle Players of those before it. */
type Shortest =
  { state: 'loading' } | { state: 'none' } | { state: 'done'; routes: Link[][]; more: 'idle' | 'loading' | 'none' };

/** The Players between start and end on every route shown, for the next search to step around. */
const middles = (routes: Link[][]) => routes.flatMap((links) => links.slice(0, -1).map((l) => l.player.player_id));

/** The shortest chain with the clubs of each handshake. */
const loadShortest = async (a: ChainPlayer, b: ChainPlayer, avoid: number[] = []): Promise<Link[] | null> => {
  const path = await fetchPath(a.player_id, b.player_id, avoid);
  if (path.length < 2) return null;
  const vias = await Promise.all(path.slice(1).map((p, i) => fetchConnection(path[i].player_id, p.player_id)));
  return path.slice(1).map((player, i) => ({ player, via: vias[i] }));
};

/** A Player on the strand: their sticker (or face, when compact) and name. */
const PlayerNode = ({
  player,
  role,
  easy = false,
  landing = false,
  compact = false,
}: {
  player: ChainPlayer;
  role?: string;
  easy?: boolean;
  landing?: boolean;
  compact?: boolean;
}) => (
  <li className={`${css.node} ${compact ? css.compact : ''}`}>
    {compact ? (
      <img src={player.img_ref} alt="" className={css.face} />
    ) : (
      <Sticker name={player.name} image={player.img_ref} size="small" landing={landing} />
    )}
    <div className={css.who}>
      <span className={css.name}>{player.name}</span>
      {role && <span className={css.role}>{role}</span>}
      {easy && <ClubList playerId={player.player_id} />}
    </div>
  </li>
);

/** A handshake: a line in the shared club's colour, labelled with the clubs and Seasons. */
const Handshake = ({ via, compact = false }: { via: Connection[]; compact?: boolean }) => (
  <li
    className={`${css.handshake} ${compact ? css.compact : ''}`}
    style={{ '--club': teamColor(via[0].team_name) } as CSSProperties}
  >
    <span className={css.wire} aria-hidden="true" />
    <span className={css.via}>
      {via.slice(0, 2).map((c) => (
        <span key={`${c.team_name}-${c.years}`}>
          {c.team_name} <span className={css.years}>{c.years}</span>
        </span>
      ))}
      {via.length > 2 && <span className={css.years}>and {via.length - 2} more</span>}
    </span>
  </li>
);

/** Start, then each handshake and the Player it reached. */
const Strand = ({
  start,
  links,
  easy = false,
  compact = false,
}: {
  start: ChainPlayer;
  links: Link[];
  easy?: boolean;
  compact?: boolean;
}) => (
  <>
    <PlayerNode player={start} easy={easy} compact={compact} />
    {links.map((link) => (
      <Fragment key={link.player.player_id}>
        <Handshake via={link.via} compact={compact} />
        <PlayerNode player={link.player} easy={easy} landing={!compact} compact={compact} />
      </Fragment>
    ))}
  </>
);

const ChainPage = () => {
  const [chain, setChain] = useState<Chain | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const [shortest, setShortest] = useState<Shortest | null>(null);
  const [customFrom, setCustomFrom] = useState<Player | null>(null);
  const [easy, setEasy] = useState(() => localStorage.getItem(EASY_KEY) === '1');
  const [poolSize, setPoolSize] = useState(() => Number(localStorage.getItem(POOL_KEY)) || POOLS[0].size);
  const strandEnd = useRef<HTMLLIElement>(null);

  const toggleEasy = (on: boolean) => {
    setEasy(on);
    localStorage.setItem(EASY_KEY, on ? '1' : '0');
  };

  const start = (a: ChainPlayer, b: ChainPlayer) => {
    setChain(newChain(a, b));
    setNote(null);
    setShortest(null);
  };

  /** A random pair of well-known players who weren't teammates themselves. */
  const randomPair = async (size = poolSize) => {
    setBusy(true);
    try {
      const pool = await fetchWellKnown(size);
      for (let attempt = 0; attempt < 6; attempt++) {
        const [a, b] = pickTwo(pool);
        if ((await fetchConnection(a.player_id, b.player_id)).length === 0 || attempt === 5) {
          start(a, b);
          return;
        }
      }
    } catch {
      setNote({ kind: 'bad', text: "Couldn't reach the backend to pick a pair." });
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    randomPair();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the newest handshake in view above the docked search.
  const length = chain?.links.length ?? 0;
  useEffect(() => {
    if (length > 0) strandEnd.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [length]);

  const reveal = (c: Chain) => {
    setShortest({ state: 'loading' });
    loadShortest(c.start, c.end)
      .then((links) => setShortest(links ? { state: 'done', routes: [links], more: 'idle' } : { state: 'none' }))
      .catch(() => setShortest({ state: 'none' }));
  };

  /** One more route that shares no middle Player with the ones already shown. */
  const another = async () => {
    if (!chain || shortest?.state !== 'done') return;
    const { routes } = shortest;
    setShortest({ ...shortest, more: 'loading' });
    try {
      const links = await loadShortest(chain.start, chain.end, middles(routes));
      // A direct handshake has no middle to avoid, so it would come back again.
      const fresh = links && links.length > 1;
      setShortest({ state: 'done', routes: fresh ? [...routes, links] : routes, more: fresh ? 'idle' : 'none' });
    } catch {
      setShortest({ state: 'done', routes, more: 'none' });
    }
  };

  const add = async (player: Player) => {
    if (!chain || busy) return;
    setBusy(true);
    setNote({ kind: 'plain', text: `Checking ${player.name}…` });
    try {
      const prev = last(chain);
      const via = await fetchConnection(prev.player_id, player.player_id);
      const next = extend(chain, player, via);
      if (next === 'already-in-chain') {
        setNote({ kind: 'plain', text: `${player.name} is already in your chain.` });
        return;
      }
      if (next === 'never-teammates') {
        setNote({ kind: 'bad', text: `${player.name} never shared a squad with ${prev.name}.` });
        return;
      }
      // If the new link played with the target too, the chain closes itself.
      let done = next;
      if (!isSolved(next)) {
        const toEnd = await fetchConnection(player.player_id, chain.end.player_id);
        const closed = extend(next, chain.end, toEnd);
        if (typeof closed !== 'string') done = closed;
      }
      setChain(done);
      setNote(null);
      if (isSolved(done)) reveal(done);
    } catch {
      setNote({ kind: 'bad', text: "Couldn't check that link. Is the backend running?" });
    } finally {
      setBusy(false);
    }
  };

  const solved = chain ? isSolved(chain) : false;
  const best = shortest?.state === 'done' ? shortest.routes[0].length : null;
  const playing = chain !== null && !solved && shortest === null;

  const verdict = () => {
    if (!chain || best === null) return '';
    if (!solved) return `The shortest chain takes ${handshakes(best)}.`;
    return steps(chain) <= best
      ? `Linked in ${handshakes(best)}. As short as it gets.`
      : `Linked in ${handshakes(steps(chain))}. The shortest takes ${best}.`;
  };

  return (
    <div className={css.page}>
      <header className={css.head}>
        <div className={css.titleRow}>
          <h1 className={css.title}>Chain</h1>
          <button type="button" className={css.secondary} onClick={() => randomPair()} disabled={busy}>
            New pair
          </button>
        </div>
        <p className={css.lede}>
          {chain
            ? `Get from ${surname(chain.start.name)} to ${surname(chain.end.name)} through teammates, one shared squad at a time.`
            : 'Picking two players…'}
        </p>
        <div className={css.options}>
          <label className={css.easy}>
            Pairs from
            <select
              className={css.pool}
              value={poolSize}
              onChange={(e) => {
                const size = Number(e.target.value);
                setPoolSize(size);
                localStorage.setItem(POOL_KEY, String(size));
                randomPair(size);
              }}
            >
              {POOLS.map((p) => (
                <option key={p.size} value={p.size}>
                  {p.label} (top {p.size.toLocaleString()})
                </option>
              ))}
            </select>
          </label>
          <label className={css.easy}>
            <input type="checkbox" checked={easy} onChange={(e) => toggleEasy(e.target.checked)} />
            Easy mode: show every club
          </label>
          <details className={css.custom}>
            <summary>Choose your own pair</summary>
            <div className={css.customBody}>
              <PlayerSearch label="From" placeholder="First player" onPick={setCustomFrom} />
              <PlayerSearch
                label={customFrom ? `From ${customFrom.name} to` : 'To'}
                placeholder="Second player"
                onPick={(p) => customFrom && p.player_id !== customFrom.player_id && start(customFrom, p)}
              />
            </div>
          </details>
        </div>
      </header>

      {chain && (
        <ol className={css.strand} aria-label="Your chain">
          <Strand start={chain.start} links={chain.links} easy={easy} />
          {!solved && (
            <>
              <li className={css.gap} ref={strandEnd}>
                <span className={`${css.wire} ${css.open}`} aria-hidden="true" />
                {playing ? (
                  <div className={css.missing}>
                    <PlayerSearch
                      label={`Who played with ${last(chain).name}?`}
                      placeholder="Type a name"
                      onPick={add}
                      results="inline"
                      context={
                        <span className={css.sheetContext}>
                          <img src={last(chain).img_ref} alt="" />
                          Who played with {last(chain).name}?
                          <span className={css.sheetTarget}>Heading for {chain.end.name}</span>
                        </span>
                      }
                    />
                    <div aria-live="polite" className={css.noteBox}>
                      {note && <p className={css[note.kind]}>{note.text}</p>}
                    </div>
                    <div className={css.missingActions}>
                      <span className={css.count}>
                        {steps(chain) === 0 ? 'No handshakes yet' : `${handshakes(steps(chain))} so far`}
                      </span>
                      {chain.links.length > 0 && (
                        <button
                          type="button"
                          className={css.textButton}
                          onClick={() => setChain(undo(chain))}
                          disabled={busy}
                        >
                          Undo
                        </button>
                      )}
                      <button type="button" className={css.textButton} onClick={() => reveal(chain)} disabled={busy}>
                        Show the shortest chain
                      </button>
                    </div>
                  </div>
                ) : (
                  <span className={css.count}>Gave up after {handshakes(steps(chain))}</span>
                )}
              </li>
              <PlayerNode player={chain.end} role="The target" easy={easy} />
            </>
          )}
          {solved && <li ref={strandEnd} className={css.endMark} aria-hidden="true" />}
        </ol>
      )}

      {chain && shortest && (
        <section className={css.answer} aria-label="Shortest chain">
          {shortest.state === 'loading' && <p className={css.muted}>Finding the shortest chain…</p>}
          {shortest.state === 'none' && (
            <p className={css.muted}>No chain links these two in the data we have. Try another pair.</p>
          )}
          {shortest.state === 'done' && (
            <>
              <h2 className={css.verdict}>{verdict()}</h2>
              <div className={css.routes}>
                {shortest.routes.map((links, r) => (
                  <div key={links.map((l) => l.player.player_id).join('-')} className={css.route}>
                    <h3 className={css.routeTitle}>
                      {r === 0 ? 'Shortest route' : `Route ${r + 1}`}, {handshakes(links.length)}
                    </h3>
                    <ol className={css.strand}>
                      <Strand start={chain.start} links={links} compact />
                    </ol>
                  </div>
                ))}
              </div>
              <div className={css.answerActions}>
                {shortest.more === 'none' ? (
                  <p className={css.muted}>No other route without the players above.</p>
                ) : (
                  <button
                    type="button"
                    className={css.secondary}
                    onClick={another}
                    disabled={shortest.more === 'loading'}
                  >
                    {shortest.more === 'loading' ? 'Looking for another route…' : 'Show another route'}
                  </button>
                )}
                <button type="button" className={css.primary} onClick={() => randomPair()} disabled={busy}>
                  Play another pair
                </button>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
};

export default ChainPage;
