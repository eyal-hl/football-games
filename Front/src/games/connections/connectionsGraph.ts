/**
 * The Connections Graph (see CONTEXT.md): Players are nodes, and each Connection between two
 * Players becomes one edge per shared Team. No React, no fetch: give it a way to look up
 * Connections and it builds the graph, one Player at a time, in the order they were added.
 */
import { mass_connection_details } from '../../utils/api.interfaces';

export interface GraphNode {
  id: string;
  name: string;
  img_ref: string;
}

export interface GraphLink {
  source: string;
  target: string;
  /** Team name. */
  label: string;
  /** Seasons together at that Team, e.g. "2013-2016". */
  years: string;
  /** 0 for the first shared Team between this pair, 1 for the second, ... (spreads parallel edges). */
  timesMet: number;
}

export interface Graph {
  nodes: GraphNode[];
  links: GraphLink[];
  /** How many other Players in the graph each Player is connected to. */
  degree: Map<string, number>;
}

export interface NewPlayer {
  player_id: number;
  name: string;
  img_ref: string;
}

/** Looks up the Connection between `playerId` and each of `others` (the backend's mass_connection_details). */
export type FetchConnections = (playerId: string, others: string[]) => Promise<mass_connection_details[]>;

export const emptyGraph = (): Graph => ({ nodes: [], links: [], degree: new Map() });

/** Bend of the `timesMet`-th edge between a pair, alternating sides so parallel edges don't overlap. */
export const curvature = (timesMet: number): number => (timesMet % 2 === 0 ? 0.2 * timesMet : -0.2 * (timesMet + 1));

/** The graph with `player` added and connected to everyone already in it. Pure. */
export const addPlayer = (graph: Graph, player: NewPlayer, connections: mass_connection_details[]): Graph => {
  const id = String(player.player_id);
  if (graph.nodes.some((n) => n.id === id)) return graph;

  const degree = new Map(graph.degree);
  degree.set(id, 0);
  const links = [...graph.links];
  for (const { player_id, connections: shared } of connections) {
    const other = String(player_id);
    if (shared.length === 0 || other === id || !degree.has(other)) continue;
    degree.set(id, (degree.get(id) ?? 0) + 1);
    degree.set(other, (degree.get(other) ?? 0) + 1);
    shared.forEach((c, timesMet) =>
      links.push({ source: id, target: other, label: c.team_name, years: c.years, timesMet })
    );
  }
  return { nodes: [...graph.nodes, { id, name: player.name, img_ref: player.img_ref }], links, degree };
};

/**
 * Adds Players one after another, even when calls overlap, so each new Player is connected
 * to every Player added before it. `onChange` gets each new graph.
 */
export class GraphBuilder {
  private graph = emptyGraph();
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly fetchConnections: FetchConnections,
    private readonly onChange: (graph: Graph) => void
  ) {}

  addPlayers(players: NewPlayer[]): Promise<void> {
    this.queue = this.queue.then(async () => {
      for (const player of players) {
        if (this.graph.nodes.some((n) => n.id === String(player.player_id))) continue;
        const others = this.graph.nodes.map((n) => n.id);
        const connections = others.length ? await this.fetchConnections(String(player.player_id), others) : [];
        this.graph = addPlayer(this.graph, player, connections);
        this.onChange(this.graph);
      }
    });
    return this.queue;
  }

  current(): Graph {
    return this.graph;
  }
}
