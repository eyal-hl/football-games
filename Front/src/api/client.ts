/** Every call the frontend makes to the backend. Components never call fetch themselves. */
import {
  Connection,
  Criterion,
  CriterionRef,
  HistoryEntry,
  MassConnection,
  Matching,
  Player,
  Profile,
  SquadFilters,
  SquadSearch,
} from './types';
import { track } from '../components/track';

/** The backend in development; the same origin in production, where the backend serves this app. */
// Dev calls the local backend; the GitHub Pages build calls Cloud Run (VITE_API_BASE); the Cloud Run site
// calls its own origin.
export const API_BASE =
  import.meta.env.VITE_API_BASE ?? (import.meta.env.MODE === 'development' ? 'http://localhost:80' : '');

const query = (params: Record<string, string | string[]>): string => {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) =>
    (Array.isArray(value) ? value : [value]).forEach((v) => search.append(key, v))
  );
  return search.toString();
};

const get = async <T>(path: string, params: Record<string, string | string[]> = {}, signal?: AbortSignal) => {
  const qs = query(params);
  // Failures are counted (as 'error/api/<status>/<path>', ids blanked) so we notice breakage; a cancelled call isn't one.
  const failed = (status: string) => track(`error/api/${status}${path.replace(/\/\d+/g, '/:id')}`);
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}${qs ? `?${qs}` : ''}`, { signal });
  } catch (e) {
    if (!signal?.aborted) failed('network');
    throw e;
  }
  if (!response.ok) {
    failed(String(response.status));
    throw new Error(`${path} answered ${response.status}`);
  }
  return (await response.json()) as T;
};

const ref = (c: CriterionRef) => `${c.type}:${c.code}`;

export const searchPlayers = (name: string, signal?: AbortSignal) =>
  get<Player[]>('/players/search', { name, search_from_middle: 'true' }, signal);

/** Displayable Criteria for the given references, in order. Unknown references are dropped. */
export const fetchCriteria = (refs: CriterionRef[]) => get<Criterion[]>('/games/grid/criteria', { ref: refs.map(ref) });

let catalogue: Promise<Criterion[]> | null = null;

/** Every Criterion except Players (clubs, Leagues, titles, managers, Nationalities). Loaded once. */
export const fetchCatalogue = () => {
  catalogue ??= fetchCriteria([]).catch((e) => {
    catalogue = null;
    throw e;
  });
  return catalogue;
};

/**
 * Players who satisfy every `must` Criterion and every one of `refs`, or `atLeast` of `refs` (each in any
 * Season): the count, and the first `limit`, most Criteria met first, then best-known.
 */
export const fetchMatching = (
  refs: CriterionRef[],
  signal?: AbortSignal,
  atLeast?: number,
  must: CriterionRef[] = [],
  limit = 200
) =>
  get<Matching>(
    '/games/grid/matching',
    {
      ref: refs.map(ref),
      must: must.map(ref),
      limit: String(limit),
      ...(atLeast ? { at_least: String(atLeast) } : {}),
    },
    signal
  );

/** Players in a Squad matching every filter in the same Season, one result per Player and Team. */
export const searchSquads = (filters: SquadFilters, signal?: AbortSignal) =>
  get<SquadSearch>(
    '/player_teams/search',
    Object.fromEntries(
      Object.entries(filters)
        .filter(([, v]) => v !== undefined && v !== '')
        .map(([k, v]) => [k, String(v)])
    ),
    signal
  );

const wellKnown = new Map<number, Promise<Player[]>>();

/** The `limit` best-known Players, most famous first. Each size is loaded once. */
export const fetchWellKnown = (limit: number) => {
  if (!wellKnown.has(limit)) {
    const load = get<Player[]>('/players/well_known', { limit: String(limit) });
    load.catch(() => wellKnown.delete(limit));
    wellKnown.set(limit, load);
  }
  return wellKnown.get(limit) as Promise<Player[]>;
};

/** Player ids that fit every Cell: result[r][c] for rows[r] and cols[c]. */
export const fetchBoard = (rows: CriterionRef[], cols: CriterionRef[]) =>
  get<number[][][]>('/games/grid/board', { row: rows.map(ref), col: cols.map(ref) });

/** The Players who fit one Cell. */
export const fetchCellAnswers = (a: CriterionRef, b: CriterionRef) =>
  get<Player[]>('/games/grid/all_answers', { type1: a.type, value1: a.code, type2: b.type, value2: b.code });

/** Connections between `playerId` and each of `others`. */
export const fetchConnections = (playerId: string, others: string[]) =>
  get<MassConnection[]>('/games/connect_players/mass_connection_details', {
    player_id: playerId,
    players: others.join(','),
  });

/** One Player by id. */
export const fetchPlayer = (playerId: number) => get<Player>(`/players/${playerId}`);

/** Everything a Player's page shows except their career: titles, managers, best-known Teammates. */
export const fetchProfile = (playerId: number) => get<Profile>(`/players/${playerId}/profile`);

export const fetchHistory = (playerId: string | number) =>
  get<HistoryEntry[]>(`/player_teams/team_history/${playerId}`);

/** The Teams two Players shared, with the Seasons; empty if they never shared a Squad. */
export const fetchConnection = (a: number, b: number) =>
  get<Connection[]>('/games/connect_players/connection_details', { player1: String(a), player2: String(b) });

/**
 * The shortest chain of Teammates from `a` to `b`, both included, never stepping through `avoid`;
 * empty if there is none.
 */
export const fetchPath = (a: number, b: number, avoid: number[] = []) =>
  get<Player[]>('/games/connect_players/path', {
    player1: String(a),
    player2: String(b),
    players_to_ignore: avoid.join(','),
  });
