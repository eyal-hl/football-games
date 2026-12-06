import { connection_details, mass_connection_details, playerTeamHistory } from './api.interfaces';
import { API_BASE } from './consts';
import { playerSchema } from './api.interfaces';
import { Criterion, CriterionRef } from './interfaces';

const query = (params: Record<string, string | string[]>): string => {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) =>
    (Array.isArray(value) ? value : [value]).forEach((v) => search.append(key, v))
  );
  return search.toString();
};

export const fetch_all_players = async (): Promise<playerSchema[]> => {
  const response = await fetch(`${API_BASE}/players/`);

  return response.json();
};

export const fetch_players_by_name = async (name: string, searchFromMiddle = true): Promise<playerSchema[]> => {
  const response = await fetch(
    `${API_BASE}/players/search?${query({ name, search_from_middle: String(searchFromMiddle) })}`
  );

  return response.json();
};

export const fetch_answers = async (criterion1: CriterionRef, criterion2: CriterionRef): Promise<playerSchema[]> => {
  const params = { type1: criterion1.type, value1: criterion1.code, type2: criterion2.type, value2: criterion2.code };
  const response = await fetch(`${API_BASE}/games/grid/all_answers?${query(params)}`);

  return response.json();
};

/** Displayable Criteria for the given references, in order. Unknown references are dropped. */
export const fetch_criteria = async (refs: CriterionRef[]): Promise<Criterion[]> => {
  const response = await fetch(
    `${API_BASE}/games/grid/criteria?${query({ ref: refs.map((r) => `${r.type}:${r.code}`) })}`
  );

  return response.json();
};

/** Answer player_ids for every Cell: result[r][c] for rows[r] and cols[c]. */
export const fetch_board = async (rows: CriterionRef[], cols: CriterionRef[]): Promise<number[][][]> => {
  const ref = (c: CriterionRef) => `${c.type}:${c.code}`;
  const response = await fetch(`${API_BASE}/games/grid/board?${query({ row: rows.map(ref), col: cols.map(ref) })}`);

  return response.json();
};

export const fetch_connections = async (player_id1: string, player_id2: string): Promise<connection_details[]> => {
  const response = await fetch(
    `${API_BASE}/games/connect_players/connection_details?${query({ player1: player_id1, player2: player_id2 })}`
  );

  return response.json();
};

export const mass_fetch_connections = async (
  player_id: string,
  players: string[]
): Promise<mass_connection_details[]> => {
  const response = await fetch(
    `${API_BASE}/games/connect_players/mass_connection_details?${query({ player_id, players: players.join(',') })}`
  );

  return response.json();
};

export const fetch_all_players_from_league_year = async (league_id: string, year: string): Promise<playerSchema[]> => {
  const response = await fetch(`${API_BASE}/players/league/${league_id}/${year}`);

  return response.json();
};

export const fetch_all_players_from_team = async (team_id: string, year: string): Promise<playerSchema[]> => {
  const response = await fetch(`${API_BASE}/players/team/${team_id}/${year}`);

  return response.json();
};

export const fetch_player_history = async (player_id: string): Promise<playerTeamHistory[]> => {
  const response = await fetch(`${API_BASE}/player_teams/team_history/${player_id}`);
  return response.json();
};
