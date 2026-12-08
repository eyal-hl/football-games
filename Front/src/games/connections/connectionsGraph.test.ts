import { describe, expect, it } from 'vitest';
import { FetchConnections, GraphBuilder, addPlayer, curvature, emptyGraph } from './connectionsGraph';

const player = (id: number) => ({ player_id: id, name: `P${id}`, img_ref: `${id}.png` });

/** In-memory stand-in for the backend: who shared which Teams. */
const sharedTeams: Record<string, { team_name: string; years: string }[]> = {
  '1-2': [
    { team_name: 'Barcelona', years: '2013-2016' },
    { team_name: 'PSG', years: '2021-2022' },
  ],
  '1-3': [{ team_name: 'Barcelona', years: '2004' }],
};
const inMemory: FetchConnections = async (id, others) =>
  others.map((other) => ({
    player_id: Number(other),
    connections: sharedTeams[[id, other].sort().join('-')] ?? [],
  }));

describe('addPlayer', () => {
  it('adds one edge per shared Team, spread with timesMet', () => {
    const g1 = addPlayer(emptyGraph(), player(1), []);
    const g2 = addPlayer(g1, player(2), [{ player_id: 1, connections: sharedTeams['1-2'] }]);
    expect(g2.links.map((l) => [l.source, l.target, l.label, l.timesMet])).toEqual([
      ['2', '1', 'Barcelona', 0],
      ['2', '1', 'PSG', 1],
    ]);
    expect(Object.fromEntries(g2.degree)).toEqual({ '1': 1, '2': 1 });
  });

  it('ignores a Player already in the graph', () => {
    const g = addPlayer(emptyGraph(), player(1), []);
    expect(addPlayer(g, player(1), [])).toBe(g);
  });

  it('does not count Players with no Connection', () => {
    const g1 = addPlayer(emptyGraph(), player(2), []);
    const g2 = addPlayer(g1, player(3), [{ player_id: 2, connections: [] }]);
    expect(g2.links).toEqual([]);
    expect(Object.fromEntries(g2.degree)).toEqual({ '2': 0, '3': 0 });
  });
});

describe('GraphBuilder', () => {
  it('connects every Player to all earlier ones, even when adds overlap', async () => {
    let latest = emptyGraph();
    const builder = new GraphBuilder(inMemory, (g) => (latest = g));
    await Promise.all([
      builder.addPlayers([player(2)]),
      builder.addPlayers([player(3)]),
      builder.addPlayers([player(1)]),
    ]);
    expect(latest.nodes.map((n) => n.id)).toEqual(['2', '3', '1']);
    expect(latest.links.map((l) => `${l.source}-${l.target}:${l.label}`)).toEqual([
      '1-2:Barcelona',
      '1-2:PSG',
      '1-3:Barcelona',
    ]);
    expect(latest.degree.get('1')).toBe(2);
  });

  it('skips duplicates within and across batches', async () => {
    const builder = new GraphBuilder(inMemory, () => {});
    await builder.addPlayers([player(1), player(1)]);
    await builder.addPlayers([player(1)]);
    expect(builder.current().nodes).toHaveLength(1);
  });
});

describe('removePlayer', () => {
  it('drops the Player, their edges, and the degree they gave others', async () => {
    let graph = emptyGraph();
    const builder = new GraphBuilder(inMemory, (g) => (graph = g));
    await builder.addPlayers([player(1), player(2), player(3)]);
    expect(graph.degree.get('1')).toBe(2);
    await builder.removePlayer('3');
    expect(graph.nodes.map((n) => n.id)).toEqual(['1', '2']);
    expect(graph.links).toHaveLength(2);
    expect(graph.degree.get('1')).toBe(1);
    expect(graph.degree.has('3')).toBe(false);
  });
});

describe('curvature', () => {
  it('alternates sides and grows with each extra shared Team', () => {
    expect([0, 1, 2, 3].map(curvature)).toEqual([0, -0.4, 0.4, -0.8]);
  });
});
