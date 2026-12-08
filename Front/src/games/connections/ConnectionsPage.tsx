import { useMemo, useState } from 'react';
import { fetchConnections, searchPlayers } from '../../api/client';
import PlayerSearch from '../../components/PlayerSearch';
import PlayerCareer from '../../components/PlayerCareer';
import { Graph, GraphBuilder, emptyGraph } from './connectionsGraph';
import GraphCanvas from './GraphCanvas';
import { teamColor } from '../../data/teamColor';
import css from './ConnectionsPage.module.css';

/** Ready-made pages for an empty start: each name is looked up and its best-known match added. */
const EXAMPLES: { label: string; names: string[] }[] = [
  { label: 'Messi, Neymar and Suárez', names: ['Lionel Messi', 'Neymar', 'Luis Suárez'] },
  { label: 'Pirlo, Buffon and Del Piero', names: ['Andrea Pirlo', 'Gianluigi Buffon', 'Alessandro Del Piero'] },
  { label: 'Beckham, Ronaldo and Zlatan', names: ['David Beckham', 'Cristiano Ronaldo', 'Zlatan Ibrahimović'] },
];

const ConnectionsPage = () => {
  const [graph, setGraph] = useState<Graph>(emptyGraph);
  const [generation, setGeneration] = useState(0);
  // A fresh builder per generation, so "Start over" really starts over.
  const builder = useMemo(() => new GraphBuilder(fetchConnections, setGraph), [generation]); // eslint-disable-line react-hooks/exhaustive-deps
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);

  const selected = graph.nodes.find((n) => n.id === selectedId) ?? null;
  const selectedLinks = selected ? graph.links.filter((l) => l.source === selected.id || l.target === selected.id) : [];
  const nameOf = (id: string) => graph.nodes.find((n) => n.id === id)?.name ?? '';

  const tryExample = async (names: string[]) => {
    setAdding(names.join(', '));
    try {
      const found = await Promise.all(names.map((n) => searchPlayers(n).then((r) => r[0])));
      const players = found.filter(Boolean);
      await builder.addPlayers(players);
      if (players.length) setSelectedId(String(players[0].player_id));
    } finally {
      setAdding(null);
    }
  };

  const startOver = () => {
    setGraph(emptyGraph());
    setSelectedId(null);
    setGeneration((g) => g + 1);
  };

  return (
    <div className={css.page}>
      <aside className={css.side}>
        <div className={css.intro}>
          <h1 className={css.title}>Connections</h1>
          <p className={css.lede}>
            Add players to the page. Two players are joined by a line for every club where they shared a squad, in that
            club's colour.
          </p>
        </div>

        <PlayerSearch
          label="Add a player"
          placeholder="Type a name, e.g. Pirlo"
          onPick={(p) => {
            setAdding(p.name);
            builder.addPlayers([p]).then(() => setAdding(null));
            setSelectedId(String(p.player_id));
          }}
          hint={adding ? `Adding ${adding} and their shared squads…` : undefined}
        />

        {graph.nodes.length > 0 && (
          <div className={css.summary}>
            <p>
              {graph.nodes.length} {graph.nodes.length === 1 ? 'player' : 'players'}, {graph.links.length}{' '}
              {graph.links.length === 1 ? 'shared squad' : 'shared squads'}
            </p>
            <button type="button" className={css.secondary} onClick={startOver}>
              Start over
            </button>
          </div>
        )}

        {selected && (
          <div className={css.detail}>
            <div className={css.selectedHead}>
              <p>
                Selected: <strong>{selected.name}</strong>
              </p>
              <button
                type="button"
                className={css.textButton}
                onClick={() => {
                  builder.removePlayer(selected.id);
                  setSelectedId(null);
                }}
              >
                Take off the page
              </button>
            </div>
            {selectedLinks.length > 0 ? (
              <ul className={css.links} aria-label={`${selected.name}'s teammates on the page`}>
                {selectedLinks.map((l) => (
                  <li key={`${l.source}-${l.target}-${l.timesMet}`}>
                    <span className={css.swatch} style={{ background: teamColor(l.label) }} aria-hidden="true" />
                    <span>
                      With <strong>{nameOf(l.source === selected.id ? l.target : l.source)}</strong> at {l.label},{' '}
                      {l.years}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={css.muted}>{selected.name} shares no squad with anyone else on the page yet.</p>
            )}
            <div className={css.career}>
              <PlayerCareer
                player={{ player_id: Number(selected.id), name: selected.name, img_ref: selected.img_ref }}
              />
            </div>
          </div>
        )}
      </aside>

      <section className={css.stage} aria-label="Connections graph">
        {graph.nodes.length === 0 ? (
          <div className={css.empty}>
            <div className={css.emptyCard}>
              <p>The page is empty. Add a player, then another, and see whether they ever shared a dressing room.</p>
              <p className={css.tryLabel}>Or start with:</p>
              <ul className={css.examples}>
                {EXAMPLES.map((e) => (
                  <li key={e.label}>
                    <button
                      type="button"
                      className={css.example}
                      onClick={() => tryExample(e.names)}
                      disabled={adding !== null}
                    >
                      {e.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : (
          <GraphCanvas graph={graph} selectedId={selectedId} onSelect={setSelectedId} />
        )}
      </section>
    </div>
  );
};

export default ConnectionsPage;
