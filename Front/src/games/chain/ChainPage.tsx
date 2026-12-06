import { useEffect, useState } from 'react';
import { fetchConnection, fetchPath } from '../../api/client';
import { Connection, Player } from '../../api/types';
import famous from '../../data/famousPlayers.json';
import PlayerSearch from '../../components/PlayerSearch';
import Sticker from '../../components/Sticker';
import ClubList from './ClubList';
import { Chain, ChainPlayer, Link, extend, isSolved, last, newChain, steps, undo } from './chain';
import css from './ChainPage.module.css';

const FAMOUS: ChainPlayer[] = famous;

const pickTwo = (): [ChainPlayer, ChainPlayer] => {
  const a = FAMOUS[Math.floor(Math.random() * FAMOUS.length)];
  let b = a;
  while (b.player_id === a.player_id) b = FAMOUS[Math.floor(Math.random() * FAMOUS.length)];
  return [a, b];
};

const clubs = (via: Connection[]) => via.map((c) => `${c.team_name}, ${c.years}`).join('; ');

/** The chains found so far, shortest first; each one avoids the middle Players of those before it. */
type Shortest =
  | { state: 'loading' }
  | { state: 'none' }
  | { state: 'done'; routes: Link[][]; more: 'idle' | 'loading' | 'none' };

/** The Players between start and end on every route shown, for the next search to step around. */
const middles = (routes: Link[][]) => routes.flatMap((links) => links.slice(0, -1).map((l) => l.player.player_id));

const EASY_KEY = 'chainEasyMode';

type Note = { kind: 'bad' | 'good' | 'plain'; text: string } | null;

/** The shortest chain with the clubs of each handshake. */
const loadShortest = async (a: ChainPlayer, b: ChainPlayer, avoid: number[] = []): Promise<Link[] | null> => {
  const path = await fetchPath(a.player_id, b.player_id, avoid);
  if (path.length < 2) return null;
  const vias = await Promise.all(path.slice(1).map((p, i) => fetchConnection(path[i].player_id, p.player_id)));
  return path.slice(1).map((player, i) => ({ player, via: vias[i] }));
};

const ChainRow = ({ link, from, index, easy }: { link: Link; from: string; index: number; easy?: boolean }) => (
  <li className={css.row}>
    <span className={css.step} aria-hidden="true">
      {index}
    </span>
    <Sticker name={link.player.name} image={link.player.img_ref} size="small" landing />
    <div className={css.rowText}>
      <span className={css.rowName}>{link.player.name}</span>
      <span className={css.via}>
        With {from} at {clubs(link.via)}
      </span>
      {easy && <ClubList playerId={link.player.player_id} />}
    </div>
  </li>
);

