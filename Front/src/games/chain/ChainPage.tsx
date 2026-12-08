import { CSSProperties, Fragment, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { fetchConnection, fetchPath, fetchPlayer, fetchWellKnown } from '../../api/client';
import { Connection, Player } from '../../api/types';
import { teamColor } from '../../data/teamColor';
import PlayerSearch from '../../components/PlayerSearch';
import { shareLink } from '../../components/share';
import Sticker from '../../components/Sticker';
import ClubList from './ClubList';
import {
  Chain,
  ChainPlayer,
  Link,
  extend,
  extendBack,
  first,
  isSharedSolution,
  isSolved,
  join,
  last,
  newChain,
  readShare,
  shareQuery,
  steps,
  undo,
} from './chain';
import { POOLS } from '../../data/pools';
import StatsLine from '../../components/StatsLine';
import { useResult } from '../../components/useResult';
import { track } from '../../components/track';
import css from './ChainPage.module.css';

const EASY_KEY = 'chainEasyMode';
const POOL_KEY = 'chainPool';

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

const MORE_ROUTES = 5;

const avoidIds = (chain: Chain) => chain.avoid.map((p) => p.player_id);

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

/** A chosen Player, big enough to recognise at a glance, with a way to take them back. */
const Picked = ({ player, label, onClear }: { player: ChainPlayer; label: string; onClear: () => void }) => (
  <div className={css.picked}>
    <img src={player.img_ref} alt="" />
    <span className={css.pickedText}>
      <span className={css.pickedLabel}>{label}</span>
      <span className={css.pickedName}>{player.name}</span>
    </span>
    <button type="button" className={css.unpick} onClick={onClear} aria-label={`Remove ${player.name}`}>
      ×
    </button>
  </div>
);

/** The Players a chain may not go through, as faces and names. */
const AvoidList = ({ players, onRemove }: { players: ChainPlayer[]; onRemove?: (p: ChainPlayer) => void }) => (
  <ul className={css.avoidList}>
    {players.map((p) => (
      <li key={p.player_id}>
        <img src={p.img_ref} alt="" />
        {p.name}
        {onRemove && (
          <button type="button" onClick={() => onRemove(p)} aria-label={`Allow ${p.name} again`}>
            ×
          </button>
        )}
      </li>
    ))}
  </ul>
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
  const [customTo, setCustomTo] = useState<Player | null>(null);
  const [customAvoid, setCustomAvoid] = useState<Player[]>([]);
  // A chain someone shared, solved: shown as theirs until you try the pair yourself.
  const [sharedSolution, setSharedSolution] = useState(false);
  /** Counts pairs played, so playing the same pair again records a new game. */
  const [round, setRound] = useState(0);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const customBox = useRef<HTMLDetailsElement>(null);
  const [easy, setEasy] = useState(() => localStorage.getItem(EASY_KEY) === '1');
  const [poolSize, setPoolSize] = useState(() => Number(localStorage.getItem(POOL_KEY)) || POOLS[0].size);
  const strandEnd = useRef<HTMLLIElement>(null);
  const answer = useRef<HTMLElement>(null);

  const toggleEasy = (on: boolean) => {
    setEasy(on);
    localStorage.setItem(EASY_KEY, on ? '1' : '0');
  };

  const customReady = customFrom && customTo && customFrom.player_id !== customTo.player_id;
  const startCustom = () => {
    if (!customFrom || !customTo) return;
    track(customAvoid.length ? 'chain/custom-pair-avoiding' : 'chain/custom-pair');
    start(customFrom, customTo, customAvoid);
    if (customBox.current) customBox.current.open = false;
  };
  const avoidCustom = (p: Player) =>
    !customAvoid.some((a) => a.player_id === p.player_id) && setCustomAvoid([...customAvoid, p]);

  const start = (a: ChainPlayer, b: ChainPlayer, avoid: ChainPlayer[] = []) => {
    setRound((n) => n + 1);
    setChain(newChain(a, b, avoid));
    setNote(null);
    setShortest(null);
    setSharedSolution(false);
    setShareNote(null);
    if (params.toString()) setParams({}, { replace: true });
  };

  /** Opens a shared link: the pair (and what to avoid) to play, or someone's solved chain to look at. */
  const openShared = async (): Promise<boolean> => {
    const shared = readShare(params);
    if (!shared) return false;
    setBusy(true);
    try {
      const ids = [shared.from, shared.to, ...shared.avoid, ...shared.route];
      const found = new Map((await Promise.all(ids.map(fetchPlayer))).map((p) => [p.player_id, p]));
      const [a, b] = [found.get(shared.from)!, found.get(shared.to)!];
      let c = newChain(
        a,
        b,
        shared.avoid.map((id) => found.get(id)!)
      );
      if (isSharedSolution(params)) {
        const steps = [...shared.route, shared.to].map((id) => found.get(id)!);
        const before = [a, ...steps.slice(0, -1)];
        const vias = await Promise.all(steps.map((p, i) => fetchConnection(before[i].player_id, p.player_id)));
        for (let i = 0; i < steps.length; i++) {
          const next = extend(c, steps[i], vias[i]);
          if (typeof next === 'string') break;
          c = next;
        }
      }
      setChain(c);
      setSharedSolution(isSolved(c));
      return true;
    } catch {
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** A link to this pair, or to your solved chain: the phone's share sheet, else the clipboard. */
  const share = async (withRoute: boolean) => {
    if (!chain) return;
    const done = await shareLink(
      `Chain: ${chain.start.name} to ${chain.end.name}`,
      `chain?${shareQuery(chain, withRoute)}`
    );
    if (done === 'copied') setShareNote(withRoute ? 'Link to your chain copied' : 'Link to this pair copied');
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
    openShared().then((opened) => {
      if (!opened) randomPair();
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the newest handshake in view above the docked search.
  const length = chain ? steps(chain) : 0;
  useEffect(() => {
    if (length > 0) strandEnd.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [length]);

  // Bring the verdict into view once the shortest chain is in, so it isn't missed below the strand.
  const answered = shortest?.state === 'done' || shortest?.state === 'none';
  useEffect(() => {
    if (answered) answer.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [answered]);

  const reveal = (c: Chain) => {
    track('chain/show-shortest');
    setShortest({ state: 'loading' });
    loadShortest(c.start, c.end, avoidIds(c))
      .then((links) => setShortest(links ? { state: 'done', routes: [links], more: 'idle' } : { state: 'none' }))
      .catch(() => setShortest({ state: 'none' }));
  };

  /** Up to MORE_ROUTES more routes, each sharing no middle Player with any shown before it. */
  const more = async () => {
    if (!chain || shortest?.state !== 'done') return;
    track('chain/more-routes');
    let { routes } = shortest;
    setShortest({ ...shortest, more: 'loading' });
    try {
      for (let i = 0; i < MORE_ROUTES; i++) {
        const links = await loadShortest(chain.start, chain.end, [...avoidIds(chain), ...middles(routes)]);
        // A direct handshake has no middle to avoid, so it would come back again.
        if (!links || links.length < 2) {
          setShortest({ state: 'done', routes, more: 'none' });
          return;
        }
        routes = [...routes, links];
        setShortest({ state: 'done', routes, more: 'loading' });
      }
      setShortest({ state: 'done', routes, more: 'idle' });
    } catch {
      setShortest({ state: 'done', routes, more: 'none' });
    }
  };

  /** A Teammate of either end of the gap: the start side's last Player or the end side's first. */
  const add = async (player: Player) => {
    if (!chain || busy) return;
    setBusy(true);
    setNote({ kind: 'plain', text: `Checking ${player.name}…` });
    try {
      const head = last(chain);
      const tail = first(chain);
      const toTarget = player.player_id === chain.end.player_id;
      const [viaHead, viaTail] = await Promise.all([
        fetchConnection(head.player_id, player.player_id),
        toTarget ? Promise.resolve([]) : fetchConnection(player.player_id, tail.player_id),
      ]);
      const next = viaHead.length || toTarget ? extend(chain, player, viaHead) : extendBack(chain, player, viaTail);
      if (next === 'avoided') {
        setNote({ kind: 'bad', text: `${player.name} is off limits in this chain.` });
        return;
      }
      if (next === 'already-in-chain') {
        setNote({ kind: 'plain', text: `${player.name} is already in your chain.` });
        return;
      }
      if (next === 'never-teammates') {
        const whom = toTarget ? head.name : `${head.name} or ${tail.name}`;
        setNote({ kind: 'bad', text: `${player.name} never shared a squad with ${whom}.` });
        return;
      }
      // Played with both sides: the chain closes through them.
      const closed = viaHead.length && viaTail.length ? join(next, viaTail) : next;
      const done = typeof closed === 'string' ? next : closed;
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

  // A chain is over once the shortest is known: solved (a win if as short) or given up. Someone else's
  // shared chain isn't yours, so it doesn't count.
  const answeredNow = shortest?.state === 'done' || shortest?.state === 'none';
  const result = useResult(
    'chain',
    chain?.start && chain.end ? `${chain.start.player_id}-${chain.end.player_id}-${round}` : null,
    !!chain && answeredNow && !sharedSolution,
    !!chain && solved && best !== null && steps(chain) <= best
  );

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
          {chain && (
            <button type="button" className={css.secondary} onClick={() => share(false)}>
              Share this pair
            </button>
          )}
          {chain && solved && !sharedSolution && (
            <button type="button" className={css.secondary} onClick={() => share(true)}>
              Share your chain
            </button>
          )}
          <button type="button" className={css.secondary} onClick={() => randomPair()} disabled={busy}>
            New pair
          </button>
          {shareNote && (
            <span className={css.shareNote} role="status">
              {shareNote}
            </span>
          )}
        </div>
        <p className={css.lede}>
          {chain
            ? `Get from ${surname(chain.start.name)} to ${surname(chain.end.name)} through teammates, one shared squad at a time.`
            : 'Picking two players…'}
        </p>
        {chain && chain.avoid.length > 0 && (
          <div className={css.avoiding}>
            <span>Not through</span>
            <AvoidList players={chain.avoid} />
          </div>
        )}
        <div className={css.options}>
          <label className={css.easy}>
            Pairs from
            <select
              className="turf-select"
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
          <details className={css.custom} ref={customBox}>
            <summary>Choose your own pair</summary>
            <div className={css.customBody}>
              {customFrom ? (
                <Picked player={customFrom} label="From" onClear={() => setCustomFrom(null)} />
              ) : (
                <PlayerSearch label="From" placeholder="First player" onPick={setCustomFrom} />
              )}
              {customTo ? (
                <Picked player={customTo} label="To" onClear={() => setCustomTo(null)} />
              ) : (
                <PlayerSearch label="To" placeholder="Second player" onPick={setCustomTo} />
              )}
            </div>
            <div className={css.customAvoid}>
              <PlayerSearch
                label="Without going through (optional)"
                placeholder="A player to leave out"
                onPick={avoidCustom}
              />
              {customAvoid.length > 0 && (
                <AvoidList
                  players={customAvoid}
                  onRemove={(p) => setCustomAvoid(customAvoid.filter((a) => a.player_id !== p.player_id))}
                />
              )}
            </div>
            <button type="button" className={css.primary} onClick={startCustom} disabled={!customReady}>
              {customReady ? `Link ${surname(customFrom.name)} to ${surname(customTo.name)}` : 'Pick both players'}
            </button>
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
                      label={`Who played with ${last(chain).name} or ${first(chain).name}?`}
                      placeholder="Type a name"
                      onPick={add}
                      results="inline"
                      context={
                        <span className={css.sheetContext}>
                          <img src={last(chain).img_ref} alt="" />
                          Who played with {last(chain).name} or {first(chain).name}?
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
                      {steps(chain) > 0 && (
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
              {[...chain.back].reverse().map((link) => (
                <Fragment key={link.player.player_id}>
                  <PlayerNode player={link.player} easy={easy} landing />
                  <Handshake via={link.via} />
                </Fragment>
              ))}
              <PlayerNode player={chain.end} role="The target" easy={easy} />
            </>
          )}
          {solved && <li ref={strandEnd} className={css.endMark} aria-hidden="true" />}
        </ol>
      )}

      {chain && sharedSolution && !shortest && (
        <section className={css.answer} aria-label="A shared chain">
          <h2 className={css.verdict}>Someone linked these two in {handshakes(steps(chain))}. Can you match it?</h2>
          <div className={css.answerActions}>
            <button type="button" className={css.primary} onClick={() => start(chain.start, chain.end, chain.avoid)}>
              Try it yourself
            </button>
            <button type="button" className={css.secondary} onClick={() => reveal(chain)}>
              Show the shortest chain
            </button>
          </div>
        </section>
      )}

      {chain && shortest && (
        <section className={css.answer} aria-label="Shortest chain" ref={answer}>
          {shortest.state === 'loading' && <p className={css.muted}>Finding the shortest chain…</p>}
          {shortest.state === 'none' && (
            <p className={css.muted}>No chain links these two in the data we have. Try another pair.</p>
          )}
          {shortest.state === 'done' && (
            <>
              <h2 className={css.verdict}>
                {sharedSolution ? `The shortest chain takes ${handshakes(best ?? 0)}.` : verdict()}
              </h2>
              <StatsLine game="chain" stats={result} />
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
                  <button type="button" className={css.secondary} onClick={more} disabled={shortest.more === 'loading'}>
                    {shortest.more === 'loading' ? 'Looking for more routes…' : `Show ${MORE_ROUTES} more routes`}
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
