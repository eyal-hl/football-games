import { useMemo, useState } from 'react';
import SearchBox from '../SearchBox/SearchBox';
import css from './ConnectionsGame.module.css';
import ConnectionsGraph from './ConnectionsGraph/ConnectionsGraph';
import { fetch_all_players_from_team, mass_fetch_connections } from '../../utils/api';
import PlayerHistory from '../Common/PlayerHistory/PlayerHistory';
import { Graph, GraphBuilder, emptyGraph } from './connectionsGraph';

const ConnectionsGame = () => {
  const [graph, setGraph] = useState<Graph>(emptyGraph);
  const builder = useMemo(() => new GraphBuilder(mass_fetch_connections, setGraph), []);
  const [render, setRender] = useState(true);
  const [freezeLayout, setFreezeLayout] = useState(false);
  const [isCustomColors, setIsCustomColors] = useState(false);
  const [playerHistoryPlayerId, setPlayerHistoryPlayerId] = useState('');

  // Debug helper: loads a whole Squad into the graph.
  const addSquad = async () => {
    builder.addPlayers(await fetch_all_players_from_team('real_madrid', '2000'));
  };

  const downloadTxtFile = (data: string, name: string) => {
    const element = document.createElement('a');
    const file = new Blob([data], { type: 'text/plain' });
    element.href = URL.createObjectURL(file);
    element.download = name;
    document.body.appendChild(element); // Required for this to work in FireFox
    element.click();
  };

  const exportData = () => {
    downloadTxtFile(JSON.stringify(graph.links), 'links.json');
    downloadTxtFile(JSON.stringify(graph.nodes), 'nodes.json');
    downloadTxtFile(JSON.stringify(Object.fromEntries(graph.degree)), 'degree.json');
  };

  return (
    <div className={css.connectionsGame}>
      <div className={css.connectionsGameHeader}>
        <h1>Connections Game</h1>
        <div className={css.top}>
          <SearchBox onSelectFullPlayer={(player) => builder.addPlayers([player])} />
          <button onClick={addSquad}>Add players</button>
          <button onClick={exportData}>Export data</button>
          <button onClick={() => setRender((prev) => !prev)}>{render ? 'Hide graph' : 'Show graph'}</button>
          <button onClick={() => setFreezeLayout((prev) => !prev)}>
            {freezeLayout ? 'Unlock nodes' : 'Lock nodes'}
          </button>
          <button onClick={() => setIsCustomColors((prev) => !prev)}>
            {isCustomColors ? 'Default colors' : 'Custom colors'}
          </button>
        </div>
      </div>
      <div className={css.connectionsGameBoard}>
        <ConnectionsGraph
          graph={graph}
          render={render}
          freezeLayout={freezeLayout}
          customColors={isCustomColors}
          nodeRightClick={(player_id) => setPlayerHistoryPlayerId(player_id)}
        />
      </div>
      {playerHistoryPlayerId !== '' && (
        <PlayerHistory
          player_id={playerHistoryPlayerId}
          open={playerHistoryPlayerId !== ''}
          onClose={() => setPlayerHistoryPlayerId('')}
        />
      )}
    </div>
  );
};

export default ConnectionsGame;