const ChainPage = () => {
  const [chain, setChain] = useState<Chain | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const [shortest, setShortest] = useState<Shortest | null>(null);
  const [gaveUp, setGaveUp] = useState(false);
  const [customFrom, setCustomFrom] = useState<Player | null>(null);
  const [easy, setEasy] = useState(() => localStorage.getItem(EASY_KEY) === '1');

  const toggleEasy = (on: boolean) => {
    setEasy(on);
    localStorage.setItem(EASY_KEY, on ? '1' : '0');
  };

  const start = (a: ChainPlayer, b: ChainPlayer) => {
    setChain(newChain(a, b));
    setNote(null);
    setShortest(null);
    setGaveUp(false);
  };

  /** A random pair of well-known players who weren't teammates themselves. */
  const randomPair = async () => {
    setBusy(true);
    try {
      for (let attempt = 0; attempt < 6; attempt++) {
        const [a, b] = pickTwo();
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
      if (isSolved(done)) {
        setNote({ kind: 'good', text: `Linked in ${steps(done)} handshakes.` });
        reveal(done);
      } else {
        setNote({ kind: 'good', text: `${player.name} played with ${prev.name}. Who did ${player.name} play with?` });
      }
    } catch {
      setNote({ kind: 'bad', text: "Couldn't check that link. Is the backend running?" });
    } finally {
      setBusy(false);
    }
  };

  const solved = chain ? isSolved(chain) : false;
  const best = shortest?.state === 'done' ? shortest.routes[0].length : null;

  return (
    <div className={css.page}>
      <div className={css.intro}>
        <h1 className={css.title}>Chain</h1>
        <p className={css.lede}>
          Link the two players through teammates. Each player you add must have shared a squad with the one before.
        </p>
        <label className={css.easy}>
          <input type="checkbox" checked={easy} onChange={(e) => toggleEasy(e.target.checked)} />
          Easy mode: show every player's clubs
        </label>
      </div>

      {chain && (
        <div className={css.pair} aria-label="This round">
          <div className={css.end}>
            <Sticker name={chain.start.name} image={chain.start.img_ref} size="small" />
          </div>
          <span className={css.to}>to</span>
          <div className={css.end}>
            <Sticker name={chain.end.name} image={chain.end.img_ref} size="small" />
          </div>
          <div className={css.pairActions}>
            <button type="button" className={css.secondary} onClick={randomPair} disabled={busy}>
              New pair
            </button>
            <details className={css.custom}>
              <summary>Choose your own pair</summary>
              <div className={css.customBody}>
                <PlayerSearch label="From" placeholder="First player" onPick={setCustomFrom} />
                {customFrom && <p className={css.muted}>From {customFrom.name}</p>}
                <PlayerSearch
                  label="To"
                  placeholder="Second player"
                  onPick={(p) => customFrom && p.player_id !== customFrom.player_id && start(customFrom, p)}
                />
              </div>
            </details>
          </div>
        </div>
      )}

      {chain && (
        <ol className={css.chain} aria-label="Your chain">
          <li className={css.row}>
            <span className={css.step} aria-hidden="true">
              0
            </span>
            <Sticker name={chain.start.name} image={chain.start.img_ref} size="small" />
            <div className={css.rowText}>
              <span className={css.rowName}>{chain.start.name}</span>
              <span className={css.via}>Start</span>
              {easy && <ClubList playerId={chain.start.player_id} />}
            </div>
          </li>
          {chain.links.map((link, i) => (
            <ChainRow
              key={link.player.player_id}
              link={link}
              index={i + 1}
              from={(i === 0 ? chain.start : chain.links[i - 1].player).name}
              easy={easy}
            />
          ))}
          {!solved && (
            <li className={`${css.row} ${css.next}`}>
              <span className={css.step} aria-hidden="true">
                {steps(chain) + 1}
              </span>
              <div className={css.emptySlot} aria-hidden="true" />
              <div className={css.rowText}>
                <PlayerSearch
                  label={`A teammate of ${last(chain).name}`}
                  placeholder="Type a name"
                  onPick={add}
                  hint={busy ? 'Checking…' : `Reach ${chain.end.name} to finish.`}
                />
              </div>
            </li>
          )}
          {!solved && easy && (
            <li className={`${css.row} ${css.target}`}>
              <span className={css.step} aria-hidden="true">
                ★
              </span>
              <Sticker name={chain.end.name} image={chain.end.img_ref} size="small" />
              <div className={css.rowText}>
                <span className={css.rowName}>{chain.end.name}</span>
                <span className={css.via}>Target</span>
                <ClubList playerId={chain.end.player_id} />
              </div>
            </li>
          )}
        </ol>
      )}

      <div aria-live="polite" className={css.noteBox}>
        {note && <p className={css[note.kind]}>{note.text}</p>}
      </div>

      {chain && !solved && (
        <div className={css.actions}>
          {chain.links.length > 0 && (
            <button type="button" className={css.secondary} onClick={() => setChain(undo(chain))}>
              Undo last
            </button>
          )}
          {!gaveUp && (
            <button
              type="button"
              className={css.secondary}
              onClick={() => {
                setGaveUp(true);
                reveal(chain);
              }}
            >
              Show the shortest chain
            </button>
          )}
        </div>
      )}

      {chain && shortest && (
        <section className={css.answer} aria-label="Shortest chain">
          {shortest.state === 'loading' && <p className={css.muted}>Finding the shortest chain…</p>}
          {shortest.state === 'none' && (
            <p className={css.muted}>
              No chain links these two in the data we have. Try another pair.
            </p>
          )}
          {shortest.state === 'done' && (
            <>
              <h2 className={css.answerTitle}>
                {solved && best !== null
                  ? steps(chain) <= best
                    ? `As short as it gets: ${best} handshakes.`
                    : `The shortest takes ${best}. Yours took ${steps(chain)}.`
                  : `The shortest chain takes ${best} handshakes.`}
              </h2>
              {shortest.routes.map((links, r) => (
                <div key={links.map((l) => l.player.player_id).join('-')} className={css.route}>
                  {r > 0 && (
                    <h3 className={css.routeTitle}>
                      Route {r + 1}: {links.length} handshakes
                    </h3>
                  )}
                  <ol className={css.chain}>
                    {links.map((link, i) => (
                      <ChainRow
                        key={link.player.player_id}
                        link={link}
                        index={i + 1}
                        from={(i === 0 ? chain.start : links[i - 1].player).name}
                      />
                    ))}
                  </ol>
                </div>
              ))}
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
            </>
          )}
          <button type="button" className={css.primary} onClick={randomPair} disabled={busy}>
            Play another pair
          </button>
        </section>
      )}
    </div>
  );
};

export default ChainPage;
